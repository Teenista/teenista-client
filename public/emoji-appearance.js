import { localRead, localWrite } from './crypto.js';
import { savedEmojiArt, showEmojiArt } from './emoji-art.js?v=55';
import { emojiData, emojiMatches } from './emoji-catalog.js?v=55';

const preferenceKey = 'emoji-appearance:global';
const fontKey = 'emoji-appearance:local-font';
const fontFamily = 'Teenista Local Emoji';
const glyphSelector = '.emoji-glyph[data-emoji-slot],.app-emoji';
const excluded = '.app-emoji,.emoji-glyph,script,style,noscript,svg,textarea,input,option,pre,code,[contenteditable]';
const managed = '#app,#dialog,#toast';
const queue = new Set();
let mode = 'native', catalog, observer, startup, fontFace, frame;

export const emojiAppearance = () => mode;

export function paintEmojiGlyph(node) {
    node.classList.remove('emoji-art-ready');
    node.style.removeProperty('background-image');
    node.style.removeProperty('background-size');
    node.style.removeProperty('background-position');
    const slot = Number(node.dataset.emojiSlot);
    if (mode==='noto' && Number.isInteger(slot) && slot>=0) showEmojiArt(node,slot,() => mode==='noto');
}

function decorateText(node) {
    const parent = node.parentElement;
    if (!node.data || !parent || parent.closest(excluded) || !parent.closest(managed)) return;
    let fragment, offset = 0;
    for (const {value,index,slot} of emojiMatches(node.data,catalog)) {
        fragment ??= document.createDocumentFragment();
        if (index>offset) fragment.append(node.data.slice(offset,index));
        const glyph = document.createElement('span');
        const original = document.createElement('span');
        glyph.className = 'app-emoji';
        glyph.dataset.emojiSlot = String(slot);
        original.textContent = value;
        glyph.append(original);
        fragment.append(glyph);
        paintEmojiGlyph(glyph);
        offset = index+value.length;
    }
    if (fragment) {
        if (offset<node.data.length) fragment.append(node.data.slice(offset));
        node.replaceWith(fragment);
    }
}

function decorate(root) {
    if (!root.isConnected) return;
    if (root.nodeType===Node.TEXT_NODE) return decorateText(root);
    if (!(root instanceof HTMLElement) || root.closest(excluded) || !root.closest(managed)) return;
    const walker = document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
    const text = [];
    while (walker.nextNode()) text.push(walker.currentNode);
    for (const node of text) decorateText(node);
}

function observeEmoji() {
    observer ??= new MutationObserver(records => {
        for (const record of records) {
            if (record.type==='characterData') queue.add(record.target);
            else for (const node of record.addedNodes) queue.add(node);
        }
        if (queue.size && frame===undefined) frame = requestAnimationFrame(() => {
            frame = undefined;
            for (const node of queue) decorate(node);
            queue.clear();
        });
    });
    for (const surface of document.querySelectorAll(managed)) {
        decorate(surface);
        observer.observe(surface,{ childList:true,subtree:true,characterData:true });
    }
}

async function setAppearance(next,face) {
    if (next!=='native') catalog ??= await emojiData();
    if (fontFace && face!==fontFace) document.fonts.delete(fontFace);
    fontFace = face;
    if (face) document.fonts.add(face);
    mode = next;
    document.documentElement.dataset.emojiAppearance = next;
    if (next==='native') {
        observer?.disconnect();
        queue.clear();
        if (frame!==undefined) cancelAnimationFrame(frame);
        frame = undefined;
        for (const node of document.querySelectorAll('.app-emoji')) node.replaceWith(node.textContent);
    }
    for (const node of document.querySelectorAll(glyphSelector)) paintEmojiGlyph(node);
    if (next!=='native') observeEmoji();
}

async function fontFromBytes(bytes) {
    if (!(bytes instanceof ArrayBuffer) || bytes.byteLength<12 || bytes.byteLength>80*1024*1024) throw new Error('emojiFontError');
    const signature = new DataView(bytes).getUint32(0);
    if (![0x00010000,0x4f54544f,0x774f4646,0x774f4632].includes(signature)) throw new Error('emojiFontError');
    return new FontFace(fontFamily,bytes).load();
}

export function initializeEmojiAppearance() {
    startup ??= (async () => {
        const preferred = await localRead(preferenceKey);
        if (preferred==='font') {
            try {
                const face = await fontFromBytes(await localRead(fontKey));
                return await setAppearance('font',face);
            } catch { /* Leave a usable default if the stored font can no longer load. */ }
        }
        if (preferred!=='native' && await savedEmojiArt()) await setAppearance('noto');
    })().catch(() => {});
    return startup;
}

export async function useEmojiFont(file) {
    await initializeEmojiAppearance();
    if (!file || file.size>80*1024*1024) throw new Error('emojiFontError');
    const bytes = await file.arrayBuffer();
    const face = await fontFromBytes(bytes);
    await emojiData();
    await localWrite(fontKey,bytes);
    await localWrite(preferenceKey,'font');
    await setAppearance('font',face);
}

export async function chooseEmojiAppearance(next) {
    await initializeEmojiAppearance();
    if (next==='noto') {
        const {entries} = await emojiData();
        if (!(await savedEmojiArt(entries.length))) throw new Error('emojiPackError');
    }
    await localWrite(preferenceKey,next);
    await setAppearance(next);
}
