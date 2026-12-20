// The active device's history is sealed with a non-exportable local key.
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const shelfDays = 7;
const maxBytes = 24 * 1024 * 1024;
const maxPerRoom = 80;
const maxRecords = 960;
const stores = ['session','index','bodies'];
let connection, active, saveTimer;
let queue = Promise.resolve();
const pending = new Map();

function open() {
    if (!connection) {
        connection = new Promise((resolve,reject) => {
            const request = indexedDB.open('teenista-offline-chats',1);
            request.onupgradeneeded = () => {
                for (const name of stores) request.result.createObjectStore(name);
            };
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
            request.onblocked = () => reject(new Error('offlineStorage'));
        });
        connection.catch(() => { connection = undefined; });
    }
    return connection;
}

async function transaction(names,mode,work) {
    const db = await open();
    return new Promise((resolve,reject) => {
        const tx = db.transaction(names,mode);
        const result = work(tx);
        tx.oncomplete = () => resolve(result?.result);
        tx.onabort = () => reject(tx.error ?? new Error('offlineStorage'));
    });
}

function sequence(work) {
    const next = queue.then(work);
    queue = next.catch(() => {});
    return next;
}

function parameters(session,label,iv) {
    return { name:'AES-GCM',iv,additionalData:encoder.encode(session.token+':'+label) };
}

async function seal(session,label,value) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt(parameters(session,label,iv),session.key,encoder.encode(JSON.stringify(value)));
    return { iv,data };
}

async function unseal(session,label,record) {
    const bytes = await crypto.subtle.decrypt(parameters(session,label,record.iv),session.key,record.data);
    return JSON.parse(decoder.decode(bytes));
}

function readSession() {
    return transaction('session','readonly',tx => tx.objectStore('session').get('active'));
}

export function enableOffline(owner,device) {
    return sequence(async () => {
        const current = await readSession();
        const expires = Date.now()+shelfDays*86400000;
        const next = current?.owner===owner && current.device===device
            ? { ...current,expires }
            : { owner,device,expires,token:crypto.randomUUID(),
                key:await crypto.subtle.generateKey({ name:'AES-GCM',length:256 },false,['encrypt','decrypt']) };
        await transaction(stores,'readwrite',tx => {
            const state = tx.objectStore('session');
            const latest = state.get('active');
            latest.onsuccess = () => {
                if (latest.result?.token!==current?.token) { tx.abort(); return; }
                if (next.token!==current?.token) for (const name of stores) tx.objectStore(name).clear();
                state.put(next,'active');
            };
        });
        active = next;
    });
}

function writeActive(session,work) {
    return transaction(stores,'readwrite',tx => {
        const request = tx.objectStore('session').get('active');
        request.onsuccess = () => {
            if (request.result?.token===session.token) work(tx);
        };
    });
}

export function revokeOffline() {
    active = undefined;
    pending.clear();
    clearTimeout(saveTimer);
    saveTimer = undefined;
    return sequence(() => {
        active = undefined;
        return transaction(stores,'readwrite',tx => {
            for (const name of stores) tx.objectStore(name).clear();
        });
    });
}

export function resetOfflineHistory(session = active) {
    pending.clear();
    return session ? sequence(() => writeActive(session,tx => {
        tx.objectStore('index').clear();
        tx.objectStore('bodies').clear();
    })) : Promise.resolve();
}

export function rememberOfflineRooms(owner,rooms,generation) {
    const session = active;
    if (!session || session.owner!==owner) return Promise.resolve();
    return sequence(async () => {
        const sealed = await seal(session,'rooms',rooms);
        await writeActive(session,tx => {
            const state = tx.objectStore('session');
            state.put(sealed,'rooms');
            const index = tx.objectStore('index'), bodies = tx.objectStore('bodies');
            const allowed = new Set(rooms.map(room => room.id));
            const prior = state.get('chatGeneration');
            prior.onsuccess = () => {
                state.put(generation,'chatGeneration');
                if (prior.result!==undefined && prior.result!==generation) {
                    index.clear();
                    bodies.clear();
                    return;
                }
                const cursor = index.openCursor();
                cursor.onsuccess = () => {
                    const item = cursor.result;
                    if (!item) return;
                    if (!allowed.has(item.value.room)) {
                        bodies.delete(item.key);
                        item.delete();
                    }
                    item.continue();
                };
            };
        });
    });
}

export function rememberOfflineMessage(owner,device,room,item,ciphertext) {
    if (!active || active.owner!==owner || active.device!==device || !item.wrapped ||
        typeof ciphertext!=='string' || ciphertext.length>1_400_000) return;
    const previous = pending.get(item.id);
    if (previous && Number(previous.item.version)>Number(item.version)) return;
    pending.set(item.id,{ room,item,ciphertext });
    if (saveTimer===undefined) saveTimer = setTimeout(flush,80);
}

function flush() {
    saveTimer = undefined;
    const session = active;
    const messages = [...pending.values()];
    pending.clear();
    if (!session || !messages.length) return;
    sequence(async () => {
        const batch = await Promise.all(messages.map(async ({room,item,ciphertext}) => {
            const data = { id:item.id,seq:item.seq,room,sender:item.sender,device:item.device,publicKey:item.publicKey,
                wrapped:item.wrapped,iv:item.iv,created:item.created,username:item.username,first:item.first,last:item.last,
                version:item.version,ciphertext };
            const body = await seal(session,'message:'+item.id,data);
            return { id:item.id,seq:Number(item.seq),room,version:Number(item.version)||0,bytes:body.data.byteLength,body };
        }));
        await writeActive(session,tx => {
            const index = tx.objectStore('index'), bodies = tx.objectStore('bodies');
            const request = index.getAll();
            request.onsuccess = () => {
                const available = new Map(request.result.map(item=>[item.id,item]));
                for (const item of batch) {
                    if ((available.get(item.id)?.version ?? -1)>item.version) continue;
                    available.set(item.id,item);
                }
                const rooms = new Map();
                let bytes = 0, count = 0;
                for (const item of [...available.values()].sort((a,b)=>b.seq-a.seq)) {
                    const roomCount = rooms.get(item.room) ?? 0;
                    if (roomCount>=maxPerRoom || count>=maxRecords || bytes+item.bytes>maxBytes) {
                        index.delete(item.id);
                        bodies.delete(item.id);
                        continue;
                    }
                    rooms.set(item.room,roomCount+1);
                    bytes += item.bytes;
                    count++;
                    if (item.body) {
                        const { body,...metadata } = item;
                        index.put(metadata,item.id);
                        bodies.put(body,item.id);
                    }
                }
            };
        });
    }).catch(() => {});
}

export function forgetOfflineMessages(owner,ids) {
    if (!active || active.owner!==owner || !ids.length) return Promise.resolve();
    const session = active;
    for (const id of ids) pending.delete(id);
    return sequence(() => writeActive(session,tx => {
        for (const id of ids) {
            tx.objectStore('index').delete(id);
            tx.objectStore('bodies').delete(id);
        }
    }));
}

export async function readOfflineHome() {
    if (saveTimer!==undefined) { clearTimeout(saveTimer); flush(); }
    await queue;
    const session = await readSession();
    if (!session || session.expires<=Date.now()) return null;
    const sealed = await transaction('session','readonly',tx => tx.objectStore('session').get('rooms'));
    const records = await transaction('index','readonly',tx => tx.objectStore('index').getAll());
    const rooms = sealed ? await unseal(session,'rooms',sealed) : [];
    const channels = await readOfflineValue(session,'channels').catch(() => []);
    const counts = new Map();
    for (const entry of records) counts.set(entry.room,(counts.get(entry.room) ?? 0)+1);
    return { session,rooms:rooms.map(room=>({...room,count:counts.get(room.id) ?? 0})),channels:channels ?? [] };
}

function putOfflineValue(session,label,value) {
    return sequence(async () => {
        const sealed = await seal(session,label,value);
        await writeActive(session,tx => tx.objectStore('session').put(sealed,label));
    });
}

export async function readOfflineValue(session,label) {
    if (!session || session.expires<=Date.now()) return null;
    const record = await transaction('session','readonly',tx => tx.objectStore('session').get(label));
    return record ? unseal(session,label,record) : null;
}

export function rememberOfflineChannels(owner,channels) {
    const session = active;
    if (!session || session.owner!==owner) return Promise.resolve();
    return putOfflineValue(session,'channels',channels);
}

export function rememberOfflineFeed(owner,id,feed) {
    const session = active;
    if (!session || session.owner!==owner) return Promise.resolve();
    return sequence(async () => {
        const label = 'feed:'+id;
        const sealed = await seal(session,label,feed);
        await writeActive(session,tx => {
            const state = tx.objectStore('session');
            const request = state.get('recent-feeds');
            request.onsuccess = () => {
                const recent = [label,...(request.result ?? []).filter(key=>key!==label)];
                for (const expired of recent.splice(12)) state.delete(expired);
                state.put(recent,'recent-feeds');
                state.put(sealed,label);
            };
        });
    });
}

export function rememberOfflinePortrait(owner,key,data) {
    const session = active;
    if (!session || session.owner!==owner || data.length>175000) return Promise.resolve();
    return sequence(async () => {
        const label = 'portrait:'+key;
        const sealed = await seal(session,label,data);
        await writeActive(session,tx => {
            const state = tx.objectStore('session');
            const request = state.get('recent-portraits');
            request.onsuccess = () => {
                const recent = [label,...(request.result ?? []).filter(value=>value!==label)];
                for (const expired of recent.splice(48)) state.delete(expired);
                state.put(recent,'recent-portraits');
                state.put(sealed,label);
            };
        });
    });
}

export async function readOfflineMessages(session,room) {
    if (session.expires<=Date.now() || (await readSession())?.token!==session.token) return [];
    const index = await transaction('index','readonly',tx => tx.objectStore('index').getAll());
    const entries = index.filter(entry=>entry.room===room).sort((a,b)=>a.seq-b.seq);
    const messages = [];
    for (const entry of entries) {
        const body = await transaction('bodies','readonly',tx => tx.objectStore('bodies').get(entry.id));
        if (body) messages.push(await unseal(session,'message:'+entry.id,body));
    }
    return messages;
}
