const release = '61';
const cacheName = 'gap-shell-v'+release;
const shell = ['./','./app-v61.js','./crypto-v61.js','./gif-v61.js','./i18n-v61.js','./ui-v61.js','./style.css','./manifest.php',
    './conversation.css','./community.css','./avatar-editor-v61.js','./promenade.svg','./teenista-logo.ico','./teenista-logo-192.png',
    './teenista-logo-512.png','./teenista-logo-maskable.png','./teenista-logo-touch.png','./voice-v61.js','./playback-v61.js','./updates.css','./chat-updates.css',
    './city-characters-v61.js','./city-explorer-v61.js','./story-interactions-v61.js','./city-updates.css','./mobile-polish.css','./media-studio-v61.js',
    './character-market-v61.js','./character-market.css','./map-motion-v61.js','./referral-v61.js','./mobile-layout.css',
    './media-transfer-v61.js','./chat-media.css','./teenista-theme.css','./primary-nav-v61.js','./primary-nav.css',
    './neon-coast.css','./neon-coast-cover.webp','./music-v61.js','./music-storage-v61.js','./music.css','./fluid-glass.css','./sign-in.css',
    './teenista-logo-transparent.png','./auth-city-art.webp','./afterglow-v61.css','./afterglow-mark.png','./afterglow-icons.svg',
    './fonts/Inter-400.woff2','./fonts/Inter-700.woff2',
    './community-rooms.css','./interface.css','./room-panels-v61.js','./direct-night.webp','./Vazirmatn.woff2',
    './chat-header-v61.js','./chat-motion.css','./app-layout.css','./conversation-motion.css','./message-tools.css','./message-menu-v61.js','./chat-surfaces.css',
    './media-cache-v61.js','./refinements.css','./offline-store-v61.js','./offline-view-v61.js','./offline-sync-v61.js','./offline-channels.css',
    './sticker-packs-v61.js','./sticker-packs.css','./emoji-picker-v61.js','./emoji-art-v61.js','./emoji-appearance-v61.js','./emoji-catalog-v61.js','./vendor/fflate-0.8.2.js'];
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
    if (event.data?.type==='prepareMap') event.waitUntil(installedMap().catch(() => {}));
});

self.addEventListener('install', event => event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    try {
        await Promise.all([installedMap(),cache.addAll(shell.map(path => new Request(new URL(path,self.registration.scope),{ cache:'reload' })))]);
        // A deployment may still be copying files. Never activate a shell
        // whose HTML and immutable entry module belong to different releases.
        const entry = await cache.match(new URL('./',self.registration.scope));
        if (!entry || !(await entry.text()).includes('app-v'+release+'.js?v='+release)) {
            throw new Error('Incomplete Teenista release '+release);
        }
        const emojiData = new URL('./emoji-data.js?v=54',self.registration.scope);
        const savedEmoji = await caches.match(emojiData.href,{ cacheName:'gap-shell-v60' }) ??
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
        // A cached navigation and its entire module graph come from the same
        // completed installation. The browser independently checks sw.js.
        if (saved && path !== './manifest.php') return saved;
        try {
            const response = await fetch(event.request,{ cache:'no-store' });
            return response.status>=500 && saved ? saved : response;
        } catch { return saved ?? Response.error(); }
    })());
});

self.addEventListener('push',event => {
    let data = {};
    try { data = event.data?.json() ?? {}; } catch { /* Show a generic notification. */ }
    const request = data.kind==='request';
    const fa = data.language==='fa';
    const count = Number.isInteger(data.count) ? Math.min(99,Math.max(1,data.count)) : 1;
    const value = new Intl.NumberFormat(fa ? 'fa' : 'en').format(count);
    const body = request ? (fa ? 'درخواست دوستی جدید' : 'New friend request') :
        count>1 ? (fa ? value+' پیام جدید' : value+' new messages') : (fa ? 'پیام جدید' : 'New message');
    const room = typeof data.room==='string' && /^[a-f0-9]{32}$/.test(data.room) ? data.room : null;
    const hash = request ? '#gap-requests' : room ? '#gap-chat='+room : '#gap-chats';
    event.waitUntil(self.registration.showNotification('Teenista',{
        body,icon:'./teenista-logo-192.png',badge:'./teenista-logo-192.png',
        tag:request ? 'gap-request' : room ? 'gap-message-'+room : 'gap-message',
        renotify:!request,
        data:{ hash },
    }));
});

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
