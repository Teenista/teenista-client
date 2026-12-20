import { base64,bytes,uniqueId } from './crypto.js';
import { mediaCategory,readMediaCache,saveMediaCache } from './media-cache.js?v=48';

const partSize = 512 * 1024;
export const largeMediaLimit = 50 * 1024 * 1024;
export const inlineAttachmentLimit = 256 * 1024;
const packetOverhead = 28;
const encoder = new TextEncoder();
const additionalData = (id,part) => encoder.encode('teenista:media:v1:'+id+':'+part);

export async function uploadMedia(api,room,file,signal,progress,owner) {
    if (file.size > largeMediaLimit) throw new Error('mediaTooLarge');
    const secret = crypto.getRandomValues(new Uint8Array(32));
    const key = await crypto.subtle.importKey('raw',secret,'AES-GCM',false,['encrypt']);
    const id = uniqueId();
    const cancel = () => api('mediaCancel',{ upload:id }).catch(() => {});
    const packets = [];
    try {
        await api('mediaBegin',{ upload:id,room,bytes:file.size },{},{ signal });
        for (let offset=0,part=0; offset<file.size; offset+=partSize,part++) {
            if (signal?.aborted) throw new DOMException('Canceled','AbortError');
            const plain = await file.slice(offset,offset+partSize).arrayBuffer();
            const iv = crypto.getRandomValues(new Uint8Array(12));
            const encrypted = new Uint8Array(await crypto.subtle.encrypt(
                { name:'AES-GCM',iv,additionalData:additionalData(id,part) },key,plain));
            const parcel = new Uint8Array(iv.length+encrypted.length);
            parcel.set(iv);
            parcel.set(encrypted,iv.length);
            const request = { upload:id,part,cipher:base64(parcel) };
            try { await api('mediaPart',request,{},{ signal }); }
            catch (error) {
                if (error.message !== 'network') throw error;
                await api('mediaPart',request,{},{ signal });
            }
            packets.push(new Blob([parcel]));
            progress?.(Math.min(1,(offset+partSize)/file.size));
        }
        return { reference:{ id,bytes:file.size,key:base64(secret) },cancel,
            save:() => saveMediaCache(owner,id,mediaCategory(file.type),packets).catch(() => {}) };
    } catch (error) {
        await cancel();
        throw error;
    }
}

export async function loadMedia(api,message,reference,type,signal,progress,owner) {
    if (!/^[a-f0-9]{32}$/.test(reference.id) || !Number.isInteger(reference.bytes) ||
        reference.bytes<1 || reference.bytes>largeMediaLimit) throw new Error('input');
    const key = await crypto.subtle.importKey('raw',bytes(reference.key),'AES-GCM',false,['decrypt']);
    const pieces = new Array(Math.ceil(reference.bytes/partSize));
    const packets = new Array(pieces.length);
    const cached = await readMediaCache(owner,reference.id).catch(() => null);
    const local = cached?.size === reference.bytes+pieces.length*packetOverhead ? cached : null;
    const controller = new AbortController();
    const stop = () => controller.abort();
    if (signal?.aborted) stop();
    signal?.addEventListener('abort',stop,{ once:true });
    let next = 0, loaded = 0;
    const fetchPart = part => api('mediaChunk',undefined,{ id:message,part },{ signal:controller.signal });
    async function worker(source) {
        while (next < pieces.length) {
            if (controller.signal.aborted) throw new DOMException('Canceled','AbortError');
            const part = next++;
            const size = Math.min(partSize,reference.bytes-part*partSize);
            const offset = part*(partSize+packetOverhead);
            const packet = source ? await source.slice(offset,offset+size+packetOverhead).arrayBuffer() : await fetchPart(part).catch(error => {
                if (error.message !== 'network' || controller.signal.aborted) throw error;
                return fetchPart(part);
            });
            const cipher = new Uint8Array(packet);
            if (cipher.length !== size+packetOverhead) throw new Error('locked');
            pieces[part] = await crypto.subtle.decrypt(
                { name:'AES-GCM',iv:cipher.subarray(0,12),additionalData:additionalData(reference.id,part) },
                key,cipher.subarray(12));
            if (controller.signal.aborted) throw new DOMException('Canceled','AbortError');
            if (!source) packets[part] = new Blob([packet]);
            loaded += size;
            progress?.(loaded/reference.bytes);
        }
    }
    try {
        if (local) {
            const results = await Promise.allSettled(Array.from({ length:Math.min(3,pieces.length) },() => worker(local)));
            if (results.every(result => result.status==='fulfilled')) return new Blob(pieces,{ type });
            next = loaded = 0;
        }
        await Promise.all(Array.from({ length:Math.min(3,pieces.length) },() => worker(null)));
        saveMediaCache(owner,reference.id,mediaCategory(type),packets).catch(() => {});
        return new Blob(pieces,{ type });
    } finally {
        stop();
        signal?.removeEventListener('abort',stop);
    }
}
