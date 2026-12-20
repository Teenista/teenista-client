// Only encrypted chat attachments are persisted. The message holds the decryption key.
const storageLimit = 256 * 1024 * 1024;
let database;

function open() {
    if (!database) {
        database = new Promise((resolve,reject) => {
            const request = indexedDB.open('teenista-chat-media',1);
            request.onupgradeneeded = () => {
                const db = request.result;
                db.createObjectStore('files');
                db.createObjectStore('entries',{ keyPath:['owner','id'] }).createIndex('owner','owner');
            };
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
            request.onblocked = () => reject(new Error('mediaCacheFailed'));
        });
        database.catch(() => { database = undefined; });
    }
    return database;
}

async function transaction(stores,mode,work) {
    const db = await open();
    return new Promise((resolve,reject) => {
        const tx = db.transaction(stores,mode);
        const result = work(tx);
        tx.oncomplete = () => resolve(result?.result);
        tx.onabort = () => reject(tx.error ?? new Error('mediaCacheFailed'));
    });
}

export function cacheEntries(owner) {
    return transaction('entries','readonly',tx => tx.objectStore('entries').index('owner').getAll(owner));
}

export function readMediaCache(owner,id) {
    return transaction('files','readonly',tx => tx.objectStore('files').get([owner,id]));
}

export function mediaCategory(type = '') {
    const kind = type.split('/')[0];
    return ['image','video','audio'].includes(kind) ? kind : 'file';
}

export function saveMediaCache(owner,id,kind,packets) {
    const cipher = new Blob(packets);
    if (!cipher.size || cipher.size > storageLimit) return Promise.resolve();
    return transaction(['entries','files'],'readwrite',tx => {
        const entries = tx.objectStore('entries'), files = tx.objectStore('files');
        const request = entries.index('owner').getAll(owner);
        request.onsuccess = () => {
            const previous = request.result.filter(item => item.id!==id).sort((a,b) => a.saved-b.saved);
            let total = previous.reduce((sum,item) => sum+item.bytes,cipher.size);
            for (const item of previous) {
                if (total<=storageLimit) break;
                entries.delete([owner,item.id]);
                files.delete([owner,item.id]);
                total -= item.bytes;
            }
            entries.put({ owner,id,kind,bytes:cipher.size,saved:Date.now() });
            files.put(cipher,[owner,id]);
        };
    });
}

export function clearMediaCache(owner,kind) {
    return transaction(['entries','files'],'readwrite',tx => {
        const entries = tx.objectStore('entries'), files = tx.objectStore('files');
        const cursor = entries.index('owner').openCursor(owner);
        cursor.onsuccess = () => {
            const entry = cursor.result;
            if (!entry) return;
            if (!kind || entry.value.kind===kind) {
                files.delete(entry.primaryKey);
                entry.delete();
            }
            entry.continue();
        };
    });
}
