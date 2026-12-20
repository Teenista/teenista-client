let database;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function open() {
    if (!database) {
        database = new Promise((resolve,reject) => {
            const request = indexedDB.open('teenista-music',1);
            request.onupgradeneeded = () => {
                const db = request.result;
                db.createObjectStore('keys');
                db.createObjectStore('audio');
                db.createObjectStore('tracks',{ keyPath:['owner','id'] }).createIndex('owner','owner');
            };
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
        database.catch(() => { database = undefined; });
    }
    return database;
}

async function transaction(names,mode,work) {
    const db = await open();
    return new Promise((resolve,reject) => {
        const tx = db.transaction(names,mode);
        const request = work(tx);
        tx.oncomplete = () => resolve(request?.result);
        tx.onabort = () => reject(tx.error ?? new Error('musicStorage'));
    });
}

async function keyFor(owner,create = false) {
    const found = await transaction('keys','readonly',tx => tx.objectStore('keys').get(owner));
    if (found || !create) return found;
    const generated = await crypto.subtle.generateKey({ name:'AES-GCM',length:256 },false,['encrypt','decrypt']);
    return transaction('keys','readwrite',tx => {
        const records = tx.objectStore('keys');
        const lookup = records.get(owner);
        lookup.onsuccess = () => { if (!lookup.result) records.add(generated,owner); };
        return lookup;
    }).then(existing => existing ?? generated);
}

const parameters = (owner,id,kind,iv) => ({
    name:'AES-GCM',iv,additionalData:encoder.encode(['teenista-music',owner,id,kind].join(':')),
});

export async function savedTracks(owner) {
    const records = await transaction('tracks','readonly',tx => tx.objectStore('tracks').index('owner').getAll(owner));
    if (!records.length) return [];
    const key = await keyFor(owner);
    if (!key) throw new Error('musicStorage');
    return Promise.all(records.map(async record => {
        const { id,iv,cipher } = record;
        const text = await crypto.subtle.decrypt(parameters(owner,id,'info',iv),key,cipher);
        const track = JSON.parse(decoder.decode(text));
        return { ...track,id,load:async () => {
            const audio = await transaction('audio','readonly',tx => tx.objectStore('audio').get([owner,id]));
            if (!audio) throw new Error('missing');
            const plain = await crypto.subtle.decrypt(parameters(owner,id,'audio',audio.iv),key,await audio.cipher.arrayBuffer());
            return new Blob([plain],{ type:track.mime });
        } };
    }));
}

export function isTrackSaved(owner,id) {
    return transaction('tracks','readonly',tx => tx.objectStore('tracks').getKey([owner,id])).then(Boolean);
}

export async function saveTrack(owner,track) {
    const { id,title,artist,name,duration,mime,sender,created } = track;
    const clip = await track.load();
    const key = await keyFor(owner,true);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const audioIv = crypto.getRandomValues(new Uint8Array(12));
    const info = encoder.encode(JSON.stringify({ title,artist,name,duration,mime,sender,created }));
    const cipher = await crypto.subtle.encrypt(parameters(owner,id,'info',iv),key,info);
    const audio = await crypto.subtle.encrypt(parameters(owner,id,'audio',audioIv),key,await clip.arrayBuffer());
    await transaction(['tracks','audio'],'readwrite',tx => {
        tx.objectStore('tracks').put({ owner,id,iv,cipher });
        tx.objectStore('audio').put({ iv:audioIv,cipher:new Blob([audio]) },[owner,id]);
    });
}

export async function removeTrack(owner,id) {
    await transaction(['tracks','audio'],'readwrite',tx => {
        tx.objectStore('tracks').delete([owner,id]);
        tx.objectStore('audio').delete([owner,id]);
    });
}
