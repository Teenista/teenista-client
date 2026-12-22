const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const subtle = () => globalThis.crypto.subtle;

function database() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open('gap-device', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('local');
        let blocked = false;
        request.onblocked = () => {
            blocked = true;
            reject(new DOMException('Secure storage is busy.','InvalidStateError'));
        };
        request.onsuccess = () => {
            if (blocked) request.result.close();
            else resolve(request.result);
        };
        request.onerror = () => reject(request.error ?? new DOMException('Secure storage could not open.','UnknownError'));
    });
}

async function storage(method, key, value) {
    const db = await database();
    try {
        return await new Promise((resolve, reject) => {
            const transaction = db.transaction('local', method === 'get' ? 'readonly' : 'readwrite');
            const store = transaction.objectStore('local');
            const request = ['get','delete'].includes(method) ? store[method](key) : store[method](value,key);
            transaction.oncomplete = () => resolve(request.result);
            transaction.onabort = () => reject(transaction.error ?? request.error ?? new DOMException('Storage transaction aborted.','AbortError'));
        });
    } finally {
        db.close();
    }
}

export const localRead = key => storage('get', key);
export const localWrite = (key, value) => storage('put', key, value);
export const resetIdentity = user => storage('delete','identity:' + user);

export function base64(bytes) {
    const chunks = [];
    for (let offset = 0; offset < bytes.length; offset += 16384) {
        chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + 16384)));
    }
    return btoa(chunks.join(''));
}

export function bytes(value) {
    return Uint8Array.from(atob(value), character => character.charCodeAt(0));
}

export function uniqueId() {
    return crypto.randomUUID().replaceAll('-', '');
}

export async function identity(user) {
    const name = 'identity:' + user;
    let record = await localRead(name);
    if (record) {
        if (!record.privateKey || typeof record.publicKey !== 'string') {
            throw new DOMException('The saved device key is unavailable.','DataError');
        }
        return record;
    }
    const pair = await subtle().generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
    record = {
        privateKey: pair.privateKey,
        publicKey: base64(new Uint8Array(await subtle().exportKey('raw', pair.publicKey))),
    };
    try {
        await storage('add', name, record);
    } catch (error) {
        // A concurrent tab may have created the key, even if the browser
        // reports a generic aborted transaction instead of ConstraintError.
        const existing = await localRead(name).catch(() => null);
        if (!existing?.privateKey || typeof existing.publicKey !== 'string') throw error;
        record = existing;
    }
    return record;
}

export async function fingerprint(publicKey) {
    const hash = new Uint8Array(await subtle().digest('SHA-256', bytes(publicKey)));
    return Array.from(hash, byte => byte.toString(16).padStart(2, '0')).join('').match(/.{1,4}/g).join(' ');
}

// Device IDs are immutable and issued by the authenticated registration endpoint.
// Accept a newly registered ID on first use, never a replacement key for an existing ID.
export async function verifyDevices(owner, devices) {
    const incoming = new Map();
    for (const device of devices) {
        if (!incoming.has(device.user)) incoming.set(device.user, []);
        incoming.get(device.user).push(device);
    }
    await Promise.all([...incoming].map(async ([user,entries]) => {
        const key = 'trusted:' + owner + ':' + user;
        const known = await localRead(key) ?? {};
        const additions = [];
        for (const entry of entries) {
            if (known[entry.id] === entry.publicKey) continue;
            if (known[entry.id] || !/^[a-f0-9]{32}$/.test(entry.id)) throw new Error('deviceUntrusted');
            await subtle().importKey('raw',bytes(entry.publicKey),{name:'ECDH',namedCurve:'P-256'},false,[]);
            additions.push(entry);
        }
        if (!additions.length) return;
        const db = await database();
        try {
            await new Promise((resolve,reject) => {
                const tx = db.transaction('local','readwrite');
                const store = tx.objectStore('local');
                const read = store.get(key);
                read.onsuccess = () => {
                    const updated = read.result ?? {};
                    for (const entry of additions) {
                        if (updated[entry.id] && updated[entry.id]!==entry.publicKey) { tx.abort(); return; }
                        updated[entry.id] = entry.publicKey;
                    }
                    store.put(updated,key);
                };
                tx.oncomplete = () => resolve();
                tx.onabort = () => reject(tx.error ?? new Error('deviceUntrusted'));
            });
        } finally { db.close(); }
    }));
}

async function wrappingKey(privateKey, publicKey, message, context) {
    const peer = await subtle().importKey('raw', bytes(publicKey), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    const secret = await subtle().deriveBits({ name: 'ECDH', public: peer }, privateKey, 256);
    const material = await subtle().importKey('raw', secret, 'HKDF', false, ['deriveKey']);
    return subtle().deriveKey({
        name: 'HKDF', hash: 'SHA-256', salt: encoder.encode(message), info: encoder.encode(context),
    }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

function context(room, id, sender, recipient = '') {
    return 'gap:message:v1:' + [room, id, sender, recipient].join(':');
}

export async function encrypt(room, id, own, devices, metadata, data = new Uint8Array()) {
    const header = encoder.encode(JSON.stringify(metadata));
    const input = new Uint8Array(4 + header.length + data.length);
    if (input.length > 4_999_984) throw new Error('large');
    new DataView(input.buffer).setUint32(0, header.length);
    input.set(header, 4);
    input.set(data, 4 + header.length);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const secret = crypto.getRandomValues(new Uint8Array(32));
    const key = await subtle().importKey('raw', secret, 'AES-GCM', false, ['encrypt']);
    const ciphertext = await subtle().encrypt({
        name: 'AES-GCM', iv, additionalData: encoder.encode(context(room, id, own.id)),
    }, key, input);
    const keys = await Promise.all(devices.map(async device => {
        const binding = context(room, id, own.id, device.id);
        const wrapping = await wrappingKey(own.privateKey, device.publicKey, id, binding);
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const wrapped = await subtle().encrypt({ name: 'AES-GCM', iv }, wrapping, secret);
        const envelope = new Uint8Array(60);
        envelope.set(iv);
        envelope.set(new Uint8Array(wrapped), 12);
        return [device.id, base64(envelope)];
    }));
    return { room, id, iv: base64(iv), ciphertext: base64(new Uint8Array(ciphertext)), keys: Object.fromEntries(keys) };
}

export async function decrypt(room, message, own, ciphertext) {
    const binding = context(room, message.id, message.device, own.id);
    const wrapping = await wrappingKey(own.privateKey, message.publicKey, message.id, binding);
    const envelope = bytes(message.wrapped);
    const secret = await subtle().decrypt({ name: 'AES-GCM', iv: envelope.subarray(0, 12) }, wrapping, envelope.subarray(12));
    const key = await subtle().importKey('raw', secret, 'AES-GCM', false, ['decrypt']);
    const plain = await subtle().decrypt({
        name: 'AES-GCM', iv: bytes(message.iv), additionalData: encoder.encode(context(room, message.id, message.device)),
    }, key, bytes(ciphertext));
    const size = new DataView(plain).getUint32(0);
    if (size > plain.byteLength - 4 || size > 20000) throw new Error('input');
    const header = JSON.parse(decoder.decode(new Uint8Array(plain, 4, size)));
    return { header, data: new Uint8Array(plain, 4 + size) };
}
