import { t, lang, errorText } from './i18n.js?v=55';
import { button, el, searchInput } from './ui.js?v=50';
import { emojiKey, singleEmojiKey } from './emoji-catalog.js?v=55';

const stickerMimes = new Set(['image/webp','image/png','image/gif','image/jpeg','video/webm','application/x-tgsticker']);
const assetCache = 'teenista-sticker-assets-v1';
const prefersStill = matchMedia('(prefers-reduced-motion: reduce)');
let playerPromise;
let gunzipPromise;

function assetUrl(id) {
    const url = new URL('api.php',location.href);
    url.search = new URLSearchParams({ r:'stickerAsset',id });
    return url.href;
}

function validAsset(item) {
    return typeof item?.id==='string' && /^[a-f0-9]{64}$/.test(item.id) && stickerMimes.has(item.mime);
}

async function openAssetCache() {
    try { return await globalThis.caches?.open(assetCache); }
    catch { return null; }
}

function isStickerResponse(response,item) {
    const mime = response?.headers.get('Content-Type')?.split(';',1)[0].trim().toLowerCase();
    return response?.ok && response.headers.get('X-Teenista-Sticker')==='1' && mime===item.mime;
}

async function cachedSticker(cache,url,item) {
    const response = await cache?.match(url).catch(() => null);
    return isStickerResponse(response,item) ? response : null;
}

async function stickerResponse(item,cache,signal,offline = false) {
    if (!validAsset(item)) throw new Error('input');
    const url = assetUrl(item.id);
    const cached = await cachedSticker(cache,url,item);
    if (cached) return cached;
    if (offline) throw new Error('offlineMediaMissing');
    const response = await fetch(url,{ cache:'force-cache',signal });
    if (!isStickerResponse(response,item)) throw new Error('missing');
    return response;
}

function stickerLibrary(file,globalName) {
    return new Promise((resolve,reject) => {
        const fail = () => {
            script.remove();
            reject(new Error('stickerPlayback'));
        };
        const script = el('script',{ src:'vendor/'+file,
            onload:() => window[globalName] ? resolve(window[globalName]) : fail(),onerror:fail });
        document.head.append(script);
    });
}

function stickerPlayer() {
    playerPromise ??= stickerLibrary('lottie_light_canvas.min.js?v=51','lottie')
        .catch(error => { playerPromise = undefined; throw error; });
    return playerPromise;
}

async function readStickerAnimation(asset) {
    if (typeof DecompressionStream==='function' && typeof asset.stream==='function') {
        try { return await new Response(asset.stream().pipeThrough(new DecompressionStream('gzip'))).json(); }
        catch { /* Older WebKit versions can also fail while consuming the stream. */ }
    }
    const bytes = await asset.arrayBuffer();
    if (bytes.byteLength<18) throw new Error('stickerPlayback');
    const size = new DataView(bytes).getUint32(bytes.byteLength-4,true);
    if (!size || size>2_000_000) throw new Error('stickerPlayback');
    gunzipPromise ??= stickerLibrary('fflate-0.8.2.js','fflate')
        .catch(error => { gunzipPromise = undefined; throw error; });
    const {gunzipSync} = await gunzipPromise;
    const json = gunzipSync(new Uint8Array(bytes),{ out:new Uint8Array(size) });
    return JSON.parse(new TextDecoder().decode(json));
}

const stickerNodes = new WeakMap();
const visibleStickers = new IntersectionObserver(entries => {
    for (const {target,isIntersecting} of entries) stickerNodes.get(target)?.visible(isIntersecting);
});

new MutationObserver(records => {
    for (const record of records) for (const node of record.removedNodes) {
        if (!(node instanceof Element) || node.isConnected) continue;
        if (stickerNodes.has(node)) stickerNodes.get(node).dispose();
        for (const visual of node.querySelectorAll('.sticker-visual')) stickerNodes.get(visual)?.dispose();
    }
}).observe(document.body,{ childList:true,subtree:true });

export function stickerVisual(item,{ animate = true, blob, label, offline = false } = {}) {
    const text = label || (Array.isArray(item?.emojis) ? item.emojis.join(' ') : '') || t('chatSticker');
    const element = el('span',{ class:'sticker-visual',role:'img','aria-label':text });
    const controller = new AbortController();
    let active = false, started = false, player, media, objectUrl;
    const updatePlayback = () => {
        const playing = animate && active && !prefersStill.matches;
        if (player) playing ? player.play() : player.pause();
        if (media) playing ? media.play().catch(() => {}) : media.pause();
    };

    async function render() {
        const asset = blob || await (await stickerResponse(item,await openAssetCache(),controller.signal,offline)).blob();
        if (controller.signal.aborted) return;
        const mime = blob ? blob.type : item.mime;
        if (mime==='application/x-tgsticker') {
            const [lottie,data] = await Promise.all([stickerPlayer(),readStickerAnimation(asset)]);
            if (controller.signal.aborted) return;
            player = lottie.loadAnimation({ container:element,renderer:'canvas',loop:true,autoplay:false,
                rendererSettings:{ clearCanvas:true },animationData:data });
            player.addEventListener('DOMLoaded',() => {
                player.goToAndStop(0,true);
                updatePlayback();
            });
            return;
        }
        objectUrl = URL.createObjectURL(asset.type===mime ? asset : asset.slice(0,asset.size,mime));
        if (mime==='video/webm') {
            media = el('video',{ src:objectUrl,preload:'auto',loop:true,playsinline:true,'aria-hidden':'true' });
            media.muted = true;
            media.defaultMuted = true;
            element.replaceChildren(media);
            updatePlayback();
        } else element.replaceChildren(el('img',{ src:objectUrl,alt:'',decoding:'async',draggable:'false' }));
    }

    stickerNodes.set(element,{
        visible(value) {
            active = value;
            if (active && !started) {
                started = true;
                render().catch(() => {
                    if (!controller.signal.aborted) element.textContent = item?.emojis?.[0] || '◇';
                });
            } else updatePlayback();
        },
        dispose() {
            controller.abort();
            visibleStickers.unobserve(element);
            stickerNodes.delete(element);
            player?.destroy();
            if (media) { media.pause(); media.removeAttribute('src'); media.load(); }
            if (objectUrl) URL.revokeObjectURL(objectUrl);
        },
    });
    visibleStickers.observe(element);
    return element;
}

const formatter = value => new Intl.NumberFormat(lang()).format(value);
const statusText = text => el('p',{ class:'muted fine',role:'status' },text);
const countText = count => t('stickerCount').replace('{count}',formatter(count));

export function createStickerPanel({ api,present,handle,account }) {
    const downloads = new Map();
    const selections = new Map();
    const installing = new EventTarget();
    const getPack = async id => (await api('stickerPack',undefined,{ id })).pack;
    let suggestionLibrary;

    async function installedPacks({ include,signal } = {}) {
        const packs = [];
        let more = true;
        for (let page=0;more;page++) {
            const result = await api('stickerCatalog',undefined,{ scope:'installed',page,...(include ? {include} : {}) },{ signal });
            packs.push(...result.packs);
            more = result.more;
        }
        return packs;
    }

    function suggestionPacks(owner) {
        if (suggestionLibrary?.owner===owner && Date.now()<suggestionLibrary.until) return suggestionLibrary.packs;
        const entry = { owner,until:Date.now()+60_000 };
        entry.packs = installedPacks({ include:'items' }).catch(error => {
            if (suggestionLibrary===entry) suggestionLibrary = undefined;
            throw error;
        });
        suggestionLibrary = entry;
        return entry.packs;
    }

    function suggestions(input,{ send,active }) {
        const container = el('div',{ class:'sticker-suggestions',role:'group','aria-label':t('stickerSuggestions'),hidden:true });
        const owner = account();
        let version = 0, composing = false, sending = false;
        const isCurrent = () => container.isConnected && account()===owner && active();

        async function refresh() {
            const expected = ++version;
            const draft = input.value;
            container.hidden = true;
            container.replaceChildren();
            if (composing || sending || !isCurrent()) return;
            try {
                const key = await singleEmojiKey(draft);
                if (!key || expected!==version || !isCurrent()) return;
                const packs = await suggestionPacks(owner);
                if (expected!==version || !isCurrent() || input.value!==draft) return;
                const matches = new Map();
                for (const pack of packs) {
                    if (!pack.installed) continue;
                    for (const item of pack.items) {
                        if (item.emojis.some(emoji => emojiKey(emoji)===key) && !matches.has(item.id)) {
                            matches.set(item.id,{pack,item});
                        }
                        if (matches.size===20) break;
                    }
                    if (matches.size===20) break;
                }
                if (!matches.size) return;
                container.replaceChildren(...[...matches.values()].map(({pack,item}) =>
                    el('button',{ type:'button',class:'sticker-picker-tile','aria-label':t('sendSuggestedSticker')+' · '+pack.title,
                        onmousedown:event => { if (document.activeElement===input) event.preventDefault(); },
                        onclick:async () => {
                            if (sending || !isCurrent() || input.value!==draft) return;
                            sending = true;
                            refresh();
                            try {
                                await send(pack,item);
                                if (isCurrent() && input.value===draft) {
                                    input.value = '';
                                    input.dispatchEvent(new Event('input',{ bubbles:true }));
                                }
                            } catch (error) { handle(error); }
                            finally { sending = false; refresh(); }
                        },
                    },stickerVisual(item))));
                container.hidden = false;
            } catch { /* The compose field works while sticker metadata is unavailable. */ }
        }

        input.addEventListener('input',refresh);
        input.addEventListener('focus',refresh);
        input.addEventListener('compositionstart',() => { composing = true; refresh(); });
        input.addEventListener('compositionend',() => { composing = false; refresh(); });
        installing.addEventListener('installed',refresh);
        const cleanup = new MutationObserver(() => {
            if (!container.isConnected) {
                installing.removeEventListener('installed',refresh);
                cleanup.disconnect();
            }
        });
        cleanup.observe(document.body,{ childList:true,subtree:true });
        requestAnimationFrame(refresh);
        return container;
    }

    async function install(pack,onProgress) {
        const owner = account();
        const key = owner+':'+pack.id;
        if (downloads.has(key)) return downloads.get(key);
        const work = (async () => {
            const details = pack.items ? pack : await getPack(pack.id);
            const cache = await openAssetCache();
            const items = [...new Map(details.items.map(item => [item.id,item])).values()];
            let next = 0, finished = 0;
            const controller = new AbortController();
            try {
                await Promise.all(Array.from({ length:Math.min(4,items.length) },async () => {
                    while (next<items.length) {
                        if (controller.signal.aborted || owner!==account()) throw new Error('login');
                        const item = items[next++];
                        const url = assetUrl(item.id);
                        if (!(await cachedSticker(cache,url,item))) {
                            const response = await stickerResponse(item,null,controller.signal);
                            const data = await response.arrayBuffer();
                            if (cache) await cache.put(url,new Response(data,{ headers:response.headers })).catch(() => {});
                        }
                        onProgress(++finished,items.length);
                    }
                }));
                if (owner!==account()) throw new Error('login');
                await api('installStickerPack',{ id:details.id });
                if (suggestionLibrary?.owner===owner) suggestionLibrary = undefined;
                installing.dispatchEvent(new CustomEvent('installed',{ detail:details.id }));
            } finally { controller.abort(); }
        })();
        downloads.set(key,work);
        try { await work; } finally { downloads.delete(key); }
    }

    function installButton(pack) {
        const control = button(t(pack.installed ? 'stickerInstalled' : 'stickerDownload'),async () => {
            control.disabled = true;
            control.setAttribute('aria-busy','true');
            control.textContent = t('loading');
            try {
                await install(pack,(done,total) => {
                    if (control.isConnected) control.textContent = formatter(done)+' / '+formatter(total);
                });
                control.textContent = t('stickerInstalled');
            } catch (error) {
                control.disabled = false;
                control.textContent = t('stickerDownload');
                handle(error);
            } finally { control.removeAttribute('aria-busy'); }
        },{ class:'button sticker-add'+(pack.installed ? '' : ' primary'),disabled:pack.installed });
        return control;
    }

    function openPack(id,title,{ back,selected } = {}) {
        if (typeof id!=='string' || !/^[a-f0-9]{32}$/.test(id)) return handle(new Error('input'));
        const content = el('div',{ class:'sticker-detail stack' },statusText(t('loading')));
        const controls = back ? button(t('back'),back,{ icon:'chevronBack',class:'text-button' }) : null;
        present(title || t('stickerPack'),el('section',{ class:'stack' },controls,content),'sheet sticker-sheet');
        getPack(id).then(pack => {
            if (!content.isConnected || !content.closest('dialog')?.open) return;
            const preview = pack.items.slice(0,6);
            const shown = selected && !preview.some(item => item.id===selected.id) ? [selected,...preview.slice(0,5)] : preview;
            content.replaceChildren(el('div',{ class:'sticker-detail-heading' },
                stickerVisual(pack.cover,{ animate:false,label:pack.title }),el('div',{ class:'sticker-title' },
                    el('strong',{ dir:'auto' },pack.title),statusText(countText(pack.count))),installButton(pack)),
                el('div',{ class:'sticker-preview-grid' },...shown.map(item => stickerVisual(item,{ animate:false }))));
        }).catch(error => { if (content.isConnected) content.replaceChildren(statusText(errorText(error))); });
    }

    function openCatalog() {
        const query = searchInput(t('stickerSearch'));
        query.maxLength = 100;
        const list = el('div',{ class:'sticker-market stack' });
        present(t('stickerDownload'),el('section',{ class:'stack' },query,list),'sheet sticker-sheet');
        let revision = 0, timeout, controller;
        async function load(page,expected) {
            controller?.abort();
            controller = new AbortController();
            try {
                const {packs,more} = await api('stickerCatalog',undefined,{ q:query.value.trim(),page },{ signal:controller.signal });
                if (expected!==revision || !list.isConnected || !list.closest('dialog')?.open) return;
                if (!page) list.replaceChildren();
                for (const pack of packs) list.append(el('article',{ class:'sticker-market-card' },
                    el('button',{ type:'button',onclick:() => openPack(pack.id,pack.title,{ back:openCatalog }),
                        class:'sticker-market-open','aria-label':pack.title },
                    stickerVisual(pack.cover,{ animate:false,label:pack.title }),el('span',{ class:'sticker-title' },
                        el('strong',{ dir:'auto' },pack.title),el('small',{ class:'muted' },countText(pack.count)))),installButton(pack)));
                if (!page && !packs.length) list.append(statusText(t('none')));
                if (more) {
                    const next = button(t('stickerMore'),() => { next.remove(); load(page+1,expected); },{ class:'button' });
                    list.append(next);
                }
            } catch (error) {
                if (error.name!=='AbortError' && expected===revision && list.isConnected) list.append(statusText(errorText(error)));
            }
        }
        query.addEventListener('input',() => {
            const expected = ++revision;
            controller?.abort();
            clearTimeout(timeout);
            list.replaceChildren(statusText(t('loading')));
            timeout = setTimeout(() => load(0,expected),220);
        });
        list.append(statusText(t('loading')));
        load(0,revision);
    }

    function mountPicker(rail,grid,search,{ locals,readLocal,send,sendLocal }) {
        const owner = account();
        const available = new Map(locals.map(pack => ['local:'+pack.id,{ ...pack,local:true,title:pack.name }]));
        const catalog = button(t('stickerDownload'),openCatalog,{ class:'sticker-catalog-button',icon:'download',iconOnly:true });
        const alive = () => grid.isConnected && account()===owner;
        let selection = selections.get(owner), paintVersion = 0, recommendations, pendingRecommendations;

        function paintRecommendations() {
            const query = search.value.trim().toLocaleLowerCase();
            const visible = recommendations?.filter(pack => pack.title.toLocaleLowerCase().includes(query));
            if (!visible?.length) return grid.replaceChildren(statusText(t(query ? 'none' : 'stickerEmpty')));
            grid.replaceChildren(el('section',{ class:'sticker-starters' },
                el('h3',{},t('stickerStarterPacks')),el('div',{ class:'sticker-starter-grid' },...visible.map(pack =>
                    el('button',{ type:'button',class:'sticker-starter-card',onclick:() => openPack(pack.id,pack.title,{ back:openCatalog }) },
                        el('strong',{ dir:'auto' },pack.title),el('small',{ class:'muted' },countText(pack.count)))))));
        }

        async function loadRecommendations() {
            if (recommendations) return;
            pendingRecommendations ??= api('stickerCatalog',undefined,{ scope:'recommended' })
                .then(({packs}) => { recommendations = packs.slice(0,3); })
                .finally(() => { pendingRecommendations = undefined; });
            await pendingRecommendations;
        }

        async function select(key) {
            const pack = available.get(key);
            const version = ++paintVersion;
            selection = key;
            if (key) selections.set(owner,key);
            for (const control of rail.querySelectorAll('[data-pack]')) control.setAttribute('aria-pressed',String(control.dataset.pack===key));
            if (!pack) {
                if (!recommendations) grid.replaceChildren(statusText(t('loading')));
                try { await loadRecommendations(); }
                catch { if (alive() && version===paintVersion) grid.replaceChildren(statusText(t('stickerEmpty'))); return; }
                if (!alive() || version!==paintVersion) return;
                paintRail();
                return paintRecommendations();
            }
            try {
                if (!pack.local && !pack.items) {
                    grid.replaceChildren(statusText(t('loading')));
                    Object.assign(pack,await getPack(pack.id));
                }
                if (!alive() || version!==paintVersion) return;
                const query = search.value.trim().toLocaleLowerCase();
                const titleMatch = pack.title.toLocaleLowerCase().includes(query);
                const tiles = pack.local ? pack.files.map((file,index) => ({ file,index,mime:file.type,emojis:[] })) : pack.items;
                const visible = tiles.filter(item => titleMatch || item.file?.name.toLocaleLowerCase().includes(query) ||
                    item.emojis.some(emoji => emoji.includes(query)));
                const tilesNode = el('div',{ class:'sticker-picker-grid' },...visible.map(item => {
                    const label = item.emojis.join(' ') || t('chatSticker');
                    const control = el('button',{ type:'button',onclick:() => pack.local ? sendLocal(control,pack,item.index) : send(control,pack,item),
                        class:'sticker-picker-tile','aria-label':label,title:label },stickerVisual(item,{ blob:item.file }));
                    return control;
                }));
                grid.replaceChildren(visible.length ? tilesNode : statusText(t('none')));
            } catch (error) { if (alive() && version===paintVersion) grid.replaceChildren(statusText(errorText(error))); }
        }

        function paintRail() {
            if (!available.size && recommendations?.length) {
                rail.replaceChildren(catalog,...recommendations.map(pack =>
                    el('button',{ type:'button',class:'sticker-pack-tab sticker-starter-tab',title:pack.title,'aria-label':pack.title,
                        onclick:() => openPack(pack.id,pack.title,{ back:openCatalog }) },
                    stickerVisual(pack.cover,{ animate:false,label:pack.title }),el('span',{ class:'sticker-starter-plus','aria-hidden':'true' },'+'))));
                return;
            }
            rail.replaceChildren(catalog,...[...available.entries()].map(([key,pack]) => el('button',{ type:'button',onclick:() => select(key),
                class:'sticker-pack-tab','data-pack':key,title:pack.title,'aria-label':pack.title,'aria-pressed':String(key===selection),
            },stickerVisual(pack.local ? {mime:pack.files[0]?.type} : pack.cover,
                { animate:false,blob:pack.local ? pack.files[0] : undefined,label:pack.title }))));
        }

        const addInstalled = async ({detail:id}) => {
            if (!alive()) { installing.removeEventListener('installed',addInstalled); return; }
            const pack = await getPack(id).catch(() => null);
            if (!pack || !alive()) return;
            available.set(id,pack);
            paintRail();
            select(id);
        };
        const reloadLocal = async () => {
            const packs = await readLocal().catch(() => []);
            if (!alive()) return;
            for (const [key,pack] of available) if (pack.local) available.delete(key);
            for (const pack of packs) available.set('local:'+pack.id,{ ...pack,local:true,title:pack.name });
            paintRail();
            select(selection && available.has(selection) ? selection : available.keys().next().value);
        };
        installing.addEventListener('installed',addInstalled);
        document.addEventListener('teenista-local-stickers',reloadLocal);
        const requests = new AbortController();
        const cleanup = new MutationObserver(() => {
            if (grid.isConnected) return;
            requests.abort();
            installing.removeEventListener('installed',addInstalled);
            document.removeEventListener('teenista-local-stickers',reloadLocal);
            cleanup.disconnect();
        });
        cleanup.observe(document.body,{ childList:true,subtree:true });
        paintRail();
        search.addEventListener('input',() => select(selection));
        if (available.has(selection)) select(selection);
        else grid.replaceChildren(statusText(t('loading')));
        installedPacks({ signal:requests.signal }).then(packs => {
            if (!alive()) return;
            for (const pack of packs) if (!available.has(pack.id)) available.set(pack.id,pack);
            paintRail();
            select(available.has(selection) ? selection : available.keys().next().value);
        }).catch(error => {
            if (alive() && !available.has(selection)) {
                if (available.size) select(available.keys().next().value);
                else grid.replaceChildren(statusText(errorText(error)));
            }
        });
    }

    return { openPack,mountPicker,suggestions };
}
