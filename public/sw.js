importScripts('./push-crypto-v66.js');
const {localRead,verifyDevices,decrypt} = self.pushCrypto;
const release = '66';
const cacheName = 'gap-shell-v'+release;
const shell = ['./social64-v66.js','./','./app-v66.js','./crypto-v66.js','./gif-v66.js','./i18n-v66.js','./ui-v66.js','./style.css','./manifest.php',
    './conversation.css','./community.css','./avatar-editor-v66.js','./promenade.svg','./teenista-logo.ico','./teenista-logo-192.png',
    './teenista-logo-512.png','./teenista-logo-maskable.png','./teenista-logo-touch.png','./voice-v66.js','./playback-v66.js','./updates.css','./chat-updates.css',
    './city-characters-v66.js','./city-explorer-v66.js','./story-interactions-v66.js','./city-updates.css','./mobile-polish.css','./media-studio-v66.js',
    './character-market-v66.js','./character-market.css','./map-motion-v66.js','./referral-v66.js','./mobile-layout.css',
    './media-transfer-v66.js','./chat-media.css','./teenista-theme.css','./primary-nav-v66.js','./primary-nav.css',
    './neon-coast.css','./neon-coast-cover.webp','./music-v66.js','./music-storage-v66.js','./music.css','./fluid-glass.css','./sign-in.css',
    './teenista-logo-transparent.png','./auth-city-art.webp','./afterglow-v66.css','./afterglow-mark.png',
    './fonts/Inter-400.woff2','./fonts/Inter-700.woff2',
    './community-rooms.css','./interface.css','./room-panels-v66.js','./direct-night.webp','./Vazirmatn.woff2',
    './chat-header-v66.js','./chat-motion.css','./app-layout.css','./conversation-motion.css','./message-tools.css','./message-menu-v66.js','./chat-surfaces.css',
    './media-cache-v66.js','./refinements.css','./offline-store-v66.js','./offline-view-v66.js','./offline-sync-v66.js','./offline-channels.css',
    './sticker-packs-v66.js','./sticker-packs.css','./emoji-picker-v66.js','./emoji-art-v66.js','./emoji-appearance-v66.js','./emoji-catalog-v66.js','./vendor/fflate-0.8.2.js'];
// The SVG is immutable and independent of the app shell. Shell upgrades
// never delete this cache, so it remains available without the network.
const mapPath = './Teenista-Afterglow.svg';
const mapCacheName = 'teenista-dev-map-76329678';
const mapDigest = '76329678c8f6eece47d4a4fe8e36db08f3e5612606d2ca9b7b0a837d96b4c833';
let mapDownload;
async function installedMap() {
    const url = new URL(mapPath,self.registration.scope);
    const cache = await caches.open(mapCacheName);
    const saved = await cache.match(url);
    if (saved) return saved;
    if (!mapDownload) {
        mapDownload = (async () => {
            const response = await fetch(url,{ cache:'no-store' });
            if (!response.ok || !response.headers.get('Content-Type')?.toLowerCase().includes('image/svg+xml')) {
                throw new Error('Teenista SVG map is unavailable');
            }
            const bytes = await response.clone().arrayBuffer();
            const digest = new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
            if (Array.from(digest,byte=>byte.toString(16).padStart(2,'0')).join('') !== mapDigest) {
                throw new Error('Teenista SVG map failed its integrity check');
            }
            await cache.put(url,response);
        })().finally(() => { mapDownload = undefined; });
    }
    await mapDownload;
    const stored = await cache.match(url);
    if (!stored) throw new Error('Teenista SVG map was not stored');
    return stored;
}

self.addEventListener('message',event => {
    if (event.data?.type==='release') event.source?.postMessage({type:'release',release});
    if (event.data?.type==='prepareMap') event.waitUntil(installedMap().catch(() => {}));
});

self.addEventListener('install', event => event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    try {
        await cache.addAll(shell.map(path => new Request(new URL(path,self.registration.scope),{ cache:'no-store' })));
        // A transient map failure must not disable messaging or push enrollment.
        await installedMap().catch(()=>{});
        // A deployment may still be copying files. Never activate a shell
        // whose HTML and immutable entry module belong to different releases.
        const entry = await cache.match(new URL('./',self.registration.scope));
        if (!entry || !(await entry.text()).includes('app-v'+release+'.js?v='+release)) {
            throw new Error('Incomplete Teenista release '+release);
        }
        const emojiData = new URL('./emoji-data.js?v=54',self.registration.scope);
        const savedEmoji = await caches.match(emojiData.href,{ cacheName:'gap-shell-v65' }) ??
            await caches.match(emojiData.href,{ cacheName:'gap-shell-v64' }) ??
            await caches.match(emojiData.href,{ cacheName:'gap-shell-v63' }) ??
            await caches.match(emojiData.href,{ cacheName:'gap-shell-v62' }) ??
            await caches.match(emojiData.href,{ cacheName:'gap-shell-v61' }) ??
            await caches.match(emojiData.href,{ cacheName:'gap-shell-v60' }) ??
            await caches.match(emojiData.href,{ cacheName:'gap-shell-v59' }) ??
            await caches.match(emojiData.href,{ cacheName:'gap-shell-v58' }) ??
            await caches.match(emojiData.href,{ cacheName:'gap-shell-v57' }) ??
            await caches.match(emojiData.href,{ cacheName:'gap-shell-v56' }) ??
            await caches.match(emojiData.href,{ cacheName:'gap-shell-v55' }) ??
            await caches.match(emojiData.href,{ cacheName:'gap-shell-v54' });
        if (savedEmoji) await cache.put(emojiData.href,savedEmoji).catch(() => {});
        await self.skipWaiting();
    } catch (error) {
        await caches.delete(cacheName);
        throw error;
    }
})()));
self.addEventListener('activate', event => event.waitUntil((async () => {
    for (const key of await caches.keys()) {
        if (key.startsWith('gap-shell-') && key !== cacheName) await caches.delete(key);
    }
    await self.clients.claim();
    for (const client of await self.clients.matchAll({type:'window'})) client.postMessage({type:'release',release});
})()));
self.addEventListener('fetch', event => {
    const url = new URL(event.request.url);
    const base = new URL(self.registration.scope);
    if (event.request.method !== 'GET' || url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) return;
    const path = './' + url.pathname.slice(base.pathname.length);
    if (path===mapPath) {
        event.respondWith(installedMap().catch(() => Response.error()));
        return;
    }
    if (path === './vendor/lottie_light_canvas.min.js' || path === './emoji-data.js') {
        event.respondWith((async () => {
            const cache = await caches.open(cacheName);
            const saved = await cache.match(event.request);
            if (saved) return saved;
            const response = await fetch(event.request);
            if (response.ok) await cache.put(event.request,response.clone()).catch(() => {});
            return response;
        })());
        return;
    }
    // Never serve APIs or files belonging to a different release.
    const navigation = event.request.mode==='navigate' && (path==='./' || path==='./index.html');
    if (!navigation && !shell.includes(path)) return;
    if (path === './manifest.php' && url.search) return;
    event.respondWith((async () => {
        const cache = await caches.open(cacheName);
        const saved = await cache.match(new URL(navigation ? './' : path,self.registration.scope));
        if (navigation) {
            // Check the online entry even on a warm home-screen launch. Keep the
            // last complete shell for offline, partial or failed deployments.
            try {
                const response=await fetch(event.request,{cache:'no-store',signal:AbortSignal.timeout(3500)});
                if (response.ok && /app-v(\d+)\.js\?v=\1/.test(await response.clone().text())) return response;
            } catch {}
            return saved ?? Response.error();
        }
        if (saved && path !== './manifest.php') return saved;
        try {
            const response = await fetch(event.request,{ cache:'no-store' });
            return response.status>=500 && saved ? saved : response;
        } catch { return saved ?? Response.error(); }
    })());
});

self.addEventListener('push',event => {
    let data = {};
    try { data = event.data?.json() ?? {}; } catch {}
    event.waitUntil(displayPush(data));
});

async function displayPush(data) {
    const fa = data.language==='fa';
    if (data.kind==='test') return self.registration.showNotification('Teenista',{
        body:fa?'اعلان آزمایشی':'Test notification',icon:'./teenista-logo-192.png',tag:'gap-test',data:{hash:'#gap-chats'}
    });
    const request = data.kind==='request';
    const room = /^[a-f0-9]{32}$/.test(data.room ?? '') ? data.room : null;
    const hash = request ? '#gap-requests' : room ? '#gap-chat='+room : '#gap-chats';
    let title = 'Teenista', icon = './teenista-logo-192.png';
    let body = request ? (fa ? 'درخواست دوستی جدید' : 'New friend request') : (fa ? 'پیام جدید' : 'New message');
    if (!request && room && data.seq) {
        // Bound the entire preview, including device storage, before showing fallback.
        const preview=async()=>{
        try {
            const response = await fetch('./api.php?'+new URLSearchParams({r:'pushPreview',room,seq:data.seq}),
                {cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(4000)});
            if (response.ok) {
                const {item,recipient,device} = await response.json();
                if (item) {
                    title = item.name || item.username || title;
                    if (item.avatar) icon = './api.php?'+new URLSearchParams({r:'avatarImage',id:item.sender,rev:item.avatar});
                    const own = await localRead('identity:'+recipient);
                    if (own && item.wrapped && item.ciphertext) {
                        await verifyDevices(recipient,[{id:item.device,user:item.sender,publicKey:item.publicKey}]);
                        const {header} = await decrypt(room,item,{...own,id:device},item.ciphertext);
                        const preview = header.type==='text' ? header.text : header.caption || header.name;
                        body = typeof preview==='string' && preview.trim() ? [...preview.trim().replace(/\s+/g,' ')].slice(0,180).join('') :
                            (fa ? 'پیوست جدید' : 'New attachment');
                    }
                }
            }
        } catch { /* Offline or locked device. Never ask the sender for plaintext. */ }
        };
        await Promise.race([preview(),new Promise(resolve=>setTimeout(resolve,2200))]);
    }
    return self.registration.showNotification(title,{body,icon,badge:'./teenista-logo-192.png',
        tag:request ? 'gap-request' : room ? 'gap-message-'+room : 'gap-message',renotify:!request,data:{hash}});
}

self.addEventListener('notificationclick',event => {
    event.notification.close();
    const hash = event.notification.data?.hash ?? '';
    const scope = new URL(self.registration.scope);
    event.waitUntil((async () => {
        for (const window of await self.clients.matchAll({ type:'window',includeUncontrolled:true })) {
            const url = new URL(window.url);
            if (url.origin===scope.origin && [scope.pathname,scope.pathname+'index.html'].includes(url.pathname)) {
                window.postMessage({ type:'pushTarget',hash });
                await window.focus();
                return;
            }
        }
        scope.hash = hash;
        await self.clients.openWindow(scope.href);
    })());
});
