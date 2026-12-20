import { localRead, localWrite } from './crypto.js';

const packKey = 'emoji-art:noto-v1';
const columns = 16;
const slots = columns * columns;
const sheetUrls = new Map();
let download;

const sheetUrl = index => new URL(`./emoji-art/noto-v1-${index}.webp`,import.meta.url).href;
const sheetKey = index => `${packKey}:${index}`;

export async function savedEmojiArt(count) {
    try {
        if (download) return await download;
        const saved = await localRead(packKey);
        return count===undefined ? Number.isInteger(saved) && saved>0 : saved===count;
    } catch { return false; }
}

export function downloadEmojiArt(count,onProgress) {
    download ??= (async () => {
        const total = Math.ceil(count/slots);
        let next = 0, finished = 0;
        onProgress(finished,total);
        const controller = new AbortController();
        try {
            await Promise.all(Array.from({ length:Math.min(3,total) },async () => {
                while (next<total && !controller.signal.aborted) {
                    const index = next++;
                    const key = sheetKey(index);
                    if (!(await localRead(key))) {
                        const response = await fetch(sheetUrl(index),{ cache:'no-store',signal:controller.signal });
                        if (!response.ok) throw new Error('emojiPackError');
                        const bytes = await response.arrayBuffer();
                        const header = new DataView(bytes);
                        if (bytes.byteLength<20 || header.getUint32(0)!==0x52494646 || header.getUint32(8)!==0x57454250 ||
                            header.getUint32(4,true)+8!==bytes.byteLength) throw new Error('emojiPackError');
                        await localWrite(key,bytes);
                    }
                    onProgress(++finished,total);
                }
            }));
        } finally { controller.abort(); }
        await localWrite(packKey,count);
        return true;
    })().finally(() => { download = undefined; });
    return download;
}

function verifiedSheet(index) {
    if (!sheetUrls.has(index)) {
        const work = (async () => {
            const bytes = await localRead(sheetKey(index));
            if (!bytes) throw new Error('emojiPackError');
            const url = URL.createObjectURL(new Blob([bytes],{ type:'image/webp' }));
            try {
                await new Promise((resolve,reject) => {
                    const preview = new Image();
                    preview.onload = resolve;
                    preview.onerror = reject;
                    preview.src = url;
                });
                return url;
            } catch (error) { URL.revokeObjectURL(url); throw error; }
        })().catch(error => { sheetUrls.delete(index); throw error; });
        sheetUrls.set(index,work);
    }
    return sheetUrls.get(index);
}

export async function showEmojiArt(node,index,active = () => true) {
    try {
        const url = await verifiedSheet(Math.floor(index/slots));
        if (!node.isConnected || !active()) return;
        const x = index%columns, y = Math.floor(index%slots/columns);
        node.style.backgroundImage = `url("${url}")`;
        node.style.backgroundSize = `${columns*100}% ${columns*100}%`;
        node.style.backgroundPosition = `${x*100/(columns-1)}% ${y*100/(columns-1)}%`;
        node.classList.add('emoji-art-ready');
    } catch { /* The system glyph stays visible if artwork is unavailable. */ }
}
