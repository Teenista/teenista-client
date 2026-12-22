import {createSocial,rank} from './social64.js';
import { t, lang, setLanguage, errorText } from './i18n.js?v=59';
import { optionRow,optionGroup,channelTitle, messageText, el, icon, avatar, button, field, filePicker, searchInput, svg, buildMap, paintResidents, cityMapAsset } from './ui.js?v=59';
import { identity, fingerprint, verifyDevices, uniqueId, encrypt, decrypt, localRead, localWrite, resetIdentity, base64, bytes } from './crypto.js?v=58';
import { makeGif } from './gif.js';
import { makeAvatarEditor } from './avatar-editor.js?v=33';
import { captureVoice, voicePlayer } from './voice.js?v=33';
import { createPlaybackPanel } from './playback.js?v=33';
import { createCityExplorer,socialIntents,intentLabel,places } from './city-explorer.js?v=33';
import { createInlinePoll,createStickerInput,createInteractionPanel } from './story-interactions.js?v=33';
import { encodeJpeg,photoStage,photoTypes,prepareVideo,videoPoster,videoFilePoster } from './media-studio.js?v=40';
import { inlineAttachmentLimit,largeMediaLimit,uploadMedia,loadMedia } from './media-transfer.js?v=48';
import { cacheEntries,clearMediaCache } from './media-cache.js?v=48';
import { enableOffline,revokeOffline,resetOfflineHistory,rememberOfflineRooms,rememberOfflineMessage,
    forgetOfflineMessages,readOfflineHome,readOfflineValue,rememberOfflineChannels,rememberOfflineFeed } from './offline-store.js?v=50';
import { renderOfflineThread } from './offline-view.js?v=55';
import { createOfflineSync,portraitReference } from './offline-sync.js?v=50';
import { bindMapPan,mapPoint,mapView,mapUnit,resetMap,zoomMap as mapZoom } from './map-motion.js';
import { makeMarketAdmin,mountMarket,profileOutfit,backgroundUrl } from './character-market.js?v=59';
import { consumeReferral,makeReferralCard,parseReferral,pendingReferral,referralField,storeReferral } from './referral.js?v=33';
import { createPrimaryNav } from './primary-nav.js?v=59';
import { createMusic,musicAccept,musicFile,musicType,readDuration,trackTitle } from './music.js?v=59';
import { createRoomPanels } from './room-panels.js?v=50';
import { bindChatHeader } from './chat-header.js?v=37';
import { wireContextSurface } from './message-menu.js?v=43';
import { createStickerPanel,stickerVisual } from './sticker-packs.js?v=55';
import { mountEmojiPicker } from './emoji-picker.js?v=55';
import { initializeEmojiAppearance } from './emoji-appearance.js?v=55';

const app = document.querySelector('#app');
const dialog = document.querySelector('#dialog');
const toast = document.querySelector('#toast');
const stickerPanel = createStickerPanel({ api,present:showDialog,handle,account:() => status.boot?.user?.id });
const music = createMusic({ dialog,present:showDialog,account:() => status.boot?.user?.id,notify:showToast,forward:forwardTrack });
const social64=createSocial({api,show:showDialog,close:closeDialog,ask,notify:showToast,handle,
    current:()=>status.boot?.user,openProfile,openHandle,badge,titleOf,forwardMessage});
const roomPanels = createRoomPanels({ api,openHandle,badge,forwardPost,present:showDialog,form,row:settingRow,notify:showToast,handle,close:closeDialog,ask,
    account:() => status.boot?.user?.id,rooms:() => status.rooms,openRoom,refreshRooms:syncRooms,
    mountChannel,channelRemoved:async id=>{
        if (channelSurface?.id===id) openRoom(null);
        await channelsPending?.catch(()=>{});
        await syncChannels();
    },offline:() => offlineMode,offlineFeed,rememberFeed:rememberChannelFeed,reconnect:init,
    playTrack:(track,back) => music.showPlayer(track,{ tracks:()=>[track],back,single:true }),cropPhoto:cropRoomPhoto });
dialog.addEventListener('close', () => {
    if (dialog.open) return;
    if (dialog.contains(toast)) document.body.append(toast);
    dialog.replaceChildren();
});
const status = { boot: null, tab: 'chats', room: null, rooms: [], channels: [], key: null, challenge: null, phone: '',
    move: false, initialized: '', browserPreview: false, filter: '', roomFilter: 'allChats', lastOtp:null, signInBusy:false,
    secondStep:false,startedSignIn:false,onboardingStep:null,requests:null,stories:[],contactsPane:'people' };
const launchMode = matchMedia('(display-mode: standalone)');
const requestedTweet = new URL(location.href).searchParams.get('tweet');
let sharedTweet = /^[1-9][0-9]{0,18}$/.test(requestedTweet ?? '') ? requestedTweet : null;
if (sharedTweet) {
    const manifest = document.querySelector('link[rel=manifest]');
    const startup = new URL(manifest.href);
    startup.searchParams.set('tweet',sharedTweet);
    manifest.href = startup.href;
}
const pendingRoom = new URL(location.href);
const launchKeys = ['join','channel','invite','profile'].filter(key => {
    const value = pendingRoom.searchParams.get(key) ?? '';
    return /^[a-f0-9]{32}$/.test(value) || key==='channel' && /^@[a-z0-9_]{3,24}$/i.test(value);
});
if (launchKeys.length) {
    const manifest = document.querySelector('link[rel=manifest]');
    const startup = new URL(manifest.href);
    for (const key of launchKeys) startup.searchParams.set(key,pendingRoom.searchParams.get(key));
    const channelPost = pendingRoom.searchParams.get('post');
    if (launchKeys.includes('channel') && /^[1-9][0-9]{0,15}$/.test(channelPost ?? '')) {
        startup.searchParams.set('post',channelPost);
    }
    manifest.href = startup.href;
}
let handledRoomLink = false;
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const time = () => Math.floor(Date.now() / 1000);
const appVersion = 66;
let sessionEpoch = 0, sessionCheck, identityRetryAt = 0;
let offlineMode = false, offlineRun = 0, offlineRoomList, offlineChannelList, offlineSnapshot, channelSurface;
const offlineSync = createOfflineSync(api,(owner,device) =>
    !offlineMode && status.boot?.user?.id===owner && status.key?.id===device);
const offlineSessionEvents = 'BroadcastChannel' in window ? new BroadcastChannel('teenista-session') : null;
const adminEntry = new URLSearchParams(location.search).get('admin') === '1';
let openAdminFromLink = adminEntry;
let primaryNav;
let installPrompt, toastTimer, events, eventRetry, chatRefresh, pendingChat, chatGeneration = 0;
let refreshMapResidents;
let heartbeatTab = uniqueId();
let visitRoom = null, visitRevision = 0;
let messageCache = new Map(), olderBefore = null, recording, lastInteraction = Date.now();
let messageClock;
let serverChatGeneration;
let smsRetry;
let chatRequests;
const maxChatWindow = 120;
// Only geometry and IDs live across visits. Recheck message access and edits on every open.
const readingPositions = new Map();
let restorePosition;
let historyGap = false, historyRevision = 0, historyPagePending = false;
let bodyQueue = { active:0,waiting:[] };
let refreshTyping;
let selectedMessages;
let closeRoomSwipe;
let roomsNeedPaint = false;
let storyTrayRevision = 0;
const storySeen = new Set();
const storyResume = new Map();
let repairingPush;
const replyDrafts = new Map();
// Keep drafts in memory for this signed-in session only.
const textDrafts = new Map();
const textOutbox = new Map();
const textSends = new Map();
const reduceChatMotion = matchMedia('(prefers-reduced-motion:reduce)');
let roomsScroll = 0;
const viewScroll = new Map();
let tweetFilter = 'all';
let tweetDraft;
let mapMemory;
let mapPersistenceRequest;
const adminView = { section:'reports',search:'',page:0,showResolved:false,cursor:'',groupPage:0,groupQuery:'' };
let allowScroll = true;
let refreshPlayback;
const navigationId = uniqueId();
let navigationPending = false, navigationScheduled = false;
function navigationDepth() { return Number(Boolean(status.room || channelSurface))+Number(dialog.open); }
function scheduleNavigation() {
    if (navigationScheduled) return;
    navigationScheduled = true;
    queueMicrotask(() => {
        navigationScheduled = false;
        if (navigationPending || history.state?.teenistaNavigation!==navigationId) return;
        const desired = navigationDepth(), current = history.state.teenistaDepth ?? 0;
        if (current>desired) { navigationPending=true;history.go(desired-current); }
        else if (current<desired) {
            for (let depth=current+1;depth<=desired;depth++) history.pushState({ ...history.state,teenistaDepth:depth },'',location.href);
        }
    });
}
try {
    history.replaceState({ ...history.state,teenistaNavigation:navigationId,teenistaDepth:0 },'',location.href);
    new MutationObserver(scheduleNavigation).observe(dialog,{ attributes:true,attributeFilter:['open'] });
    window.addEventListener('popstate',event => {
        if (event.state?.teenistaNavigation!==navigationId) return;
        if (navigationPending) { navigationPending=false;scheduleNavigation();return; }
        const depth = event.state.teenistaDepth ?? 0;
        if (dialog.open && navigationDepth()>depth) closeDialog();
        if (depth===0 && !dialog.open && dismissChatTray()) return scheduleNavigation();
        if (depth===0 && (status.room || channelSurface)) openRoom(null);
        scheduleNavigation();
    });
} catch { /* Native dialog close and on-screen navigation remain available. */ }

function installed() {
    return launchMode.matches || navigator.standalone === true ||
        (matchMedia('(display-mode: window-controls-overlay)').matches);
}

function retainInstalledMap() {
    // The map is public, static, and installed by the service worker before
    // it activates. Ask the browser to retain the origin's stored data.
    if (!mapPersistenceRequest && navigator.storage?.persist) {
        mapPersistenceRequest = (async () => {
            if (!await navigator.storage.persisted?.()) await navigator.storage.persist();
        })().catch(() => {});
    }
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.ready.then(registration =>
            registration.active?.postMessage({ type:'prepareMap' })).catch(() => {});
    }
}

function showToast(message) {
    // A native modal is above the document's stacking context.
    const host = dialog.open ? dialog : document.body;
    if (toast.parentNode !== host) host.append(toast);
    toast.textContent = message;
    toast.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('visible'), 4200);
}

function handle(error) {
    showToast(errorText(error));
}

async function requestApi(route, input, query = {}, extra = {}) {
    if (offlineMode && route!=='boot') throw new Error('offlineReadOnly');
    const url = new URL('api.php', location.href);
    url.search = new URLSearchParams({ r: route, ...query });
    const options = { cache: 'no-store', credentials: 'same-origin', ...extra };
    if (input !== undefined) {
        options.method = 'POST';
        options.headers = { 'Content-Type': 'application/json', 'X-Gap-Request': '1' };
        options.body = JSON.stringify(input);
    }
    const response = await fetch(url, options).catch(error => {
        if (error.name === 'AbortError') throw error;
        throw Object.assign(new Error('network'),{ route });
    });
    if (response.ok && route === 'mediaChunk') return response.arrayBuffer();
    const result = await response.json().catch(() => {
        if (response.ok) throw Object.assign(new Error('server'),{ route,status:response.status });
        return {};
    });
    if (!response.ok) {
        const error = new Error(result.error ?? (response.status===429 ? 'rate' : response.status===413 ? 'large' : 'server'));
        error.route = route;
        error.status = response.status;
        if (/^[a-f0-9]{12}$/.test(result.reference ?? '')) error.reference = result.reference;
        if (['otp','verify','otpDelivery'].includes(route)) error.retryAfter = Number(result.retryAfter ?? response.headers.get('Retry-After')) || 0;
        throw error;
    }
    return result;
}

const pause = ms => new Promise(resolve => setTimeout(resolve,ms));

async function readBoot() {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(),8000);
    try { return await requestApi('boot',undefined,{}, { signal:controller.signal }); }
    finally { clearTimeout(timeout); }
}

// Confirm an authentication failure against a fresh server response before
// removing the account or its offline history. Share the check across requests.
function confirmSession(owner,epoch) {
    if (sessionCheck?.epoch===epoch && sessionCheck.owner===owner) return sessionCheck.promise;
    const promise = (async () => {
        let boot;
        for (let attempt=0;attempt<2;attempt++) {
            try { boot = await readBoot(); }
            catch (error) {
                if (error.message !== 'suspended') throw error;
                // Suspension is authoritative; the server has removed the session.
                boot = { ...status.boot,user:null,secondStep:false };
                break;
            }
            if (boot.user || boot.secondStep) break;
            if (attempt===0) await pause(450);
        }
        if (sessionEpoch===epoch && status.boot?.user?.id===owner && boot.user?.id!==owner) {
            clearSession();
            applyBoot(boot);
            render();
        }
        return boot;
    })();
    sessionCheck = { owner,epoch,promise };
    promise.finally(() => {
        if (sessionCheck?.promise===promise) sessionCheck = undefined;
    }).catch(() => {});
    return promise;
}

async function api(route, input, query = {}, extra = {}) {
    const owner = status.boot?.user?.id;
    const epoch = sessionEpoch;
    const sameSession = () => owner && sessionEpoch===epoch && status.boot?.user?.id===owner;
    try {
        const result = await requestApi(route,input,query,extra);
        if (route==='boot' && sameSession() && !result.user && !offlineMode) return await confirmSession(owner,epoch);
        return result;
    } catch (error) {
        if (!sameSession() || !['login','suspended'].includes(error.message) || route==='logout') throw error;
        if (document.hidden && extra.keepalive) throw error;
        const boot = await confirmSession(owner,epoch);
        if (!sameSession() || boot.user?.id!==owner) throw error;
        // A rejected login is checked before the server dispatches the action.
        // Only that rejection is safe to replay; never retry a failed write on 500.
        if (error.message==='login') {
            if (route==='boot') return boot;
            return requestApi(route,input,query,extra);
        }
        throw error;
    }
}

function applyBoot(boot) {
    if (status.boot?.user?.id!==boot.user?.id) sessionEpoch++;
    status.boot = boot;
    status.secondStep = Boolean(boot.secondStep);
    document.title = boot.settings.name;
}

async function completeSignIn(route,input) {
    try {
        return await api(route,input);
    } catch (error) {
        // A successful verification can outlive a lost or malformed HTTP response.
        if (!['network','server'].includes(error.message) && error.name !== 'AbortError' &&
            !(Number(error.status) >= 500)) throw error;
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(),8000);
        try {
            const boot = await api('boot',undefined,{}, { signal:controller.signal });
            if (boot.user || (route === 'verify' && boot.secondStep)) return boot;
        } catch { /* Leave the sign-in form and original error available for retry. */ }
        finally { clearTimeout(timeout); }
        throw error;
    }
}

function clearSession() {
    sessionEpoch++;
    sessionCheck = undefined;
    identityRetryAt = 0;
    offlineRun++;
    offlineMode = false;
    offlineRoomList = offlineChannelList = offlineSnapshot = channelSurface = undefined;
    offlineSync.cancel();
    roomPanels.cancelChannel();
    revokeOffline().catch(() => {});
    roomPanels.clearDrafts();
    serverChatGeneration = undefined;
    smsRetry = undefined;
    events?.close();
    chatRequests?.abort();
    music.clear();
    primaryNav?.destroy();
    primaryNav = null;
    closeDialog();
    clearTimeout(eventRetry);
    recording?.cancel();
    status.key = null;
    status.initialized = '';
    status.room = null;
    status.rooms = [];
    status.channels = [];
    status.tab = 'chats';
    status.challenge = status.lastOtp = null;
    status.phone = '';
    status.secondStep = false;
    status.startedSignIn = false;
    status.onboardingStep = null;
    status.requests = null;
    status.stories = [];
    storySeen.clear();
    storyResume.clear();
    refreshMapResidents = undefined;
    heartbeatTab = uniqueId();
    visitRoom = null;
    visitRevision = 0;
    status.contactsPane = 'people';
    status.phone = '';
    status.move = false;
    status.roomFilter = 'allChats';
    messageCache.clear();
    readingPositions.clear();
    restorePosition = undefined;
    messageClock = undefined;
    replyDrafts.clear();
    textDrafts.clear();
    textOutbox.clear();
    textSends.clear();
    selectedMessages = undefined;
    status.filter = '';
    roomsScroll = 0;
    viewScroll.clear();
    tweetFilter = 'all';
    tweetDraft = undefined;
    mapMemory = undefined;
}

function closeDialog(value = '') {
    if (dialog.open) dialog.close(value);
}

// Dismiss action-only sheets from the backdrop. Never discard an editor or form this way.
let backdropPress=false;
dialog.addEventListener('pointerdown',event=>{backdropPress=event.target===dialog;});
dialog.addEventListener('click',event => {
    const startedOnBackdrop=backdropPress;
    backdropPress=false;
    if (!startedOnBackdrop || event.target!==dialog || !dialog.classList.contains('option-sheet')) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX<rect.left || event.clientX>rect.right || event.clientY<rect.top || event.clientY>rect.bottom) closeDialog();
});
dialog.addEventListener('keydown',event => {
    if (!dialog.classList.contains('option-sheet') || !['ArrowUp','ArrowDown','Home','End'].includes(event.key)) return;
    const items = [...dialog.querySelectorAll('button:not(:disabled)')].filter(item=>item.getClientRects().length);
    if (!items.length) return;
    event.preventDefault();
    const step = event.key==='ArrowDown' ? 1 : -1;
    const index = event.key==='Home' ? 0 : event.key==='End' ? items.length-1 :
        (items.indexOf(document.activeElement)+step+items.length)%items.length;
    items[index].focus();
});

function showDialog(title, content, layout = '') {
    closeDialog();
    if (dialog.contains(toast)) document.body.append(toast);
    toast.classList.remove('visible');
    dialog.className = layout;
    dialog.setAttribute('aria-label', title);
    dialog.replaceChildren(el('div', { class: 'dialog-top' }, el('h2', {}, title),
        button(t('close'), () => closeDialog(), { icon: 'close', iconOnly: true, class: 'icon-button dialog-close' })),
    content);
    backdropPress=false;
    dialog.showModal();
    dialog.scrollTop = 0;
    if (dialog.classList.contains('media-screen')) updateMediaViewport();
}

function ask(title, copy, approve, details) {
    return new Promise(resolve => {
        showDialog(title, el('div', { class: 'stack' }, el('p', { class: 'muted' }, copy), details,
            el('div', { class: 'actions' }, button(t('cancel'), () => closeDialog('no')),
                button(approve, () => closeDialog('yes'), { class: 'button primary' }))));
        dialog.returnValue = '';
        const container = dialog.firstElementChild;
        const watch = () => {
            if (dialog.open && dialog.firstElementChild === container) return;
            dialog.removeEventListener('close', watch);
            resolve(dialog.returnValue === 'yes');
        };
        dialog.addEventListener('close', watch);
    });
}

function form(fields, label, work) {
    const errorLine = el('p', { class: 'form-error', role: 'alert' });
    const submit = el('button', { type: 'submit', class: 'button primary' }, label, icon('arrow', 17));
    return el('form', { class: 'stack', onsubmit: async event => {
        event.preventDefault();
        if (submit.disabled) return;
        submit.disabled = true;
        errorLine.textContent = '';
        try {
            await work(Object.fromEntries(new FormData(event.currentTarget)), event.currentTarget);
        } catch (error) {
            errorLine.textContent = errorText(error);
        } finally {
            submit.disabled = false;
        }
    } }, ...fields, errorLine, submit);
}

function installHelp() {
    const steps = [
        ['more','authInstallMenu',ios ? 'authInstallMenuIos' : 'authInstallMenuCopy'],
        ['download','authInstallApp',ios ? 'authInstallAppIos' : 'authInstallAppCopy'],
        ['home','authInstallOpen','authInstallOpenCopy'],
    ];
    showDialog(t('installHelp'),el('div',{ class:'auth-help-content' },
        el('p',{ class:'auth-help-intro' },t('authInstallHelpCopy')),
        el('ol',{ class:'auth-help-steps' },steps.map(([symbol,title,copy]) =>
            el('li',{},el('span',{ class:'fg-icon' + (symbol === 'download' ? ' fg-icon-accent' : '') },icon(symbol,22)),
                el('div',{},el('strong',{},t(title)),el('p',{},t(copy)))))),
        el('button',{ type:'button',class:'button primary fg-button auth-cta',onclick:() => closeDialog() },
            t('authGotIt'),icon('tick',22))), 'fluid-glass auth-install-help');
    dialog.querySelector('.dialog-top').prepend(el('span',{ class:'fg-icon fg-icon-accent auth-help-badge' },icon('download',25)));
}

function entry(content, { back, backLabel = t('back'), welcome = false } = {}) {
    app.replaceChildren(el('main',{ class:'sign-in-page auth-screen fluid-glass auth-entry' + (welcome ? ' sign-in-welcome auth-install' : '') },
        back ? el('header',{ class:'sign-in-header' },
            button(backLabel,back,{ icon:'back',iconOnly:true,class:'icon-button sign-in-back' })) : null,
        content));
    updateAuthViewport();
}

function welcomeScreen(actions) {
    const name = status.boot?.settings.name ?? 'Teenista';
    entry(el('div',{ class:'sign-in-column' },
        el('section',{ class:'sign-in-intro' },
            signInMark('auth-install-logo'),
            el('h1',{ dir:'auto' },name),
            el('p',{ class:'welcome-tagline' },t('installTitle')),
            el('p',{ class:'muted' },t('installCopy'))),
        el('div',{ class:'sign-in-actions' },
            pendingReferral() ? el('p',{ class:'referral-linked' },icon('people',18),t('referralInstall')) : null,
            ...actions)),{ welcome:true });
}

function installView() {
    welcomeScreen([
        button(t('install'), async () => {
            if (!installPrompt) return installHelp();
            await installPrompt.prompt();
            const choice = await installPrompt.userChoice;
            installPrompt = null;
            if (choice.outcome === 'accepted') {
                retainInstalledMap();
                showToast(t('installed'));
            }
        }, { icon: 'download', class: 'button primary fg-button auth-install-cta' }),
        el('p',{ class:'muted fine' },t(window.isSecureContext ? 'installHint' : 'insecure')),
        button(t('installHelp'),installHelp,{ class:'text-button' }),
        status.boot?.preview ? button(t('preview'), () => { status.browserPreview = true; render(); },
            { class: 'text-button auth-preview-link' }) : null,
    ]);
}

function normalDigits(value) {
    return value.replace(/[۰-۹٠-٩]/g, letter => String(letter.charCodeAt(0) & 15));
}

function signInMark(className) {
    const mark = el('img',{ class:'auth-mark',alt:'',src:'teenista-logo-transparent.png',width:1280,height:1280,
        decoding:'async',onload:event => event.currentTarget.classList.add('auth-image-ready') });
    if (mark.complete && mark.naturalWidth) mark.classList.add('auth-image-ready');
    return el('span',{ class:'auth-mark-frame '+className,'aria-hidden':'true' },
        mark);
}

function updateAuthViewport() {
    const screen = app.querySelector('.auth-screen');
    if (!screen) return;
    screen.style.setProperty('--auth-viewport',Math.round(window.visualViewport?.height ?? innerHeight)+'px');
}

function authHeader(step,back,showMark = true) {
    return el('header',{ class:'auth-header' },
        button(t('back'),() => { if (!status.signInBusy) back(); },
            { icon:'chevronBack',iconOnly:true,class:'icon-button fg-icon auth-back' }),
        el('div',{ class:'auth-progress fg-surface',role:'img','aria-label':t('signInProgress').replace('{step}',step) },
            ...[1,2,3].map(index => el('span',{ class:index<=step ? 'reached' : null }))),
        showMark ? signInMark('auth-small-logo') : null);
}

function authWelcome() {
    app.replaceChildren(el('main',{ class:'auth-screen fluid-glass auth-welcome sign-in-welcome' },
        el('img',{ class:'auth-welcome-city',src:'auth-city-art.webp',alt:'',fetchpriority:'high',decoding:'async' }),
        el('header',{ class:'auth-welcome-brand' },signInMark('auth-welcome-logo'),
            el('strong',{ dir:'auto' },status.boot?.settings.name ?? 'Teenista')),
        el('div',{ class:'auth-welcome-copy' },
            el('h1',{},t('signInCity'),el('span',{},t('signInPeople'))),
            el('p',{},t('signInWelcome'))),
        el('div',{ class:'auth-welcome-actions' },
            pendingReferral() ? el('span',{ class:'referral-linked' },icon('people',16),t('referralInstall')) : null,
            el('button',{ type:'button',class:'button primary fg-button auth-cta',onclick:() => {
                status.startedSignIn = true;
                render();
                // iOS only opens its keyboard while handling the user's tap.
                app.querySelector('input[name=phone]')?.focus();
            } },t('startSignIn'),icon('arrow',21)))));
    updateAuthViewport();
}

function authScreen(step,symbol,title,description,back,fields,action,work,footer) {
    const formNode = form(fields,action,async data => {
        if (status.signInBusy) return;
        status.signInBusy = true;
        try { await work(data); }
        finally { status.signInBusy = false; }
    });
    formNode.className = 'auth-form';
    const submit = formNode.lastElementChild;
    submit.classList.add('fg-button','auth-cta');
    formNode.append(el('div',{ class:'auth-footer' },submit,footer));
    const phone = title === 'signInTitle';
    app.replaceChildren(el('main',{ class:'auth-screen fluid-glass auth-step','data-auth-step':title },
        authHeader(step,back,!phone),
        el('div',{ class:'auth-heading' },
            phone ? signInMark('auth-phone-logo') :
                el('span',{ class:'auth-art fg-icon fg-icon-accent','aria-hidden':'true' },icon(symbol,30)),
            el('h1',{},t(title)),
            description ? el('p',{ id:'sign-in-help' },description) : null),
        formNode));
    updateAuthViewport();
}

function signinNumber(value) {
    const digits = normalDigits(value).replace(/[\s-]/g,'');
    const local = /^(?:\+98|0098|98|0)?(9\d{9})$/.exec(digits)?.[1];
    if (!local) throw new Error('phone');
    return '+98'+local;
}

function authCountry() {
    return el('label',{ class:'auth-labelled-field' },el('span',{ class:'fg-label' },t('signInCountry')),
        el('span',{ class:'auth-field auth-country fg-surface' },
            el('span',{ class:'auth-flag','aria-hidden':'true' },'☫'),
            el('select',{ 'aria-label':t('signInCountry'),autocomplete:'country' },
                el('option',{ value:'IR' },t('signInIran'))),icon('down',19)));
}

function authPhone() {
    const prefix = el('span',{ class:'auth-prefix','aria-hidden':'true' },'+98');
    const updatePrefix = value => { prefix.hidden = /^(?:\+|0|989)/.test(normalDigits(value).trim()); };
    updatePrefix(status.phone);
    return el('label',{ class:'auth-labelled-field' },el('span',{ class:'fg-label' },t('authPhoneLabel')),
        el('span',{ class:'auth-field auth-phone fg-surface fg-emphasis',dir:'ltr',
            onclick:event=>{ if (event.target.tagName!=='INPUT') event.currentTarget.querySelector('input').focus(); } },prefix,
        el('input',{ name:'phone',id:'signin-phone',enterkeyhint:'go',value:status.phone,placeholder:'912 345 6789',type:'tel',
            inputmode:'numeric',autocomplete:'tel',maxlength:22,required:true,
            'aria-label':t('signInTitle'),'aria-describedby':'sign-in-help',
            oninput:event => {
                const input = event.currentTarget;
                const caret = input.selectionStart;
                const digits = normalDigits(input.value).replace(/ /g,'');
                if (/^9\d{0,9}$/.test(digits)) {
                    const entered = input.value.slice(0,caret).replace(/ /g,'').length;
                    input.value = [digits.slice(0,3),digits.slice(3,6),digits.slice(6)].filter(Boolean).join(' ');
                    const position = entered+Number(entered>3)+Number(entered>6);
                    input.setSelectionRange(position,position);
                }
                status.phone = input.value;
                updatePrefix(status.phone);
            } }),icon('mobile',21)));
}

function maskedNumber(phone) {
    return phone.slice(0,3)+' '+phone.slice(3,6)+' ••• '+phone.slice(-4);
}

function authCode() {
    const input = el('input',{ id:'auth-code',name:'code',type:'text',required:true,
        inputmode:'numeric',autocomplete:'one-time-code',dir:'ltr',
        'aria-label':t('code'),'aria-describedby':'sign-in-help' });
    const digits = Array.from({ length:6 },() => el('span',{ class:'fg-surface' }));
    const paint = () => {
        const value = input.value;
        const cursor = Math.min(input.selectionEnd ?? value.length,digits.length-1);
        for (const [index,slot] of digits.entries()) {
            slot.textContent = value[index] ?? '';
            slot.classList.toggle('cursor',index===cursor);
            slot.classList.toggle('filled',Boolean(value[index]));
        }
    };
    input.addEventListener('input',() => {
        const old = input.value;
        const cleaned = value => normalDigits(value).replace(/\D/g,'').slice(0,6);
        if (old !== cleaned(old)) {
            const position = cleaned(old.slice(0,input.selectionEnd)).length;
            input.value = cleaned(old);
            input.setSelectionRange(position,position);
        }
        paint();
    });
    for (const event of ['focus','click','keyup','select']) input.addEventListener(event,paint);
    paint();
    return el('div',{ class:'auth-labelled-field' },el('label',{ class:'fg-label',for:'auth-code' },t('code')),
        el('div',{ class:'auth-otp',dir:'ltr' },input,
            el('div',{ class:'auth-code-slots','aria-hidden':'true' },digits)));
}

async function requestSignInCode(phone) {
    if (smsRetry?.phone === phone && smsRetry.until > Date.now()) {
        const error = new Error(smsRetry.label);
        error.retryAfter = Math.ceil((smsRetry.until-Date.now())/1000);
        throw error;
    }
    try {
        const result = await api('otp',{ phone });
        smsRetry = undefined;
        status.lastOtp = { phone,challenge:result.challenge,queued:Boolean(result.queued),retryAt:Date.now()+1000*(result.retryAfter ?? 75) };
        status.challenge = result.challenge;
    } catch (error) {
        if (error.retryAfter>0) smsRetry = { phone,label:error.message,until:Date.now()+error.retryAfter*1000 };
        throw error;
    }
}

function queuedOtpStatus(challenge) {
    const node = el('p',{ class:'auth-footnote',role:'status' },t('otpQueued'));
    let attempts = 0;
    const poll = async () => {
        if (!node.isConnected || status.challenge!==challenge) return;
        try {
            const result = await api('otpDelivery',undefined,{ challenge });
            if (!node.isConnected || status.challenge!==challenge) return;
            if (!result.queued) {
                status.lastOtp.queued = false;
                status.lastOtp.retryAt = Date.now()+1000*result.retryAfter;
                render();
                return;
            }
            attempts++;
            setTimeout(poll,(Math.min(14,8+attempts)+2*Math.random())*1000);
        } catch (error) {
            if (!node.isConnected || status.challenge!==challenge) return;
            if (error.message==='network' || error.message==='server') {
                setTimeout(poll,12000+2000*Math.random());
                return;
            }
            status.challenge = status.lastOtp = null;
            render();
            handle(error);
        }
    };
    setTimeout(poll,7500+2500*Math.random());
    return node;
}

function resendControl() {
    const counter = el('b',{ dir:'ltr' });
    const wait = el('span',{ class:'auth-resend-countdown' },t('signInResendIn'),' ',counter);
    const resend = button(t('signInResend'),async () => {
        if (status.signInBusy) return;
        status.signInBusy = true;
        resend.disabled = true;
        try {
            await requestSignInCode(status.lastOtp.phone);
            render();
        } catch (error) {
            handle(error);
            if (error.retryAfter>0) status.lastOtp.retryAt = Date.now()+error.retryAfter*1000;
            tick();
        } finally {
            status.signInBusy = false;
            resend.disabled = false;
        }
    },{ class:'text-button' });
    const node = el('div',{ class:'auth-footnote' },wait,resend);
    function tick() {
        if (!node.isConnected) return;
        const remaining = Math.max(0,Math.ceil((status.lastOtp.retryAt-Date.now())/1000));
        wait.hidden = remaining === 0;
        resend.hidden = remaining > 0;
        const clock = [Math.floor(remaining/60)%60,remaining%60];
        if (remaining>=3600) clock.unshift(Math.floor(remaining/3600));
        counter.textContent = clock.map(value => String(value).padStart(2,'0')).join(':');
        if (remaining > 0) setTimeout(tick,250);
    }
    resend.hidden = true;
    setTimeout(tick,0);
    return node;
}

function authPassword() {
    const input = el('input',{ id:'auth-password',type:'password',name:'password',maxlength:72,required:true,
        placeholder:t('authPasswordPlaceholder'),
        autocomplete:'current-password','aria-label':t('password'),'aria-describedby':'sign-in-help' });
    const toggle = button(t('showPassword'),() => {
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        const label = t(show ? 'hidePassword' : 'showPassword');
        toggle.title = label;
        toggle.setAttribute('aria-label',label);
        toggle.replaceChildren(icon(show ? 'eye' : 'eyeOff',22));
    },{ icon:'eyeOff',iconOnly:true,class:'icon-button' });
    const help = button(t('forgotPassword'),() => {
        showDialog(t('forgotPassword'),el('div',{ class:'stack auth-password-help' },
            el('p',{ class:'muted' },t('forgotPasswordHelp')),
            button(t('authGotIt'),() => closeDialog(),{ class:'button primary fg-button' })), 'fluid-glass auth-info-dialog');
    },{ class:'text-button auth-context-action' });
    return [el('div',{ class:'auth-labelled-field' },el('label',{ class:'fg-label',for:'auth-password' },t('authPasswordLabel')),
        el('div',{ class:'auth-field auth-password fg-surface fg-emphasis' },icon('lockRound',21),input,toggle)),help];
}

function authView() {
    if (status.secondStep) {
        authScreen(3,'lockRound','twoStep',t('enterPassword'),signOut,authPassword(),t('signInSubmit'),async input => {
            const result = await completeSignIn('secondStep',input);
            offlineRun++;
            applyBoot(result);
            consumeReferral();
            render();
        });
        return;
    }
    if (!status.startedSignIn) return authWelcome();
    if (status.challenge) {
        const edit = () => {
            if (status.signInBusy) return;
            status.challenge = null;
            render();
        };
        if (status.lastOtp.queued) {
            const pending = queuedOtpStatus(status.challenge);
            authScreen(2,'sms','otpTitle',el('strong',{ class:'auth-recipient',dir:'ltr' },
                maskedNumber(status.lastOtp.phone)),edit,
                [button(t('signInEditPhone'),edit,{ icon:'pencil',class:'text-button auth-context-action' })],
                t('verify'),async () => {},pending);
            app.querySelector('.auth-cta').hidden = true;
            return;
        }
        authScreen(2,'sms','otpTitle',[
            t('otpHelp'),el('strong',{ class:'auth-recipient',dir:'ltr' },maskedNumber(status.lastOtp.phone)),
        ],edit,[authCode(),button(t('signInEditPhone'),edit,{ icon:'pencil',class:'text-button auth-context-action' })],
        t('verify'),async input => {
            const code = normalDigits(input.code).replace(/\D/g,'');
            if (!/^\d{6}$/.test(code)) throw new Error('code');
            const result = await completeSignIn('verify',{ code,challenge:status.challenge,referral:pendingReferral() || undefined });
            offlineRun++;
            if (result.secondStep) status.secondStep = true;
            else { applyBoot(result); consumeReferral(); }
            status.challenge = status.lastOtp = null;
            render();
        },resendControl());
        return;
    }
    authScreen(1,'mobile','signInTitle',t('phoneHelp'),() => {
        status.startedSignIn = false;
        render();
    },[authCountry(),authPhone(),referralField()],t('sendCode'),async data => {
        const referral = parseReferral(data.referral ?? '');
        if (data.referral?.trim() && !referral) throw new Error('referralInvalid');
        const phone = signinNumber(data.phone);
        storeReferral(referral);
        status.phone = phone.slice(3,6)+' '+phone.slice(6,9)+' '+phone.slice(9);
        if (status.lastOtp?.phone===phone && (status.lastOtp.queued || status.lastOtp.retryAt>Date.now())) status.challenge = status.lastOtp.challenge;
        else await requestSignInCode(phone);
        render();
    },el('p',{ class:'auth-footnote' },t('signInSmsNote')));
}

function nameFields(user) {
    return [
        field(t('first'), 'first', { value: user.first, maxlength: 50, autocomplete: 'given-name' }),
        field(t('last'), 'last', { value: user.last, maxlength: 50, autocomplete: 'family-name' }),
        field(t('ageOptional'), 'age', { value: user.age, type: 'number', min: 0, max: 150, required: false }),
        el('label',{ class:'field' },el('span',{},t('gender')),
            el('select',{ name:'gender',required:!user.first },
                el('option',{ value:'',selected:!user.gender },t('chooseGender')),
                ...['man','woman'].map(value => el('option',{ value,selected:user.gender === value },t(value))))),
    ];
}

function usernameField(value = '') {
    return field(t('username'), 'username', { value, minlength: 3, maxlength: 25, placeholder: '@username',
        dir: 'ltr', autocapitalize: 'none', autocomplete: 'username', spellcheck: 'false' });
}

function authNameFields(user) {
    const fields = nameFields(user);
    for (const [index,key] of ['authFirstPlaceholder','authLastPlaceholder','authAgePlaceholder'].entries()) {
        fields[index].querySelector('input').placeholder = t(key);
    }
    fields[0].classList.add('auth-focus-field');
    fields[2].firstElementChild.replaceChildren(t('authRealAge'),' ',el('small',{},t('authAgeNote')));
    fields[3].classList.add('auth-select-field');
    fields[3].append(icon('down',19));
    return fields;
}

function authUsernameField(value) {
    const label = usernameField(value ?? '');
    const input = label.querySelector('input');
    input.placeholder = t('authUsernamePlaceholder');
    input.readOnly = Boolean(value);
    label.append(el('span',{ class:'auth-field auth-username fg-surface fg-emphasis',dir:'ltr' },
        el('span',{ class:'auth-at','aria-hidden':'true' },'@'),input));
    return label;
}

function onboarding(user) {
    const step = status.onboardingStep ?? (user.username ? 'home' : user.first ? 'username' : 'name');
    const goTo = next => { status.onboardingStep = next; render(); };
    const signOutButton = () => button(t('logout'),signOut,{ class:'text-button auth-sign-out' });
    if (step === 'name') {
        authScreen(1,'user','nameTitle',null,signOut,authNameFields(user),t('continue'),async data => {
            applyBoot(await api('name',data));
            goTo('username');
        },signOutButton());
        return;
    }
    if (step === 'username') {
        authScreen(2,'at','usernameTitle',t('authUsernameDescription'),() => goTo('name'),[
            authUsernameField(user.username),
            el('div',{ class:'auth-privacy-note fg-surface' },icon('shield',21),
                el('p',{},t('authUsernamePrivate'),user.username ? el('small',{},t('authUsernameSaved')) : null)),
        ],t('continue'),async data => {
            // A username that was already registered can be reviewed if the user goes back from the map.
            if (!user.username) applyBoot(await api('username',data));
            goTo('home');
        },signOutButton());
        return;
    }
    const panel = el('div', { class: 'map-panel auth-home-panel' });
    app.replaceChildren(el('main', { class: 'onboard-map auth-screen fluid-glass auth-home' },
        authHeader(3,() => goTo('username')),
        el('div', { class: 'auth-home-heading' }, el('h1', {}, t('homeTitle')), el('p', {}, t('homeHelp'))),
        panel));
    updateAuthViewport();
    renderMap(panel, true).catch(handle);
}

function signOut() {
    api('logout', {}).then(async () => {
        await revokeOffline().catch(() => {});
        offlineSessionEvents?.postMessage('sign-out');
        clearSession();
        status.boot.user = null;
        closeDialog();
        render();
    }).catch(handle);
}

function titleOf(profile) {
    return profile.alias || profile.name || [profile.first, profile.last].filter(Boolean).join(' ') || profile.username || t('chats');
}

async function cropRoomPhoto(file,editor,save) {
    const layout = dialog.className;
    const page = dialog.querySelector(':scope > .dialog-top + *');
    const title = dialog.getAttribute('aria-label');
    const restore = () => showDialog(title,page,layout);
    const crop = await makeAvatarEditor(file,async image => {
        await save(image);
        restore();
    },restore);
    if (!editor.isConnected) { crop.dispose(); return; }
    showDialog(t('cropPhoto'),crop.root,'sheet avatar-sheet');
    const disposed = () => {
        if (crop.root.isConnected && dialog.open) return;
        crop.dispose();
        dialog.removeEventListener('close',disposed);
    };
    dialog.addEventListener('close',disposed);
}

function badge(profile) {
    const entry = status.boot?.badges?.find(item => item.id === profile?.badge);
    const bow = profile?.gender === 'woman' ? el('span',{ class:'profile-bow',role:'img','aria-label':t('bow') },
        el('i',{}),el('b',{}),el('i',{})) : null;
    return [rank(profile),entry ? el('img', { class:'badge',src:'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(entry.svg),
        alt:entry.label }) : null,bow];
}

function go(tab, fromNav = false, marketSection = 'characters') {
    status.marketSection = marketSection;
    if (fromNav && status.tab===tab && !status.room && !channelSurface) {
        const scroller = tab==='chats' ? document.querySelector('#rooms') : document.querySelector('#main.app-scroll-panel');
        scroller?.scrollTo({ top:0,behavior:reduceChatMotion.matches ? 'instant' : 'smooth' });
        return;
    }
    const previous = document.querySelector('#main.app-scroll-panel');
    if (previous) viewScroll.set(status.tab,previous.scrollTop);
    if (status.tab === 'chats' && !status.room && !channelSurface) roomsScroll = document.querySelector('#rooms')?.scrollTop ?? roomsScroll;
    closeRoomSwipe?.();
    status.tab = tab;
    status.move = false;
    if (tab !== 'chats') {
        rememberReadingPosition();
        channelSurface = undefined;
        roomPanels.cancelChannel();
        chatRequests?.abort();
        recording?.cancel();
        status.room = null;
        chatGeneration++;
    }
    updateVisit();
    render();
}

function requestsBadge() {
    const count = status.requests?.count ?? 0;
    return el('span',{ class:'request-badge',hidden:!count },count > 99 ? '99+' : count);
}

async function openReferrals() {
    const panel = await makeReferralCard(api,showToast);
    showDialog(t('earnXp'),panel,'sheet xp-sheet');
}

function shell() {
    const main = el('main', { class: 'app-main', id: 'main' });
    document.documentElement.classList.add('app-page');
    const shellElement = primaryNav?.node.parentElement;
    const previous = shellElement?.querySelector('.app-main');
    const panelScroll = previous?.dataset.view === status.tab ? previous.scrollTop : 0;
    if (shellElement && shellElement.parentElement === app) {
        previous.replaceWith(main);
    } else {
        primaryNav?.destroy();
        primaryNav = createPrimaryNav(tab => go(tab,true));
        app.replaceChildren(el('div',{ class:'app-shell' },primaryNav.node,main));
    }
    main.parentElement.classList.toggle('chat-list-shell',status.tab==='chats' && !status.room && !channelSurface);
    main.parentElement.classList.toggle('is-offline',offlineMode);
    music.mountMini(main.parentElement);
    main.dataset.view = status.tab;
    if (previous?.dataset.view !== status.tab) main.classList.add('view-enter');
    if (!['chats','map'].includes(status.tab)) {
        main.classList.add('app-scroll-panel');
        main.tabIndex = 0;
        if (ios) guardPanelScroll(main);
    }
    primaryNav.update(status.tab,status.requests?.count ?? 0);
    if (status.tab === 'chats') renderChats(main);
    else if (status.tab === 'map') {
        main.classList.add('live-map-screen');
        const panel = el('div', { class: 'map-panel live-map' });
        main.append(panel);
        renderMap(panel, status.move).catch(handle);
    } else if (offlineMode) renderOfflineTab(main);
    else if (status.tab === 'tweets') {
        const seq = sharedTweet;
        if (seq) {
            const address = new URL(location.href);
            address.searchParams.delete('tweet');
            history.replaceState(history.state,'',address);
            sharedTweet = null;
        }
        renderTweets(main,seq);
    }
    else if (status.tab === 'contacts') renderContacts(main).catch(handle);
    else if (status.tab === 'market') mountMarket(main,{ api,ask,notify:showToast,initial:status.marketSection,
        onBackground:result => Object.assign(status.boot.user,{ xp:result.xp,cover:result.equipped }),
        nfts:(host,done)=>social64.shop(null,host,done),mine:()=>social64.mine().catch(handle),invite:() => openReferrals().catch(handle),
        settings:() => go('profile'),onEquip:result => Object.assign(status.boot.user,{ xp:result.xp,outfit:result.equipped }) });
    else if (status.tab === 'profile') {
        renderProfile(main);
        main.scrollTop = panelScroll || viewScroll.get('profile') || 0;
    }
    else if (status.tab === 'admin') renderAdmin(main).catch(handle);
    updateAppViewport();
    if (!offlineMode) startIdentity().catch(handle);
}

function guardPanelScroll(panel) {
    let start, previousY;
    panel.addEventListener('touchstart',event => {
        start = event.touches.length === 1 ? event.touches[0] : null;
        previousY = start?.clientY;
    },{ passive:true });
    panel.addEventListener('touchmove',event => {
        if (!start || event.touches.length !== 1 || !event.cancelable) return;
        const point = event.touches[0];
        const change = point.clientY-previousY;
        previousY = point.clientY;
        if (Math.abs(point.clientY-start.clientY) <= Math.abs(point.clientX-start.clientX)) return;
        const atTop = panel.scrollTop <= 0;
        const atBottom = panel.scrollTop + panel.clientHeight >= panel.scrollHeight-1;
        if ((change > 0 && atTop) || (change < 0 && atBottom)) event.preventDefault();
    },{ passive:false });
}

async function openDirectChat(id) {
    const { room } = await api('direct',{ user:id });
    status.rooms = (await api('rooms')).rooms;
    closeDialog();
    openRoom(room);
}

async function startIdentity() {
    const user = status.boot?.user;
    if (!user?.home || status.initialized === user.id || Date.now()<identityRetryAt || offlineMode) return;
    const epoch = sessionEpoch;
    const current = () => sessionEpoch===epoch && status.boot?.user?.id===user.id && !offlineMode;
    status.initialized = user.id;
    try {
        let pair;
        try { pair = await identity(user.id); }
        catch (error) {
            throw Object.assign(new Error('deviceStorage'),{ cause:error,route:'deviceStorage' });
        }
        if (!current()) return;
        let result;
        try {
            result = await api('device',{ key:pair.publicKey });
        } catch (error) {
            if (error.message !== 'deviceRevoked' || !current()) throw error;
            await revokeOffline().catch(() => {});
            await resetIdentity(user.id);
            pair = await identity(user.id);
            if (!current()) return;
            result = await api('device',{ key:pair.publicKey });
        }
        if (!current()) return;
        status.key = { ...pair, id: result.device };
        await enableOffline(user.id,result.device).catch(() => {});
        if (!current()) return;
        offlineRoomList = offlineChannelList = undefined;
    } catch (error) {
        if (!current()) return;
        status.initialized = '';
        identityRetryAt = Date.now()+12000;
        throw error;
    }
    // A failing presence or inbox request must not stop chat/device setup.
    if (!current()) return;
    connectEvents();
    await Promise.allSettled([heartbeat(),syncRequests(),status.tab==='chats' ? syncRooms() : undefined,
        openPushTarget(),status.room ? refreshChat() : undefined]);
}

async function connectEvents() {
    events?.close();
    clearTimeout(eventRetry);
    try {
        const answer = await api('eventTicket');
        if (!answer.enabled || !status.key) return;
        const url = new URL('/gap-events/events', location.origin);
        url.searchParams.set('ticket', answer.ticket);
        events = new EventSource(url);
        events.addEventListener('change', () => {
            refreshTyping?.();
            clearTimeout(chatRefresh);
            chatRefresh = setTimeout(sync, 220);
            refreshPlayback?.();
        });
        events.onerror = () => {
            events?.close();
            eventRetry = setTimeout(connectEvents, 25000);
        };
        eventRetry = setTimeout(connectEvents, 420000);
    } catch {
        eventRetry = setTimeout(connectEvents, 25000);
    }
}

function render() {
    scheduleNavigation();
    if (offlineMode) return shell();
    const user = status.boot?.user;
    const adminBrowser = adminEntry && (!user || user.admin);
    const ready = (installed() || status.browserPreview || adminBrowser) && window.isSecureContext && crypto.subtle;
    if (!ready || !status.boot?.user?.home) document.documentElement.classList.remove('app-page');
    if (!ready) return installView();
    if (!status.boot) return errorView(new Error('network'));
    if (!user) return authView();
    if (!user.home) return onboarding(user);
    if (openAdminFromLink && user.admin) {
        status.tab = 'admin';
        openAdminFromLink = false;
    }
    if (sharedTweet) status.tab = 'tweets';
    shell();
    if (launchKeys.length && !handledRoomLink) {
        handledRoomLink = true;
        const query = pendingRoom.searchParams;
        const action = launchKeys.includes('join') ? roomPanels.joinGroup(query.get('join')) :
            launchKeys.includes('channel') ? roomPanels.joinChannel(query.get('channel'),
                launchKeys.includes('invite') ? query.get('invite') : null,query.get('post')) :
            launchKeys.includes('profile') ? openProfile(query.get('profile'),null,true) : Promise.resolve();
        action.then(() => {
            const address = new URL(location.href);
            for (const key of launchKeys) address.searchParams.delete(key);
            if (launchKeys.includes('channel')) address.searchParams.delete('post');
            history.replaceState(history.state,'',address);
        }).catch(handle);
    }
}

function errorView(error) {
    entry(el('div', { class: 'sign-in-form' }, el('h1', {}, t('welcome')), el('p', { class: 'muted' }, errorText(error)),
        button(t('retry'), init, { class: 'button primary' })));
}

function prepareOfflineIdentity(record,session) {
    const [revision] = portraitReference(record);
    const cached = { ...record,name:titleOf(record),avatar:null,group_photo:null,revision:null,online:0 };
    if (revision && session) readOfflineValue(session,'portrait:'+revision).then(data => {
        if (!offlineMode || offlineSnapshot?.session?.token!==session.token || !data) return;
        cached.localAvatar = data;
        updateRooms();
    }).catch(() => {});
    return cached;
}

async function showSavedChats() {
    if (adminEntry) return false;
    if (offlineMode && document.querySelector('.app-shell.is-offline')) return true;
    const run = ++offlineRun;
    let snapshot = await readOfflineHome().catch(() => null);
    if (run!==offlineRun) return false;
    if (snapshot && status.boot?.user?.id && status.boot.user.id!==snapshot.session.owner) snapshot = null;
    if (!snapshot && !installed() && !status.boot?.user?.home && !status.browserPreview) return false;
    const owner = snapshot?.session.owner;
    const pair = owner ? await localRead('identity:'+owner).catch(() => null) : null;
    if (run!==offlineRun) return false;
    const previousChannel = channelSurface?.id;
    const priorList = document.querySelector('#rooms');
    if (priorList?.clientHeight) roomsScroll = priorList.scrollTop;
    offlineMode = true;
    offlineSync.cancel();
    offlineSnapshot = snapshot;
    events?.close();
    clearTimeout(eventRetry);
    clearTimeout(chatRefresh);
    chatRequests?.abort();
    recording?.cancel();
    roomPanels.cancelChannel();
    channelSurface = undefined;
    closeDialog();
    status.tab = 'chats';
    status.boot ??= { user:owner ? { id:owner } : null,badges:[],settings:{ name:'Teenista',badWords:'' } };
    status.rooms = (snapshot?.rooms ?? status.rooms).map(room=>prepareOfflineIdentity(room,snapshot?.session));
    status.channels = (snapshot?.channels ?? status.channels).map(channel=>prepareOfflineIdentity(channel,snapshot?.session));
    status.key = pair ? { ...pair,id:snapshot.session.device } : null;
    if (!status.rooms.some(room=>room.id===status.room)) status.room = null;
    render();
    if (previousChannel && status.channels.some(channel=>channel.id===previousChannel)) {
        roomPanels.channelPanel(previousChannel).catch(handle);
    }
    return true;
}

async function init() {
    setLanguage();
    if (navigator.onLine===false && await showSavedChats()) return;
    const run = ++offlineRun;
    try {
        let boot;
        for (let attempt=0;attempt<2;attempt++) {
            try {
                boot = await readBoot();
                if (boot.user || boot.secondStep || attempt===1) break;
            } catch (error) {
                if (attempt===1 || (!['network','server','setup'].includes(error.message) &&
                    error.name!=='AbortError' && !(Number(error.status)>=500))) throw error;
            }
            if (run!==offlineRun) return;
            await pause(450);
        }
        if (run!==offlineRun) return;
        const reconnected = offlineMode;
        const openChannel = reconnected ? channelSurface?.id : null;
        if (status.boot?.user?.id && status.boot.user.id!==boot.user?.id) clearSession();
        if (!boot.user) await revokeOffline().catch(() => {});
        offlineMode = false;
        offlineSnapshot = undefined;
        if (reconnected) {
            channelSurface = undefined;
            status.initialized = '';
            identityRetryAt = 0;
            status.rooms = [];
            status.channels = [];
            status.tab = 'chats';
        }
        applyBoot(boot);
        if (status.boot.user) consumeReferral();
        render();
        if (openChannel && boot.user) roomPanels.channelPanel(openChannel).catch(handle);
    } catch (error) {
        if (run!==offlineRun) return;
        if ((['network','server','setup'].includes(error.message) || error.name==='AbortError' ||
            Number(error.status)>=500) && await showSavedChats()) return;
        if (!installed() && !adminEntry && !status.browserPreview) installView();
        else errorView(error);
    }
}

function renderOfflineTab(main) {
    const retry = button(t('retry'),init,{ class:'button',icon:'refresh' });
    if (status.tab==='contacts') {
        main.append(el('div',{ class:'section-lead' },el('h1',{},t('contacts')),el('p',{ class:'muted' },t('offlineMode'))),
            el('div',{ class:'setting-group' },status.rooms.filter(room=>room.peer).map(room =>
                el('button',{ class:'setting-row',type:'button',onclick:()=>openRoom(room.id) },avatar(room),
                    el('strong',{ class:'truncate',dir:'auto' },titleOf(room))))),retry);
        return;
    }
    const label = { profile:'settings',tweets:'twitter',map:'map',market:'market' }[status.tab] ?? 'chats';
    main.append(el('div',{ class:'section-lead' },el('h1',{},t(label)),el('p',{ class:'muted' },t('offlineMode'))),
        status.tab==='profile' && offlineSnapshot?.session
            ? optionGroup(settingRow('dataStorage','storage',()=>openDataStorage().catch(handle)))
            : el('p',{ class:'muted' },t('offlineReadOnly')),retry);
}

async function renderMap(panel, selecting) {
    const cachedOnly = offlineMode;
    const data = cachedOnly ? {
        design:{ width:1024,height:1024,image:cityMapAsset,name:t('map'),nameFa:t('map'),buildEnabled:false },
        view:[434.5,434.5,155,155],legacyHome:false,
    } : await api('map');
    if (!panel.isConnected) return;
    const user = status.boot.user;
    const choosing = !cachedOnly && (selecting || data.legacyHome);
    const onboardingMap = panel.classList.contains('auth-home-panel');
    const info = el('div', { class: 'map-details', 'aria-live': 'polite' },
        t(cachedOnly ? 'offlineMapHelp' : choosing ? (data.design.buildEnabled === false ? 'noBuild' : data.legacyHome ? 'relocateHome' : 'homeHelp') : 'findNeighbors'));
    let revision = 0;
    let selectedPlot;
    let claimPoint = null;
    let claiming = false;
    const claimHome = async point => {
        try {
            applyBoot(await api('home',point));
            status.move = false;
            mapMemory = undefined;
            status.onboardingStep = null;
            render();
        } catch (error) {
            if (error.message === 'occupied') await renderMap(panel,true);
            throw error;
        }
    };
    const claim = onboardingMap ? el('button',{ type:'button',class:'button primary fg-button auth-cta auth-claim',
        disabled:true,onclick:async () => {
            if (!claimPoint || claiming) return;
            claiming = true;
            claim.disabled = true;
            try { await claimHome(claimPoint); }
            catch (error) { handle(error); }
            finally { claiming = false; if (claim.isConnected) claim.disabled = !claimPoint; }
        } },t('chooseHome'),icon('arrow',21)) : null;
    const homeInfo = (symbol,title,copy,accent = false) => {
        info.replaceChildren(el('span',{ class:'fg-icon' + (accent ? ' fg-icon-accent auth-home-status-accent' : '') },icon(symbol,22)),
            el('div',{ class:'map-resident-info' },el('strong',{},title),el('small',{},copy)));
    };
    if (onboardingMap) homeInfo('map',t('authHomeSelect'),t(data.design.buildEnabled === false ? 'noBuild' : 'authHomeSelectCopy'));
    const choose = (plot, point) => {
        if (claiming) return;
        revision++;
        selectedPlot = plot.id;
        if (claim) { claimPoint = null; claim.disabled = true; }
        map.querySelector('.selected')?.classList.remove('selected');
        map.querySelector('.home-pin')?.remove();
        point.classList.add('selected');
        info.classList.toggle('map-detail-selected',Boolean(plot.occupant));
        info.replaceChildren(el('div',{ class:'map-resident-info' },
            el('strong',{ dir:'auto' },plot.occupant ? titleOf(plot) : plot.label,badge(plot)),
            el('div',{ class:'muted fine',dir:'auto' },plot.username ? '@'+plot.username : t(plot.available ? 'available' : 'occupied'))),
        plot.occupant && !choosing ? button(t('profile'),() => openProfile(plot.occupant,plot.id).catch(handle),
            { class:'button primary map-profile-button',icon:'user' }) : null);
    };
    const { map,picture } = buildMap(data.design,{ afterglow:!choosing });
    picture.addEventListener('error',() => {
        if (panel.isConnected && cachedOnly) info.textContent = t('offlineMapUnavailable');
    });
    const visitActions = {
        zoomCluster:center => { mapZoom(map,.32,center); queueResidents(0); },
        open:id => openProfile(id).catch(handle),
        openCluster:plots => showDialog(t('residents'),el('div',{ class:'stack' },plots.map(plot => el('button',{ type:'button',class:'person-row',onclick:() => openProfile(plot.occupant,plot.id).catch(handle) },person({ ...plot,id:plot.occupant }),icon('arrow',17)))),'sheet'),
        picture:visitor => visitor.outfit.startsWith('legacy-') ? profileOutfit(visitor,'map-legacy-skin') : null };
    const pins = map.querySelector('.map-pins');
    const syncHomePin = () => {
        pins.querySelector('circle.home-pin')?.setAttribute('r',8*mapUnit(map));
        const pin = pins.querySelector('.auth-home-pin');
        if (pin) pin.setAttribute('transform',`translate(${pin.dataset.x} ${pin.dataset.y}) scale(${mapUnit(map)})`);
    };
    const mapStatus = el('span',{ class:'muted fine map-coverage','aria-live':'polite' });
    let visibleResidents = [];
    const nearby = el('div',{ class:'nearby-preview','aria-hidden':'true' });
    const residentsButton = button(t(cachedOnly ? 'retry' : 'residents'),() => {
        if (cachedOnly) return init();
        showDialog(t('residents'), el('div',{ class:'stack' },visibleResidents.map(plot =>
            el('button',{ type:'button',class:'person-row',
                onclick:() => openProfile(plot.occupant,plot.id).catch(handle) },
            person({ ...plot,id:plot.occupant }),icon('arrow',17)))));
    },{ class:'button map-residents-button' });
    residentsButton.append(icon(cachedOnly ? 'refresh' : 'chevronForward',18));
    residentsButton.hidden = !cachedOnly;
    let viewTimer;
    let controller;
    let residentSignature = '';
    let blockedUntil = 0;
    let intent = null;
    let explorer,layoutVenues;
    let residentLayer;
    const layout = () => {
        syncHomePin();
        explorer?.paint();
        layoutVenues?.();
        if (!residentLayer) return;
        const v = mapView(map);
        const inside = p => p.x>=v.x && p.y>=v.y && p.x<=v.x+v.width && p.y<=v.y+v.height;
        paintResidents(map,residentLayer.plots.filter(inside),choose,user.home,visitActions,
            residentLayer.clusters?.filter(inside));
        for (const point of map.querySelectorAll('.plot')) {
            if (point.dataset.plot === selectedPlot) point.classList.add('selected');
        }
    };
    const queueResidents = (wait = 330) => {
        explorer?.paint();
        clearTimeout(viewTimer);
        viewTimer = undefined;
        controller?.abort();
        if (!panel.isConnected) return;
        if (cachedOnly) {
            const view = mapView(map);
            mapMemory = { x:view.x+view.width/2,y:view.y+view.height/2,span:Math.min(view.width,view.height) };
            return;
        }
        viewTimer = setTimeout(async () => {
            viewTimer = undefined;
            if (!panel.isConnected || Date.now() < blockedUntil) return;
            const view = mapView(map);
            if (!choosing) mapMemory = { x:view.x+view.width/2,y:view.y+view.height/2,span:Math.min(view.width,view.height) };
            const bounds = { grid:1,...(choosing?{choosing:1}:{}),left:Math.floor(view.x),top:Math.floor(view.y),...(intent ? {intent} : {}),
                right:Math.min(1024,Math.ceil(view.x+view.width)),
                bottom:Math.min(1024,Math.ceil(view.y+view.height)) };
            const request = new AbortController();
            controller = request;
            try {
                const result = await api('mapResidents',undefined,bounds,{ signal:request.signal });
                if (!panel.isConnected || request.signal.aborted) return;
                const signature = JSON.stringify([view.x,view.y,view.width,view.height,result.plots,result.clusters]);
                if (residentSignature !== signature) {
                    residentSignature = signature;
                    visibleResidents = result.plots.filter(plot => plot.occupant);
                    const total = visibleResidents.length+(result.clusters ?? []).reduce((sum,c)=>sum+c.count,0);
                    residentsButton.hidden = choosing || !visibleResidents.length;
                    nearby.replaceChildren(...visibleResidents.slice(0,3).map(plot => avatar({ ...plot,id:plot.occupant })));
                    if (!choosing && !selectedPlot) info.replaceChildren(el('div',{ class:'map-resident-info' },
                        el('strong',{},cityName),el('small',{ class:'muted' },t('nearbyCount').replace('{count}',new Intl.NumberFormat(lang()).format(total)))));
                    paintMapSearch();
                    residentLayer = result;
                    layout();
                }
                mapStatus.textContent = result.more ? t('moreNearby') :
                    intent && !result.plots.length ? t('noMatchingNeighbors') : '';
            } catch (error) {
                if (error.name === 'AbortError') return;
                if (error.message === 'rate') blockedUntil = Date.now()+15000;
                mapStatus.textContent = errorText(error);
            } finally {
                if (controller === request) controller = undefined;
            }
        },wait);
    };
    if (choosing && data.design.buildEnabled !== false) {
        map.setAttribute('tabindex','0');
        const locate = async position => {
            if (claiming) return;
            const x = Math.round(position.x), y = Math.round(position.y);
            if (x < 0 || x >= 1024 || y < 0 || y >= 1024) return;
            const request = ++revision;
            selectedPlot = null;
            info.classList.remove('map-detail-selected');
            if (claim) { claimPoint = null; claim.disabled = true; }
            map.querySelector('.selected')?.classList.remove('selected');
            map.querySelector('.home-pin')?.remove();
            const pin = onboardingMap ? svg('g',{ class:'home-pin auth-home-pin','data-x':x,'data-y':y }) :
                svg('circle',{ class:'home-pin',cx:x,cy:y,r:6 });
            if (onboardingMap) {
                const house = icon('home',23);
                house.setAttribute('x','-11.5'); house.setAttribute('y','-11.5');
                const gradient = svg('linearGradient',{ id:'auth-home-pin-fill',x1:'0%',y1:'0%',x2:'100%',y2:'100%' });
                gradient.append(svg('stop',{ offset:'0%',class:'auth-marker-light' }),
                    svg('stop',{ offset:'100%',class:'auth-marker-dark' }));
                const definitions = svg('defs',{});
                definitions.append(gradient);
                pin.append(definitions,svg('circle',{ class:'auth-home-pin-disc',r:25 }),house);
            }
            pins.append(pin);
            syncHomePin();
            if (onboardingMap) { homeInfo('map',t('loading'),t('authHomeChecking')); }
            else info.textContent = t('loading');
            const point = { x,y };
            try {
                await api('homePreview',undefined,point);
                if (!panel.isConnected || revision !== request) return;
                pin.classList.add('valid');
                if (claim) {
                    claimPoint = point;
                    claim.disabled = false;
                    homeInfo('tick',t('available'),t('authHomeAvailable'),true);
                } else info.replaceChildren(el('strong',{},t('available')),actionButton('chooseHome',() => claimHome(point),'button primary'));
            } catch (error) {
                if (!panel.isConnected || revision !== request) return;
                pin.classList.add('invalid');
                if (onboardingMap) homeInfo('close',t('authHomeUnavailable'),errorText(error));
                else info.textContent = errorText(error);
            }
        };
        map.addEventListener('click',event => {
            if (event.target.closest('.plot,.map-visitor')) return;
            locate(mapPoint(map,event));
        });
        map.addEventListener('keydown',event => {
            if (event.target !== map) return;
            const view = mapView(map);
            const center = { x:view.x + view.width / 2,y:view.y + view.height / 2 };
            if (event.key === 'Enter') { event.preventDefault(); locate(center); }
            if (event.key.startsWith('Arrow')) {
                event.preventDefault();
                const steps = { ArrowLeft:[-18,0],ArrowRight:[18,0],ArrowUp:[0,-18],ArrowDown:[0,18] };
                if (!steps[event.key]) return;
                const [dx,dy] = steps[event.key];
                mapZoom(map,1,{ x:center.x + dx*mapUnit(map),y:center.y + dy*mapUnit(map) });
                queueResidents();
            }
        });
    }
    const cityName = lang() === 'fa' ? data.design.nameFa : data.design.name;
    const legend = el('div', { class: 'map-legend' },
        el('span', {}, el('i', { class: 'available-dot' }), t('available')),
        el('span', {}, el('i', { class: 'resident-dot' }), t('residents')));
    const surface = el('div',{ class:'map-surface' },picture);
    const viewport = el('div',{ class:'map-viewport' },surface,map);
    const stage = el('div', { class: 'map-stage' }, viewport,
        el('div', { class: 'map-controls' },
            button('+', () => { mapZoom(map,1/1.6); queueResidents(); }, { class: 'icon-button' }),
            button('−', () => { mapZoom(map,1.6); queueResidents(); }, { class: 'icon-button' }),
            button('⤾', () => { resetMap(map); queueResidents(); }, { class: 'icon-button' })));
    for (const [index,key] of ['zoomIn','zoomOut','zoomReset'].entries()) {
        const control = stage.querySelectorAll('button')[index];
        control.setAttribute('aria-label',t(key));
        control.replaceChildren(icon(['plus','minus','locate'][index],21));
    }
    const menu = el('details',{ class:'map-explore-menu' },el('summary',{},icon('settings',18),t('mapOptions')));
    const navigatePlace = place => {
        mapZoom(map,1,place);
        info.replaceChildren(icon('map'),el('div',{ class:'map-resident-info' },
            el('strong',{},t(place.name)),el('small',{ class:'muted' },t(place.type))));
        menu.open = false;
        queueResidents(0);
    };
    if (!choosing && !cachedOnly) explorer = createCityExplorer(map,value => {
        if (intent === value) return;
        intent = value;
        queueResidents(0);
    },navigatePlace);
    if (explorer) menu.append(explorer.root);
    const results = el('div',{ class:'map-search-results',hidden:true });
    const search = searchInput(t(cachedOnly ? 'searchPlaces' : 'mapSearch'),{ oninput:paintMapSearch });
    function paintMapSearch() {
        const query = search.value.trim().toLocaleLowerCase(lang());
        results.hidden = !query;
        if (!query) { results.replaceChildren(); return; }
        const labels = value => String(value ?? '').toLocaleLowerCase(lang()).includes(query);
        const matches = visibleResidents.filter(plot => labels(titleOf(plot)) || labels('@'+plot.username));
        const closeSearch = () => { search.value = ''; paintMapSearch(); };
        const hits = [
            ...matches.slice(0,8).map(plot => button(titleOf(plot),() => {
                closeSearch();
                openProfile(plot.occupant,plot.id).catch(handle);
            },{ icon:'user' })),
            ...places.filter(place => labels(t(place.name))).slice(0,5).map(place => button(t(place.name),() => {
                closeSearch();
                navigatePlace(place);
            },{ icon:'map' })),
        ];
        results.replaceChildren(...hits.length ? hits : [el('p',{ class:'muted fine' },t('none'))]);
    }
    if (!choosing) info.replaceChildren(icon('map'),el('div',{ class:'map-resident-info' },
        el('strong',{},cachedOnly ? t('offlineMode') : cityName),el('small',{ class:'muted' },t(cachedOnly ? 'offlineMapHelp' : 'findNeighbors'))));
    const mapHeader = el('div',{ class:'map-overlay-header' },
        el('div',{ class:'map-toolbar' },el('div',{},el('h1',{ class:'map-title' },t(choosing ? 'changeHome' : 'map')),
            choosing ? (onboardingMap ? el('span',{ class:'auth-city-name' },icon('map',16),cityName) :
                el('small',{ class:'muted' },cityName)) : null),choosing ? legend : cachedOnly ? null : menu),
        choosing ? null : el('div',{ class:'map-search' },
            el('div',{ class:'search-box' },icon('search',19),search),results));
    const mapFooter = el('div',{ class:'map-overlay-bottom' },el('div',{ class:'map-summary' + (onboardingMap ? ' fg-surface' : '') },
        choosing ? null : nearby,info,residentsButton),mapStatus);
    if (onboardingMap) {
        stage.append(mapHeader);
        panel.replaceChildren(stage,mapFooter,claim);
    } else panel.replaceChildren(stage,mapHeader,mapFooter);
    const panning = bindMapPan(map,surface,viewport,data.view,{
        layout,
        start:() => {
            const resume = Boolean(viewTimer || controller);
            clearTimeout(viewTimer);
            viewTimer = undefined;
            controller?.abort();
            return resume;
        },
        finish:queueResidents,
    });
    if (!choosing && status.mapFocus) {
        mapZoom(map,.72,status.mapFocus);
        status.mapFocus = null;
    } else if (!choosing && mapMemory) {
        const span = Math.min(mapView(map).width,mapView(map).height);
        mapZoom(map,mapMemory.span/span,mapMemory);
    }
    if (!choosing && !cachedOnly) layoutVenues=social64.mountVenues(map,panel,layout);
    refreshMapResidents = () => { if (!panning()) queueResidents(); };
    queueResidents(0);
}

function profileStats(profile) {
    return el('dl', { class: 'stats' },
        el('div', {}, el('dt', {}, t('xp')), el('dd', { class:'profile-xp-value' },icon('bolt',19),profile.xp)),
        el('div', {}, el('dt', {}, t('characterAge')), el('dd', {}, profile.characterAge, ' ', t('years'))),
        profile.age !== null ? el('div', {}, el('dt', {}, t('age')), el('dd', {}, profile.age, ' ', t('years'))) : null);
}

function person(profile, large = false, presence = false) {
    return el('div', { class: 'person' }, avatar(profile,large ? 'large-avatar' : ''),
        el('div', { class: 'truncate' }, el('strong', {}, titleOf(profile), badge(profile)),
            el('div', { class: profile.online && presence ? 'is-online fine' : 'muted fine',dir:'auto' },
                presence ? seenLabel(profile.lastSeen,profile.online) || '@'+profile.username : '@'+profile.username)));
}

let handleRequest;
async function openHandle(handleText,control) {
    if (control.getAttribute('aria-busy')==='true') return;
    if (offlineMode) {
        const saved = status.channels.find(channel => Number(channel.is_public) &&
            channel.handle.toLowerCase()===handleText.slice(1).toLowerCase());
        if (saved) return roomPanels.channelPanel(saved.id).catch(handle);
        return showToast(t('offlineReadOnly'));
    }
    handleRequest?.abort();
    const request = handleRequest = new AbortController();
    const epoch = sessionEpoch;
    const current = () => control.isConnected && !request.signal.aborted && epoch===sessionEpoch &&
        (dialog.open ? dialog.contains(control) : !dialog.contains(control));
    control.setAttribute('aria-busy','true');
    try {
        const { type,data } = await api('resolveHandle',undefined,{ handle:handleText },{ signal:request.signal });
        if (!current()) return;
        if (type==='channel') await roomPanels.channelPanel(data.channel.id,'feed',null,data);
        else await openProfile(data.id,null,false,data);
    } catch (error) {
        if (current()) handle(error);
    } finally {
        control.removeAttribute('aria-busy');
        if (request===handleRequest) handleRequest = undefined;
    }
}

async function openProfile(id, plot = null, expanded = false, resolved = null) {
    const user = status.boot.user;
    const profile = id === user.id ? user : resolved ?? await api('profile',undefined,{ id });
    const gifts=social64.collection(profile.id).catch(error=>{handle(error);return [];});
    const actions = [];
    if (profile.id !== user.id) {
        if (profile.relation === 'accepted') {
            actions.push(actionButton('profileMessage',() => openDirectChat(profile.id),'button primary'));
            actions.push(menuAction('unfriend','userMinus',() => changeRelationship(profile,'unfriend'),{ danger:true }));
        } else if (profile.relation === 'pending') {
            if (profile.incoming) {
                actions.push(actionButton('accept', async () => {
                    const answer = await api('friend',{ user:id,action:'accept' });
                    closeDialog();
                    status.rooms = (await api('rooms')).rooms;
                    openRoom(answer.room);
                }, 'button primary'));
                const decline = actionButton('decline', async () => {
                    await api('friend',{ user:id,action:'decline' });
                    closeDialog();
                    if (status.tab === 'contacts') render();
                });
                actions.push(decline);
            } else actions.push(el('span', { class: 'muted' }, t('pending')));
        } else if ((plot || profile.home) && profile.acceptRequests) {
            actions.push(actionButton('profileAddFriend',() => openFriendRequest(profile,plot || profile.home),'button primary'));
        }
        actions.unshift(menuAction(profile.saved ? 'renameContact' : 'saveContact',profile.saved ? 'edit' : 'userPlus',
            () => contactEditor(profile,() => openProfile(id,plot).catch(handle))));
        actions.push(menuAction('blockUser','block',() => changeRelationship(profile,'block'),{ danger:true }));
        if (profile.saved) actions.push(menuAction('removeContact','trash',async () => {
            await api('contact',{ username:profile.username,remove:true });
            await openProfile(id,plot);
            if (status.tab === 'contacts') render();
        },{ danger:true }));
        actions.push(menuAction('reportProfile','report',() => showDialog(t('reportProfile'),form([
            el('label',{ class:'field' },el('span',{},t('reportReason')),
                el('textarea',{ name:'reason',maxlength:1000,minlength:3,rows:4,required:true })),
        ],t('report'),async input => {
            await api('profileReport',{ user:profile.id,reason:input.reason });
            closeDialog();
            showToast(t('reported'));
        }),'sheet')));
    }
    let direct = status.rooms.find(room=>room.peer===profile.id);
    if (!direct && profile.relation==='accepted') {
        direct = (await api('rooms')).rooms.find(room=>room.peer===profile.id);
    }
    const featured = actions.filter(action => !action.classList.contains('option-row'));
    for (const action of featured) {
        if (action.classList.contains('primary')) action.prepend(icon(profile.relation==='accepted' ? 'chats' : 'userPlus'));
    }
    const other = actions.filter(action => !featured.includes(action));
    const panel = el('div',{ class:'profile-panel' });
    const musicContext = direct ? profileMusicContext(direct.id) : null;
    const mutual = profile.mutual ?? { count:0,people:[] };
    const number = new Intl.NumberFormat(lang());
    const location = plot || (profile.relation==='accepted' ? profile.home : null);
    let activeTab = 'overview';
    const tabs = el('div',{ class:'profile-tabs',role:'group','aria-label':t('profile') },
        ...[['overview','overview'],['gifts','gifts'],['posts','profileTabPosts'],['media','profileMedia'],['music','profileMusic']].map(([value,label]) =>
            el('button',{ type:'button','data-view':value,'aria-pressed':String(value==='overview'),
                onclick:() => show(value) },t(label))));
    const pin = el('div',{ class:'profile-pinned-track',hidden:true });
    const onMap = () => {
        const match = /:([0-9]+):([0-9]+)$/.exec(location ?? '');
        if (match) status.mapFocus = { x:Number(match[1]),y:Number(match[2]) };
        closeDialog(); go('map');
    };
    const character = () => el('div',{ class:'profile-character-card' },profileOutfit(profile,'profile-summary-skin'),
        el('div',{},el('small',{ class:'section-caption' },t('profileGameCharacter')),
            el('strong',{ dir:'auto' },profile.first || titleOf(profile)),el('span',{ class:'muted' },t('profileGameAge').replace('{age}',number.format(profile.characterAge)))));
    const city = () => el('button',{ type:'button',class:'profile-location-card',onclick:onMap },icon('map',24),
        el('span',{},el('strong',{},'Neon Coast'),el('small',{ class:'muted' },t('sharedCityLocation'))),icon('arrow',20));

    function show(section) {
        activeTab = section;
        for (const control of tabs.children) control.setAttribute('aria-pressed',String(control.dataset.view===section));
        if (section==='gifts') {
            panel.replaceChildren(el('p',{class:'muted'},t('loading')));
            gifts.then(items=>{
                if (activeTab!=='gifts' || !panel.isConnected) return;
                panel.replaceChildren(social64.gallery(items,profile.id,()=>openProfile(profile.id,null,true).catch(handle)));
            });
        } else if (section==='overview') {
            const preview=el('section',{class:'overview-gifts',hidden:true});
            panel.replaceChildren(character(),preview,pin,...(location ? [city()] : []),receivedAnswers(profile.requestAnswers) ?? '');
            gifts.then(items=>{
                if (!preview.isConnected || !items.length) return;
                preview.hidden=false;
                preview.append(button(t('gifts')+' · '+number.format(items.length),()=>show('gifts'),
                    {class:'text-button',icon:'gift'}),
                    social64.gallery(items.slice(0,3),profile.id,()=>openProfile(profile.id,plot,true).catch(handle)));
            });
        } else if (section==='music') {
            if (!musicContext) {
                panel.replaceChildren(el('h3',{},t('profileSharedMusic')),el('p',{ class:'muted' },t('musicEmpty')));
                return;
            }
            const list = el('div',{ class:'profile-music-list' });
            panel.replaceChildren(list);
            const paint = music.profileList(list,musicContext);
            if (!musicContext.read) musicContext.older().then(paint).catch(error => {
                if (list.isConnected) list.replaceChildren(el('p',{ class:'form-error' },errorText(error)),
                    button(t('retry'),() => show('music')));
            });
        } else {
            const feed = el('div',{ class:'stack feed-root' });
            panel.replaceChildren(feed);
            renderFeed(feed,profile,0,section==='media').catch(handle);
        }
    }

    function draw(full,section='overview') {
        const share = actionButton('share',async () => {
            const url = new URL(window.location.pathname,window.location.origin);
            url.searchParams.set('profile',profile.id);
            if (navigator.share) {
                try { await navigator.share({ title:titleOf(profile),url:url.href }); return; }
                catch (error) { if (error.name==='AbortError') return; }
            }
            await navigator.clipboard.writeText(url.href);
            showToast(t('copied'));
        },'icon-button');
        share.replaceChildren(icon('share',21));
        share.setAttribute('aria-label',t('share'));
        const options = other.length ? button(t('more'),() => showDialog(titleOf(profile),el('div',{ class:'option-stack' },
            optionGroup(other),optionGroup(optionRow('back','chevronBack',()=>draw(full,activeTab)))),'sheet option-sheet'),{ icon:'more',iconOnly:true,class:'icon-button' }) : null;
        const cover = backgroundUrl(profile.cover);
        const coverBar = el('div',{ class:'profile-cover-tools' },
            full ? button(t('back'),() => draw(false),{ icon:'chevronBack',iconOnly:true,class:'icon-button' }) : el('span',{}),
            full ? el('span',{ class:'profile-cover-right' },share) :
                button(t('close'),closeDialog,{ icon:'close',iconOnly:true,class:'icon-button' }));
        const summary = el('section',{ class:'profile-hero' },
            el('div',{ class:'profile-hero-cover' },el('img',{ src:cover,alt:'',fetchpriority:'high' }),coverBar),
            el('div',{ class:'profile-hero-details' },
                el('div',{ class:'profile-hero-avatar-line' },el('span',{ class:'profile-hero-avatar' },avatar(profile,'hero-avatar'),
                    profile.online ? el('i',{ class:'online-dot' }) : null),el('span',{ class:'profile-xp' },icon('bolt',19),number.format(profile.xp ?? 0)+' XP')),
                el('h2',{ dir:'auto' },titleOf(profile),badge(profile)),
                el('div',{ class:'profile-hero-byline' },el('span',{ dir:'ltr' },'@'+profile.username),
                    profile.lastSeen!==null ? el('span',{ class:profile.online?'is-online':'muted' },'· ',seenLabel(profile.lastSeen,profile.online)) : null),
                profileBio(profile),
                mutual.count ? el('button',{ type:'button',class:'mutual-friends',onclick:() => showDialog(t('mutualFriends'),el('div',{ class:'stack' },
                    mutual.people.map(friend=>el('button',{ type:'button',class:'person-row',onclick:() => openProfile(friend.id).catch(handle) },person(friend))),
                    button(t('back'),() => draw(full,activeTab))),'sheet') },
                    el('span',{class:'mutual-avatars'},mutual.people.slice(0,3).map(friend=>avatar(friend))),
                    number.format(mutual.count)+' '+t('mutualFriends').toLowerCase(),icon('arrow',17)) : null,
                profile.id!==user.id || featured.length || options ? el('div',{ class:'profile-hero-actions' },
                    ...featured,profile.id!==user.id ? social64.giftButton(profile) : null,options) : null));
        showDialog(t('profile'),el('div',{ class:'profile-view profile-player' },summary,
            full ? el('div',{ class:'profile-body' },tabs,panel) :
                button(t('profileFull'),() => draw(true),{ icon:'launch',class:'text-button profile-open-full' })),
            'profile-sheet '+(full ? 'profile-expanded' : 'profile-quick'));
        gifts.then(items=>{
            if (summary.isConnected) social64.orbit(summary.querySelector('.profile-hero-avatar-line'),items,profile.id,
                ()=>openProfile(profile.id,plot,full).catch(handle));
        });
        if (full) show(section);
    }

    if (musicContext) {
        musicContext.back = () => draw(true,'music');
        api('profileTrack',undefined,{ room:direct.id }).then(result => result.message ? readRoomMessage(direct.id,result.message) : null)
            .then(result => {
                if (!result) return;
                const track = messageTrack(result.item,result.payload);
                if (!track) return;
                pin.replaceChildren(el('small',{ class:'muted' },t('profilePinnedSong')),music.card(track,musicContext));
                pin.hidden = false;
            }).catch(() => {});
    }
    draw(expanded);
}

function profileMusicContext(room) {
    const tracks = new Map(roomMusic(room).tracks().map(track=>[track.id,track]));
    let before, read = false, more = true, loading;
    return {
        get read() { return read; },
        tracks:() => [...tracks.values()].sort((a,b)=>b.created-a.created),
        hasOlder:() => more,
        older:() => loading ??= (async () => {
            if (!more) return;
            const answer = await api('messages',undefined,{ room,limit:12,...(before ? {before} : {}) });
            const items = answer.messages.filter(item => item.wrapped && !Number(item.deleted) && !tracks.has(item.id));
            for (let index=0;index<items.length;index+=3) {
                await Promise.all(items.slice(index,index+3).map(async item => {
                    try {
                        const payload = await fetchMessage(room,item);
                        const track = messageTrack(item,payload);
                        if (track) tracks.set(track.id,track);
                    } catch { /* Older keys are only available on the original device. */ }
                }));
            }
            read = true;
            before = answer.messages[0]?.seq;
            more = answer.messages.length===12;
        })().finally(() => { loading = null; }),
    };
}

async function openFriendRequest(profile,plot) {
    const { questions,version } = await api('friendPrompt',undefined,{ id:profile.id,plot });
    const request = async answers => {
        try {
            await api('friend',{ user:profile.id,action:'request',plot,answers,version });
            await openProfile(profile.id,plot);
        } catch (error) {
            if (error.message !== 'friendPromptChanged') throw error;
            showToast(t('friendPromptChanged'));
            await openFriendRequest(profile,plot);
        }
    };
    if (!questions.length) return request([]);
    const inputs = questions.map((text,index) => field(text,'answer'+index,{ maxlength:160,dir:'auto',required:false }));
    showDialog(t('request'),el('div',{ class:'stack' },
        el('p',{ class:'muted' },t('answerPrivacy')),
        form(inputs,t('request'),data=>request(questions.map((_,index)=>data['answer'+index] ?? ''))),
        button(t('back'),()=>openProfile(profile.id,plot).catch(handle))),'sheet');
}

function receivedAnswers(answers) {
    if (!answers?.length) return null;
    return el('section',{ class:'friend-answers stack' },el('h3',{},t('requestAnswers')),
        ...answers.map(item => el('div',{ class:'friend-answer' },
            el('strong',{ dir:'auto' },item.question),el('p',{ class:'muted',dir:'auto' },item.answer || t('skippedAnswer')))));
}

async function openDiscoverySettings() {
    const preferences = await api('discoverySettings');
    const intent = el('label',{ class:'field' },el('span',{},t('myDiscoveryMode')),
        el('select',{ name:'intent' },el('option',{ value:'',selected:!preferences.intent },t('noDiscoveryMode')),
            ...socialIntents.map(value=>el('option',{ value,selected:preferences.intent===value },intentLabel(value)))));
    const fields = [intent,el('p',{ class:'muted fine' },t('optionalRequestQuestions')),
        ...Array.from({ length:3 },(_,index)=>field(t('requestQuestion')+' '+(index+1),'question'+index,
            { value:preferences.questions[index] ?? '',maxlength:100,dir:'auto',required:false }))];
    showDialog(t('discoverySettings'),form(fields,t('save'),async data => {
        await api('discoverySettings',{ intent:data.intent || null,
            questions:[data.question0,data.question1,data.question2].map(value=>value ?? '') });
        applyBoot(await api('boot',undefined,{ refresh:1 }));
        closeDialog();
        showToast(t('saved'));
        if (status.tab === 'profile') render();
        else if (status.tab === 'map') refreshMapResidents?.();
    }),'sheet');
}

async function changeRelationship(profile,mode) {
    const block = mode === 'block';
    const label = t(block ? 'blockUser' : 'unfriend');
    if (!await ask(label,t(block ? 'confirmBlock' : 'confirmUnfriend'),label)) return;
    await api('socialChange',{ user:profile.id,mode });
    if (status.room) await syncRooms();
    else if (status.tab === 'contacts') render();
    else if (status.tab === 'map') refreshMapResidents?.();
    showToast(t(block ? 'userBlocked' : 'friendRemoved'));
}

async function openBlockedPeople() {
    const { people } = await api('blockedPeople');
    const items = people.map(profile => el('div',{ class:'directory-row' },
        el('span',{ dir:'auto' },titleOf(profile),badge(profile)),
        actionButton('unblock',async () => {
            await api('socialChange',{ user:profile.id,mode:'unblock' });
            await openBlockedPeople();
        })));
    showDialog(t('blockedUsers'),el('div',{ class:'stack' },...items,
        !items.length ? el('p',{ class:'muted' },t('none')) : null),'sheet');
}

function renderTweets(main,sharedSeq = null) {
    let mediaEnabled = false;
    let filter = tweetFilter;
    let before = null;
    let revision = 0;
    const reacting = new Set();
    const list = el('div',{ class:'tweet-list' });
    const more = button(t('more'),() => load({ append:true }).catch(handle),{ class:'button tweet-load-more' });
    more.hidden = true;
    const empty = el('p',{ class:'muted tweet-empty',role:'status' });
    const filters = el('div',{ class:'tweet-filters',role:'group','aria-label':t('twitter') },
        ...[['all','forYou'],['friends','friends']].map(([value,label]) =>
            el('button',{ type:'button','data-filter':value,'aria-pressed':String(value === filter),onclick:() => {
                if (filter === value) return;
                filter = tweetFilter = value;
                main.scrollTop = 0;
                before = null;
                list.replaceChildren();
                more.hidden = true;
                for (const item of filters.children) item.setAttribute('aria-pressed',String(item.dataset.filter === filter));
                load().catch(handle);
            } },t(label))));
    const compose = () => {
        const user = status.boot.user;
        const draft = tweetDraft?.owner===user.id ? tweetDraft : { owner:user.id,body:'',place:'',file:null,request:uniqueId() };
        tweetDraft = draft;
        const changed = () => { draft.request = uniqueId(); };
        const count = el('small',{ class:'muted tweet-count' },draft.body.length+' / 500');
        const editor = el('textarea',{ name:'body',maxlength:500,required:!mediaEnabled,rows:5,dir:'auto',value:draft.body,
            placeholder:t('tweetPrompt'),'aria-label':t('tweetText'),oninput:event => {
                draft.body = event.currentTarget.value;changed();count.textContent = draft.body.length+' / 500';
            } });
        const preview = el('div',{ class:'tweet-compose-preview',hidden:!draft.file });
        let previewUrl;
        const picker = el('input',{ type:'file',accept:photoTypes,class:'sr-only',onchange:event => {
            if (!event.currentTarget.files.length) return;
            draft.file = event.currentTarget.files[0];changed();paintPreview();
        } });
        function paintPreview() {
            if (previewUrl) URL.revokeObjectURL(previewUrl);
            preview.replaceChildren();preview.hidden = !draft.file;
            if (!draft.file) return;
            previewUrl = URL.createObjectURL(draft.file);
            preview.append(el('img',{ src:previewUrl,alt:t('photoPreview') }),
                button(t('removePhoto'),() => { draft.file=null;picker.value='';changed();paintPreview(); },
                    { class:'icon-button',icon:'close',iconOnly:true }));
        }
        const place = el('select',{ 'aria-label':t('tweetPublicPlace'),onchange:event => {
            draft.place=event.currentTarget.value;changed();
        } },el('option',{ value:'' },t('tweetNoPlace')),
            ...places.map(item => el('option',{ value:item.name,selected:draft.place===item.name },t(item.name))));
        const composer = form([
            el('div',{ class:'tweet-compose-author' },avatar(user),el('strong',{ dir:'auto' },titleOf(user),badge(user))),
            editor,count,mediaEnabled ? el('div',{ class:'stack' },preview,picker,
                button(t('tweetAddPhoto'),() => picker.click(),{ class:'button',icon:'photo' }),
                el('label',{ class:'field' },el('span',{},t('tweetPublicPlace')),place)) : null,
        ],t('publishTweet'),async ({ body },node) => {
            const payload = { body,request:draft.request };
            if (mediaEnabled && draft.file) {
                const picture = await photoStage(draft.file);
                payload.photo = base64(new Uint8Array(await (await picture.jpeg(1280,790000)).arrayBuffer()));
            }
            if (mediaEnabled && draft.place) payload.place = draft.place;
            if (!body.trim() && !payload.photo && !payload.place) throw new Error('tweetTextRequired');
            await api('publishTweet',payload);
            if (tweetDraft===draft) tweetDraft=undefined;
            if (node.isConnected) closeDialog();
            await load();
        });
        if (mediaEnabled) paintPreview();
        showDialog(t('newTweet'),composer,'sheet tweet-composer');
        const cleanup = () => {
            if (composer.isConnected && dialog.open) return;
            dialog.removeEventListener('close',cleanup);
            if (previewUrl) URL.revokeObjectURL(previewUrl);
        };
        dialog.addEventListener('close',cleanup);
    };
    const refresh = button(t('refreshTweets'),() => load().catch(handle),
        { class:'icon-button tweet-reload',icon:'refresh',iconOnly:true });

    function syncTweet(post) {
        const number = new Intl.NumberFormat(lang());
        const replies = t(Number(post.replies) === 1 ? 'tweetReplyCountOne' : 'tweetReplies')
            .replace('{count}',number.format(post.replies));
        const likes = t(Number(post.likes) === 1 ? 'tweetLikeCountOne' : 'tweetLikes')
            .replace('{count}',number.format(post.likes));
        for (const card of document.querySelectorAll('.tweet-card[data-tweet="'+post.seq+'"]')) {
            const like = card.querySelector('.tweet-like');
            const repost = card.querySelector('.tweet-repost');
            like.setAttribute('aria-pressed',String(Boolean(Number(post.liked))));
            repost.setAttribute('aria-pressed',String(Boolean(Number(post.reposted))));
            const label = t(Number(post.reposted) ? 'undoTweetRepost' : 'tweetRepost');
            repost.setAttribute('aria-label',label);
            repost.title = label;
            const reply = card.querySelector('.tweet-reply');
            for (const [control,value,label] of [[like,post.likes,likes],[reply,post.replies,replies],[repost,post.reposts ?? 0,t('tweetRepost')]]) {
                let count = control.querySelector('.action-count');
                if (!count) {
                    count = el('span',{ class:'action-count','aria-hidden':'true' });
                    control.append(count);
                }
                count.textContent = number.format(value);
                control.setAttribute('aria-label',control.title+' · '+label);
            }
            card.querySelector('.tweet-totals').textContent = replies+' · '+likes;
        }
    }

    async function sharePost(seq) {
        const url = new URL('./',location.href);
        url.searchParams.set('tweet',seq);
        if (navigator.share) {
            try { await navigator.share({ title:t('shareTweet'),url:url.href }); return; }
            catch (error) { if (error.name === 'AbortError') return; }
        }
        try {
            await navigator.clipboard.writeText(url.href);
            showToast(t('copied'));
        } catch {
            const field = el('input',{ value:url.href,readonly:true,dir:'ltr','aria-label':t('shareTweetLink') });
            showDialog(t('shareTweet'),el('div',{ class:'stack' },field),'sheet');
            field.focus();
            field.select();
        }
    }

    async function openThread(seq) {
        const body = el('div',{ class:'stack tweet-thread' });
        const summary = el('div',{ class:'tweet-thread-summary' },el('p',{ class:'muted',role:'status' },t('loading')));
        const responses = el('div',{ class:'tweet-replies' });
        const empty = el('p',{ class:'muted',role:'status' });
        let next = null, replyDraft;
        const older = actionButton('more',() => readReplies(next));
        older.hidden = true;
        const composer = form([el('textarea',{ name:'body',maxlength:500,required:true,rows:2,dir:'auto',
            placeholder:t('writeTweetReply'),'aria-label':t('writeTweetReply') })],t('sendTweetReply'),
        async ({ body:text },formNode) => {
            if (replyDraft?.text !== text) replyDraft = { text,id:uniqueId() };
            const { post } = await api('tweetReply',{ seq,body:text,request:replyDraft.id });
            replyDraft = null;
            formNode.reset();
            syncTweet(post);
            await readReplies();
        });
        composer.hidden = true;
        body.append(summary,composer,responses,empty,older);
        showDialog(t('tweetThread'),body,'sheet tweet-composer');

        async function deleteReply(reply) {
            if (!await ask(t('deleteTweetReply'),t('confirmDeleteTweetReply'),t('delete'))) {
                await openThread(seq);
                return;
            }
            const { post } = await api('tweetDeleteReply',{ seq,reply });
            syncTweet(post);
            await openThread(seq);
        }

        async function readReplies(before = null) {
            const thread = await api('tweetThread',undefined,{ seq,...(before ? { before } : {}) });
            if (!body.isConnected) return;
            if (!before) summary.replaceChildren(renderPost(thread.post,{ inThread:true }));
            const cards = thread.replies.map(reply => renderPost(reply,{ removeReply:deleteReply }));
            if (!before) responses.replaceChildren(...cards);
            else responses.append(...cards);
            composer.hidden = false;
            next = thread.before;
            older.hidden = !next;
            empty.textContent = responses.childElementCount ? '' : t('noTweetReplies');
            syncTweet(thread.post);
        }
        try { await readReplies(); }
        catch (error) { if (body.isConnected) summary.replaceChildren(el('p',{ class:'muted',role:'status' },errorText(error))); }
    }

    function renderPost(post,{ inThread = false, removeReply } = {}) {
        const author = { ...post,id:post.owner };
        const isReply = Boolean(removeReply);
        const remove = post.owner === status.boot.user.id ? button(t(isReply ? 'deleteTweetReply' : 'deleteTweet'),async () => {
            if (isReply) return removeReply(post.seq).catch(handle);
            if (!await ask(t('deleteTweet'),t('confirmDeleteTweet'),t('delete'))) return;
            try {
                await api('deleteTweet',{ seq:post.seq });
                await load();
            } catch (error) { handle(error); }
        },{ class:'icon-button tweet-delete',icon:'trash',iconOnly:true }) : null;
        const react = (label,symbol,kind) => button(t(label),async event => {
            const control = event.currentTarget;
            if (reacting.has(post.seq)) return;
            reacting.add(post.seq);
            control.disabled = true;
            try {
                const { post:updated } = await api(kind,{ seq:post.seq,enabled:control.getAttribute('aria-pressed')!=='true' });
                syncTweet(updated);
                if (kind === 'tweetRepost') await load();
            } catch (error) { handle(error); }
            finally {
                reacting.delete(post.seq);
                control.disabled = false;
            }
        },{ class:'icon-button '+(kind === 'tweetLike' ? 'tweet-like' : 'tweet-repost'),icon:symbol,iconOnly:true });
        const reposter = post.repostOwner ? titleOf({ first:post.repostFirst,last:post.repostLast,username:post.repostUsername }) : '';
        const place = !isReply ? places.find(item => item.name===post.place) : null;
        const locationButton = place ? button(t(place.name),() => { closeDialog();status.mapFocus={ x:place.x,y:place.y };go('map'); },{ class:'button tweet-place',icon:'map' }) : null;
        const photo = !isReply && Number(post.hasPhoto) ? 'api.php?'+new URLSearchParams({ r:'tweetPhoto',seq:post.seq }) : '';
        const media = photo ? el('div',{ class:'tweet-media-wrap' },el('button',{ class:'tweet-photo-button',type:'button','aria-label':t('photoPreview'),onclick:() => showDialog(t('photoPreview'),el('img',{ class:'tweet-photo-expanded',src:photo,alt:t('photoPreview') }),'sheet') },el('img',{ class:'tweet-media',src:photo,alt:t('photoPreview'),loading:'lazy' })),locationButton) : locationButton;
        const menu = !isReply && !remove ? button(t('more'),() => showDialog(t('more'),optionGroup(
            menuAction('profile','user',() => openProfile(post.owner),{ next:true }),
            menuAction('tweetThread','chats',() => openThread(post.seq),{ next:true }),
            menuAction('shareTweet','shareTweet',() => sharePost(post.seq))),'sheet option-sheet'),
            { class:'icon-button tweet-delete',icon:'more',iconOnly:true }) : null;
        return el('article',{ class:'tweet-card','data-tweet':isReply ? null : post.seq },
            reposter ? el('button',{ type:'button',class:'tweet-repost-note',dir:'auto',
                onclick:() => openProfile(post.repostOwner).catch(handle) },icon('repost',15),
                t('tweetRepostedBy').replace('{name}',() => reposter)) : null,
            el('button',{ type:'button',class:'tweet-author',onclick:() => openProfile(post.owner).catch(handle) },
                avatar(author),el('span',{ class:'tweet-identity' },
                    el('strong',{ dir:'auto' },titleOf(author),badge(author)),
                    el('span',{ class:'tweet-handle' },el('bdi',{ dir:'ltr' },'@' + author.username)))),
            el('div',{ class:'tweet-meta' },
                el('time',{ datetime:new Date(Number(post.created)*1000).toISOString() },roomTime(post.created)),remove ?? menu),
            el('div',{ class:'tweet-content' },post.body ? el('p',{ dir:'auto' },post.body) : null,media,
                isReply ? null : el('div',{ class:'tweet-actions' },
                    react('tweetLikeAction','heart','tweetLike'),
                    button(t('tweetReply'),() => {
                        if (inThread) dialog.querySelector('textarea[name=body]')?.focus();
                        else openThread(post.seq).catch(handle);
                    },{ class:'icon-button tweet-reply',icon:'chats',iconOnly:true }),
                    react('tweetRepost','repost','tweetRepost'),
                    button(t('shareTweet'),() => sharePost(post.seq).catch(handle),
                        { class:'icon-button tweet-share',icon:'shareTweet',iconOnly:true })),
                isReply ? null : el('div',{ class:'sr-only tweet-totals','aria-hidden':'true' })));
    }

    async function load({ append = false } = {}) {
        const request = ++revision;
        refresh.disabled = true;
        more.disabled = true;
        refresh.setAttribute('aria-busy','true');
        if (!list.childElementCount) empty.textContent = t('loading');
        try {
            const result = await api('tweets',undefined,{ filter,...(append && before ? { before } : {}) });
            if (request !== revision || !main.isConnected) return;
            before = result.before;
            mediaEnabled = Boolean(result.mediaEnabled);
            const posts = result.posts.map(post => renderPost(post));
            if (append) list.append(...posts);
            else list.replaceChildren(...posts);
            for (const post of result.posts) syncTweet(post);
            empty.textContent = list.childElementCount ? '' : t('noTweets');
            more.hidden = !before;
        } catch (error) {
            if (request !== revision || !main.isConnected) return;
            if (!list.childElementCount) empty.textContent = errorText(error);
            throw error;
        } finally {
            if (request === revision) {
                refresh.disabled = false;
                more.disabled = false;
                refresh.removeAttribute('aria-busy');
            }
        }
    }

    main.classList.add('tweet-main');
    main.addEventListener('scroll',() => main.classList.toggle('is-scrolled',main.scrollTop>3),{ passive:true });
    main.append(el('section',{ class:'tweet-page' },
        el('header',{ class:'tweet-top' },
            el('div',{ class:'tweet-heading' },el('h1',{},t('twitter')),refresh,
                button(t('newTweet'),compose,{ icon:'plus',class:'button primary tweet-new' })),
            filters),
        list,empty,more));
    load().then(() => { if (main.isConnected && !sharedSeq) main.scrollTop = viewScroll.get('tweets') ?? 0; }).catch(handle);
    if (sharedSeq) openThread(sharedSeq).catch(handle);
}

function actionButton(label, action, className = 'button') {
    return button(t(label), async event => {
        const target = event.currentTarget;
        target.disabled = true;
        try { await action(); } catch (error) { handle(error); } finally { target.disabled = false; }
    }, { class: className });
}

async function renderContacts(main) {
    main.classList.add('contacts-directory');
    const isInbox = status.contactsPane === 'requests';
    const list = el('div',{ class:'people-list directory-list' });
    const setSearch = searchInput(t('searchPeople'),{ oninput:event => find(event.target.value) });
    let entries = [], accepted = new Set(), saved = new Set();
    const find = value => renderPeople(list,entries,value,profile => {
        const open = () => (accepted.has(profile.id) ? openDirectChat(profile.id) : openProfile(profile.id)).catch(handle);
        return el('div',{ class:'directory-row' },
            el('button',{ type:'button',class:'person-row',onclick:open },person(profile,false,true),
                el('span',{ class:'directory-message-icon','aria-hidden':'true' },icon('chats',18))),
            saved.has(profile.id) ? button(t('renameContact'),() => contactEditor(profile,() => {
                closeDialog(); render();
            }),{ class:'icon-button',icon:'edit',iconOnly:true }) : null);
    });
    main.append(el('div',{ class:'view-heading' },el('h1',{},t('contacts')),
        isInbox ? null : button(t('newContact'),() => contactEditor(null,() => { closeDialog(); render(); }),
            { class:'toolbar-action button primary',icon:'plus' })));
    if (!isInbox) main.append(el('div',{ class:'search-box directory-search' },icon('search',19),setSearch));
    main.append(el('div',{ class:'contact-switch' },...['people','requests'].map((pane,index) =>
            el('button',{ type:'button','aria-pressed':String(status.contactsPane === pane),onclick:() => {
                status.contactsPane = pane;
                render();
            } },t(index ? 'requests' : 'contacts'),index ? requestsBadge() : null))));
    if (isInbox) {
        main.append(el('div',{ id:'request-inbox' }));
        paintRequests();
        await syncRequests();
        return;
    }
    const data = await api('social');
    if (!main.isConnected) return;
    const friends = data.friends.filter(profile => profile.state === 'accepted');
    accepted = new Set(friends.map(profile => profile.id));
    saved = new Set(data.contacts.map(profile => profile.id));
    entries = [...new Map([...friends,...data.contacts].map(profile => [profile.id,profile])).values()];
    main.append(el('div',{ class:'setting-group option-group directory-links' },
        status.boot.settings.groups && status.boot.settings.groupCreation ? settingRow('newGroup','people',() => openGroup().catch(handle)) : null,
        settingRow('channelDirectory','broadcast',() => roomPanels.channels().catch(handle))));
    main.append(list);
    find(setSearch.value);
}

function renderPeople(list,entries,query,row) {
    const term = query.trim().toLocaleLowerCase(lang());
    const ordered = entries.filter(person => (titleOf(person) + ' @' + person.username)
        .toLocaleLowerCase(lang()).includes(term)).sort((a,b) => titleOf(a).localeCompare(titleOf(b),lang()));
    const sections = new Map();
    for (const profile of ordered) {
        const letter = [...titleOf(profile).trim()][0]?.toLocaleUpperCase(lang()) || '#';
        const heading = /\p{L}/u.test(letter) ? letter : '#';
        if (!sections.has(heading)) sections.set(heading,[]);
        sections.get(heading).push(profile);
    }
    list.replaceChildren(...[...sections].flatMap(([heading,people]) => [
        el('h3',{ class:'directory-letter' },heading),...people.map(row),
    ]));
    if (!ordered.length) list.append(el('p',{ class:'muted directory-letter' },t('none')));
}

function contactEditor(profile,changed) {
    showDialog(t(profile?.saved || profile?.alias ? 'renameContact' : 'newContact'),
        form([field(t('username'),'username',{ value:profile ? '@'+profile.username : '',placeholder:'@username',
            readonly:Boolean(profile),maxlength:25,dir:'ltr' }),
        field(t('contactName'),'alias',{ value:profile?.alias ?? '',maxlength:60,required:false,
            placeholder:t('contactNameHint'),dir:'auto' })],t('save'),async data => {
            await api('contact',{ username:data.username.replace(/^@/,''),alias:data.alias });
            showToast(t('saved'));
            changed();
        }),'sheet');
}

function paintRequests() {
    const node = document.querySelector('#request-inbox');
    if (!node) return;
    const inbox = status.requests;
    if (!inbox) { node.textContent = t('loading'); return; }
    const cards = ['incoming','outgoing'].map((key,index) => {
        const items = inbox.items.filter(entry => entry.incoming === (index === 0));
        return el('section',{ class:'card stack' },el('h2',{},t(key)),
            items.length ? items.map(entry => el('article',{ class:'report stack' },
                el('button',{ type:'button',class:'person-row',onclick:() => openProfile(entry.id).catch(handle) },person(entry)),
                index === 0 ? receivedAnswers(entry.requestAnswers) : null,
                index === 0 ? el('div',{ class:'actions' },
                    actionButton('accept',async () => {
                        const { room } = await api('friend',{ user:entry.id,action:'accept' });
                        status.rooms = (await api('rooms')).rooms;
                        await syncRequests();
                        openRoom(room);
            },'button primary'),
                    actionButton('decline',async () => {
                        await api('friend',{ user:entry.id,action:'decline' });
                        await syncRequests();
                    })) : el('span',{ class:'muted fine' },t('pending')))) : el('p',{ class:'muted' },t('none')));
    });
    node.replaceChildren(el('div',{ class:'content-grid' },...cards));
}

async function syncRequests() {
    const id = status.boot?.user?.id;
    if (!id) return;
    const inbox = await api('requests');
    if (status.boot.user?.id !== id) return;
    if (inbox.count > (status.requests?.count ?? 0)) showToast(t('newRequest'));
    const changed = JSON.stringify(inbox.items.map(item => [item.id,item.created,item.incoming,item.requestAnswers])) !==
        JSON.stringify(status.requests?.items.map(item => [item.id,item.created,item.incoming,item.requestAnswers]));
    status.requests = inbox;
    const requestCard = document.querySelector('.chat-request-card');
    if (requestCard) requestCard.hidden = !inbox.count;
    for (const badge of document.querySelectorAll('.request-badge')) {
        badge.textContent = inbox.count > 99 ? '99+' : String(inbox.count);
        badge.hidden = inbox.count === 0;
    }
    if (changed) paintRequests();
}

function profileBanner(user) {
    const coverUrl = backgroundUrl(user.cover);
    return el('div', { class:'profile-banner' },
        el('img',{ class:'profile-cover',src:coverUrl,alt:'' }),
        el('div',{ class:'profile-avatars' },avatar(user,'hero-avatar'),profileOutfit(user,'profile-character')),
        el('div',{ class:'profile-name' },titleOf(user),badge(user)),
        el('div',{ class:'profile-identity-meta' },el('span',{ class:'profile-handle',dir:'ltr' },'@' + user.username),
            user.lastSeen !== null ? el('span',{ class:'profile-presence' + (user.online ? ' is-online' : '') },
                el('i',{}),seenLabel(user.lastSeen,user.online)) : null),
        user.intent ? el('span',{ class:'profile-discovery' },intentLabel(user.intent)) : null);
}

function profileBio(user) {
    return user.bio ? el('p',{ class:'profile-bio',dir:'auto' },user.bio) : null;
}

function seenLabel(value,online = false) {
    if (value === null || value === undefined) return '';
    if (online) return t('online');
    const seen = Number(value);
    if (!seen) return t('offline');
    const elapsed = Math.max(0,time()-seen);
    if (elapsed < 60) return t('lastSeenNow');
    const unit = elapsed < 3600 ? ['minute',60] : elapsed < 86400 ? ['hour',3600] : ['day',86400];
    return t('lastSeen') + ' ' + new Intl.RelativeTimeFormat(lang(),{ numeric:'always' })
        .format(-Math.floor(elapsed/unit[1]),unit[0]);
}

function settingRow(label,symbol,action,summary='',tone='') {
    return optionRow(label,symbol,action,{value:summary,danger:tone==='danger',next:tone!=='danger'});
}

function menuAction(label,symbol,work,options) {
    return optionRow(label,symbol,async event => {
        const control = event.currentTarget;
        if (control.disabled) return;
        control.disabled = true;
        control.setAttribute('aria-busy','true');
        try { await work(); }
        catch (error) { handle(error); }
        finally { control.disabled = false;control.removeAttribute('aria-busy'); }
    },options);
}

function openLanguage() {
    const options = [['en','English'],['fa','فارسی']];
    showDialog(t('language'), form([el('fieldset',{ class:'language-options' },
        el('legend',{ class:'sr-only' },t('language')),
        ...options.map(([value,label]) => el('label',{ class:'language-choice' },
            el('span',{ lang:value },label),el('input',{ type:'radio',name:'language',value,
                checked:lang() === value,required:true }))))],t('saveLanguage'),async data => {
        setLanguage(data.language);
        closeDialog();
        render();
    }), 'sheet');
}

function normalizeSearch(value) {
    return value.normalize('NFKC').toLowerCase().replaceAll('ي','ی').replaceAll('ك','ک').replace(/[\s\u200c]+/gu,'');
}

function renderProfile(main) {
    const user = status.boot.user;
    main.classList.add('settings-main');
    const editUsername = () => showDialog(t('username'),form([usernameField(user.username),
        el('p',{ class:'muted fine' },t('usernameHelp'))],t('save'),async data => {
        const fresh = await api('username',data);
        applyBoot(fresh);
        closeDialog();
        showToast(t('saved'));
        render();
    }),'sheet');
    const edit = () => showDialog(t('editProfile'),el('div',{ class:'stack' },
        form([...nameFields(user),el('label',{ class:'field' },el('span',{},t('profileBio')),
            el('textarea',{ name:'bio',maxlength:300,rows:3,dir:'auto',value:user.bio ?? '' }))],
        t('save'),async data => {
        applyBoot(await api('name',data));
        closeDialog();
        showToast(t('saved'));
        render();
    }),optionGroup(settingRow('username','at',editUsername),settingRow('profileBackground','photo',openCover))),'sheet');
    const group = (title,rows,searchToggle = null) => el('section',{ class:'settings-section' },
        el('div',{ class:'settings-caption-row' },el('h2',{ class:'section-caption' },t(title)),searchToggle),
        optionGroup(rows));
    const searchPanel = el('div',{ class:'search-box settings-search',hidden:true },icon('search',19));
    const search = searchInput(t('searchSettings'),{ oninput:event => {
        const phrase = normalizeSearch(event.target.value);
        let count = 0;
        for (const section of main.querySelectorAll('.settings-section')) {
            let visible = 0;
            for (const row of section.querySelectorAll('.setting-row')) {
                row.hidden = !normalizeSearch(row.textContent).includes(phrase);
                if (!row.hidden) visible++;
            }
            section.hidden = !visible && !section.contains(searchToggle);count += visible;
        }
        empty.hidden = Boolean(count);
    } });
    searchPanel.append(search);
    const empty = el('p',{ class:'muted settings-empty',hidden:true },t('noSettingMatches'));
    const searchToggle = button(t('searchSettings'),() => {
        searchPanel.hidden = !searchPanel.hidden;
        searchToggle.setAttribute('aria-expanded',String(!searchPanel.hidden));
        if (!searchPanel.hidden) search.focus();
        else { search.value='';search.dispatchEvent(new Event('input')); }
    },{ class:'icon-button settings-search-toggle',icon:'search',iconOnly:true });
    searchToggle.setAttribute('aria-expanded','false');
    main.append(el('div',{ class:'settings-page' },
        el('header',{ class:'view-heading' },el('h1',{},t('settings')),
            button(t('editProfile'),edit,{ icon:'edit',class:'toolbar-action' })),
        el('section',{ class:'settings-identity' },profileBanner(user),profileBio(user),profileStats(user)),
        searchPanel,empty,
        group('accountHeading',[
            settingRow('username','at',editUsername,'@'+user.username),
            settingRow('profilePhoto','camera',openAvatar),
            settingRow('profileBackground','photo',openCover),
            settingRow('chooseCharacter','person',() => go('market')),
            settingRow('inviteFriends','userplus',() => openReferrals().catch(handle)),
            settingRow('discoverySettings','map',() => openDiscoverySettings().catch(handle)),
            settingRow('language','globe',openLanguage,lang() === 'fa' ? 'فارسی' : 'English')
        ],searchToggle),
        group('preferencesHeading',[
            settingRow('contacts','people',() => go('contacts')),
            settingRow('channelDirectory','broadcast',()=>roomPanels.channels().catch(handle)),
            settingRow('notifications','bell',() => openNotifications().catch(handle)),
            settingRow('dataStorage','storage',() => openDataStorage().catch(handle)),
            settingRow('myNfts','gift',()=>social64.mine().catch(handle)),
            settingRow('savedMusic','music',() => music.showLibrary({ saved:true,tracks:() => [] }).catch(handle)),
            settingRow('profilePosts','photo',() => openOwnFeed(user))
        ]),
        group('securityHeading',[
            settingRow('privacySecurity','shield',() => openSecurity().catch(handle)),
            settingRow('deviceKey','lock',async () => {
                if (!status.key) return showToast(t('loading'));
                showDialog(t('deviceKey'),el('code',{ dir:'ltr' },await fingerprint(status.key.publicKey)));
            })
        ]),
        group('moreHeading',[
            settingRow(user.moves < status.boot.settings.homeMoves ? 'changeHome' : 'map','map',() => {
                status.move = user.moves < status.boot.settings.homeMoves;
                status.tab = 'map';
                render();
            }),
            user.admin ? settingRow('admin','settings',() => go('admin')) : null,
            user.admin ? settingRow('adminPortal','launch',() => location.assign('https://admin.teenista.me/')) : null,
            settingRow('teenistaBlog','feather',() => location.assign('https://blog.teenista.me/'))
        ]),
        group('sessionHeading',[settingRow('logout','logout',signOut,'','danger')]),
        el('p',{ class:'muted fine app-version' },t('appVersion'),' ',appVersion)));
}

async function openSecurity() {
    const data = await api('privacy');
    const toggle = (key,label) => el('label',{ class:'toggle' },
        el('input',{ type:'checkbox',name:key,checked:data[key] }),t(label));
    const body = el('div',{ class:'stack' },
        form([toggle('hidePresence','hidePresence'),toggle('acceptRequests','allowRequests'),
            el('label',{ class:'field' },el('span',{},t('postVisibility')),
                el('select',{ name:'scope' },...['everyone','friends'].map(scope => el('option',
                    { value:scope,selected:data.scope === scope },t(scope)))))],t('save'),async values => {
            await api('privacy',{ hidePresence:values.hidePresence === 'on',
                acceptRequests:values.acceptRequests === 'on',scope:values.scope });
            applyBoot(await api('boot',undefined,{ refresh:1 }));
            showToast(t('saved'));
        }),
        optionGroup(
            settingRow('activeSessions','devices',() => openSessions().catch(handle)),
            settingRow('blockedUsers','block',() => openBlockedPeople().catch(handle)),
            settingRow('twoStep','lock',() => openPassword(data),t(data.twoStep ? 'enabled' : 'disabled'))),
        el('p',{ class:'muted fine' },t('privacyCopy')));
    showDialog(t('privacySecurity'),body,'sheet');
}

function supportsPush() {
    return 'serviceWorker' in navigator && 'Notification' in window && ('PushManager' in window || 'pushManager' in (window.ServiceWorkerRegistration?.prototype ?? {}));
}

function pushPreference(user) {
    return 'gap-push-preference:' + user;
}

function paintPushEnrollment(enabled = false) {
    const control = document.querySelector('.push-enrollment');
    const user = status.boot?.user?.id;
    if (control && user) {
        control.hidden = false;
        control.toggleAttribute('data-attention',supportsPush() && !enabled && localStorage.getItem(pushPreference(user)) !== 'off');
    }
}

async function pushContext() {
    let worker = await navigator.serviceWorker.getRegistration();
    if (!worker?.active) worker=await Promise.race([navigator.serviceWorker.ready,
        new Promise(resolve=>setTimeout(()=>resolve(null),4500))]);
    const subscription = worker?.active ? await worker.pushManager.getSubscription() : null;
    const digest = subscription ? await crypto.subtle.digest('SHA-256',new TextEncoder().encode(subscription.endpoint)) : null;
    const endpoint = digest ? Array.from(new Uint8Array(digest),byte => byte.toString(16).padStart(2,'0')).join('') : '';
    const state = await api('pushSettings',undefined,{ endpoint });
    return { worker,subscription,state };
}

async function registerPush(user,{ worker,subscription,state }) {
    if (status.boot?.user?.id !== user || !state.key || !worker?.active) throw new Error('pushUnavailable');
    const key = Uint8Array.from(atob(state.key.replaceAll('-','+').replaceAll('_','/')),value => value.charCodeAt(0));
    const previousKey = new Uint8Array(subscription?.options?.applicationServerKey ?? 0);
    const sameKey = subscription && !state.expired && (!previousKey.length ||
        (previousKey.length === key.length && previousKey.every((value,index) => value === key[index])));
    if (sameKey && state.matches && state.language === lang()) return;
    if (subscription && !sameKey) await subscription.unsubscribe();
    const selected = sameKey ? subscription : await worker.pushManager.subscribe({ userVisibleOnly:true,applicationServerKey:key });
    if (status.boot?.user?.id !== user) return;
    const {endpoint}=selected;
    const encode=name=>base64(new Uint8Array(selected.getKey(name))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
    await api('pushSubscription',{enabled:true,language:lang(),subscription:{endpoint,p256dh:encode('p256dh'),auth:encode('auth')}});
}

function repairPush() {
    const user = status.boot?.user?.id;
    if (!user || !supportsPush() || Notification.permission !== 'granted' ||
        localStorage.getItem(pushPreference(user)) === 'off') return;
    if (repairingPush) return repairingPush;
    repairingPush = (async () => {
        const context = await pushContext();
        if (status.boot?.user?.id !== user || localStorage.getItem(pushPreference(user)) === 'off' ||
            (!context.state.registered && !context.subscription && localStorage.getItem(pushPreference(user)) !== 'on')) return;
        await registerPush(user,context);
        if (status.boot?.user?.id !== user || localStorage.getItem(pushPreference(user)) === 'off') return;
        localStorage.setItem(pushPreference(user),'on');
        paintPushEnrollment(true);
    })().catch(() => {}).finally(() => { repairingPush = null; });
    return repairingPush;
}

async function openNotifications() {
    if (!supportsPush()) {
        return showDialog(t('notifications'),el('p',{},t('pushUnsupported')),'sheet');
    }
    const user = status.boot.user.id;
    const context = await pushContext();
    if (!context.state.key || !context.worker?.active) {
        return showDialog(t('notifications'),el('p',{},t('pushUnavailable')),'sheet');
    }
    const enabled = context.state.matches && !context.state.expired && Notification.permission === 'granted';
    const switchPush = actionButton(enabled ? 'disableNotifications' : 'enableNotifications',async () => {
        if (enabled) {
            const previous = localStorage.getItem(pushPreference(user));
            localStorage.setItem(pushPreference(user),'off');
            await repairingPush;
            try { await api('pushSubscription',{ enabled:false }); }
            catch (error) {
                if (previous === null) localStorage.removeItem(pushPreference(user));
                else localStorage.setItem(pushPreference(user),previous);
                throw error;
            }
            const subscription = await context.worker.pushManager.getSubscription();
            await subscription?.unsubscribe().catch(() => {});
            paintPushEnrollment();
        } else {
            if (Notification.permission !== 'granted' && await Notification.requestPermission() !== 'granted') {
                throw new Error('pushPermission');
            }
            // Use the prepared context while the permission gesture is still active.
            if (repairingPush) await repairingPush;
            await registerPush(user,context);
            localStorage.setItem(pushPreference(user),'on');
            paintPushEnrollment(true);
        }
        await openNotifications();
    },'button primary');
    showDialog(t('notifications'),el('div',{ class:'stack' },
        el('p',{ class:'muted' },t(enabled ? 'pushEnabledCopy' : 'pushDisabledCopy')),
        enabled ? actionButton('pushTest',async()=>{
            await api('pushTest',{});
            showToast(t('pushQueued'));
        }) : null,switchPush),'sheet');
}

async function openPushTarget(hash = location.hash) {
    if (!status.boot?.user?.home || (!installed() && !status.browserPreview)) return;
    if (hash==='#gap-requests' || hash==='#gap-chats') {
        history.replaceState(null,'',location.pathname+location.search);
        closeDialog();
        if (hash==='#gap-requests') status.contactsPane = 'requests';
        go(hash==='#gap-requests' ? 'contacts' : 'chats');
        return;
    }
    const room = hash.match(/^#gap-chat=([a-f0-9]{32})$/)?.[1];
    if (room) {
        history.replaceState(null,'',location.pathname+location.search);
        status.rooms = (await api('rooms')).rooms;
        if (status.rooms.some(item=>item.id===room)) {
            closeDialog();
            openRoom(room);
        }
    }
}

function openCover() {
    closeDialog();
    go('market',false,'backgrounds');
}

async function openSessions() {
    const { sessions } = await api('sessions');
    const current = sessions.find(session => session.current);
    const others = sessions.filter(session => !session.current);
    const item = session => {
        const [browser,system] = session.label.split(' · ');
        return el('article',{ class:'device-row' },
            el('div',{ class:'device-symbol' },icon(/Android|iOS/i.test(system ?? '') ? 'phone' : 'desktop',23)),
            el('div',{ class:'device-details' },el('strong',{ dir:'auto' },system || browser),
                system ? el('span',{ dir:'auto' },browser) : null,
                el('span',{ class:session.current ? 'is-online fine' : 'muted fine' },
                    session.current ? t('thisDevice') : seenLabel(session.touched))),
            session.current ? null : actionButton('endSession',async () => {
                if (!await ask(t('endSession'),t('confirmEndSession'),t('endSession'))) return openSessions();
                await api('revokeSession',{ id:session.id });
                await openSessions();
            },'button device-end'));
    };
    const linkDevice = () => showDialog(t('addDevice'),el('div',{ class:'stack' },
        el('p',{ class:'muted' },t('linkDeviceHelp')),
        el('code',{ dir:'ltr' },new URL('./',location.href).href),
        actionButton('copyLink',async () => {
            await navigator.clipboard.writeText(new URL('./',location.href).href);
            showToast(t('copied'));
        }),button(t('back'),() => openSessions().catch(handle))),'sheet');
    showDialog(t('activeSessions'),el('div',{ class:'stack devices-page' },
        el('div',{ class:'devices-intro' },icon('desktop',46),el('p',{ class:'muted' },t('devicesHelp')),
            button(t('addDevice'),linkDevice,{ class:'button primary',icon:'plus' })),
        el('h3',{},t('thisDevice')),current ? optionGroup(item(current),
            others.length ? settingRow('endOthers','trash',async () => {
                if (!await ask(t('endOthers'),t('confirmEndOthers'),t('endOthers'))) return openSessions();
                try { await api('revokeOthers',{}); await openSessions(); } catch (error) { handle(error); }
            },'','danger') : null) : null,
        el('h3',{},t('otherSessions')),
        others.length ? optionGroup(others.map(item)) : el('p',{ class:'muted' },t('none')),
        button(t('back'),() => openSecurity().catch(handle))),'sheet devices-sheet');
}

function openPassword(data) {
    const passwordField = (label,name,current = false) => field(t(label),name,{
        type:'password',minlength:current ? 1 : 12,maxlength:72,
        autocomplete:current ? 'current-password' : 'new-password',
    });
    const turnOff = () => showDialog(t('disableTwoStep'),form([passwordField('currentPassword','current',true)],
        t('disableTwoStep'),async input => {
            await api('setSecondStep',{ current:input.current,disable:true });
            showToast(t('saved'));
            await openSecurity();
        }),'sheet');
    showDialog(t('twoStep'),el('div',{ class:'stack' },
        el('p',{ class:'muted' },t('twoStepHelp')),
        form([...(data.twoStep ? [passwordField('currentPassword','current',true)] : []),
            passwordField('password','password'),passwordField('confirmPassword','confirm')],t('save'),async input => {
            await api('setSecondStep',input);
            showToast(t('saved'));
            await openSecurity();
        }),
        data.twoStep ? button(t('disableTwoStep'),turnOff) : null,
        button(t('back'),() => openSecurity().catch(handle))),'sheet');
}

function photoUrl(id) {
    return 'api.php?' + new URLSearchParams({ r:'feedPhoto',id });
}

function openOwnFeed(profile) {
    const root = el('div',{ class:'stack feed-root' });
    showDialog(t('profilePosts'),root,'profile-sheet');
    renderFeed(root,profile).catch(handle);
}

function composeStory(profile,returnToFeed = false) {
    const placeholder = el('div',{ class:'story-pick-empty' },icon('photo',38),el('strong',{},t('chooseStoryPhoto')));
    const stage = el('div',{ class:'story-editor-preview studio-preview' },placeholder);
    const tools = el('div',{ class:'story-photo-tools' });
    let pending;
    let revision = 0;
    const input = el('input',{ class:'sr-only',type:'file',name:'photo',required:true,
        accept:photoTypes,
        onchange:event => {
            const photo = event.target.files[0];
            const current = ++revision;
            stage.replaceChildren(photo ? el('span',{},t('loading')) : placeholder);
            tools.replaceChildren();
            pending = photo ? photoStage(photo).then(editor => {
                if (current !== revision || !stage.isConnected) return null;
                stage.replaceChildren(editor.canvas);
                tools.replaceChildren(editor.tools);
                return editor;
            }).catch(error => {
                if (current === revision && stage.isConnected) {
                    input.value = '';
                    stage.replaceChildren(placeholder);
                    handle(error);
                }
                return null;
            }) : null;
        } });
    const sticker = createStickerInput();
    const publish = form([
        stage,el('div',{ class:'studio-bar' },input,
            button(t('chooseStoryPhoto'),() => input.click(),{ class:'button',icon:'photo' }),tools),
        el('label',{ class:'field' },el('span',{},t('storyCaption')),
            el('textarea',{ name:'body',maxlength:1000,rows:2,dir:'auto',placeholder:t('storyCaption') })),
        sticker.root,
        el('label',{ class:'story-save-post toggle' },el('input',{ type:'checkbox',name:'savePost' }),
            el('span',{},el('strong',{},t('saveStoryPost')),el('small',{},t('saveStoryPostHelp')))),
    ],t('publish'),async (data,node) => {
        const editor = await pending;
        if (!editor || !node.isConnected) throw new Error('avatarInvalid');
        const jpeg = await editor.jpeg(1280,790_000);
        const photo = base64(new Uint8Array(await jpeg.arrayBuffer()));
        await api('publishItem',{ kind:'story',body:data.body ?? '',photo,savePost:data.savePost === 'on',
            sticker:sticker.read(data) });
        await syncStoryTray().catch(handle);
        showToast(t('published'));
        if (node.isConnected) {
            if (returnToFeed) openOwnFeed(profile);
            else closeDialog();
        }
    });
    showDialog(t('newStory'),publish,'studio-sheet story-editor');
}

async function showLikers(id,profile,page = 0) {
    const result = await api('postLikes',undefined,{ id,page });
    showDialog(t('postLikes'),el('div',{ class:'stack' },
        result.users.length ? result.users.map(user => person(user)) : el('p',{ class:'muted' },t('none')),
        el('div',{ class:'actions' },button(t('back'),() => page ?
            showLikers(id,profile,page-1).catch(handle) : openOwnFeed(profile)),
        result.users.length === 30 ? actionButton('more',() => showLikers(id,profile,page+1)) : null)),
    'sheet');
}

function showStory(profile,stories,index) {
    const story = stories[index];
    const own = profile.id === status.boot.user.id;
    if (!story) return;
    const poll = story.sticker === 'poll' ? createInlinePoll(story.id,api,handle) : null;
    const interactive = Boolean(story.sticker);
    const picture = el('img',{ class:'story-photo',src:photoUrl(story.id),alt:t('storyPhoto') });
    picture.addEventListener('error',() => {
        picture.replaceWith(el('p',{ class:'muted' },t('missing')));
    },{ once:true });
    storyResume.set(profile.id,story.id);
    const advance = () => {
        storySeen.add(story.id);
        paintStoryTray();
        if (index+1<stories.length) showStory(profile,stories,index+1);
        else { storyResume.delete(profile.id);closeDialog(); }
    };
    const segments = stories.map((_,position) => el('progress',{ max:1,value:position < index || (position === index && interactive) ? 1 : 0,
        'aria-label':t('stories') + ' ' + (position+1) }));
    const canReply = !own && (status.stories.some(entry => entry.profile.id === profile.id) ||
        status.rooms.some(room => room.peer === profile.id) || profile.relation === 'accepted');
    const response = canReply ? el('input',{ class:'story-reply',name:'reply',maxlength:1000,dir:'auto',
        placeholder:t('replyPrivately'),'aria-label':t('replyPrivately'),required:true }) : null;
    const send = canReply ? el('button',{ type:'submit',class:'icon-button story-send',
        'aria-label':t('send'),title:t('send') },icon('plane',20)) : null;
    const interact = () => {
        const panel = createInteractionPanel(story.id,api,{ actionButton,form,handle,badge,back:()=>showStory(profile,stories,index) });
        showDialog(t('storyInteractions'),panel.root,'sheet');
        panel.load().catch(error => {
            if (panel.root.isConnected) panel.root.querySelector('.interaction-content').textContent = errorText(error);
        });
    };
    const frame = el('section',{ class:'story-frame',tabindex:0,onkeydown:event => {
        if (event.target === response) return;
        if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
            event.preventDefault();
            if ((event.key === 'ArrowRight') !== (lang() === 'fa')) advance();
            else if (index > 0) showStory(profile,stories,index-1);
        }
    } },
    el('div',{ class:'story-frame-top' },el('div',{ class:'story-progress' },...segments),
        el('div',{ class:'story-byline' },avatar(profile),
            el('div',{},el('strong',{ dir:'auto' },titleOf(profile),badge(profile)),
                el('time',{},roomTime(story.created))),
            button(t('close'),() => closeDialog(),{ class:'icon-button dialog-close',icon:'close',iconOnly:true }))),
    el('div',{ class:'story-viewport' },picture,
        index > 0 ? el('button',{ type:'button',class:'story-hit story-prev','aria-label':t('back'),
            onclick:() => showStory(profile,stories,index-1) },el('span',{},icon('back',17))) : null,
        el('button',{ type:'button',class:'story-hit story-next','aria-label':t('next'),onclick:advance },
            el('span',{},icon('arrow',17))),
        story.body ? el('p',{ class:'story-caption',dir:'auto' },story.body) : null),
    el('div',{ class:'story-lower' },poll?.root,el('form',{ class:'story-footer',onsubmit:async event => {
        event.preventDefault();
        const text = response?.value.trim();
        if (!text || send.disabled) return;
        send.disabled = true;
        try {
            const { room } = await api('direct',{ user:profile.id });
            await sendContent(room,{ type:'text',text,storyReply:String(story.body || t('storyPhoto')).slice(0,200) },
                undefined,uniqueId(),false);
            response.value = '';
            showToast(t('sent'));
        } catch (error) { handle(error); }
        finally { send.disabled = false; }
    } },canReply ? el('div',{ class:'story-reply-line' },response,send) : null,
        el('div',{ class:'story-actions' },likeButton(story),
        button(t(story.sticker==='poll' ? 'storyPoll' : story.sticker==='question' ? 'storyQuestion' : 'storyInteractions'),
            interact,{ class:'icon-button story-interact',icon:'spark',iconOnly:true }),
        own ? actionButton('delete',async () => {
            if (!await ask(t('delete'),t('confirmPublicationDelete'),t('delete'))) return showStory(profile,stories,index);
            await api('deleteItem',{ id:story.id });
            closeDialog();
            await syncStoryTray();
        }) : null,
        button(t('profile'),() => own ? openOwnFeed(profile) : openProfile(profile.id).catch(handle),
            { class:'icon-button',icon:'user',iconOnly:true })))));
    showDialog(t('stories'),frame,'story-sheet story-viewer');
    poll?.load();
    if (interactive) return;
    let remaining = 9000;
    let previous = performance.now();
    let pressed = false;
    frame.addEventListener('pointerdown',() => { pressed = true; });
    const release = () => { pressed = false; };
    window.addEventListener('pointerup',release);
    window.addEventListener('pointercancel',release);
    const tick = now => {
        if (!frame.isConnected || !dialog.open) {
            window.removeEventListener('pointerup',release);
            window.removeEventListener('pointercancel',release);
            return;
        }
        if (!document.hidden && document.activeElement !== response && !pressed && picture.complete) {
            remaining -= Math.min(60,now-previous);
            segments[index].value = 1 - remaining / 9000;
        }
        previous = now;
        if (remaining <= 0) advance();
        else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
}

function likeButton(post) {
    let liked = Boolean(Number(post.liked));
    const count = el('span',{},post.likes ?? 0);
    const like = el('button',{ type:'button',class:'button post-like','aria-pressed':String(liked),
        'aria-label':t('likePost'),title:t('likePost'),onclick:async () => {
            like.disabled = true;
            try {
                const answer = await api('likePost',{ id:post.id,liked:!liked });
                liked = !liked;
                post.liked = liked ? 1 : 0;
                post.likes = answer.likes;
                like.setAttribute('aria-pressed',String(liked));
                count.textContent = answer.likes;
            } catch (error) { handle(error); }
            finally { like.disabled = false; }
        } },icon('heart',17),count);
    return like;
}

function openPost(profile,post) {
    const own = profile.id === status.boot.user.id;
    showDialog(t('profilePosts'),el('article',{ class:'stack gallery-item-view' },
        el('div',{ class:'actions' },person(profile),el('time',{ class:'muted fine' },roomTime(post.created))),
        Number(post.photo) ? el('img',{ class:'post-photo',src:photoUrl(post.id),alt:t('postPhoto') }) : null,
        post.body ? el('p',{ class:'post-text',dir:'auto' },post.body) : null,
        el('div',{ class:'actions' },likeButton(post),
            own ? actionButton('postLikes',() => showLikers(post.id,profile)) : null,
            own ? actionButton('delete',async () => {
                if (!await ask(t('delete'),t('confirmPublicationDelete'),t('delete'))) return openPost(profile,post);
                await api('deleteItem',{ id:post.id });
                openOwnFeed(profile);
            }) : null,
            button(t('back'),() => own ? openOwnFeed(profile) : openProfile(profile.id).catch(handle)))),'sheet post-view');
}

async function renderFeed(root,profile,page = 0,photosOnly = false) {
    root.replaceChildren(el('p',{ class:'muted' },t('loading')));
    const result = await api('profileFeed',undefined,{ id:profile.id,page });
    if (!root.isConnected) return;
    const own = profile.id === status.boot.user.id;
    if (!result.visible) {
        root.replaceChildren(el('p',{ class:'muted' },t('friendsOnlyFeed')));
        return;
    }
    const posts = photosOnly ? result.posts.filter(post => Number(post.photo)) : result.posts;
    const postCards = posts.map(post => el('button',{ type:'button',class:'gallery-tile',
        'aria-label':t('openPost')+' · '+roomTime(post.created),onclick:() => openPost(profile,post) },
        Number(post.photo) ? el('img',{ src:photoUrl(post.id),alt:'',loading:'lazy' }) :
            el('span',{ class:'gallery-text',dir:'auto' },post.body),
        el('span',{ class:'gallery-likes' },icon('heart',13),post.likes)));
    const actions = own && !photosOnly ? [button(t('newStory'),() => composeStory(profile,true),
        { icon:'photo',class:'button primary' })] : [];
    root.replaceChildren(...[...actions,
        photosOnly ? null : el('section',{ class:'stack' },el('h2',{},t('stories')),
            result.stories.length ? el('div',{ class:'story-strip' },...result.stories.map((story,index) =>
                el('button',{ type:'button',class:'story-preview','aria-label':t('storyPhoto')+' '+(index+1),
                    onclick:() => showStory(profile,result.stories,index) },
                el('img',{ src:photoUrl(story.id),alt:'',loading:'lazy' })))) : el('p',{ class:'muted fine' },t('none'))),
        el('section',{ class:'stack' },el('h2',{},t(photosOnly ? 'profileMedia' : 'profilePosts')),
            postCards.length ? el('div',{ class:'post-gallery' },...postCards) : null,
            !postCards.length ? el('p',{ class:'muted fine' },t('none')) : null,
            page > 0 || result.total > (page+1)*20 ? el('div',{ class:'actions' },
                page > 0 ? actionButton('back',() => renderFeed(root,profile,page-1,photosOnly)) : null,
                result.total > (page+1)*20 ? actionButton('more',() => renderFeed(root,profile,page+1,photosOnly)) : null) : null)].filter(Boolean));
}

function openAvatar() {
    const user = status.boot.user;
    const input = el('input',{ type:'file',class:'sr-only',tabindex:-1,accept:photoTypes });
    const choose = button(t('pickProfilePhoto'),() => input.click(),{ class:'button primary',icon:'photo' });
    const controls = el('div',{ class:'stack avatar-picker' },avatar(user,'hero-avatar'),input,choose,
        user.avatar ? actionButton('removePhoto',async () => {
            if (!await ask(t('removePhoto'),t('confirmPhotoRemoval'),t('delete'))) return;
            applyBoot(await api('avatar',{ remove:true }));
            closeDialog();
            render();
        }) : null);
    input.addEventListener('change',async () => {
        const file = input.files[0];
        if (!file) return;
        input.value = '';
        choose.disabled = true;
        try {
            const editor = await makeAvatarEditor(file,async (image,thumb) => {
                try {
                    applyBoot(await api('avatar',{ image,thumb:thumb ?? undefined }));
                    closeDialog();
                    showToast(t('saved'));
                    render();
                } catch (error) { handle(error); }
            },() => openAvatar());
            if (!controls.isConnected || !dialog.open) { editor.dispose(); return; }
            showDialog(t('cropPhoto'),editor.root,'studio-sheet avatar-sheet');
            const cleanup = () => {
                if (editor.root.isConnected && dialog.open) return;
                editor.dispose();
                dialog.removeEventListener('close',cleanup);
            };
            dialog.addEventListener('close',cleanup);
        } catch (error) { handle(error); }
        finally { choose.disabled = false; }
    });
    showDialog(t('profilePhoto'),controls,'sheet avatar-chooser');
}

function rememberReadingPosition() {
    const scroll = document.querySelector('#message-scroll');
    const list = document.querySelector('#messages');
    if (!status.room || offlineMode || !scroll?.clientHeight || list?.getAttribute('aria-busy')!=='false') return;
    const top = scroll.getBoundingClientRect().top;
    const heights = new Map();
    const atEnd = !historyGap && scroll.scrollHeight-scroll.scrollTop-scroll.clientHeight<48;
    let anchor;
    for (const node of list.querySelectorAll('.message[data-entry]')) {
        const rect = node.getBoundingClientRect();
        heights.set(node.dataset.entry,rect.height);
        if (!atEnd && !anchor && rect.bottom>top) {
            anchor = { id:node.dataset.entry,seq:messageCache.get(node.dataset.entry).item.seq,offset:rect.top-top };
        }
    }
    readingPositions.delete(status.room);
    readingPositions.set(status.room,{ anchor,heights,width:scroll.clientWidth });
    if (readingPositions.size>12) readingPositions.delete(readingPositions.keys().next().value);
}

// Preserve the sidebar DOM, its scroll position, stories and search when only the thread changes.
function switchConversation() {
    const main = document.querySelector('#main.chat-main');
    if (!main || !main.querySelector('#chat-stage')) return render();
    closeRoomSwipe?.();
    const opened = Boolean(status.room || channelSurface);
    main.classList.toggle('has-room',opened);
    main.parentElement.classList.toggle('chat-list-shell',!opened);
    if (!opened) {
        main.classList.remove('chat-visual-viewport','chat-keyboard-open');
        main.style.removeProperty('--chat-viewport-height');
        main.style.removeProperty('--chat-viewport-top');
        music.mountMini(main.parentElement,true);
    }
    updateRooms();
    updateStage();
    if (opened) updateChatViewport();
    else document.querySelector('#rooms').scrollTop = roomsScroll;
    updateAppViewport();
    scheduleNavigation();
    if (!offlineMode) syncRooms().catch(handle);
}

function openRoom(id,remember=true) {
    if (remember) rememberReadingPosition();
    const leavingChannel = Boolean(channelSurface);
    channelSurface = undefined;
    roomPanels.cancelChannel();
    const changed = status.tab === 'chats' && (status.room !== id || leavingChannel);
    if (recording && status.room !== id) recording.cancel?.();
    const previousList = document.querySelector('#rooms');
    if (previousList?.clientHeight) roomsScroll = previousList.scrollTop;
    status.tab = 'chats';
    status.room = id;
    olderBefore = null;
    historyGap = false;
    historyRevision++;
    messageClock = undefined;
    allowScroll = true;
    messageCache.clear();
    chatGeneration++;
    updateVisit();
    switchConversation();
    if (changed) {
        document.querySelector(id ? '.chat-sidebar' : '#chat-stage')?.classList.remove('chat-enter');
        document.querySelector(id ? '#chat-stage' : '.chat-sidebar')?.classList.add('chat-enter');
    }
    if (!offlineMode && id && Number(status.rooms.find(room => room.id === id)?.marked)) {
        api('roomPreference',{ room:id,mode:'read' }).then(syncRooms).catch(handle);
    }
}

async function openGroup() {
    const data = await api('social');
    const friends = data.friends.filter(profile => profile.state === 'accepted');
    const selected = new Set();
    let name = '',photo;
    const stepTwo = () => {
        const upload = el('input',{ type:'file',accept:'image/png,image/jpeg,image/webp',class:'sr-only',
            'aria-label':t('groupPhoto') });
        const groupInfo = el('div',{ class:'group-info' },el('label',{ class:'group-photo-choice' },
            upload,photo ? el('img',{ src:'data:image/jpeg;base64,' + photo,alt:'' }) : icon('photo',23)),
        field(t('groupName'),'name',{ value:name,maxlength:80,placeholder:t('groupName') }));
        upload.addEventListener('change',async () => {
            const file = upload.files[0];
            if (!file) return;
            name = groupInfo.querySelector('[name=name]').value;
            try {
                const editor = await makeAvatarEditor(file,async image => { photo = image; stepTwo(); },stepTwo);
                if (!groupInfo.isConnected) { editor.dispose(); return; }
                showDialog(t('cropPhoto'),editor.root,'sheet avatar-sheet');
                const dispose = () => {
                    if (editor.root.isConnected && dialog.open) return;
                    editor.dispose();
                    dialog.removeEventListener('close',dispose);
                };
                dialog.addEventListener('close',dispose);
            } catch (error) { handle(error); }
        });
        showDialog(t('newGroup'),el('div',{ class:'stack group-wizard' },
            form([groupInfo,el('div',{ class:'setting-group group-members' },...friends
                .filter(profile => selected.has(profile.id)).map(profile => el('div',{ class:'group-member' },person(profile,false,true))))],
            t('createGroup'),async values => {
                const result = await api('group',{ name:values.name,users:[...selected],photo });
                status.rooms = (await api('rooms')).rooms;
                closeDialog();
                openRoom(result.room);
            }),
            button(t('back'),() => { name = groupInfo.querySelector('[name=name]').value; stepOne(); })),
        'sheet group-sheet');
    };
    const stepOne = () => {
        const list = el('div',{ class:'people-list directory-list group-picker' });
        const count = el('span',{ class:'muted fine group-count','aria-live':'polite' });
        const next = button(t('next'),stepTwo,{ class:'button primary' });
        const search = searchInput(t('groupFriends'),{
            oninput:() => update() });
        const update = () => {
            count.textContent = t('selectedMembers') + ' ' + selected.size + ' / 15';
            next.disabled = selected.size === 0;
            renderPeople(list,friends,search.value,profile => el('label',{ class:'group-person' },
                el('input',{ type:'checkbox',checked:selected.has(profile.id),onchange:event => {
                    if (event.target.checked && selected.size===15) {
                        event.target.checked = false;
                        showToast(t('groupLimit'));
                        return;
                    }
                    if (event.target.checked) selected.add(profile.id);
                    else selected.delete(profile.id);
                    count.textContent = t('selectedMembers') + ' ' + selected.size + ' / 15';
                    next.disabled = selected.size === 0;
                } }),person(profile,false,true)));
        };
        update();
        showDialog(t('newGroup'),el('div',{ class:'stack group-wizard' },
            el('div',{ class:'actions group-top' },count,next),
            el('div',{ class:'search-box' },icon('search',17),search),list),'sheet group-sheet');
    };
    stepOne();
}

async function newMessage() {
    const data = await api('social');
    status.rooms = (await api('rooms')).rooms;
    const rooms = new Map(status.rooms.filter(room => room.peer).map(room => [room.peer,room]));
    const people = [...new Map([...data.contacts,...data.friends.filter(profile => profile.state === 'accepted')]
        .map(profile => [profile.id,profile])).values()];
    const results = el('div',{ class:'compose-results' });
    const update = query => {
        const matches = people.filter(profile => (titleOf(profile) + ' @' + profile.username).toLowerCase().includes(query));
        results.replaceChildren(...matches.map(profile => el('button',{ type:'button',class:'compose-person',
            onclick:() => {
                const room = rooms.get(profile.id);
                if (room) { closeDialog(); openRoom(room.id); }
                else openProfile(profile.id).catch(handle);
            } }, avatar(profile),el('span',{ class:'truncate' },
            el('strong',{},titleOf(profile),badge(profile)),
            el('span',{ class:profile.online ? 'is-online fine' : 'muted fine' },
                profile.online ? t('online') : '@' + profile.username)))));
        if (!matches.length) results.append(el('p',{ class:'muted list-empty' },t('none')));
    };
    update('');
    const search = searchInput(t('searchPeople'),{
        oninput:event => update(event.target.value.trim().toLowerCase()) });
    const addContact = () => showDialog(t('newContact'),form([
        field(t('username'),'username',{ placeholder:'@username',maxlength:25,dir:'ltr' }),
    ],t('saveContact'),async data => {
        await api('contact',{ username:data.username.replace(/^@/,'') });
        await newMessage();
        showToast(t('saved'));
    }),'sheet');
    showDialog(t('newMessage'),el('div',{ class:'stack' },
        el('div',{ class:'search-box' },icon('search',17),search),
        el('div',{ class:'setting-group option-group compose-choices' },
            status.boot.settings.groups && status.boot.settings.groupCreation ? settingRow('newGroup','people',() => openGroup().catch(handle)) : null,
            settingRow('channelDirectory','broadcast',() => roomPanels.channels().catch(handle)),
            settingRow('newContact','plus',addContact),
            settingRow('findNeighbors','map',() => { closeDialog(); go('map'); })),
        results),'sheet new-message');
}

function renderChats(main) {
    closeRoomSwipe?.();
    const search = searchInput(t('searchChats'),{
        value:status.filter, oninput: event => { status.filter = event.target.value; updateRooms(); } });
    const clear = button(t('clearSearch'),() => {
        search.value = '';
        search.dispatchEvent(new Event('input'));
        search.focus({ preventScroll:true });
    },{ class:'icon-button search-clear',icon:'close',iconOnly:true });
    clear.hidden = !status.filter;
    search.addEventListener('input',() => {
        clear.hidden = !search.value;
        roomsScroll = list.scrollTop = 0;
    });
    const filters = el('div',{ class:'room-filters',role:'group','aria-label':t('chats') },
        ...['allChats','directChats','groupChats','unreadChats'].map(key =>
            el('button',{ type:'button',class:'filter-chip', 'data-filter':key,hidden:key==='groupChats' && !status.boot.settings.groups,
                'aria-pressed':String(status.roomFilter === key),onclick:() => {
                    status.roomFilter = key;
                    roomsScroll = list.scrollTop = 0;
                    updateRooms();
                } },t(key))));
    const needOnline = () => showToast(t('offlineReadOnly'));
    const stories = el('section',{ class:'chat-stories',id:'chat-stories','aria-label':t('stories') });
    const requestCard = el('button',{ type:'button',class:'chat-request-card',hidden:!(status.requests?.count),onclick:() => { status.contactsPane='requests'; go('contacts'); } },
        icon('userplus',22),el('strong',{},t('newFriendRequest')),el('span',{ class:'request-badge' },status.requests?.count ?? 0),icon('chevronForward',18));
    const connection = offlineMode ? button(t('offlineMode'),init,{ class:'button chat-offline-status',icon:'refresh' }) : null;
    const searchBox = el('div',{ class:'search-box',id:'chat-list-search' },icon('search',17),search,clear);
    const searchToggle = button(t('searchChats'),null,{ class:'icon-button chat-header-action',icon:'search',iconOnly:true });
    const heading = el('div', { class:'chat-list-head' },
        el('div', { class:'heading-line' }, el('h1',{},t('chats')),connection,
            button(t('pushEnrollment'),() => openNotifications().catch(handle),{ class:'icon-button push-enrollment',icon:'bell',iconOnly:true }),
            searchToggle,el('button',{ type:'button',class:'button primary compose-trigger','aria-label':t('newChat'),
                title:t('newChat'),onclick:offlineMode ? needOnline : () => newMessage().catch(handle) },icon('edit'),el('span',{},t('newChat')))),
        el('div',{ class:'chat-header-reveal chat-header-stories' },el('div',{},stories)),
        el('div',{ class:'chat-header-reveal chat-header-search' },el('div',{},searchBox)),filters,requestCard);
    const list = el('div',{ id:'rooms',class:'rooms' });
    list.addEventListener('scroll',() => closeRoomSwipe?.(),{ passive:true });
    const pane = el('aside',{ class:'chat-sidebar' },heading,list);
    const stage = el('section', { class:'chat-stage', id:'chat-stage' });
    main.classList.add('chat-main');
    if (status.room || channelSurface) main.classList.add('has-room');
    main.append(pane,stage);
    if (!offlineMode) {
        paintPushEnrollment();
        repairPush();
        paintStoryTray();
    } else if (status.boot?.user?.home) paintStoryTray();
    updateRooms();
    list.scrollTop = roomsScroll;
    bindChatHeader(pane,heading,list,search,searchToggle);
    updateStage();
    if (status.room || channelSurface) updateChatViewport();
    if (!offlineMode) {
        syncRooms().catch(handle);
        syncStoryTray().catch(handle);
    }
}

function paintStoryTray() {
    const tray = document.querySelector('.chat-stories');
    const user = status.boot?.user;
    if (!tray || !user) return;
    const signature = JSON.stringify([user.avatar,user.localAvatar,titleOf(user),status.stories.map(entry =>
        [entry.profile.id,entry.profile.avatar,titleOf(entry.profile),entry.stories.map(story => [story.id,storySeen.has(story.id)])])]);
    if (signature === tray.dataset.signature) return;
    tray.dataset.signature = signature;
    const own = status.stories.find(entry => entry.profile.id===user.id);
    const ring = stories => {
        if (!stories?.length) return null;
        // SVG attributes work with the production style-src 'self' policy.
        const drawing = svg('svg',{ class:'story-segments',viewBox:'0 0 64 64','aria-hidden':'true' });
        const circumference = 2*Math.PI*30;
        const segment = circumference/stories.length;
        const gap = Math.min(2,segment*.20);
        for (const [index,story] of stories.entries()) drawing.append(svg('circle',{
            cx:32,cy:32,r:30,fill:'none',stroke:storySeen.has(story.id) ? '#605971' : ['#ff97cd','#d58bff','#9f80ff'][index%3],
            'stroke-width':2.4,'stroke-linecap':'round','stroke-dasharray':Math.max(.5,segment-gap)+' '+(circumference-segment+gap),
            'stroke-dashoffset':-index*segment,transform:'rotate(-90 32 32)'
        }));
        return drawing;
    };
    const open = entry => {
        const resume = entry.stories.findIndex(story => story.id===storyResume.get(entry.profile.id));
        const firstNew = entry.stories.findIndex(story => !storySeen.has(story.id));
        showStory(entry.profile,entry.stories,resume>=0 ? resume : firstNew>=0 ? firstNew : 0);
    };
    const add = () => offlineMode ? showToast(t('offlineReadOnly')) : composeStory(user);
    tray.replaceChildren(el('div',{ class:'story-tile own-story' },
        el('button',{ type:'button',class:'story-own-open',onclick:() => own ? open(own) : add() },
            el('span',{ class:'story-ring'+(own ? ' story-has-content' : '') },avatar(user),ring(own?.stories)),el('span',{ class:'story-tile-name' },t('yourStory'))),
        el('button',{ type:'button',class:'story-own-add','aria-label':t('addStory'),title:t('addStory'),onclick:add },icon('plus',15))),
        ...status.stories.filter(entry => entry.profile.id!==user.id).map(entry =>
            el('button',{ type:'button',class:'story-tile',onclick:() => open(entry) },
                el('span',{ class:'story-ring story-has-content' },avatar(entry.profile),ring(entry.stories)),
                el('span',{ class:'story-tile-name',dir:'auto' },entry.profile.alias || entry.profile.first || titleOf(entry.profile),badge(entry.profile)))));
}

async function syncStoryTray() {
    const user = status.boot.user?.id;
    if (!user || status.tab !== 'chats') return;
    const revision = ++storyTrayRevision;
    const result = await api('storyTray');
    if (revision !== storyTrayRevision || status.boot.user?.id !== user) return;
    status.stories = result.people;
    paintStoryTray();
}

const chatFormats = new Map();
function chatFormat() {
    const locale = lang();
    if (!chatFormats.has(locale)) chatFormats.set(locale,{
        time:new Intl.DateTimeFormat(locale,{hour:'2-digit',minute:'2-digit',hourCycle:'h23'}),
        day:new Intl.DateTimeFormat(locale,{month:'short',day:'numeric'}),
        date:new Intl.DateTimeFormat(locale,{dateStyle:'medium'}),
        count:new Intl.NumberFormat(locale),
    });
    return chatFormats.get(locale);
}

function roomTime(value) {
    const date = new Date(Number(value) * 1000);
    return (new Date().toDateString()===date.toDateString() ? chatFormat().time : chatFormat().day).format(date);
}

async function updatePreview(element, room) {
    const message = room.preview;
    const own = status.key;
    const owner = status.boot?.user?.id;
    if (!own || !message || !owner) return;
    try {
        await verifyDevices(owner,[{ id:message.device,user:message.sender,publicKey:message.publicKey }]);
        const { header } = await decrypt(room.id,message,own,message.ciphertext);
        if (!element.isConnected || status.boot.user?.id !== owner) return;
        const preview = header.type === 'text' && typeof header.text === 'string' ?
            filterWords(header.text,match => '•'.repeat(match.length)) :
            messageSummary({header});
        element.textContent = (room.latest_sender === owner ? t('sentByYou') + ': ' : '') + preview;
    } catch { /* Leave the localized summary when this device cannot read the message. */ }
}

function updateRooms() {
    const list = document.querySelector('#rooms');
    if (!list) return;
    if (list.querySelector('[data-room-pointer]') || (dialog.open && dialog.classList.contains('room-context-dialog'))) {
        roomsNeedPaint = true;
        return;
    }
    roomsNeedPaint = false;
    for (const chip of document.querySelectorAll('.filter-chip')) {
        chip.setAttribute('aria-pressed',String(chip.dataset.filter === status.roomFilter));
    }
    const rooms = status.rooms.filter(room => (titleOf(room) + ' ' + (room.username ?? '')).toLowerCase()
        .includes(status.filter.trim().toLowerCase()) &&
        (status.roomFilter !== 'directChats' || room.peer) &&
        (status.roomFilter !== 'groupChats' || !room.peer) &&
        (status.roomFilter !== 'unreadChats' || Number(room.unread) || Number(room.marked)));
    const channelRows = status.channels.filter(channel =>
        ['allChats','unreadChats'].includes(status.roomFilter) &&
        (status.roomFilter!=='unreadChats' || Number(channel.latest)>Number(channel.seen_post)) &&
        (channel.name+' @'+channel.handle).toLowerCase().includes(status.filter.trim().toLowerCase()));
    const existing = new Map(Array.from(list.children,node => [node.dataset.chatKey,node]));
    const rows = rooms.map(room => {
        const key = 'room:'+room.id;
        const item = existing.get(key) ?? createRoomItem(room);
        updateRoomItem(item,room);
        return item;
    });
    for (const channel of channelRows) {
        const key = 'channel:'+channel.id;
        const signature = JSON.stringify([channel.name,channel.handle,channel.verified,channel.revision,Boolean(channel.localAvatar),channelSurface?.id===channel.id,
            Number(channel.latest)>Number(channel.seen_post)]);
        const current = existing.get(key);
        if (current?.dataset.signature === signature) {
            rows.push(current);
            continue;
        }
        const picture = channel.localAvatar || channel.revision ? el('img',{ class:'avatar',alt:'',
            src:channel.localAvatar || 'api.php?'+new URLSearchParams({ r:'channelAsset',id:channel.id,type:'avatar',rev:channel.revision }) }) :
            el('span',{ class:'avatar channel-default' },icon('broadcast',22));
        rows.push(roomPanels.channelActions(el('button',{ type:'button',class:'room-row channel-room-row'+(channelSurface?.id===channel.id ? ' current' : ''),'data-chat-key':key,
            'data-signature':signature,onclick:() => roomPanels.channelPanel(channel.id).catch(handle) },
            picture,el('span',{ class:'room-summary' },el('span',{class:'room-title'},el('strong',{ dir:'auto' },channelTitle(channel))),
                el('span',{ class:'room-detail' },el('span',{ class:'room-preview',dir:'ltr' },'@'+channel.handle),
                    Number(channel.latest)>Number(channel.seen_post) ? el('span',{ class:'unread' },'•') : null))),channel));
    }
    if (!rows.length) {
        const firstChat = !status.rooms.length && !status.channels.length && !status.filter && status.roomFilter==='allChats';
        const key = 'empty:'+lang()+':'+firstChat;
        rows.push(existing.get(key) ?? el('div',{ class:'list-empty stack','data-chat-key':key },
            el('span',{ class:'entry-symbol' },icon(firstChat ? 'atlas' : 'search',26)),
            el('strong',{},t(firstChat ? 'noChats' : 'noChatMatches')),
            firstChat && offlineMode ? el('p',{ class:'muted' },t('offlineEmpty')) : firstChat ? [el('p',{ class:'muted' },t('noChatsHelp')),
                button(t('findNeighbors'),() => go('map'),{ icon:'map',class:'button primary' })] : null));
    }
    const kept = new Set(rows);
    const focused = list.contains(document.activeElement) ? document.activeElement : null;
    for (const node of existing.values()) {
        if (!kept.has(node)) node.remove();
    }
    let position = list.firstElementChild;
    for (const node of rows) {
        if (position === node) position = node.nextElementSibling;
        else list.insertBefore(node,position);
    }
    if (focused?.isConnected && document.activeElement !== focused) focused.focus({ preventScroll:true });
}

function createRoomItem(room) {
    const current = () => status.rooms.find(entry => entry.id === room.id);
    const row = el('button',{ type:'button',class:'room-row' },
        el('span',{ class:'room-avatar' },el('i',{ class:'online-dot',hidden:true })),
        el('span',{ class:'room-summary' }));
    const rail = side => el('div',{ class:'room-swipe-actions','data-side':side,inert:true });
    const start = rail('start'), end = rail('end');
    const item = el('div',{ class:'room-item','data-chat-key':'room:'+room.id },row,start,end);
    if (offlineMode) row.addEventListener('click',()=>openRoom(room.id));
    else attachRoomPress(item,row,start,end,current);
    return item;
}

function updateRoomItem(item,room) {
    item.firstElementChild.classList.toggle('current',status.room === room.id);
    const portrait = item.querySelector('.room-avatar');
    const identity = JSON.stringify([room.peer,room.avatar,room.group_photo,Boolean(room.localAvatar),titleOf(room)]);
    if (portrait.dataset.identity !== identity) {
        portrait.querySelector('.avatar')?.remove();
        portrait.prepend(avatar(room));
        portrait.dataset.identity = identity;
    }
    portrait.querySelector('.online-dot').hidden = !room.peer || !Number(room.online);

    const summary = item.querySelector('.room-summary');
    const previewKey = JSON.stringify([lang(),room.latest,room.preview?.iv,status.key?.id]);
    const signature = JSON.stringify([previewKey,room.latest_at,titleOf(room),room.badge,room.userRank,room.gender,
        room.pinned,room.muted,room.unread,room.marked]);
    if (summary.dataset.signature === signature) return;
    summary.dataset.signature = signature;
    let preview = summary.querySelector('.room-preview');
    if (preview?.dataset.signature !== previewKey) {
        preview = el('span',{ class:'room-preview',dir:'auto','data-signature':previewKey },
            room.latest_at ? t('stayPrivate') : t(room.peer ? 'privateChat' : 'groupChat'));
        if (room.preview) updatePreview(preview,room);
    }
    summary.replaceChildren(
        el('span',{ class:'room-title' },el('strong',{ dir:'auto' },titleOf(room),badge(room)),
            Number(room.muted) ? icon('mute',13) : null,
            Number(room.pinned) ? icon('pin',13) : null,
            room.latest_at ? el('time',{},roomTime(room.latest_at)) : null),
        el('span',{ class:'room-detail' },preview,
            Number(room.unread) || Number(room.marked) ?
                el('span',{ class:'unread' },Number(room.unread) ? room.unread : '•') : null));
}

function attachRoomPress(item,row,start,end,current) {
    let press, timer, touchId, resting = 0, ignoreUntil = 0;
    const direction = document.dir === 'rtl' ? -1 : 1;
    const stop = () => {
        clearTimeout(timer);
        press = undefined;
        item.removeAttribute('data-room-pointer');
        if (roomsNeedPaint) queueMicrotask(updateRooms);
    };
    function display(offset,dragging = false) {
        item.toggleAttribute('data-room-swiping',dragging);
        const side = offset > 0 ? 'start' : offset < 0 ? 'end' : '';
        item.dataset.roomActions = side;
        item.style.setProperty('--room-swipe-x',offset*direction+'px');
        const reveal = side ? Math.abs(offset)/Math.max(1,side==='start' ? start.offsetWidth : end.offsetWidth) : 0;
        item.style.setProperty('--room-reveal-scale',String(.64+.36*reveal));
        start.inert = dragging || side!=='start';
        end.inert = dragging || side!=='end';
        if (offset) closeRoomSwipe = reset;
        else if (closeRoomSwipe === reset) closeRoomSwipe = undefined;
    }
    function reset() {
        resting = 0;
        display(0);
    }
    function menu(contact) {
        const room = current();
        if (!room || !row.isConnected) return;
        ignoreUntil = performance.now()+850;
        stop();
        reset();
        openRoomMenu(room,row,contact);
    }
    item.addEventListener('touchstart',event => {
        touchId = event.touches.length===1 ? event.touches[0].identifier : null;
    },{ passive:true });
    row.addEventListener('pointerdown',event => {
        if (closeRoomSwipe !== reset) closeRoomSwipe?.();
        if (event.button !== 0 || !event.isPrimary) return;
        ignoreUntil = 0;
        if (event.pointerType === 'mouse') return;
        item.setAttribute('data-room-pointer','');
        press = { x:event.clientX,y:event.clientY,id:event.pointerId,kind:event.pointerType,
            offset:resting,dragging:false };
        timer = setTimeout(() => {
            if (!press) return;
            menu({ x:press.x,y:press.y,pointerId:press.id,touchId:press.kind==='touch' ? touchId : null });
        },470);
    });
    row.addEventListener('pointermove',event => {
        if (press?.id !== event.pointerId) return;
        const dx = event.clientX-press.x, dy = event.clientY-press.y;
        if (!press.dragging) {
            if (Math.hypot(dx,dy)<10) return;
            clearTimeout(timer);
            if (Math.abs(dx)<Math.abs(dy)*1.25 || !current()) return stop();
            prepareActions(current());
            press.dragging = true;
            row.setPointerCapture(event.pointerId);
        }
        press.offset = Math.max(-end.offsetWidth,Math.min(start.offsetWidth,resting+dx*direction));
        display(press.offset,true);
    });
    function finish(event) {
        if (event.type==='lostpointercapture' && event.target!==row) return;
        if (press?.id !== event.pointerId) return;
        if (press.dragging) {
            ignoreUntil = performance.now()+450;
            if (event.type === 'pointerup') {
                const offset = press.offset;
                const width = offset>0 ? start.offsetWidth : end.offsetWidth;
                resting = Math.abs(offset)>=width*.38 ? Math.sign(offset)*width : 0;
            }
            display(resting);
        }
        stop();
    }
    for (const name of ['pointerup','pointercancel','lostpointercapture']) row.addEventListener(name,finish);
    row.addEventListener('pointerleave',() => { if (!press?.dragging) stop(); });
    row.addEventListener('contextmenu',event => {
        event.preventDefault();
        if (press?.dragging || performance.now()<ignoreUntil) return;
        menu(press?.kind==='touch' ? { x:press.x,y:press.y,pointerId:press.id,touchId } : null);
    });
    row.addEventListener('keydown',event => {
        if ((event.shiftKey && event.key === 'F10') || event.key === 'ContextMenu') {
            event.preventDefault();
            menu();
        }
    });
    row.addEventListener('click',event => {
        if (event.detail && performance.now()<ignoreUntil) return;
        if (resting) return reset();
        const room = current();
        if (!room) return;
        if (room.peer && event.target.closest('.room-avatar')) openProfile(room.peer).catch(handle);
        else openRoom(room.id);
    });
    function prepareActions(room) {
        const [leading,trailing] = roomMenuActions(room);
        const make = ({label,glyph,run}) => el('button',{ type:'button',class:'room-swipe-button','data-action':glyph,
            'aria-label':t(label),
            onclick:() => { reset(); Promise.resolve(run(row)).catch(handle); } },
            el('span',{ class:'room-swipe-glyph','aria-hidden':'true' },icon(glyph,20)));
        start.replaceChildren(...leading.map(make));
        end.replaceChildren(...trailing.map(make));
    }
}

function roomMenuActions(room) {
    const apply = async (mode,value) => {
        await api('roomPreference',{ room:room.id,mode,value });
        if (mode === 'delete') {
            readingPositions.delete(room.id);
            if (status.room === room.id) openRoom(null,false);
        }
        closeDialog();
        await syncRooms();
    };
    const action = (label,glyph,mode,value) => ({ label,glyph,run:() => apply(mode,value) });
    const marked = Boolean(Number(room.marked));
    const unread = marked || Boolean(Number(room.unread));
    const pinned = Boolean(Number(room.pinned));
    const muted = Boolean(Number(room.muted));
    return [[action(unread ? 'markChatRead' : 'markUnread',unread ? 'checkChat' : 'chats',unread ? 'readAll' : 'mark',true),
        action(pinned ? 'unpinChat' : 'pinChat',pinned ? 'unpin' : 'pin','pin',!pinned)],[
        action(muted ? 'unmuteChat' : 'muteChat',muted ? 'bell' : 'mutedBell','mute',!muted),
        { label:'deleteChat',glyph:'trash',run:async () => {
            if (await ask(t('deleteChat'),t('confirmDeleteChat'),t('delete'))) await apply('delete');
        } },
    ]];
}

function openRoomMenu(room,row,contact) {
    const [leading,trailing] = roomMenuActions(room);
    const options = [...leading,trailing[0],{ label:'chatTheme',glyph:'palette',run:() => openChatTheme(room) },trailing[1]];
    const actions = el('div',{ class:'message-context-actions' },
        el('span',{ class:'message-context-highlight','aria-hidden':'true' }),
        ...options.map(({label,glyph,run}) => {
            const control = actionButton(label,run);
            control.prepend(icon(glyph,20));
            if (glyph==='trash') control.classList.add('message-context-danger');
            return control;
        }));
    const copy = el('p',{ class:'room-peek-snippet',dir:'auto' },row.querySelector('.room-preview').textContent);
    const transcript = el('div',{ class:'room-peek-transcript' },copy);
    const preview = el('section',{ class:'room-peek' },
        el('div',{ class:'room-peek-heading' },avatar(room),
            el('div',{ class:'room-peek-person' },el('strong',{dir:'auto'},titleOf(room),badge(room)),
                el('small',{},room.peer ? seenLabel(room.last_seen,Boolean(Number(room.online))) : groupPresence(room)))),
        transcript);
    applyChatTheme(preview,room.theme);
    const panel = el('div',{ class:'message-context-panel room-context-panel','data-side':'end',tabindex:-1,autofocus:true },
        preview,actions);
    showDialog(t('conversationMenu'),panel,'message-context-dialog room-context-dialog');
    wireContextSurface(dialog,panel,preview,row.parentElement.getBoundingClientRect(),contact);
    const request = new AbortController();
    const close = () => {
        if (panel.isConnected && dialog.open) return;
        request.abort();
        dialog.removeEventListener('close',close);
        if (roomsNeedPaint) updateRooms();
    };
    dialog.addEventListener('close',close);
    api('messages',undefined,{ room:room.id,limit:6,inline:0,peek:1 },{ signal:request.signal }).then(async ({messages}) => {
        const entries = await Promise.all(messages.filter(item => item.inline_body && !Number(item.deleted)).map(async item => {
            const payload = await fetchMessage(room.id,item,request.signal).catch(() => null);
            if (!payload) return null;
            const image = payload.header.type==='file' && payload.header.mime?.startsWith('image/') && payload.data.length ?
                el('img',{ alt:messageSummary(payload),draggable:false }) : null;
            if (image) image.src = addMediaUrl(image,new Blob([payload.data],{type:payload.loadFile ? 'image/jpeg' : payload.header.mime}));
            const node = el('div',{ class:'room-peek-bubble'+(item.sender===status.boot.user?.id ? ' outgoing' : '') },
                image ?? el('span',{dir:'auto'},messageSummary(payload)),el('time',{},roomTime(item.created)));
            return node;
        }));
        const readable = entries.filter(Boolean);
        if (panel.isConnected && !request.signal.aborted && readable.length) transcript.replaceChildren(...readable);
        else for (const node of readable) {
            const image = node.querySelector('img');
            if (image) URL.revokeObjectURL(image.src);
        }
    }).catch(() => {});
}

let roomsRequest = 0,roomsApplied = 0;
async function syncRooms() {
    if (offlineMode || !status.boot?.user?.home || status.tab !== 'chats') return;
    const request = ++roomsRequest;
    const user = status.boot.user.id;
    const updated = await api('rooms');
    if (offlineMode || status.tab!=='chats' || status.boot?.user?.id!==user) return;
    if (serverChatGeneration !== undefined && updated.chatGeneration < serverChatGeneration) return;
    if (request<roomsApplied) return;
    roomsApplied = request;
    const previous = new Map(status.rooms.map(room => [room.id,room]));
    const reset = serverChatGeneration !== undefined && updated.chatGeneration !== serverChatGeneration;
    serverChatGeneration = updated.chatGeneration;
    if (typeof updated.groups==='boolean') {
        status.boot.settings.groups=updated.groups;
        status.boot.settings.groupCreation=updated.groupCreation;
        if (!updated.groups && status.roomFilter==='groupChats') status.roomFilter='allChats';
        const groups=document.querySelector('.filter-chip[data-filter=groupChats]');
        if (groups) groups.hidden=!updated.groups;
    }
    status.rooms = updated.rooms;
    const shelfRooms = updated.rooms.map(room=>({
        id:room.id,peer:room.peer,name:titleOf(room),username:room.username,gender:room.gender,badge:room.badge,userRank:room.userRank,
        avatar:room.avatar,group_photo:room.group_photo,latest:room.latest,latest_at:room.latest_at,
        latest_sender:room.latest_sender,preview:room.preview,unread:room.unread,marked:room.marked,pinned:room.pinned,muted:room.muted,
    }));
    const signature = JSON.stringify([serverChatGeneration,shelfRooms]);
    if (reset) resetOfflineHistory().catch(() => {});
    if (status.key && offlineRoomList!==signature) {
        offlineRoomList = signature;
        rememberOfflineRooms(user,shelfRooms,serverChatGeneration).catch(() => { offlineRoomList = undefined; });
    }
    syncChannels().catch(() => {});
    if (status.key) offlineSync.warm(status.rooms,status.channels,user,status.key.id);
    if (reset) {
        closeDialog();
        replyDrafts.clear();
        textOutbox.clear();
        textSends.clear();
        readingPositions.clear();
        openRoom(status.rooms.some(room => room.id === status.room) ? status.room : null,false);
        return;
    }
    const sender = status.boot.user.id;
    const incoming = status.rooms.find(room => previous.has(room.id) &&
        Number(room.latest)>Number(previous.get(room.id).latest) && room.latest_sender !== sender &&
        Number(room.unread)>0 && !Number(room.muted) && room.id!==status.room);
    if (incoming) {
        const epoch = sessionEpoch, seq = incoming.latest;
        const eligible = () => epoch===sessionEpoch && !document.hidden && status.room!==incoming.id &&
            status.rooms.some(r=>r.id===incoming.id && r.latest===seq && Number(r.unread)>0 && !Number(r.muted));
        setTimeout(async () => {
            if (!eligible()) return;
            try {
                const {item} = await api('pushPreview',undefined,{room:incoming.id,seq});
                if (item && eligible()) showToast(t('newMessage') + ' · ' + titleOf(incoming));
            } catch { /* Offline or no longer a member. */ }
        },5000);
    }
    updateRooms();
    const current = status.rooms.find(room => room.id === status.room);
    if (status.room && !current) {
        closeDialog();
        openRoom(null);
        return;
    }
    const stage = document.querySelector('#chat-stage');
    if (current && stage?.dataset.closed && (stage.dataset.closed !== String(Boolean(Number(current.closed))) ||
        stage.dataset.writable !== String(Boolean(Number(current.writable ?? 1))) ||
        stage.dataset.blocked !== String(Boolean(Number(current.blocked))))) {
        updateStage();
    }
    if (current && !document.querySelector('#message-scroll')) updateStage();
    if (current && current.writable !== previous.get(current.id)?.writable) updateVisit();
    if (!status.room && !channelSurface && document.querySelector('#chat-stage')?.dataset.empty !== String(!status.rooms.length)) updateStage();
    if (current) {
        applyChatTheme(stage,current.theme);
        const title = document.querySelector('.chat-person strong');
        if (title && title.dataset.name !== [titleOf(current),current.userRank,current.badge].join(':')) {
            title.replaceChildren(el('span',{ class:'truncate' },titleOf(current)),...badge(current).filter(Boolean));
            title.dataset.name = [titleOf(current),current.userRank,current.badge].join(':');
        }
        paintPresence(stage,current);
        const presence = document.querySelector('#room-presence');
        if (presence && !presence.dataset.typing) presence.textContent = current.peer ?
            seenLabel(current.last_seen,Boolean(Number(current.online))) : groupPresence(current);
        const playback = document.querySelector('.group-playback-trigger');
        if (playback) {
            playback.hidden = !current.playback_kind;
            updatePlaybackTrigger(playback,current);
        }
        const pin = stage?.querySelector('.group-pin');
        if (pin?.dataset.message !== (current.pinned_message ?? undefined)) updateGroupPin(stage,current);
    }
}

let channelsPending;
function syncChannels() {
    if (offlineMode || channelsPending) return Promise.resolve(channelsPending);
    const owner = status.boot.user.id;
    channelsPending = api('channels').then(({channels}) => {
        if (offlineMode || status.boot?.user?.id!==owner || status.tab!=='chats') return;
        const signature = JSON.stringify(channels);
        if (signature===offlineChannelList && signature===JSON.stringify(status.channels)) return;
        const previous = new Map(status.channels.map(channel => [channel.id,Number(channel.latest)]));
        status.channels = channels;
        if (status.key && offlineChannelList!==signature) {
            offlineChannelList = signature;
            rememberOfflineChannels(owner,channels).catch(()=> { offlineChannelList=undefined; });
        }
        const incoming = channels.find(channel => !Number(channel.muted) && previous.has(channel.id) &&
            previous.get(channel.id)<Number(channel.latest) && Number(channel.latest)>Number(channel.seen_post));
        if (incoming && channelSurface?.id!==incoming.id) showToast(t('newMessage')+' · '+incoming.name);
        updateRooms();
    }).finally(() => { channelsPending = null; });
    return channelsPending;
}

async function offlineFeed(id) {
    const saved = await readOfflineValue(offlineSnapshot?.session,'feed:'+id).catch(()=>null);
    const channel = status.channels.find(entry=>entry.id===id);
    if (saved) return { ...saved,channel:{...saved.channel,revision:null,localAvatar:channel?.localAvatar} };
    return channel ? { channel:{ ...channel,subscriber:true,canPublish:false },posts:[],older:false } : null;
}

function rememberChannelFeed(channel,data) {
    const owner = status.boot?.user?.id;
    if (!owner || offlineMode || !channel.subscriber) return;
    // Keep the published timeline only. Admin statistics and schedules are never stored here.
    const { stats,...feed } = data;
    rememberOfflineFeed(owner,channel.id,feed).catch(()=>{});
}

function mountChannel(id,root) {
    rememberReadingPosition();
    messageCache.clear();
    chatGeneration++;
    const previousList = document.querySelector('#rooms');
    if (previousList?.clientHeight) roomsScroll = previousList.scrollTop;
    const refresh = status.tab==='chats' && channelSurface?.id===id && previousList?.isConnected;
    closeDialog();
    chatRequests?.abort();
    recording?.cancel();
    channelSurface = { id,root };
    status.room = null;
    status.tab = 'chats';
    updateVisit();
    if (refresh) {
        updateStage();
        updateRooms();
    } else switchConversation();
}

function updateStage() {
    const stage = document.querySelector('#chat-stage');
    if (!stage) return;
    restorePosition = undefined;
    if (channelSurface) {
        stage.removeAttribute('data-selecting');
        stage.dataset.kind = 'channel';
        stage.dataset.chatTheme = 'default';
        delete stage.dataset.offlineRoom;
        stage.replaceChildren(channelSurface.root);
        music.mountMini(stage);
        const scroll = stage.querySelector('.message-scroll');
        if (scroll) bindKeyboardDismiss(stage,scroll);
        if (document.activeElement?.matches('textarea')) updateChatViewport();
        return;
    }
    chatRequests?.abort();
    chatRequests = new AbortController();
    bodyQueue = { active:0,waiting:[] };
    historyPagePending = false;
    if (historyGap) clearChatWindow();
    refreshTyping = undefined;
    selectedMessages = undefined;
    stage.removeAttribute('data-selecting');
    recording?.cancel();
    const room = status.rooms.find(item => item.id === status.room);
    stage.dataset.kind = room ? room.peer ? 'direct' : 'group' : '';
    applyChatTheme(stage,room?.theme);
    if (offlineMode && room) {
        stage.dataset.offlineRoom = room.id;
        renderOfflineThread(stage,room,offlineSnapshot,()=>openRoom(null),init,openHandle,() => music.mountMini(stage)).catch(handle);
        return;
    }
    delete stage.dataset.offlineRoom;
    if (!room) {
        stage.dataset.empty = String(!status.rooms.length);
        stage.replaceChildren(el('div', { class:'empty-chat' }, el('span',{ class:'entry-symbol' },icon('map',30)),
            el('h2',{},t(status.rooms.length || status.channels.length ? 'selectChat' : 'noChats')),
            offlineMode ? el('p',{ class:'muted' },t('offlineHelp')) : !status.rooms.length ? el('p',{ class:'muted' },t('noChatsHelp')) : null,
            !offlineMode && !status.rooms.length ? button(t('findNeighbors'),() => go('map'),{ class:'button primary',icon:'map' }) : null));
        return;
    }
    const header = el('header',{ class:'conversation-head' },
        button(t('back'),() => openRoom(null),{ class:'icon-button mobile-back',icon:'chevronBack',iconOnly:true }),
        el('button',{ class:'chat-person',type:'button',onclick:() => {
            if (room.peer) openProfile(room.peer).catch(handle);
            else roomPanels.groupPanel(room.id).catch(handle);
        } },Number(room.blocked) ? profileOutfit({ id:room.peer,outfit:'none' },'blocked-chat-outfit') : avatar(room),
        el('span',{ class:'truncate' },el('strong',{ class:'chat-identity','data-name':titleOf(room) },el('span',{ class:'truncate' },titleOf(room)),
            ...badge(room)),
            el('span',{ class:'muted fine',id:'room-presence',role:'status' },room.peer ?
                seenLabel(room.last_seen,Boolean(Number(room.online))) : groupPresence(room)))),
        !room.peer && !Number(room.closed) ? updatePlaybackTrigger(button(t('watchTogether'),() => openPlayback(room),
            { class:'icon-button group-playback-trigger',icon:'play',iconOnly:true }),room) : null,
        room.peer ? button(t('sharedMusic'),() => music.showLibrary(roomMusic(room.id)).catch(handle),
            { class:'icon-button chat-music-trigger',icon:'music',iconOnly:true }) : null,
        button(t('searchMessages'),() => openChatSearch(room),{ class:'icon-button',icon:'search',iconOnly:true }),
        button(t('more'),() => openConversationTools(room),{ class:'icon-button chat-theme-trigger',icon:'more',iconOnly:true }));
    paintPresence(header,room);
    const savedPosition = readingPositions.get(room.id);
    restorePosition = savedPosition?.anchor;
    allowScroll = !restorePosition;
    const messages = el('div',{ class:'message-scroll',id:'message-scroll',role:'log','aria-live':'off' });
    const loadMore = button(t('loadOlder'),() => pageChatHistory(loadMore,true),{ class:'text-button' });
    const loadNewer = button(t('loadNewer'),() => pageChatHistory(loadNewer,false),{ class:'text-button' });
    const newer = el('div',{ id:'newer-messages',class:'older',hidden:true },loadNewer);
    const older = el('div',{ id:'older-messages',class:'older',hidden:true },loadMore);
    const list = el('div',{ class:'messages',id:'messages','aria-busy':'true' });
    const loading = el('div',{ class:'chat-history-loading',role:'status' },
        el('span',{ class:'sr-only' },t('loading')),
        ...[false,true,false,true].map(own => el('span',{ class:'chat-history-placeholder'+(own ? ' outgoing' : ''),
            'aria-hidden':'true' })));
    const latest = button(t('scrollLatest'),() => jumpToLatest().catch(handle),
        { class:'icon-button to-latest',icon:'down',iconOnly:true });
    latest.hidden = true;
    messages.append(older,list,newer,loading);
    const releaseAnchor = () => {
        if (messages.isConnected && list.getAttribute('aria-busy')==='false') restorePosition = undefined;
    };
    for (const type of ['pointerdown','touchstart','wheel','keydown']) {
        messages.addEventListener(type,releaseAnchor,{ passive:true });
    }
    messages.addEventListener('scroll', () => {
        if (!messages.isConnected) return;
        allowScroll = !historyGap && !restorePosition && messages.scrollHeight - messages.clientHeight - messages.scrollTop < 48;
        if (latest.hidden!==allowScroll) latest.hidden = allowScroll;
    });
    const closed = Boolean(Number(room.closed));
    const writable = Boolean(Number(room.writable ?? 1));
    stage.dataset.closed = String(closed);
    stage.dataset.writable = String(writable);
    stage.dataset.blocked = String(Boolean(Number(room.blocked)));
    const selection = el('div',{ class:'message-selection-head',hidden:true },
        el('strong',{ class:'message-selection-count',role:'status' }),
        button(t('cancel'),endMessageSelection,{ class:'button' }));
    const selectionActions = el('div',{ class:'message-selection-actions',hidden:true },
        button(t('delete'),deleteSelection,{ class:'button selection-delete',icon:'trash' }),
        button(t('copyMessage'),copySelection,{ class:'button selection-copy',icon:'file' }),
        button(t('forward'),forwardSelection,{ class:'button selection-forward',icon:'replyArrow' }));
    stage.replaceChildren(header,selection,messages,latest,closed || !writable ?
        el('div',{ class:'group-closed' },t(closed ? 'groupClosed' : room.peer ? 'directUnavailable' : 'groupRestricted')) : composer(room.id,Boolean(room.peer)),
    selectionActions);
    for (const entry of textOutbox.values()) {
        if (entry.room === room.id) list.append(outboxMessage(entry));
    }
    music.mountMini(stage);
    if (typeof ResizeObserver==='function') {
        // React to late images, decryption, keyboard changes and the player without repeated synchronous layouts.
        const observer = new ResizeObserver(() => {
            if (messages.isConnected && !historyPagePending && list.getAttribute('aria-busy')==='false') {
                alignReadingPosition(messages);
            }
        });
        observer.observe(list);
        observer.observe(messages);
        chatRequests.signal.addEventListener('abort',() => observer.disconnect(),{ once:true });
    }
    bindKeyboardDismiss(stage,messages);
    watchTyping(room,header.querySelector('#room-presence'),chatRequests.signal);
    updateGroupPin(stage,room);
    const watch = header.querySelector('.group-playback-trigger');
    if (watch) watch.hidden = !room.playback_kind;
    const loadHistory = async () => {
        try { await refreshChat(); }
        catch (error) {
            if (!loading.isConnected) return;
            list.setAttribute('aria-busy','false');
            loading.className = 'chat-history-error';
            loading.replaceChildren(el('p',{},errorText(error)),button(t('retry'),() => {
                loading.hidden = true;
                list.setAttribute('aria-busy','true');
                loadHistory();
            },{ class:'button' }));
            loading.hidden = false;
        }
    };
    loadHistory();
}

function paintPresence(root,room) {
    const person = root?.querySelector('.chat-person');
    if (!person) return;
    const online = Boolean(room.peer && Number(room.online) && !Number(room.blocked));
    person.classList.toggle('online',online);
    person.querySelector('#room-presence').classList.toggle('is-online',online);
    const picture = person.querySelector('.avatar');
    if (!picture) return;
    const revision = String(room.avatar || room.group_photo || titleOf(room));
    if (picture.dataset.revision && picture.dataset.revision!==revision) {
        const updated = avatar(room);
        updated.dataset.revision = revision;
        picture.replaceWith(updated);
    } else picture.dataset.revision = revision;
}

function watchTyping(room,presence,signal) {
    let timer, pending, current = '';
    const paint = username => {
        if (current === username) return;
        current = username;
        presence.dataset.typing = username ? '1' : '';
        const latest = status.rooms.find(item => item.id === room.id) ?? room;
        if (!username) {
            presence.textContent = latest.peer ? seenLabel(latest.last_seen,Boolean(Number(latest.online))) : groupPresence(latest);
            return;
        }
        presence.replaceChildren(
            el('span',{},(room.peer ? '' : '@'+username+' ') + t('typing').replace(/…$/,'')),
            el('span',{ class:'typing-dots','aria-hidden':'true' },el('i'),el('i'),el('i')));
    };
    const update = () => {
        if (pending || signal.aborted || document.hidden) return;
        clearTimeout(timer);
        pending = api('typingStatus',undefined,{ room:room.id },{ signal }).then(result => {
            if (!signal.aborted) paint(result.typing?.username ?? '');
        }).catch(() => {
            if (!signal.aborted) paint('');
        }).finally(() => {
            pending = null;
            if (!signal.aborted) timer = setTimeout(update,2300);
        });
    };
    refreshTyping = update;
    signal.addEventListener('abort',() => {
        clearTimeout(timer);
        if (refreshTyping === update) refreshTyping = undefined;
    },{ once:true });
    update();
}

function dismissChatTray() {
    const close = document.querySelector('#chat-stage .chat-media-tray:not([hidden]) .dialog-close');
    if (!close) return false;
    close.click();
    return true;
}

document.addEventListener('keydown',event => {
    if (!dialog.open && event.key==='Escape' && dismissChatTray()) event.preventDefault();
});

function bindKeyboardDismiss(stage,scroll) {
    const dismiss = () => {
        const field = document.activeElement;
        dismissChatTray();
        if (field?.matches('.composer textarea') && stage.contains(field)) field.blur();
    };
    let start;
    scroll.addEventListener('touchstart',event => {
        start = event.touches.length === 1 ? event.touches[0] : null;
    },{ passive:true });
    scroll.addEventListener('touchmove',event => {
        if (!start || event.touches.length !== 1) return;
        const point = event.touches[0], dy = point.clientY-start.clientY;
        const dx = Math.abs(point.clientX-start.clientX);
        if (dx > 12 && dx > Math.abs(dy)) { start = null; return; }
        if (dy < 34 || dy < dx*1.5) return;
        start = null;
        dismiss();
    },{ passive:true });
    scroll.addEventListener('click',event => {
        if (!event.target.closest('button,a,input,video,audio,[role=button]')) dismiss();
    });
}

function groupPresence(room) {
    const format = chatFormat().count;
    return format.format(room.member_count ?? 0)+' '+t('groupMembers').toLowerCase()+' · '+
        format.format(room.online_count ?? 0)+' '+t('online').toLowerCase();
}

function openConversationTools(room) {
    const current = status.rooms.find(item=>item.id===room.id) ?? room;
    const [[read,pin],[mute,remove]] = roomMenuActions(current);
    const command = ({label,glyph,run}) => menuAction(label,glyph,run,{ danger:glyph==='trash' });
    const details = current.peer ? () => openProfile(current.peer) : () => roomPanels.groupPanel(current.id);
    const identity = el('button',{ type:'button',class:'option-identity',onclick:() => details().catch(handle) },
        avatar(current),el('span',{ class:'truncate' },el('strong',{ dir:'auto' },titleOf(current),badge(current)),
            el('small',{},t(current.peer ? 'profile' : 'groupSettings'))),icon('chevronForward',18));
    showDialog(t('conversationMenu'),el('section',{ class:'option-stack' },identity,
        optionGroup(menuAction('searchMessages','search',() => openChatSearch(current)),
            menuAction('sharedMusic','music',() => music.showLibrary(roomMusic(current.id)),{ next:true }),
            !current.peer && !Number(current.closed) ? menuAction('watchTogether','play',() => openPlayback(current)) : null,
            menuAction('chatTheme','palette',() => openChatTheme(current),{ next:true,value:t('theme_'+(current.theme || 'default')) })),
        optionGroup(command(mute),command(pin),command(read)),
        optionGroup(command(remove))),'sheet option-sheet');
}

function updateGroupPin(stage,room) {
    stage?.querySelector('.group-pin')?.remove();
    if (!room.pinned_message || !stage) return;
    const text = el('small',{ dir:'auto' },t('attachmentPreview'));
    const message = readRoomMessage(room.id,room.pinned_message);
    const pin = el('button',{ type:'button',class:'group-pin','data-message':room.pinned_message,onclick:() => {
        message.then(({item})=>viewSearchResult(room,item)).catch(handle);
    } },icon('pin'),el('span',{},el('strong',{},t('pinnedMessage')),text),icon('down',15));
    (stage.querySelector('.global-music-mini') ?? stage.querySelector('.conversation-head'))?.after(pin);
    message.then(({payload}) => { text.textContent = messageSummary(payload); }).catch(() => pin.remove());
}

function updatePlaybackTrigger(button,room) {
    const active = Boolean(room.playback_kind);
    const label = t(active ? 'joinPlayback' : 'watchTogether');
    button.classList.toggle('has-playback',active);
    button.title = label;
    button.setAttribute('aria-label',label);
    return button;
}

function openPlayback(room,message=null) {
    const player = createPlaybackPanel(room.id,api,uniqueId(),status.boot.user.id === room.group_owner,ios,
        async (id,signal) => {
            const {payload} = await readRoomMessage(room.id,id,signal);
            const header = payload.header;
            const format = header.mime?.split(';')[0];
            if (header.type!=='file' || !['audio','video'].includes(mediaTypes.get(format))) throw new Error('unsupportedPlayback');
            const mime = format==='video/quicktime' || format==='video/x-m4v' ? 'video/mp4' : format;
            return payload.loadFile ? await payload.loadFile(mime,signal) : new Blob([payload.data],{type:mime});
        },message);
    showDialog(t('watchTogether'),player.root,'sheet playback-sheet');
    refreshPlayback = player.refresh;
    player.start();
    const cleanup = () => {
        if (player.root.isConnected && dialog.open) return;
        player.dispose();
        if (refreshPlayback === player.refresh) refreshPlayback = undefined;
        dialog.removeEventListener('close',cleanup);
    };
    dialog.addEventListener('close',cleanup);
}

const mediaTypes = new Map([
    ['image/jpeg','image'],['image/png','image'],['image/webp','image'],['image/gif','image'],['image/avif','image'],
    ['video/mp4','video'],['video/webm','video'],['video/quicktime','video'],['video/x-m4v','video'],
    ['audio/webm','audio'],['audio/ogg','audio'],
    ['audio/mp4','audio'],['audio/mpeg','audio'],['audio/wav','audio'],
]);
const packTypes = new Set(['image/jpeg','image/png','image/webp','image/gif']);
const mediaLimit = 4_700_000;
const objectUrls = new WeakMap();
const deferredPosters = new WeakMap();
const posterObserver = new IntersectionObserver(entries => {
    for (const { target,isIntersecting } of entries) {
        if (!isIntersecting) continue;
        posterObserver.unobserve(target);
        deferredPosters.get(target)?.();
        deferredPosters.delete(target);
    }
});

function media(data, type, filename, className = '') {
    const mime = typeof type === 'string' ? type.split(';')[0] : '';
    const kind = mediaTypes.get(mime);
    const url = URL.createObjectURL(new Blob([data], { type: kind ? mime : 'application/octet-stream' }));
    let node;
    if (kind === 'image') {
        node = el('a',{ href:url,download:filename || 'gap-image',class:'media-image ' + className },
            el('img',{ src:url, alt:filename || '', loading:'lazy' }));
    } else if (kind === 'video' || kind === 'audio') {
        node = el(kind,{ src:url, controls:true, preload:'metadata', playsinline:true, class:className });
    } else {
        node = el('a',{ class:'attachment',href:url,download:filename || 'gap-file' },icon('download',19),
            el('span',{ dir:'auto' },filename || t('download')));
    }
    objectUrls.set(node,url);
    node.classList.add('local-media');
    return node;
}

new MutationObserver(records => {
    for (const record of records) {
        for (const node of record.removedNodes) {
            if (!(node instanceof Element) || node.isConnected) continue;
            const mediaNodes = [...node.querySelectorAll('.local-media')];
            if (node.matches('.local-media')) mediaNodes.push(node);
            for (const item of mediaNodes) {
                if (!item.isConnected && objectUrls.has(item)) URL.revokeObjectURL(objectUrls.get(item));
            }
            if (node.matches('.chat-media-card')) posterObserver.unobserve(node);
            for (const card of node.querySelectorAll('.chat-media-card')) posterObserver.unobserve(card);
        }
    }
}).observe(document.body, { childList:true, subtree:true });

let filterSource, wordPatterns;
function filterWords(text, replacement) {
    const source = status.boot.settings.badWords ?? '';
    if (!source) return text;
    if (source!==filterSource) {
        wordPatterns = source.split(/[\r\n]+/).map(word => word.trim()).filter(Boolean).map(word => {
            const safe = word.replace(/[.*+?^{}$()|[\]\\]/g,'\\$&');
            return new RegExp('(^|[^\\p{L}\\p{N}])(' + safe + ')(?=$|[^\\p{L}\\p{N}])','giu');
        });
        filterSource = source;
    }
    for (const pattern of wordPatterns) text = text.replace(pattern,(_,prefix,match) => prefix+replacement(match));
    return text;
}

async function roomKeys(room) {
    const { devices } = await api('keys',undefined,{ room });
    await verifyDevices(status.boot.user.id,devices);
    return devices;
}

async function updateKeys(route,room,id) {
    const { devices } = await api(route,undefined,{ room,id });
    await verifyDevices(status.boot.user.id,devices);
    if (!status.key || !devices.some(device => device.id===status.key.id)) throw new Error('device');
    return devices;
}

async function sendContent(room, header, data, draft = uniqueId(), includeReply = true, upload = null, devices) {
    const key = status.key;
    if (!key) throw new Error('device');
    if (header.type === 'text') validateText(header.text);
    const reply = includeReply ? replyDrafts.get(room) : null;
    devices ??= await roomKeys(room);
    // The local contact alias belongs to this device only.
    const quote = reply && { id:reply.id,by:reply.by,text:reply.text };
    const envelope = await encrypt(room,draft,key,devices,quote ? { ...header,reply:quote } : header,data);
    if (status.key !== key) throw new Error('device');
    await api('send',upload ? { ...envelope,upload:upload.id } : envelope);
    if (reply && replyDrafts.get(room) === reply) {
        replyDrafts.delete(room);
        updateReplyDraft(room);
    }
    if (room === status.room) jumpToLatest(false).catch(handle);
}

function validateText(text) {
    if (filterWords(text,() => '\u0000') !== text) throw new Error('filtered');
}

function outboxMessage(entry) {
    const timeLabel = chatFormat().time.format(entry.created);
    const reply = entry.header.reply;
    entry.stateNode = el('span',{ class:'outbox-state' });
    entry.node = el('article',{ class:'message outgoing text-message outbox-message','data-outbox':entry.id,
        'data-message-time':Math.floor(entry.created/1000) },
        el('div',{ class:'bubble' },
            reply ? el('span',{ class:'reply-quote' },el('strong',{ dir:'auto' },entry.replyAuthor),
                el('span',{ dir:'auto' },filterWords(reply.text,match => '•'.repeat(match.length)))) : null,
            el('div',{ class:'message-content',dir:'auto' },messageText(entry.header.text,openHandle)),
            el('div',{ class:'message-meta' },el('time',{},timeLabel),entry.stateNode)));
    paintOutboxState(entry);
    return entry.node;
}

function paintOutboxState(entry) {
    if (!entry.stateNode) return;
    const state = entry.stateNode;
    state.dataset.state = entry.state;
    if (entry.state === 'failed') {
        state.replaceChildren(button(t('retry'),() => dispatchText(entry),{ class:'text-button' }),
            button(t('close'),() => {
                textOutbox.delete(entry.id);
                entry.node.remove();
            },{ class:'icon-button outbox-dismiss',icon:'close',iconOnly:true }));
        return;
    }
    const sent = entry.state === 'sent';
    state.replaceChildren(el('span',{ role:'status','aria-label':t(sent ? 'sent' : 'sending') },
        sent ? icon('tick',16) : el('i',{ class:'outbox-clock','aria-hidden':'true' })));
}

function dispatchText(entry) {
    entry.state = 'sending';
    paintOutboxState(entry);
    const previous = textSends.get(entry.room) ?? Promise.resolve();
    const queued = previous.then(async () => {
        if (textOutbox.get(entry.id) !== entry) return;
        try {
            await sendContent(entry.room,entry.header,undefined,entry.id,false);
            entry.state = 'sent';
        } catch (error) {
            if (textOutbox.get(entry.id) !== entry) return;
            entry.state = 'failed';
            if (status.room === entry.room) handle(error);
        }
        paintOutboxState(entry);
    }).finally(() => {
        if (textSends.get(entry.room) === queued) textSends.delete(entry.room);
    });
    textSends.set(entry.room,queued);
}

function addOutgoingBubble(entry,origin) {
    const list = document.querySelector('#messages');
    if (!list) return;
    const animate = !reduceChatMotion.matches && typeof list.animate === 'function';
    const panel = list.closest('.message-scroll').getBoundingClientRect();
    const before = animate && allowScroll ? [...list.querySelectorAll('.message > .bubble')].slice(-12)
        .map(bubble => [bubble,bubble.getBoundingClientRect()])
        .filter(([,rect]) => rect.bottom > panel.top && rect.top < panel.bottom) : [];
    const node = outboxMessage(entry);
    const previous = list.lastElementChild;
    if (previous?.classList.contains('outgoing') &&
        entry.created/1000-Number(previous.dataset.messageTime) <= 120) node.classList.add('message-continues');
    list.append(node);
    if (historyGap) return;
    restorePosition = undefined;
    allowScroll = true;
    scrollToEnd();
    if (!animate) return;
    const timing = { duration:250,easing:'cubic-bezier(.17,.8,.24,1)' };
    for (const [bubble,rect] of before) {
        const distance = rect.top-bubble.getBoundingClientRect().top;
        if (Math.abs(distance) > 1) bubble.animate([{ transform:'translateY('+distance+'px)' },{ transform:'none' }],timing);
    }
    const bubble = node.firstElementChild, bounds = bubble.getBoundingClientRect();
    const x = document.dir === 'rtl' ? -12 : 12;
    const y = Math.max(12,Math.min(42,origin.top-bounds.top));
    bubble.animate([
        { transform:'translate('+x+'px,'+y+'px) scale(.86)',opacity:.43 },
        { transform:'none',opacity:1 },
    ],timing);
}

async function sendFile(room,file,pack,caption,draft,{ preview,progress,signal,forwarded,poster,music:track,devices } = {}) {
    if (signal?.aborted) throw new DOMException('Canceled','AbortError');
    if (!file?.size) throw new Error('input');
    const header = { type:'file',name:file.name ?? 'voice',mime:file.type,pack,caption,forwarded,poster,music:track };
    if (file.size <= inlineAttachmentLimit) {
        const data = new Uint8Array(await file.arrayBuffer());
        if (signal?.aborted) throw new DOMException('Canceled','AbortError');
        return sendContent(room,header,data,draft,!forwarded,null,devices);
    }
    const upload = await uploadMedia(api,room,file,signal,progress,status.boot.user.id);
    try {
        if (signal?.aborted) throw new DOMException('Canceled','AbortError');
        await sendContent(room,{ ...header,media:upload.reference },preview ?
            new Uint8Array(await preview.arrayBuffer()) : undefined,draft,!forwarded,upload.reference,devices);
        upload.save();
    } finally { await upload.cancel(); }
}

function addMediaUrl(node,blob) {
    const url = URL.createObjectURL(blob);
    objectUrls.set(node,url);
    node.classList.add('local-media');
    return url;
}

function mediaFile(file) {
    if (file.type) return file;
    const extension = file.name.split('.').pop()?.toLowerCase();
    const formats = { mp4:'video/mp4',m4v:'video/mp4',mov:'video/quicktime',webm:'video/webm',gif:'image/gif',
        jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp' };
    return formats[extension] ? new File([file],file.name,{ type:formats[extension] }) : file;
}

function roomMusic(room) {
    return {
        tracks:() => status.room === room ? [...messageCache.values()]
            .filter(entry => entry.music && entry.node.isConnected).map(entry => entry.music) : [],
        hasOlder:() => status.room === room && document.querySelector('#older-messages')?.hidden === false,
        older:async () => {
            if (status.room !== room) return;
            allowScroll = false;
            await refreshChat(true);
            await Promise.allSettled([...messageCache.values()].map(entry => entry.pending));
        },
    };
}

function messageTrack(item,payload) {
    const header = payload?.header;
    if (header?.type !== 'file' || header.voice) return null;
    const name = typeof header.name === 'string' ? header.name.slice(0,200) : 'music';
    const mime = musicType(header.mime,name);
    if (!mime) return null;
    const title = typeof header.music?.title === 'string' ? header.music.title.trim().slice(0,100) : '';
    const artist = typeof header.music?.artist === 'string' ? header.music.artist.trim().slice(0,80) : '';
    const duration = Number(header.music?.duration);
    return { id:item.id,name,mime,title:title || trackTitle(name) || t('sharedMusic'),artist,
        duration:Number.isFinite(duration) && duration > 0 ? Math.min(duration,86_400) : 0,
        created:Number(item.created),sender:item.sender === status.boot.user.id ? titleOf(status.boot.user) : '@'+item.username,
        load:(signal,progress) => payload.loadFile ? payload.loadFile(mime,signal,progress) : new Blob([payload.data],{type:mime}) };
}

function openMusicUpload(room,file) {
    if (!file?.size) return showToast(t('input'));
    if (file.size > largeMediaLimit) return showToast(t('musicTooLarge'));
    const owner = status.boot.user.id;
    const controller = new AbortController();
    const duration = readDuration(file);
    const progress = el('progress',{ max:1,value:0,hidden:true,'aria-label':t('sendingMedia') });
    const activity = el('p',{ class:'muted media-feedback',role:'status' });
    const editor = form([el('p',{ class:'muted',dir:'auto' },file.name),
        field(t('musicTitle'),'title',{ value:trackTitle(file.name) || t('sharedMusic'),maxlength:100,dir:'auto' }),
        field(t('musicArtist'),'artist',{ maxlength:80,required:false,dir:'auto' }),activity,progress],
    t('sendMusic'),async data => {
        const title = data.title.trim();
        if (!title) throw new Error('input');
        activity.textContent = t('sendingMedia');
        try {
            const devices = await roomKeys(room);
            if (controller.signal.aborted || status.boot.user?.id!==owner || status.room!==room) return;
            await sendFile(room,file,undefined,undefined,undefined,{
                music:{ title,artist:data.artist.trim(),duration:await duration },signal:controller.signal,devices,
                progress:value => { progress.hidden = false; progress.value = value; },
            });
        } finally { activity.textContent = ''; progress.hidden = true; }
        if (editor.isConnected) closeDialog();
    });
    showDialog(t('sendMusic'),editor,'sheet music-upload');
    const close = () => {
        if (editor.isConnected && dialog.open) return;
        controller.abort();
        dialog.removeEventListener('close',close);
    };
    dialog.addEventListener('close',close);
}

function viewChatMedia(initial,room,origin) {
    const collect = () => [...messageCache.values()].filter(entry => entry.media && entry.node.isConnected)
        .sort((a,b) => Number(a.item.seq)-Number(b.item.seq)).map(entry => entry.media);
    let slides = room ? collect() : [initial];
    if (!slides.includes(initial)) slides = [initial];
    let index = slides.indexOf(initial);
    let controller, objectUrl;
    const originRect = origin?.getBoundingClientRect();
    const preview = el('div',{ class:'media-viewer-stage',tabindex:room ? 0 : null,'aria-label':room ? t('toggleMediaControls') : null });
    const ambient = room ? el('img',{ class:'gallery-ambient',alt:'',hidden:true,'aria-hidden':'true' }) : null;
    const feedback = el('p',{ class:'media-feedback',role:'status' },t('loading'));
    const progress = el('progress',{ max:1,value:0,hidden:true,'aria-label':t('loading') });
    const download = el('a',{ class:room ? 'gallery-glass gallery-tool' : 'button media-download',hidden:true,
        'aria-label':t('download'),title:t('download') },icon('download',20),room ? null : t('download'));
    const number = el('span',{ class:'gallery-position','aria-live':'polite',dir:'ltr',hidden:true });
    const previous = button(t('previousMedia'),() => show(index-1),{ icon:'back',iconOnly:true,class:'icon-button' });
    const next = button(t('next'),() => show(index+1),{ icon:'arrow',iconOnly:true,class:'icon-button' });
    const name = el('h2',{ dir:'auto' });
    const stamp = el('time',{ class:'gallery-date' });
    const glass = 'icon-button gallery-glass gallery-tool';
    const earlier = actionButton('loadOlder',async () => {
        const selected = slides[index];
        await refreshChat(true);
        await Promise.allSettled([...messageCache.values()].map(entry => entry.pending));
        if (!viewer.isConnected || status.room !== room?.id) return;
        const updated = collect();
        if (!updated.includes(selected) || selected !== slides[index]) return;
        slides = updated;
        index = slides.indexOf(selected);
        updateNavigation();
    },'button gallery-menu-action gallery-older');
    earlier.prepend(icon('history',18));
    const forward = button(t('forward'),() => forwardMessage(slides[index].payload).catch(handle),
        { iconOnly:true,class:glass });
    forward.append(icon('forward',20));
    const jump = button(t('showMediaMessage'),() => {
        const node = messageCache.get(slides[index].item.id)?.node;
        if (!node?.isConnected) return showToast(t('replyUnavailable'));
        closeDialog();
        allowScroll = false;
        node.scrollIntoView({ block:'center',behavior:reduceChatMotion.matches ? 'instant' : 'smooth' });
        node.classList.add('message-highlight');
        setTimeout(() => node.classList.remove('message-highlight'),1300);
    },{ class:'button gallery-menu-action',icon:'chats' });
    const remove = actionButton('deleteMine',async () => {
        const slide = slides[index];
        if (!await ask(t('deleteMine'),t('deleteMine'),t('delete'))) {
            if (status.room===room.id) viewChatMedia(slide,room);
            return;
        }
        await api('delete',{ id:slide.item.id,everyone:false });
        closeDialog();
        await refreshChat();
    },'button gallery-menu-action danger');
    remove.prepend(icon('trash',18));
    const menu = el('div',{ class:'gallery-menu gallery-glass',id:'gallery-more-actions',hidden:true },jump,earlier,remove);
    const tools = room ? el('div',{ class:'gallery-toolbar' },previous,forward,download,next) : download;
    const feedbackArea = el('div',{ class:'gallery-feedback' },feedback,progress);
    const actions = el('div',{ class:'media-viewer-footer' },feedbackArea,tools);
    const viewer = el('div',{ class:'chat-media-viewer' },ambient,preview,actions,room ? menu : null);
    showDialog(initial.name,viewer,'media-screen media-viewer'+(room ? ' media-gallery' : ''));
    if (room) {
        previous.className = next.className = glass;
        const more = button(t('more'),() => {
            menu.hidden = !menu.hidden;
            more.setAttribute('aria-expanded',String(!menu.hidden));
        },{ icon:'more',iconOnly:true,class:glass });
        more.setAttribute('aria-controls',menu.id);
        more.setAttribute('aria-expanded','false');
        const header = dialog.querySelector('.dialog-top');
        const dismissMenu = () => {
            menu.hidden = true;
            more.setAttribute('aria-expanded','false');
        };
        const toggleControls = () => {
            if (!menu.hidden) return dismissMenu();
            dialog.toggleAttribute('data-gallery-quiet');
        };
        header.replaceChildren(
            button(t('back'),hideViewer,{ icon:'chevronBack',iconOnly:true,class:glass }),
            el('div',{ class:'gallery-heading gallery-glass' },name,el('div',{class:'gallery-subtitle'},stamp,number)),more);
        wireGallerySwipe(preview,step => show(index+step),step => Boolean(slides[index+step]));
        preview.addEventListener('click',event => {
            if (!event.target.closest('video')) toggleControls();
        });
        preview.addEventListener('keydown',event => {
            if (event.target!==preview || !['Enter',' '].includes(event.key)) return;
            event.preventDefault();
            toggleControls();
        });
        viewer.addEventListener('keydown',handleGalleryKey);
        header.addEventListener('keydown',handleGalleryKey);
        if (originRect && !reduceChatMotion.matches && preview.animate) {
            const target = preview.getBoundingClientRect();
            const x = Math.max(-55,Math.min(55,originRect.left+originRect.width/2-target.width/2-target.left));
            const y = Math.max(-75,Math.min(75,originRect.top+originRect.height/2-target.height/2-target.top));
            preview.animate([{ opacity:.36,transform:'translate('+x+'px,'+y+'px) scale(.91)' },
                { opacity:1,transform:'none' }],{duration:245,easing:'cubic-bezier(.16,.76,.26,1)'});
        }
    }

    function hideViewer() {
        if (reduceChatMotion.matches || typeof viewer.animate!=='function') return closeDialog();
        if (viewer.dataset.closing) return;
        viewer.dataset.closing = 'true';
        viewer.animate([{ opacity:1,transform:'none' },{ opacity:.14,transform:'scale(.966)' }],
            { duration:150,easing:'ease-in',fill:'forwards' }).finished.then(() => {
            if (viewer.isConnected && dialog.open) closeDialog();
        }).catch(() => {});
    }

    function handleGalleryKey(event) {
        if (!['ArrowLeft','ArrowRight'].includes(event.key) || event.target.closest('video')) return;
        event.preventDefault();
        show(index+(event.key==='ArrowRight' ? 1 : -1));
    }
    function updateNavigation() {
        previous.disabled = !slides[index-1];
        next.disabled = !slides[index+1];
        previous.hidden = next.hidden = number.hidden = slides.length<2;
        number.textContent = (index+1)+' / '+slides.length;
        earlier.hidden = index !== 0 || !olderBefore || document.querySelector('#older-messages')?.hidden !== false;
    }
    const cleanup = () => {
        if (viewer.isConnected && dialog.open) return;
        controller?.abort();
        preview.querySelector('video')?.pause();
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        dialog.removeAttribute('data-gallery-quiet');
        dialog.removeEventListener('close',cleanup);
    };
    dialog.addEventListener('close',cleanup);

    async function show(position) {
        const slide = slides[position];
        if (!slide || (controller && position===index)) return;
        const direction = controller ? Math.sign(position-index) : 0;
        controller?.abort();
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        objectUrl = undefined;
        const request = new AbortController();
        controller = request;
        const active = () => !request.signal.aborted && viewer.isConnected;
        index = position;
        preview.querySelector('video')?.pause();
        preview.replaceChildren();
        const thumbnail = slide.thumbnail?.();
        if (thumbnail) preview.append(el('img',{ src:thumbnail,alt:'',draggable:false }));
        if (ambient) {
            ambient.hidden = !thumbnail;
            if (thumbnail) ambient.src = thumbnail;
            else ambient.removeAttribute('src');
        }
        download.hidden = true;
        download.removeAttribute('href');
        menu.hidden = true;
        dialog.querySelector('[aria-controls=gallery-more-actions]')?.setAttribute('aria-expanded','false');
        preview.classList.toggle('gallery-video',slide.kind==='video');
        progress.hidden = true;
        feedback.textContent = t('loading');
        if (room) {
            name.textContent = slide.item.sender===status.boot.user.id ? titleOf(status.boot.user) :
                slide.item.sender===room.peer ? titleOf(room) : '@'+slide.item.username;
            const date = new Date(Number(slide.item.created)*1000);
            stamp.dateTime = date.toISOString();
            stamp.textContent = date.toDateString()===new Date().toDateString() ?
                t('chatToday')+' · '+roomTime(slide.item.created) :
                new Intl.DateTimeFormat(lang(),{ dateStyle:'medium',timeStyle:'short' }).format(date);
            dialog.setAttribute('aria-label',slide.name);
            updateNavigation();
            if (direction && !reduceChatMotion.matches && preview.animate) {
                preview.animate([{ opacity:.42,translate:(direction*34)+'px 0' },
                    { opacity:1,translate:'none' }],{duration:220,easing:'cubic-bezier(.16,.78,.28,1)'});
            }
        }
        try {
            const blob = await slide.load(request.signal,value => {
                if (!active()) return;
                progress.hidden = false;
                progress.value = value;
            });
            if (!active()) return;
            const playbackBlob = slide.kind==='video' && ['video/quicktime','video/x-m4v'].includes(blob.type) ?
                blob.slice(0,blob.size,'video/mp4') : blob;
            const url = URL.createObjectURL(playbackBlob);
            objectUrl = url;
            download.download = slide.name;
            download.href = url;
            download.hidden = false;
            const content = slide.kind === 'image' ? el('img',{ alt:slide.name,draggable:false }) :
                slide.kind === 'video' ? el('video',{ controls:true,playsinline:true,'webkit-playsinline':true,
                    preload:'auto',poster:thumbnail }) : null;
            if (content) {
                content.addEventListener('error',() => {
                    if (!active()) return;
                    progress.hidden = true;
                    feedback.textContent = t(slide.kind==='video' ? 'videoCompatibility' : 'mediaUnplayable');
                    preview.replaceChildren(thumbnail ? el('img',{ src:thumbnail,alt:slide.name }) : '');
                },{once:true});
                if (slide.onPoster) {
                    const capture = () => videoPoster(content).then(slide.onPoster).catch(() => {});
                    content.addEventListener('loadeddata',capture,{once:true});
                    content.addEventListener('playing',capture,{once:true});
                }
                content.src = url;
                if (slide.kind === 'image' && thumbnail && content.decode) {
                    await content.decode().catch(() => {});
                    if (!active()) return;
                    if (!content.naturalWidth) return;
                }
                preview.replaceChildren(content);
            }
            feedback.textContent = '';
            progress.hidden = true;
        } catch (error) {
            if (active()) {
                progress.hidden = true;
                feedback.textContent = errorText(error);
            }
        }
    }
    show(index);
}

function wireGallerySwipe(stage,move,canMove) {
    let press, ignoreClick = 0;
    stage.addEventListener('pointerdown',event => {
        if (!event.isPrimary || event.button!==0) return;
        const video = event.target.closest('video');
        if (video && event.clientY > video.getBoundingClientRect().bottom-55) return;
        press = { id:event.pointerId,x:event.clientX,y:event.clientY,horizontal:false };
    });
    stage.addEventListener('pointermove',event => {
        if (press?.id !== event.pointerId) return;
        const x = event.clientX-press.x, y = event.clientY-press.y;
        if (!press.horizontal) {
            if (Math.abs(y)>12 && Math.abs(y)>Math.abs(x)) { press = null; return; }
            if (Math.abs(x)<10 || Math.abs(x)<Math.abs(y)*1.3) return;
            press.horizontal = true;
            stage.setAttribute('data-gallery-dragging','');
            stage.setPointerCapture(event.pointerId);
        }
        stage.style.setProperty('--gallery-pull',(canMove(x<0 ? 1 : -1) ? x*.6 : x*.15)+'px');
    });
    const finish = event => {
        if (event.type==='lostpointercapture' && event.target!==stage) return;
        if (press?.id !== event.pointerId) return;
        const x = event.clientX-press.x;
        const shouldMove = event.type==='pointerup' && press.horizontal && Math.abs(x)>=48;
        if (press.horizontal) ignoreClick = performance.now()+400;
        press = null;
        stage.removeAttribute('data-gallery-dragging');
        stage.style.removeProperty('--gallery-pull');
        if (shouldMove) move(x<0 ? 1 : -1);
    };
    for (const event of ['pointerup','pointercancel','lostpointercapture']) stage.addEventListener(event,finish);
    stage.addEventListener('click',event => {
        if (performance.now()>=ignoreClick) return;
        event.preventDefault();
        event.stopImmediatePropagation();
    },true);
}

function chatFile(payload,format,name,kind,room,entry) {
    const { data,loadFile } = payload;
    const type = kind === 'image' || kind === 'video' || kind === 'audio' ? format : 'application/octet-stream';
    const load = (signal,progress) => loadFile ? loadFile(type,signal,progress) : new Blob([data],{ type });
    if (!loadFile && kind !== 'image' && kind !== 'video') return media(data,format,name);
    const visual = kind === 'image' || kind === 'video';
    const slide = { name,kind,load,item:entry.item,payload };
    const open = el('button',{ type:'button',class:visual ? 'media-image chat-media-card' : 'attachment',
        'aria-label':t(visual ? 'openMedia' : 'download')+' · '+name,
        onclick:() => viewChatMedia(slide,visual ? room : null,open) });
    if (!visual) {
        open.append(icon('download',19),el('span',{ dir:'auto' },name));
        return open;
    }
    const isVideo = kind === 'video';
    const fallback = el('span',{ class:'media-card-label',dir:'auto' },name);
    const play = el('span',{ class:'media-play','aria-hidden':'true' },icon(isVideo?'play':'photo',22));
    const thumb = el('img',{ alt:name,decoding:'async' });
    slide.thumbnail = () => thumb.naturalWidth ? thumb.src : '';
    if (isVideo) slide.onPoster = paintPoster;
    entry.media = slide;
    open.classList.add('media-card-placeholder');
    open.append(fallback,play);
    function paintPoster(blob) {
        if (!blob?.size || thumb.hasAttribute('src')) return;
        thumb.addEventListener('load',() => {
            open.classList.remove('media-card-placeholder');
            if (allowScroll && open.isConnected) queueChatScroll();
        },{once:true});
        thumb.addEventListener('error',() => { thumb.remove(); thumb.removeAttribute('src'); },{once:true});
        open.prepend(thumb);
        thumb.src = addMediaUrl(thumb,blob);
    }
    if (!isVideo && data.length) paintPoster(new Blob([data],{type:loadFile?'image/jpeg':format}));
    if (isVideo) {
        const poster = payload.header.poster;
        if (loadFile && data.length) paintPoster(new Blob([data],{type:'image/jpeg'}));
        else if (typeof poster==='string' && /^[A-Za-z0-9+/]+={0,2}$/.test(poster) && poster.length<=12_680) {
            try { paintPoster(new Blob([bytes(poster)],{type:'image/jpeg'})); } catch { /* Use the video below. */ }
        }
        if (!loadFile && data.length && !thumb.hasAttribute('src')) {
            deferredPosters.set(open,() => videoFilePoster(new Blob([data],{ type:format })).then(blob => {
                if (open.isConnected) paintPoster(blob);
            }).catch(() => {}));
            posterObserver.observe(open);
        }
    } else if (data.length) play.remove();
    return open;
}

async function openMediaStudio(room,selected,chooser,back) {
    const file = mediaFile(selected);
    const video = file.type.startsWith('video/');
    const gif = file.type === 'image/gif' || /\.gif$/i.test(file.name);
    if (!file.size) throw new Error('input');
    const editor = video || gif ? null : await photoStage(file,{ crop:true });
    if (!chooser.isConnected || status.room !== room) return;
    const draft = uniqueId();
    let preview = editor?.canvas;
    if (!preview) {
        preview = video ? el('video',{ controls:true,playsinline:true,preload:'auto' }) : el('img',{ alt:t('photoPreview') });
        preview.src = addMediaUrl(preview,file);
    }
    const caption = el('textarea',{ name:'caption',maxlength:1000,rows:1,dir:'auto',
        placeholder:t('mediaCaption'),'aria-label':t('mediaCaption') });
    const quality = !gif ? el('select',{ 'aria-label':t('mediaQuality') },
        el('option',{ value:'standard' },t('mediaStandard')),
        el('option',{ value:'high' },t('mediaHigh')),
        video ? el('option',{ value:'original' },t('mediaOriginal')) : null) : null;
    const progress = el('progress',{ max:1,value:0,hidden:true,'aria-label':t('sendingMedia') });
    const feedback = el('p',{ class:'media-feedback',role:'status' });
    const send = el('button',{ type:'submit',class:'media-send','aria-label':t('send'),title:t('send') },icon('plane',21));
    const controller = new AbortController();
    const report = label => value => {
        progress.hidden = false;
        progress.value = value;
        feedback.textContent = t(label);
    };
    const studio = el('form',{ class:'attachment-studio',onsubmit:async event => {
        event.preventDefault();
        if (send.disabled) return;
        send.disabled = true;
        preview.pause?.();
        try {
            feedback.textContent = t('preparingMedia');
            let output = file;
            if (editor) {
                const blob = await editor.compressed(quality.value);
                output = new File([blob],file.name.replace(/\.[^.]+$/,'')+(blob.type==='image/webp'?'.webp':'.jpg'),{type:blob.type});
            } else if (video) {
                output = await prepareVideo(file,preview,quality.value,controller.signal,report('compressingVideo'));
            }
            if (controller.signal.aborted) return;
            const compact = output.size<=inlineAttachmentLimit;
            let poster = video ? await videoPoster(preview,{compact}) ?? await videoFilePoster(output,{compact}) : null;
            if (editor && !compact) {
                const canvas = document.createElement('canvas');
                const ratio = Math.min(1,384/Math.max(editor.canvas.width,editor.canvas.height));
                canvas.width = Math.max(1,Math.round(editor.canvas.width*ratio));
                canvas.height = Math.max(1,Math.round(editor.canvas.height*ratio));
                canvas.getContext('2d').drawImage(editor.canvas,0,0,canvas.width,canvas.height);
                poster = await encodeJpeg(canvas,32000).catch(() => null);
            }
            if (controller.signal.aborted) return;
            feedback.textContent = t('sendingMedia');
            await sendFile(room,output,undefined,caption.value.trim(),draft,
                { preview:compact ? null : poster,poster:compact && poster ? base64(new Uint8Array(await poster.arrayBuffer())) : undefined,
                    signal:controller.signal,progress:report('sendingMedia') });
            if (studio.isConnected) back(selected);
        } catch (error) {
            if (error.name !== 'AbortError') feedback.textContent = errorText(error);
        } finally {
            send.disabled = false;
            progress.hidden = true;
        }
    }},el('div',{ class:'media-editor-stage' },preview),
    el('div',{ class:'media-editor-footer' },progress,feedback,caption,
        el('div',{ class:'media-editor-actions' },button(t('back'),() => back(),{ icon:'back',iconOnly:true,class:'icon-button' }),
            el('div',{ class:'media-editor-tools' },editor?.tools,quality),send)));
    showDialog(t(video ? 'videoPreview' : 'mediaStudio'),studio,'media-screen media-editor');
    const cleanup = () => {
        if (studio.isConnected && dialog.open) return;
        controller.abort();
        dialog.removeEventListener('close',cleanup);
    };
    dialog.addEventListener('close',cleanup);
}

function openAttachment(room,gifs) {
    const activity = el('p',{ class:'media-feedback',role:'status' });
    const progress = el('progress',{ max:1,value:0,hidden:true,'aria-label':t('sendingMedia') });
    const gallery = el('div',{ class:'attachment-gallery' });
    const photos = el('input',{ type:'file',multiple:true,accept:photoTypes+',video/*',class:'sr-only',tabindex:-1 });
    const files = el('input',{ type:'file',class:'sr-only',tabindex:-1 });
    const tracks = el('input',{ type:'file',accept:musicAccept,class:'sr-only',tabindex:-1 });
    const chooser = el('div',{ class:'attachment-picker' },photos,files,tracks,gallery,activity,progress,
        el('div',{ class:'attachment-choices' },
            button(t('importMedia'),() => { if (!busy) photos.click(); },{ icon:'photo',class:'attachment-choice' }),
            button(t('pickMusic'),() => { if (!busy) tracks.click(); },{ icon:'music',class:'attachment-choice' }),
            button(t('browseFiles'),() => { if (!busy) files.click(); },{ icon:'file',class:'attachment-choice' }),
            gifs ? button(t('packs'),() => { closeDialog(); gifs(); },{ icon:'sticker',class:'attachment-choice' }) : null));
    let imported = [];
    let busy = false;
    function renderGallery() {
        gallery.replaceChildren(...imported.map(file => {
            const item = mediaFile(file);
            const video = item.type.startsWith('video/');
            const thumb = el(video ? 'video' : 'img',video ? { muted:true,playsinline:true,preload:'metadata' } :
                { alt:'',loading:'lazy' });
            thumb.src = addMediaUrl(thumb,item);
            return el('button',{ type:'button',class:'gallery-item','aria-label':file.name,onclick:() => edit(file) },
                thumb,video ? icon('play',18) : null);
        }));
        gallery.hidden = !imported.length;
    }
    function restore(sent) {
        if (sent) imported = imported.filter(file=>file!==sent);
        activity.textContent = '';
        if (sent && !imported.length) return closeDialog();
        renderGallery();
        showDialog(t(imported.length ? 'recentMedia' : 'attachment'),chooser,'sheet attachment-sheet');
    }
    async function edit(file) {
        if (busy) return;
        busy = true;
        activity.textContent = t('loading');
        try { await openMediaStudio(room,file,chooser,restore); }
        catch (error) { activity.textContent = errorText(error); }
        finally { busy = false; if (!chooser.isConnected) activity.textContent = ''; }
    }
    photos.addEventListener('change',() => {
        if (busy || !chooser.isConnected) return;
        const selected = [...photos.files];
        photos.value = '';
        if (!selected.length) return;
        if (imported.length+selected.length>16) { activity.textContent = t('galleryLimit'); return; }
        imported.push(...selected);
        renderGallery();
        activity.textContent = '';
        if (imported.length===1) edit(imported[0]);
    });
    files.addEventListener('change',async () => {
        const file = files.files[0];
        files.value = '';
        if (!file || busy || !chooser.isConnected) return;
        const track = musicFile(file);
        if (track) return openMusicUpload(room,track);
        try {
            busy = true;
            activity.textContent = t('sendingMedia');
            await sendFile(room,file,undefined,undefined,undefined,{ progress:value => {
                progress.hidden = false;
                progress.value = value;
            } });
            if (chooser.isConnected) closeDialog();
        } catch (error) { activity.textContent = errorText(error); }
        finally { busy = false; progress.hidden = true; progress.value = 0; }
    });
    tracks.addEventListener('change',() => {
        const selected = tracks.files[0];
        tracks.value = '';
        if (!selected || busy || !chooser.isConnected) return;
        const file = musicFile(selected);
        if (!file) { activity.textContent = t('musicPlayback'); return; }
        openMusicUpload(room,file);
    });
    restore();
}

function composer(room,allowVoice) {
    const input = el('textarea',{ rows:1, maxlength:4000,value:textDrafts.get(room) ?? '', placeholder:t('messagePlaceholder'),'aria-label':t('compose'),dir:'auto' });
    const reply = el('div',{ class:'reply-draft',id:'reply-draft',hidden:true });
    const cameraPicker = el('input',{ type:'file',accept:'image/*,video/*',class:'sr-only',tabindex:-1 });
    cameraPicker.addEventListener('change',() => {
        const file = cameraPicker.files[0];
        cameraPicker.value = '';
        if (file) openMediaStudio(room,file,formNode,() => closeDialog()).catch(handle);
    });
    const send = el('button',{ type:'submit',class:'send-button','aria-label':t('send'),title:t('send') },icon('plane',20));
    const keepInputFocus = event => {
        if (event.button === 0 && document.activeElement === input) event.preventDefault();
    };
    send.addEventListener('pointerdown',keepInputFocus);
    send.addEventListener('mousedown',keepInputFocus);
    let typed = -Infinity;
    const voice = button(t('voice'),() => startVoice().catch(handle),
        { class:'icon-button voice-button',icon:'mic',iconOnly:true });
    let sizeFrame;
    const autoSize = CSS.supports('field-sizing','content');
    function resizeField() {
        sizeFrame = undefined;
        if (!input.isConnected || autoSize) return;
        const before = input.offsetHeight;
        input.style.height = 'auto';
        input.style.height = input.scrollHeight+'px';
        if (before!==input.offsetHeight && allowScroll) queueChatScroll();
    }
    const camera = button(t('importMedia'),() => cameraPicker.click(),{ class:'icon-button composer-camera',icon:'camera',iconOnly:true });
    const updateControls = () => {
        if (input.value) textDrafts.set(room,input.value);
        else textDrafts.delete(room);
        send.hidden = !input.value.trim();
        camera.hidden = !send.hidden;
        if (!autoSize && !sizeFrame) sizeFrame = requestAnimationFrame(resizeField);
        voice.hidden = !send.hidden && !recording;
    };
    const signalTyping = () => {
        const now = performance.now();
        if (!input.value.trim() || now-typed < 3600) return;
        typed = now;
        api('receipt',{ room,mode:'typing' }).catch(() => { if (typed === now) typed = -Infinity; });
    };
    updateControls();
    input.addEventListener('input',() => {
        updateControls();
        signalTyping();
    });
    const emojiToggle = button(t('emoji'),() => toggleTray('emoji'),{ class:'icon-button emoji-toggle',icon:'smile',iconOnly:true });
    emojiToggle.setAttribute('aria-expanded','false');
    emojiToggle.setAttribute('aria-controls','chat-tray');
    const formNode = el('form',{ class:'composer',onsubmit:event => {
        event.preventDefault();
        const text = input.value.trim();
        if (!text) return;
        try {
            if (!status.key) throw new Error('device');
            validateText(text);
        } catch (error) {
            return handle(error);
        }
        const draft = replyDrafts.get(room);
        const header = { type:'text',text,...(draft ? { reply:{ id:draft.id,by:draft.by,text:draft.text } } : {}) };
        const entry = { id:uniqueId(),room,header,replyAuthor:draft?.name || (draft ? '@'+draft.by : ''),created:Date.now(),state:'sending' };
        textOutbox.set(entry.id,entry);
        const origin = input.getBoundingClientRect();
        input.value = '';
        typed = -Infinity;
        if (draft) {
            replyDrafts.delete(room);
            updateReplyDraft(room);
        }
        input.dispatchEvent(new Event('input',{ bubbles:true }));
        addOutgoingBubble(entry,origin);
        dispatchText(entry);
    } },el('div',{class:'composer-frame'},reply,
        el('div',{ class:'message-field' },
            button(t('attachment'),() => openAttachment(room,() => toggleTray('gifs')),{ class:'icon-button composer-attach',icon:'clip',iconOnly:true }),
            input,camera,
            emojiToggle,
            cameraPicker)),allowVoice ? voice : null,send);
    input.addEventListener('keydown',event => {
        if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && matchMedia('(pointer: fine)').matches) {
            event.preventDefault();
            formNode.requestSubmit();
        }
    });
    async function startVoice() {
        if (!allowVoice || recording || voice.disabled) return;
        voice.disabled = true;
        try {
            const draft = await captureVoice({
                valid:() => status.room === room && formNode.isConnected,
                send:async (file,metadata) => {
                    if (file.size>mediaLimit) throw new Error('large');
                    await sendContent(room,{ type:'file',name:file.name,mime:file.type,voice:metadata },
                        new Uint8Array(await file.arrayBuffer()));
                },
                onClose:() => {
                    recording?.node.remove();
                    recording = null;
                    formNode.hidden = false;
                },
                onError:handle,
            });
            if (!draft) return;
            recording = draft;
            closeTray();
            formNode.hidden = true;
            dock.append(draft.node);
        } catch {
            handle(new Error('voiceError'));
        } finally { voice.disabled = false; }
    }
    const tray = el('div',{ id:'chat-tray',class:'chat-media-tray',hidden:true });
    function closeTray() {
        if (tray.hidden) return;
        if (tray.contains(document.activeElement)) document.activeElement.blur();
        tray.hidden = true;
        tray.classList.remove('tray-searching');
        emojiToggle.setAttribute('aria-expanded','false');
        if (allowScroll) queueChatScroll();
    }
    input.addEventListener('focus',closeTray);
    function toggleTray(tab) {
        if (!tray.hidden && tray.dataset.tab===tab) return closeTray();
        openTray(tab);
    }
    function openTray(tab) {
        if (!formNode.isConnected) return;
        input.blur();
        if (tray.contains(document.activeElement)) document.activeElement.blur();
        tray.hidden = false;
        emojiToggle.setAttribute('aria-expanded','true');
        // Keep the category, search and scroll position when switching back to emoji.
        if (tab!=='emoji' || tray.dataset.tab!==tab) renderChatTray(tray,room,tab,openTray,closeTray,emoji => {
            const start = input.selectionStart, end = input.selectionEnd;
            if (input.value.length-end+start+emoji.length > input.maxLength) return false;
            input.setRangeText(emoji,start,end,'end');
            input.dispatchEvent(new Event('input',{ bubbles:true }));
            return true;
        }).catch(handle);
        if (allowScroll) queueChatScroll();
    }
    formNode.prepend(stickerPanel.suggestions(input,{
        active:() => status.room===room && !recording,
        send:(pack,item) => sendCatalogSticker(room,pack,item),
    }));
    const dock = el('div',{ class:'composer-dock' },formNode,tray);
    applyReplyDraft(reply,room);
    return dock;
}

const gifPresets = [
    ['😂','Laugh','خنده','#334054'],['💚','Love','عشق','#23504e'],['🙌','Celebrate','جشن','#323454'],
    ['🔥','Fire','آتش','#4e3447'],['👀','Look','نگاه','#294454'],['👋','Hello','سلام','#274e4f'],
    ['😮','Wow','تعجب','#46365d'],['👍','Yes','آره','#345352'],['🥲','Sad','غم','#2f4560'],
];

async function presetGif([emoji,name,,color]) {
    const canvas = el('canvas',{ width:144,height:144 });
    const context = canvas.getContext('2d');
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.font = '64px system-ui';
    const frames = [];
    for (let frame=0;frame<8;frame++) {
        const phase = frame*Math.PI/4;
        context.fillStyle = color;
        context.fillRect(0,0,144,144);
        context.save();
        context.translate(72,73-Math.sin(phase)*11);
        context.rotate(Math.cos(phase)*.13);
        context.fillText(emoji,0,0);
        context.restore();
        const blob = await new Promise(resolve => canvas.toBlob(resolve,'image/png'));
        if (!blob) throw new Error('photoDecode');
        frames.push(blob);
    }
    return makeGif(frames,name.toLowerCase(),11);
}

async function renderChatTray(tray,room,tab,change,closeTray,insert) {
    tray.dataset.tab = tab;
    const grid = el('div',{ class:'tray-scroll' });
    const rail = tab === 'stickers' ? el('div',{ class:'sticker-rail','aria-label':t('stickers') }) :
        tab === 'emoji' ? el('div',{ class:'emoji-category-rail',role:'group','aria-label':t('emojiCategories') }) : null;
    const search = searchInput(t(tab==='emoji' ? 'emojiSearch' : 'searchMedia'));
    search.addEventListener('focus',() => tray.classList.add('tray-searching'));
    search.addEventListener('keydown',event => {
        if (event.key==='Enter' && !event.isComposing) { event.preventDefault(); search.blur(); }
    });
    const emojiOffer = tab==='emoji' ? el('aside',{ class:'emoji-pack-offer','aria-label':t('emojiAppearance'),hidden:true }) : null;
    const tabs = el('div',{ class:'tray-tabs' },...['gifs','stickers','emoji'].map(key =>
        el('button',{ type:'button','aria-pressed':String(key===tab),onclick:() => change(key) },t(key))));
    const toolbar = el('div',{ class:'tray-toolbar' },icon('search',17),search,
        button(t('close'),closeTray,{ class:'icon-button dialog-close',icon:'close',iconOnly:true }));
    const upload = el('input',{ class:'sr-only',type:'file',accept:'image/gif,.gif',tabindex:-1 });
    const tools = tab === 'gifs' ? el('div',{ class:'tray-actions' },upload,
        button(t('pickGif'),() => upload.click(),{ class:'text-button' }),
        button(t('makeGif'),() => openGifMaker(room),{ class:'text-button' })) :
        tab === 'stickers' ? button(t('packs'),() => openPacks(room).catch(handle),{ class:'text-button' }) : null;
    tray.replaceChildren(...[toolbar,tabs,rail,emojiOffer,grid,tools].filter(Boolean));
    const perform = async (control,work) => {
        if (control.disabled || status.room !== room) return;
        control.disabled = true;
        try { await work(); if (grid.isConnected) closeTray(); }
        catch (error) { handle(error); }
        finally { control.disabled = false; }
    };
    upload.addEventListener('change',() => {
        const file = upload.files[0];
        upload.value = '';
        if (file) perform(upload,() => sendFile(room,file));
    });
    if (tab === 'stickers') {
        const locals = await localPacks().catch(() => []);
        if (grid.isConnected) stickerPanel.mountPicker(rail,grid,search,{ locals,readLocal:localPacks,
            send:(control,pack,item) => perform(control,() => sendCatalogSticker(room,pack,item)),
            sendLocal:(control,pack,index) => perform(control,() => sharePack(room,pack,index)) });
        return;
    }
    if (tab === 'emoji') return mountEmojiPicker(rail,grid,search,{ insert,account:status.boot.user.id,offer:emojiOffer });
    if (!grid.isConnected) return;
    const paint = () => {
        const query = search.value.trim().toLocaleLowerCase();
        const match = name => name.toLocaleLowerCase().includes(query);
        const tiles = gifPresets.filter(value => match(value.join(' '))).map(entry =>
            el('button',{ type:'button',class:'tray-gif',onclick:event => {
                perform(event.currentTarget,async () => sendFile(room,await presetGif(entry)));
            } },el('span',{},entry[0]),el('small',{},entry[lang()==='fa' ? 2 : 1])));
        grid.replaceChildren(tiles.length ? el('div',{ class:'tray-grid' },...tiles) :
            el('p',{ class:'muted fine' },t('none')));
    };
    search.addEventListener('input',paint);
    paint();
}

function sendCatalogSticker(room,pack,item) {
    return sendContent(room,{ type:'sticker',pack:pack.id,name:pack.title,sticker:item });
}

function unpack(header,data) {
    if (!Array.isArray(header.items) || header.items.length < 1 || header.items.length > 8 ||
        typeof header.name !== 'string' || header.name.length > 60) throw new Error('input');
    let position = 0;
    const files = header.items.map(item => {
        if (!Number.isInteger(item.size) || item.size < 1 || position + item.size > data.length ||
            !packTypes.has(item.mime) || typeof item.name !== 'string') throw new Error('input');
        const file = new File([data.slice(position,position + item.size)],item.name,{ type:item.mime });
        position += item.size;
        return file;
    });
    if (position !== data.length) throw new Error('input');
    return { id:header.pack, name:header.name, files };
}

async function localPacks() {
    return await localRead('packs:' + status.boot.user.id) ?? [];
}

async function savePack(pack) {
    const key = 'packs:' + status.boot.user.id;
    const packs = await localPacks();
    if (!packs.some(item => item.id === pack.id)) await localWrite(key,[...packs,pack]);
    document.dispatchEvent(new Event('teenista-local-stickers'));
    showToast(t('saved'));
}

async function sharePack(room,pack,featured = null,forwarded = false) {
    const size = pack.files.reduce((total,file) => total + file.size,0);
    if (size > mediaLimit) throw new Error('large');
    const items = pack.files.map(file => ({ name:file.name,mime:file.type,size:file.size }));
    if (featured === null) {
        return sendContent(room,{ type:'pack',pack:pack.id,name:pack.name,items,forwarded },
            new Uint8Array(await new Blob(pack.files).arrayBuffer()),undefined,!forwarded);
    }
    const chosen = pack.files[featured];
    const header = { type:'localSticker',pack:pack.id,name:pack.name,featured,items,forwarded };
    const data = new Uint8Array(await chosen.arrayBuffer());
    if (pack.files.length===1) return sendContent(room,header,data,undefined,!forwarded);
    const rest = new Blob(pack.files.filter((_,index) => index!==featured));
    const upload = await uploadMedia(api,room,rest,undefined,undefined,status.boot.user.id);
    try {
        await sendContent(room,{ ...header,media:upload.reference },data,undefined,!forwarded,upload.reference);
        upload.save();
    } finally { await upload.cancel(); }
}

async function openPacks(room) {
    const packs = await localPacks();
    const children = packs.map(pack => el('section',{ class:'pack-card stack' },
        el('strong',{},pack.name),el('div',{ class:'pack-grid' },...pack.files.map((file,index) => {
            const url = URL.createObjectURL(file);
            const thumb = el('img',{ class:'local-media',src:url,alt:file.name });
            objectUrls.set(thumb,url);
            return el('button',{ type:'button',class:'emoji-button',onclick:async event => {
                const target = event.currentTarget;
                target.disabled = true;
                try { closeDialog(); await sharePack(room,pack,index); }
                catch (error) { handle(error); } finally { target.disabled = false; }
            } },thumb);
        })),
        actionButton('sharePack',async () => { closeDialog(); await sharePack(room,pack); })));
    const create = form([
        field(t('packName'),'name',{ maxlength:60 }),
        el('label',{ class:'field' },el('span',{},t('packFiles')),
            el('input',{ name:'items',type:'file',multiple:true,accept:[...packTypes].join(','),required:true })),
    ],t('createPack'),async (data,node) => {
        const files = [...node.elements.items.files];
        if (!files.length || files.length > 8 || files.reduce((total,file) => total + file.size,0) > mediaLimit) {
            throw new Error('large');
        }
        if (files.some(file => !packTypes.has(file.type) || !file.size)) throw new Error('mediaType');
        await savePack({ id:uniqueId(),name:data.name.trim(),files });
        await openPacks(room);
    });
    showDialog(t('packs'),el('div',{ class:'stack' },...children,create,
        button(t('makeGif'),() => openGifMaker(room))));
}

function openGifMaker(room) {
    const picker = filePicker(t('chooseFrames'),'frames',{
        hint:t('gifFrames'),multiple:true,accept:'image/png,image/jpeg,image/webp',
    });
    showDialog(t('makeGif'),form([
        field(t('packName'),'name',{ maxlength:60 }),
        field(t('gifSpeed'),'delay',{ type:'number',min:80,max:1000,step:10,value:300 }),
        picker.root,
    ],t('makeGif'),async (data,node) => {
        const frames = [...node.elements.frames.files];
        if (frames.length < 2 || frames.length > 12 || frames.some(frame => !packTypes.has(frame.type))) {
            throw new Error('input');
        }
        if (frames.some(frame => frame.size > 10_000_000)) throw new Error('large');
        const name = data.name.trim();
        if (!name) throw new Error('input');
        const gif = await makeGif(frames,name,Number(data.delay) / 10);
        await savePack({ id:uniqueId(),name,files:[gif] });
        await openPacks(room);
    }));
}

function packMessage(header,data) {
    const pack = unpack(header,data);
    const tile = file => stickerMessageButton(stickerVisual({ mime:file.type },{ blob:file }),
        () => openLocalSticker(pack.name,file,async () => pack));
    if (Number.isInteger(header.featured) && pack.files[header.featured]) return tile(pack.files[header.featured]);
    const grid = el('div',{ class:'pack-grid message-pack' },...pack.files.map(tile));
    return el('div',{ class:'pack-card' },el('strong',{ dir:'auto' },pack.name),grid,
        actionButton('savePack',() => savePack(pack)));
}

function stickerMessageButton(visual,open) {
    return el('button',{ type:'button',class:'sticker-message-button',onclick:open,'aria-label':t('stickerPack') },visual);
}

function localStickerFile(header,data) {
    const item = Number.isInteger(header.featured) && header.items?.[header.featured];
    if (!Array.isArray(header.items) || header.items.length>8 || typeof header.name!=='string' || header.name.length>60 ||
        !item || !packTypes.has(item.mime) || typeof item.name!=='string' || !data.length || data.length!==item.size) throw new Error('input');
    return new File([data],item.name,{ type:item.mime });
}

async function loadLocalStickerPack(payload,file) {
    const { header } = payload;
    if (header.items.length===1) return { id:header.pack,name:header.name,files:[file] };
    if (!payload.loadFile) throw new Error('missing');
    const extra = await payload.loadFile('application/octet-stream');
    const remaining = header.items.filter((_,index) => index!==header.featured);
    const pack = unpack({ ...header,items:remaining },new Uint8Array(await extra.arrayBuffer()));
    pack.files.splice(header.featured,0,file);
    return pack;
}

function openLocalSticker(title,file,load) {
    const content = el('div',{ class:'sticker-preview-grid' },stickerVisual({ mime:file.type },{ blob:file }));
    const download = button(t('stickerDownload'),async () => {
        download.disabled = true;
        download.textContent = t('loading');
        try {
            const pack = await load();
            await savePack(pack);
            if (!content.isConnected || !dialog.open) return;
            content.replaceChildren(...pack.files.map(asset => stickerVisual({ mime:asset.type },{ blob:asset,animate:false })));
            download.textContent = t('stickerInstalled');
        } catch (error) {
            handle(error);
            download.textContent = t('stickerDownload');
            download.disabled = false;
        }
    },{ class:'button primary sticker-add' });
    showDialog(title,el('section',{ class:'stack' },download,content),'sheet sticker-sheet');
}

async function fetchMessage(room,item,signal) {
    if (!item.wrapped || !status.key) return null;
    await verifyDevices(status.boot.user.id,[{ id:item.device,user:item.sender,publicKey:item.publicKey }]);
    const ciphertext = item.inline_body ?? await queueMessageBody(signal,async () =>
        (await api('body',undefined,{ id:item.id,version:item.version ?? 0 },{ signal })).ciphertext);
    if (signal?.aborted) return null;
    return decodeRoomMessage(room,item,ciphertext,signal);
}

async function decodeRoomMessage(room,item,ciphertext,signal) {
    const key = status.key;
    const owner = status.boot.user.id;
    const payload = await decrypt(room,item,key,ciphertext);
    if (Number(item.version) && payload.header.editRevision !== Number(item.version)) throw new Error('locked');
    if (!signal?.aborted && status.key===key && status.boot.user?.id===owner) {
        rememberOfflineMessage(owner,key.id,room,item,ciphertext);
    }
    if (['file','localSticker'].includes(payload.header.type) && payload.header.media) {
        payload.loadFile = (type,signal,progress) => loadMedia(api,item.id,payload.header.media,type,signal,progress,owner);
    }
    return payload;
}

async function readRoomMessage(room,id,signal) {
    const cached = room===status.room ? messageCache.get(id) : null;
    if (cached?.payload) return { item:cached.item,payload:cached.payload };
    const { item,ciphertext } = await api('body',undefined,{ id,metadata:1 },{ signal });
    if (item.room_id!==room || !status.key) throw new Error('missing');
    await verifyDevices(status.boot.user.id,[{ id:item.device,user:item.sender,publicKey:item.publicKey }]);
    return { item,payload:await decodeRoomMessage(room,item,ciphertext,signal) };
}

const chatThemes = ['default','ocean','orchid','sunset','graphite'];
const messageEmojis = ['❤️','👍','😂','😮','😢','🔥'];

function applyChatTheme(stage,theme) {
    if (stage) stage.dataset.chatTheme = chatThemes.includes(theme) ? theme : 'default';
}

async function openDataStorage() {
    const owner = status.boot.user.id;
    const entries = await cacheEntries(owner).catch(() => { throw new Error('mediaCacheFailed'); });
    if (status.boot.user?.id!==owner) return;
    const size = bytes => new Intl.NumberFormat(lang(),{ maximumFractionDigits:1 }).format(bytes/1048576)+' '+t('storageMb');
    const remove = async kind => {
        if (!await ask(t('clearDeviceMedia'),t('clearDeviceMediaConfirm'),t('clearDeviceMedia'))) return openDataStorage();
        await clearMediaCache(owner,kind).catch(() => { throw new Error('mediaCacheFailed'); });
        await openDataStorage();
        showToast(t('deviceMediaCleared'));
    };
    const rows = [];
    for (const [kind,label,symbol] of [['image','storagePhotos','photo'],['video','storageVideos','play'],
        ['audio','storageAudio','music'],['file','storageFiles','file']]) {
        const files = entries.filter(entry => entry.kind===kind);
        if (!files.length) continue;
        rows.push(settingRow(label,symbol,() => remove(kind).catch(handle),size(files.reduce((sum,file) => sum+file.bytes,0))));
    }
    const clearHistory = async () => {
        if (await ask(t('offlineClear'),t('offlineClearConfirm'),t('offlineClear'))) {
            await resetOfflineHistory(offlineMode ? offlineSnapshot?.session : undefined);
            showToast(t('offlineCleared'));
        }
        await openDataStorage();
    };
    showDialog(t('dataStorage'),el('section',{ class:'device-storage stack' },
        el('div',{ class:'storage-total' },el('span',{ class:'muted' },t('mediaOnDevice')),
            el('strong',{},size(entries.reduce((sum,file) => sum+file.bytes,0)))),
        el('p',{ class:'muted fine' },t('deviceStorageHelp')),
        rows.length ? el('div',{ class:'setting-group' },rows) : el('p',{ class:'muted' },t('deviceMediaEmpty')),
        rows.length ? button(t('clearDeviceMedia'),() => remove().catch(handle),{ class:'button danger',icon:'trash' }) : null,
        button(t('offlineClear'),() => clearHistory().catch(handle),{ class:'button',icon:'history' })),'sheet storage-sheet');
}

function openChatTheme(room) {
    const current = status.rooms.find(item=>item.id===room.id)?.theme ?? 'default';
    const options = el('fieldset',{ class:'chat-theme-options' },
        el('legend',{ class:'sr-only' },t('chatTheme')),
        ...chatThemes.map(theme => el('label',{ class:'chat-theme-choice','data-theme':theme },
            el('input',{ type:'radio',name:'theme',value:theme,checked:theme===current }),
            el('span',{ class:'theme-swatch','aria-hidden':'true' },el('i'),el('i')),el('span',{},t('theme_'+theme)))));
    showDialog(t('chatTheme'),form([options],t('save'),async ({theme}) => {
        const answer = await api('chatTheme',{ room:room.id,theme });
        const saved = status.rooms.find(item=>item.id===room.id);
        if (saved) saved.theme = answer.theme;
        if (status.room===room.id) applyChatTheme(document.querySelector('#chat-stage'),answer.theme);
        closeDialog();
    }),'sheet');
}

function openChatSearch(room) {
    const term = searchInput(t('messageSearchPhrase'),{ required:true,maxlength:100,dir:'auto' });
    const results = el('div',{ class:'chat-search-results stack' });
    const feedback = el('p',{ class:'muted fine',role:'status' });
    const normalize = value => value.normalize('NFKC').toLowerCase().replaceAll('ي','ی').replaceAll('ك','ک');
    let before, phrase, generation=0, controller;
    const more = actionButton('searchOlderMessages',() => search(false));
    const root = el('div',{ class:'stack' },
        el('form',{ class:'search-box',onsubmit:event => {
            event.preventDefault();
            search(true).catch(error=>{ if (error.name!=='AbortError') handle(error); });
        } },icon('search',17),term,el('button',{ type:'submit',class:'text-button' },t('searchMessages'))),
        feedback,results,more);
    more.hidden = true;
    async function search(reset) {
        if (reset) {
            phrase = normalize(term.value.trim());
            before = null;
            results.replaceChildren();
        }
        if (!phrase || !status.key) return;
        controller?.abort();
        const request = ++generation;
        const next = new AbortController();
        controller = next;
        const own = status.key;
        const user = status.boot.user.id;
        feedback.textContent = t('loading');
        more.hidden = true;
        try {
            for (let page=0;page<4;page++) {
                const batch = await api('searchWindow',undefined,{ room:room.id,...(before ? {before} : {}) },
                    { signal:next.signal });
                if (!root.isConnected || request!==generation || status.boot.user?.id!==user) return;
                before = batch.before;
                for (const item of batch.messages) {
                    if (next.signal.aborted) return;
                    let text;
                    try {
                        await verifyDevices(user,[{ id:item.device,user:item.sender,publicKey:item.publicKey }]);
                        const { header } = await decrypt(room.id,item,own,item.ciphertext);
                        if (Number(item.version) && header.editRevision!==Number(item.version)) continue;
                        if (header.type==='text' && typeof header.text==='string') {
                            text = filterWords(header.text,match=>'•'.repeat(match.length));
                        }
                    } catch { continue; }
                    if (!text || !normalize(text).includes(phrase) || request!==generation) continue;
                    results.append(el('button',{ type:'button',class:'chat-search-result',onclick:() => {
                        viewSearchResult(room,item).catch(handle);
                    } },el('span',{ dir:'auto' },text),el('time',{ class:'muted fine' },roomTime(item.created))));
                }
                if (!before || results.childElementCount) break;
            }
        } finally {
            if (request===generation && root.isConnected) {
                feedback.textContent = results.childElementCount ? '' : t(before ? 'noMatchesInPage' : 'noMessageMatches');
                more.hidden = !before;
            }
        }
    }
    showDialog(t('searchMessages'),root,'sheet');
    const cleanup = () => {
        if (root.isConnected && dialog.open) return;
        controller?.abort();
        dialog.removeEventListener('close',cleanup);
    };
    dialog.addEventListener('close',cleanup);
}

async function viewSearchResult(room,item) {
    closeDialog();
    if (status.room!==room.id) return;
    allowScroll = false;
    restorePosition = undefined;
    if (!messageCache.has(item.id)) await refreshChat(true,Number(item.seq)+1);
    const target = messageCache.get(item.id)?.node;
    if (!target) throw new Error('missing');
    target.scrollIntoView({ block:'center' });
    target.classList.add('message-highlight');
    setTimeout(() => target.classList.remove('message-highlight'),1300);
}

function openMessageEdit(item,payload,room) {
    showDialog(t('editMessage'),form([el('label',{ class:'field' },
        el('span',{},t('messageText')),el('textarea',{ name:'text',required:true,maxlength:4000,rows:4,
            dir:'auto',value:payload.header.text }))],t('save'),async data => {
        const text = data.text.trim();
        if (!text) throw new Error('input');
        if (filterWords(text,()=> '\u0000')!==text) throw new Error('filtered');
        if (text===payload.header.text) return closeDialog();
        const version = Number(item.version ?? 0);
        const devices = await updateKeys('editKeys',room.id,item.id);
        const envelope = await encrypt(room.id,item.id,status.key,devices,{ ...payload.header,text,editRevision:version+1 });
        await api('editMessage',{ ...envelope,version });
        closeDialog();
        await refreshChat(false,Number(item.seq)+1);
    }),'sheet');
}

async function setMessageReaction(item,room,emoji) {
    const existing = messageCache.get(item.id)?.ownReaction;
    if (existing===emoji) {
        await api('reactMessage',{ room:room.id,message:item.id,remove:true });
    } else {
        const devices = await updateKeys('reactionKeys',room.id,item.id);
        const reaction = await encrypt(room.id,uniqueId(),status.key,devices,{ type:'reaction',message:item.id,emoji });
        await api('reactMessage',{ ...reaction,message:item.id });
    }
    await refreshChat(false,Number(item.seq)+1);
}

async function paintMessageReactions(entry,room,reactions) {
    const generation = (entry.reactionGeneration ?? 0)+1;
    entry.reactionGeneration = generation;
    const sentBy = status.boot.user.id;
    const own = status.key;
    const grouped = new Map();
    let ownReaction;
    if (own) {
        await Promise.all(reactions.map(async reaction => {
            try {
                await verifyDevices(sentBy,[{ id:reaction.device,user:reaction.sender,publicKey:reaction.publicKey }]);
                const { header } = await decrypt(room.id,reaction,own,reaction.ciphertext);
                if (header.type!=='reaction' || header.message!==entry.item.id || !messageEmojis.includes(header.emoji)) return;
                grouped.set(header.emoji,(grouped.get(header.emoji) ?? 0)+1);
                if (reaction.sender===sentBy) ownReaction = header.emoji;
            } catch { /* Reactions from an unverified device stay hidden. */ }
        }));
    }
    if (generation!==entry.reactionGeneration || !entry.node.isConnected || status.boot.user?.id!==sentBy) return;
    entry.ownReaction = ownReaction;
    entry.reactionBox.replaceChildren(...messageEmojis.filter(emoji=>grouped.has(emoji)).map(emoji =>
        el('button',{ type:'button',class:'reaction-chip','aria-pressed':String(emoji===ownReaction),
            disabled:Number(room.closed) || !Number(room.writable ?? 1),
            onclick:() => setMessageReaction(entry.item,room,emoji).catch(handle) },emoji,' ',grouped.get(emoji))));
    entry.reactionBox.hidden = !grouped.size;
}

function messageSummary(payload) {
    if (payload?.header.type === 'text' && typeof payload.header.text === 'string') {
        return filterWords(payload.header.text,match => '•'.repeat(match.length)).trim().slice(0,200);
    }
    if (payload?.header.type === 'file') {
        const header = payload.header;
        if (header.voice) return t('voice')+(header.voice.duration ? ' · '+clipLength(header.voice.duration) : '');
        if (musicType(header.mime,header.name)) return '♪ '+[header.music?.title || trackTitle(header.name),header.music?.artist].filter(Boolean).join(' · ');
        const kind = mediaTypes.get(payload.header.mime?.split?.(';')[0]);
        if (kind==='image' || kind==='video') return t(kind==='image'?'chatPhoto':'chatVideo');
    }
    if (['sticker','localSticker'].includes(payload?.header.type)) return t('chatSticker');
    return t(payload?.header.type === 'pack' ? 'packs' : 'attachmentPreview');
}

function clipLength(seconds) {
    const whole = Math.max(0,Math.floor(Number(seconds)||0));
    return Math.floor(whole/60)+':'+String(whole%60).padStart(2,'0');
}

function applyReplyDraft(node,room) {
    if (!node) return;
    const draft = replyDrafts.get(room);
    node.hidden = !draft;
    node.replaceChildren();
    if (!draft) return;
    node.append(icon('replyArrow',20),el('div',{ class:'quote-copy' },el('strong',{},draft.name || '@'+draft.by),
        el('span',{ dir:'auto' },draft.text)),button(t('cancel'),() => {
        replyDrafts.delete(room);
        updateReplyDraft(room);
    },{ class:'icon-button',icon:'close',iconOnly:true }));
}

function updateReplyDraft(room) {
    if (status.room === room) applyReplyDraft(document.querySelector('#reply-draft'),room);
}

function canReply(item,payload,room) {
    const current = status.rooms.find(entry => entry.id===room.id);
    return status.room===room.id && current && !Number(current.closed) &&
        Boolean(Number(current.writable ?? 1)) && !Number(item.deleted) && Boolean(payload);
}

function replyAuthor(item,room) {
    if (item.sender === status.boot.user.id) return t('sentByYou');
    return item.sender === room.peer ? titleOf(room) : titleOf(item);
}

function replyToMessage(item,payload,room) {
    if (!canReply(item,payload,room)) return;
    replyDrafts.set(room.id,{ id:item.id,by:item.username,name:replyAuthor(item,room),text:messageSummary(payload) });
    updateReplyDraft(room.id);
    document.querySelector('.composer textarea')?.focus({ preventScroll:true });
}

async function chooseForward(summary,send,directOnly=false) {
    const { rooms } = await api('rooms');
    const targets = rooms.filter(room => (!directOnly || room.peer) && !Number(room.closed) && Boolean(Number(room.writable ?? 1)));
    if (!targets.length) return showToast(t('noChats'));
    const destination = el('select',{ name:'room','aria-label':t('forwardTo'),required:true },
        el('option',{ value:'',disabled:true,selected:true },t('forwardTo')),
        ...targets.map(room => el('option',{ value:room.id },titleOf(room))));
    showDialog(t('forward'),form([destination,el('p',{ class:'muted',dir:'auto' },summary)],
        t('forward'),async input => {
            await send(input.room);
            closeDialog();
            showToast(t('forwarded'));
        }),'sheet');
}

async function forwardPost(channel,post) {
    const body=post.body || post.title || t('attachment');
    const source=channel.name+' · '+body;
    return chooseForward(source,async room=>{
        if (Number(post.photo) || Number(post.audio)) {
            for (const photo of [true,false].filter(image=>Number(image ? post.photo : post.audio))) {
                const url='api.php?'+new URLSearchParams({r:'channelAsset',id:channel.id,type:photo?'image':'audio',post:post.seq});
                const response=await fetch(url,{cache:'no-store'});
                if (!response.ok) throw new Error('missing');
                const blob=await response.blob();
                const file=new File([blob],photo?'photo.jpg':post.title || 'audio',{type:blob.type});
                await sendFile(room,file,undefined,!photo && Number(post.photo) ? '' : post.body ?? '',undefined,{forwarded:true});
            }
        } else await sendContent(room,{type:'text',text:post.body,forwarded:true},new Uint8Array(),uniqueId(),false);
    });
}

function forwardMessage(payload) {
    return chooseForward(messageSummary(payload),room => sendForward(room,payload),Boolean(payload.header.voice));
}

async function sendForward(room,payload) {
    const { type,text,mime,name,items,pack,featured,voice,caption,poster,sticker,music:track } = payload.header;
    if (type==='localSticker') {
        const file = localStickerFile(payload.header,payload.data);
        return sharePack(room,await loadLocalStickerPack(payload,file),featured,true);
    }
    const header = { type,text,mime,name,items,pack,featured,voice,caption,poster,sticker,music:track,forwarded:true };
    if (payload.loadFile) {
        const blob = await payload.loadFile(mime);
        await sendFile(room,new File([blob],name,{ type:mime }),pack,caption,undefined,
            { forwarded:true,music:track,preview:payload.data.length ? new Blob([payload.data],{type:'image/jpeg'}) : null });
    } else await sendContent(room,header,payload.data,uniqueId(),false);
}

function forwardTrack(track) {
    const { title,artist,duration,name,mime } = track;
    return chooseForward(title,async room => {
        const blob = await track.load();
        await sendFile(room,new File([blob],name,{ type:mime }),undefined,undefined,undefined,
            { forwarded:true,music:{ title,artist,duration } });
    });
}

function activeSelection() {
    return [...(selectedMessages ?? [])].map(id => messageCache.get(id)).filter(Boolean)
        .sort((a,b) => Number(a.item.seq)-Number(b.item.seq));
}

function paintSelection() {
    const stage = document.querySelector('#chat-stage');
    const head = stage?.querySelector('.message-selection-head');
    if (!head) return;
    const actions = stage.querySelector('.message-selection-actions');
    stage.toggleAttribute('data-selecting',Boolean(selectedMessages));
    head.hidden = actions.hidden = !selectedMessages;
    for (const [id,entry] of messageCache) {
        const checked = Boolean(selectedMessages?.has(id));
        entry.node.classList.toggle('message-selected',checked);
        entry.node.querySelector('.message-check').setAttribute('aria-checked',String(checked));
    }
    if (!selectedMessages) return;
    const entries = activeSelection();
    const count = new Intl.NumberFormat(lang()).format(entries.length);
    head.firstElementChild.textContent = entries.length ? t('messageSelectedCount').replace('{count}',count) : t('selectMessages');
    actions.querySelector('.selection-delete').disabled = !entries.length;
    actions.querySelector('.selection-copy').disabled = !entries.length || entries.some(entry => entry.payload?.header.type !== 'text');
    actions.querySelector('.selection-forward').disabled = !entries.length || entries.some(entry => !entry.payload);
}

function toggleMessageSelection(id) {
    selectedMessages ??= new Set();
    if (selectedMessages.has(id)) selectedMessages.delete(id);
    else selectedMessages.add(id);
    paintSelection();
}

function endMessageSelection() {
    selectedMessages = undefined;
    paintSelection();
}

function copySelection() {
    const text = activeSelection().map(entry => entry.payload.header.text).join('\n\n');
    navigator.clipboard.writeText(text).then(() => { endMessageSelection(); showToast(t('copied')); }).catch(handle);
}

function forwardSelection() {
    const entries = activeSelection();
    const selection = selectedMessages;
    chooseForward(t('messageSelectedCount').replace('{count}',new Intl.NumberFormat(lang()).format(entries.length)),async room => {
        for (const entry of entries) {
            if (selectedMessages !== selection) return;
            if (!selection.has(entry.item.id)) continue;
            await sendForward(room,entry.payload);
            selection.delete(entry.item.id);
            paintSelection();
        }
        if (selectedMessages === selection) endMessageSelection();
    }).catch(handle);
}

// Local removals can happen while older history is open and polling is paused.
function removeChatEntry(entry) {
    const {node,item} = entry;
    const list = node.parentElement;
    const previous = node.previousElementSibling;
    const next = node.nextElementSibling;
    if (previous?.classList.contains('message-day') && !next?.matches('.message[data-entry]')) previous.remove();
    if (next?.classList.contains('message-continues')) next.classList.remove('message-continues');
    if (restorePosition?.id===item.id) restorePosition = undefined;
    node.remove();
    messageCache.delete(item.id);
    if (list) delete list.dataset.calendar;
}

function deleteSelection() {
    const entries = activeSelection();
    const room = status.room;
    const run = everyone => async () => {
        for (const entry of entries) {
            if (status.room !== room || !selectedMessages?.has(entry.item.id)) continue;
            await api('delete',{ id:entry.item.id,everyone });
            if (status.room !== room) return;
            selectedMessages?.delete(entry.item.id);
            removeChatEntry(entry);
            paintSelection();
        }
        endMessageSelection();
        closeDialog();
        await refreshChat();
    };
    showDialog(t('delete'),el('div',{ class:'stack' },actionButton('deleteMine',run(false),'button danger'),
        entries.every(({item}) => item.sender === status.boot.user.id && !Number(item.deleted)) ?
            actionButton('deleteAll',run(true),'button danger') : null),'sheet');
}

function messageOptions(item, payload, room, anchor, contact) {
    if (selectedMessages) { toggleMessageSelection(item.id); return; }
    room = status.rooms.find(entry => entry.id === room.id) ?? room;
    const own = item.sender === status.boot.user.id;
    const writable = !Number(room.closed) && Boolean(Number(room.writable ?? 1));
    const track = messageTrack(item,payload);
    const remove = everyone => async () => {
        await api('delete',{ id:item.id,everyone });
        closeDialog();
        const cached = messageCache.get(item.id);
        if (cached) removeChatEntry(cached);
        await refreshChat();
    };
    const rect = anchor.querySelector('.bubble').getBoundingClientRect();
    const reactions = payload && writable ? el('div',{ class:'reaction-picker message-context-reactions',role:'group','aria-label':t('reactToMessage') },
            ...messageEmojis.map(emoji => el('button',{ type:'button',class:'reaction-chip',onclick:async () => {
                closeDialog();
                await setMessageReaction(item,room,emoji).catch(handle);
            } },emoji))) : null;
    const dress = (element,glyph) => {
        element.prepend(icon(glyph,20));
        if (glyph === 'trash') element.classList.add('message-context-danger');
        return element;
    };
    const command = (label,glyph,run) => dress(button(t(label),run),glyph);
    const task = (label,glyph,run) => dress(actionButton(label,run),glyph);
    const choose = command('selectMessages','select',() => {
        closeDialog();
        toggleMessageSelection(item.id);
        messageCache.get(item.id)?.node.querySelector('.message-check').focus({preventScroll:true});
    });
    choose.classList.add('message-context-select');
    const actions = el('div',{ class:'message-context-actions' },
        el('span',{ class:'message-context-highlight','aria-hidden':'true' }),
        canReply(item,payload,room) ? command('reply','replyArrow',() => {
            closeDialog();
            replyToMessage(item,payload,room);
        }) : null,
        payload?.header.type === 'text' ? task('copyMessage','copy',async () => {
            await navigator.clipboard.writeText(payload.header.text);
            closeDialog();
            showToast(t('copied'));
        }) : null,
        own && writable && payload?.header.type==='text' && typeof payload.header.text==='string' ?
            command('editMessage','pencil',() => openMessageEdit(item,payload,room)) : null,
        !room.peer && Number(room.group_admin) && !Number(item.deleted) ?
            task(room.pinned_message===item.id ? 'unpinMessage' : 'pinMessage','pin',async () => {
                await api('groupManage',{ room:room.id,action:'pinChanged',message:room.pinned_message===item.id ? null : item.id });
                closeDialog(); await syncRooms();
            }) : null,
        payload ? task('forward','forward',() => forwardMessage(payload)) : null,
        track ? task('musicSave','heart',() => music.save(track)) : null,
        track && room.peer ? task('pinProfileTrack','pin',async () => {
            await api('profileTrack',{ room:room.id,message:item.id });
            closeDialog();
            showToast(t('saved'));
        }) : null,
        !room.peer && room.group_owner===status.boot.user.id && mediaTypes.get(payload?.header?.mime?.split(';')[0])==='video' ?
            task('playTogetherFile','play',() => openPlayback(room,{ message:item.id,kind:'video' })) : null,
        task('deleteMine','trash',remove(false)),
        own && !Number(item.deleted) ? task('deleteAll','trash',async () => {
            if (await ask(t('deleteAll'),t('deleteAll'),t('delete'))) await remove(true)();
        }) : null,
        !own && !Number(item.deleted) ? command('report','report',() => {
            showDialog(t('report'),el('div',{ class:'stack' },el('p',{ class:'muted' },t('reportHelp')),
                form([field(t('excerpt'),'excerpt',{ required:false,maxlength:1000,
                    value:payload?.header.type === 'text' ? String(payload.header.text).slice(0,1000) : '' })],
                t('report'),async input => {
                    await api('report',{ id:item.id,excerpt:input.excerpt });
                    closeDialog();
                    showToast(t('saved'));
                })));
        }) : null,choose);
    const quoted = anchor.querySelector('.reply-quote');
    const preview = el('div',{ class:'message-context-preview'+(own ? ' outgoing' : '') },
        quoted ? el('span',{ class:'message-context-quote',dir:'auto' },quoted.textContent) : null,
        el('span',{ class:'message-context-text',dir:'auto' },
            payload ? messageSummary(payload) : anchor.querySelector('.message-content').textContent),
        el('time',{},anchor.querySelector('time')?.textContent));
    const panel = el('div',{ class:'message-context-panel','data-side':own ? 'end' : 'start',tabindex:-1,autofocus:true },
        reactions,preview,actions);
    panel.style.setProperty('--message-preview-width',rect.width+'px');
    showDialog(t('more'),panel,'message-context-dialog');
    wireContextSurface(dialog,panel,preview,rect,contact);
}

function wireMessageMenu(node, open, reply, eligible) {
    let press, touchId, timer, ignoreUntil = 0;
    const hint = el('span',{ class:'reply-swipe-hint','aria-hidden':'true' },icon('replyArrow',20));
    node.append(hint);
    const clear = () => {
        clearTimeout(timer);
        press = null;
        node.classList.remove('reply-swiping','reply-ready');
        node.style.removeProperty('--reply-pull');
    };
    const showHeldMenu = () => {
        if (!press || !node.isConnected) return clear();
        const contact = { x:press.x,y:press.y,pointerId:press.id,touchId:press.kind==='touch' ? touchId : null };
        ignoreUntil = performance.now() + 900;
        clear();
        open(contact);
    };
    node.addEventListener('touchstart',event => {
        touchId = event.touches.length===1 ? event.touches[0].identifier : null;
    },{ passive:true });
    node.addEventListener('pointerdown', event => {
        if (!event.isPrimary || event.button !== 0 || event.pointerType === 'mouse' ||
            selectedMessages || event.target.closest('input,textarea,select')) return;
        ignoreUntil = 0;
        press = { x:event.clientX,y:event.clientY,id:event.pointerId,kind:event.pointerType,swiping:false,
            reply:!event.target.closest('button,a,audio,video,.voice-player') && eligible() };
        timer = setTimeout(showHeldMenu,470);
    });
    node.addEventListener('pointermove', event => {
        if (press?.id !== event.pointerId) return;
        const x = event.clientX-press.x, y = event.clientY-press.y;
        if (!press.swiping) {
            if (Math.hypot(x,y)<=9) return;
            clearTimeout(timer);
            if (!press.reply || x>=0 || Math.abs(y)>Math.abs(x)*.68) { clear(); return; }
            press.swiping = true;
            node.setPointerCapture(event.pointerId);
            node.classList.add('reply-swiping');
        }
        press.distance = Math.max(0,-x);
        node.style.setProperty('--reply-pull',-Math.min(78,press.distance)+'px');
        node.classList.toggle('reply-ready',press.distance>=56);
    });
    node.addEventListener('pointerup',event => {
        if (press?.id !== event.pointerId) return;
        const dragging = press.swiping;
        const ready = dragging && press.x-event.clientX>=56;
        clear();
        if (dragging) ignoreUntil = performance.now()+450;
        if (ready) reply();
    });
    node.addEventListener('pointercancel',clear);
    node.addEventListener('lostpointercapture',event => { if (event.target===node) clear(); });
    node.addEventListener('pointerleave',() => { if (!press?.swiping) clear(); });
    node.addEventListener('contextmenu', event => {
        event.preventDefault();
        const dragging = press?.swiping;
        if (!dragging && press?.kind==='touch' && performance.now() >= ignoreUntil) return showHeldMenu();
        clear();
        if (!dragging && performance.now() >= ignoreUntil) open();
    });
    node.addEventListener('keydown',event => {
        if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
            event.preventDefault();
            open();
        }
    });
    node.addEventListener('click', event => {
        if (performance.now() >= ignoreUntil) return;
        event.preventDefault();
        event.stopImmediatePropagation();
    },true);
}

function makeMessage(item, room, entry) {
    const own = item.sender === status.boot.user.id;
    const pending = item.wrapped && !Number(item.deleted) && status.key;
    const display = el('div',{ class:'message-content',dir:'auto' },entry.payload?.header.text ?? (item.wrapped && !Number(item.deleted) ?
        el('span',{ class:'message-placeholder',role:'status','aria-label':t('loading') }) :
        t(Number(item.deleted) ? 'deleted' : 'oldDevice')));
    const timestamp = chatFormat().time.format(Number(item.created) * 1000);
    const receipt = own && !Number(item.deleted) ? el('span',{ class:'receipt' }) : null;
    const reactionBox = el('div',{ class:'message-reactions',hidden:true });
    const showAuthor = !own && !room.peer;
    const author = { id:item.sender,first:item.first,last:item.last,username:item.username,avatar:item.avatar,badge:item.badge,userRank:item.userRank };
    const check = el('button',{ type:'button',class:'message-check',role:'checkbox',
        'aria-label':t('selectMessages'),'aria-checked':'false' },icon('tick',15));
    const node = el('article',{ class:'message' + (own ? ' outgoing' : '') + (showAuthor ? ' group-from' : ''),
        'data-message-time':item.created,tabindex:0,'aria-keyshortcuts':'Shift+F10' },
        el('div',{ class:'bubble' },showAuthor ? el('span',{ class:'sender' },titleOf(author),badge(author),
            Number(item.group_admin) ? el('small',{},t('roomAdmin')) : null) : null,
            display,reactionBox,el('div',{ class:'message-meta' },item.edited ? el('span',{},t('editedMessage')) : null,
                el('time',{},timestamp),receipt)),
        showAuthor ? el('button',{ type:'button',class:'group-msg-avatar','aria-label':titleOf(author),
            onclick:() => openProfile(author.id).catch(handle) },avatar(author)) : null,check);
    node.addEventListener('click',event => {
        if (!selectedMessages) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        toggleMessageSelection(item.id);
    },true);
    if (entry.payload?.header.type==='text') node.classList.add('text-message');
    wireMessageMenu(node,held => messageOptions(item,entry.payload,room,node,held),
        () => replyToMessage(item,entry.payload,room),() => canReply(item,entry.payload,room));
    if (pending) {
        const signal = chatRequests.signal;
        entry.pending = (entry.payload ? Promise.resolve(entry.payload) : fetchMessage(room.id,item,signal)).then(payload => {
            entry.payload = payload;
            if (!payload || !node.isConnected) return;
            const { header,data } = payload;
            const bubble = display.parentElement;
            if (header.forwarded === true) bubble.insertBefore(el('span',{ class:'sender' },t('forwarded')),display);
            if (typeof header.storyReply === 'string') bubble.insertBefore(el('div',{ class:'reply-quote' },
                el('strong',{},t('storyReply')),el('span',{ dir:'auto' },
                    filterWords(header.storyReply.slice(0,200),match => '•'.repeat(match.length)))),display);
            if (header.reply && typeof header.reply.text === 'string' && typeof header.reply.by === 'string') {
                const original = messageCache.get(header.reply.id)?.item;
                const by = original ? replyAuthor(original,room) :
                    /^[a-z0-9_]{3,24}$/.test(header.reply.by) ? '@'+header.reply.by : t('reply');
                const quote = el('button',{ type:'button',class:'reply-quote',onclick:() => {
                    const origin = messageCache.get(header.reply.id)?.node;
                    if (!origin) return showToast(t('replyUnavailable'));
                    origin.scrollIntoView({ block:'center',behavior:matchMedia('(prefers-reduced-motion:reduce)').matches ? 'instant' : 'smooth' });
                    origin.classList.add('message-highlight');
                    setTimeout(() => origin.classList.remove('message-highlight'),1300);
                } },el('strong',{dir:'auto'},by),el('span',{ dir:'auto' },
                    filterWords(header.reply.text.slice(0,200),match => '•'.repeat(match.length))));
                bubble.insertBefore(quote,display);
            }
            if (header.type === 'text' && typeof header.text === 'string') {
                node.classList.add('text-message');
                display.replaceChildren(...messageText(filterWords(header.text,match => '•'.repeat(match.length)),openHandle));
            } else if (header.type === 'file') {
                const format = typeof header.mime === 'string' ? header.mime.split(';')[0] : '';
                const track = messageTrack(item,payload);
                if (track) {
                    entry.music = track;
                    node.classList.add('music-message');
                    display.replaceChildren(music.card(track,roomMusic(room.id)));
                    music.refresh();
                } else if (header.voice && mediaTypes.get(format) === 'audio') {
                    node.classList.add('voice-message');
                    const url = URL.createObjectURL(new Blob([data],{ type:format }));
                    const player = voicePlayer(url,header.voice);
                    player.classList.add('local-media');
                    objectUrls.set(player,url);
                    display.replaceChildren(player);
                } else {
                    const kind = mediaTypes.get(format);
                    if (kind === 'image' || kind === 'video') {
                        node.classList.add('media-bubble');
                        if (!header.caption?.trim?.()) node.classList.add('media-only');
                    }
                    display.replaceChildren(chatFile(payload,format,typeof header.name === 'string' ? header.name : 'gap-file',kind,room,entry));
                }
                if (typeof header.caption === 'string' && header.caption.trim()) display.append(
                    el('p',{ class:'media-caption',dir:'auto' },messageText(filterWords(header.caption.slice(0,1000),match => '•'.repeat(match.length)),openHandle)));
            } else if (header.type === 'sticker' && header.sticker) {
                node.classList.add('sticker-chat-message');
                display.replaceChildren(stickerMessageButton(stickerVisual(header.sticker),() =>
                    stickerPanel.openPack(header.pack,typeof header.name==='string' ? header.name.slice(0,160) : '',{ selected:header.sticker })));
            } else if (header.type === 'localSticker') {
                const file = localStickerFile(header,data);
                node.classList.add('sticker-chat-message');
                display.replaceChildren(stickerMessageButton(stickerVisual({ mime:file.type },{ blob:file }),() =>
                    openLocalSticker(header.name,file,() => loadLocalStickerPack(payload,file))));
            } else if (header.type === 'pack') {
                const content = packMessage(header,data);
                if (content.classList.contains('sticker-message-button')) node.classList.add('sticker-chat-message');
                display.replaceChildren(content);
            } else throw new Error('input');
            if (allowScroll) queueChatScroll();
            if (selectedMessages) paintSelection();
        }).catch(error => {
            if (signal.aborted || !node.isConnected) return;
            display.textContent = t('locked');
            if (error.message === 'deviceUntrusted') display.textContent = t('deviceUntrusted');
        });
    }
    return { node,receipt,reactionBox };
}

// Decrypted messages and media can finish in batches. Measure the thread once per frame.
let scrollFrame;
function queueChatScroll() {
    if (scrollFrame) return;
    scrollFrame = requestAnimationFrame(() => {
        scrollFrame = undefined;
        if (allowScroll && status.room && !historyGap && !offlineMode) scrollToEnd();
    });
}

function alignReadingPosition(scroll) {
    if (restorePosition) {
        const node = messageCache.get(restorePosition.id)?.node;
        if (!node?.isConnected) return;
        const delta = node.getBoundingClientRect().top-scroll.getBoundingClientRect().top-restorePosition.offset;
        if (Math.abs(delta)>.5) scroll.scrollTop += delta;
    } else if (allowScroll && !historyGap) {
        scroll.scrollTop = scroll.scrollHeight;
    }
}

function scrollToEnd(behavior = 'instant') {
    const scroll = document.querySelector('#message-scroll');
    if (scroll) scroll.scrollTo({ top:scroll.scrollHeight,behavior:
        matchMedia('(prefers-reduced-motion:reduce)').matches ? 'instant' : behavior });
}

function updateChatViewport() {
    const chat = document.querySelector('.chat-main.has-room');
    const view = window.visualViewport;
    if (!chat || !view || view.height <= 0) return;
    const top = `${Math.max(0,view.offsetTop)}px`;
    const height = `${view.height}px`;
    const keyboardOpen = window.innerHeight - view.height > 100;
    if (chat.style.getPropertyValue('--chat-viewport-top') === top &&
        chat.style.getPropertyValue('--chat-viewport-height') === height &&
        chat.classList.contains('chat-keyboard-open') === keyboardOpen) return;
    chat.style.setProperty('--chat-viewport-top',top);
    chat.style.setProperty('--chat-viewport-height',height);
    chat.classList.add('chat-visual-viewport');
    chat.classList.toggle('chat-keyboard-open',keyboardOpen);
    if (!keyboardOpen) chat.querySelector('.tray-searching:not(:focus-within)')?.classList.remove('tray-searching');
    if (allowScroll && !channelSurface && !offlineMode) queueChatScroll();
}

function updateAppViewport() {
    const shell = primaryNav?.node.parentElement;
    const view = window.visualViewport;
    if (!shell || !view || view.height <= 0) return;
    const input = document.activeElement;
    const editing = shell.contains(input) && input.matches('input,textarea,[contenteditable=true]');
    const keyboardOpen = !status.room && !channelSurface && !dialog.open && editing && window.innerHeight-view.height > 100;
    shell.classList.toggle('app-keyboard-open',keyboardOpen);
    if (keyboardOpen) {
        shell.style.setProperty('--app-viewport-top',Math.max(0,view.offsetTop)+'px');
        shell.style.setProperty('--app-viewport-height',view.height+'px');
    }
}

function updateMediaViewport() {
    const view = window.visualViewport;
    if (!dialog.open || !dialog.classList.contains('media-screen') || !view || view.height<=0) return;
    dialog.style.setProperty('--media-height',view.height+'px');
    dialog.style.setProperty('--media-top',Math.max(0,view.offsetTop)+'px');
    dialog.classList.toggle('media-keyboard-open',window.innerHeight-view.height>100);
}

function updateReceipts(receipt,item,receipts) {
    if (!receipt) return;
    const seq = Number(item.seq);
    const mode = receipts.length && receipts.every(member => Number(member.seen) >= seq) ? 'seen' :
        receipts.length && receipts.every(member => Number(member.delivered) >= seq) ? 'delivered' : 'sent';
    if (receipt.dataset.mode === mode) return;
    receipt.dataset.mode = mode;
    receipt.replaceChildren(icon(mode === 'sent' ? 'tick' : 'ticks',16));
    receipt.classList.toggle('seen', mode === 'seen');
    receipt.title = t(mode);
    receipt.setAttribute('aria-label',t(mode));
}

function queueMessageBody(signal,load) {
    const queue = bodyQueue;
    return new Promise((resolve,reject) => {
        const run = () => {
            if (signal?.aborted) {
                reject(new DOMException('Canceled','AbortError'));
                return;
            }
            queue.active++;
            load().then(resolve,reject).finally(() => {
                queue.active--;
                while (queue.active<4 && queue.waiting.length) queue.waiting.shift()();
            });
        };
        if (queue.active<4) run();
        else queue.waiting.push(run);
    });
}

function clearChatWindow() {
    for (const entry of messageCache.values()) entry.node.remove();
    messageCache.clear();
    olderBefore = null;
    messageClock = undefined;
    historyGap = false;
    historyRevision++;
    allowScroll = true;
}

async function jumpToLatest(smooth = true) {
    restorePosition = undefined;
    allowScroll = true;
    if (historyGap) {
        // Keep the readable window until the replacement request succeeds.
        await refreshChat(false,null,false,true);
    } else if (smooth) scrollToEnd('smooth');
    else await refreshChat();
}

async function pageChatHistory(button,older) {
    if (historyPagePending) return;
    button.disabled = true;
    allowScroll = false;
    try { await refreshChat(older,null,!older); }
    catch (error) { handle(error); }
    finally { button.disabled = false; }
}

async function refreshChat(older = false,focus = null,newer = false,latest = false) {
    const room = status.rooms.find(entry => entry.id === status.room);
    const list = document.querySelector('#messages');
    if (!room || !list || (older && !olderBefore && !focus)) return;
    const paging = older || newer || focus!==null || latest;
    if (!paging && (historyGap || historyPagePending)) return;
    if (paging && historyPagePending) return;
    if (paging) historyPagePending = true;
    const current = chatGeneration;
    const revision = historyRevision;
    try {
        await readChatWindow(room,list,older,focus,newer,revision,latest);
    } finally {
        if (paging && current===chatGeneration && list.isConnected) historyPagePending = false;
    }
}

async function readChatWindow(room,list,older,focus,newer,revision,replaceWindow) {
    const current = chatGeneration;
    const scroll = list.closest('.message-scroll');
    let latestSeen = 0,newest = 0;
    for (const {node,item,pending} of messageCache.values()) {
        const seq = Number(item.seq);
        newest = Math.max(newest,seq);
        if (node.isConnected && (!item.wrapped || pending)) latestSeen = Math.max(latestSeen,seq);
    }
    if (newer && (!historyGap || !newest)) return;
    const query = replaceWindow ? {room:room.id,inline:0} : newer ? { room:room.id,after:newest,inline:0 } :
        focus || older ? { room:room.id,before:focus ?? olderBefore,inline:0 } :
        { room:room.id,inline:latestSeen,...(olderBefore ? { floor:olderBefore } : {}),...(messageClock ? { since:messageClock } : {}) };
    const initial = list.getAttribute('aria-busy')==='true' && !older && !newer && !focus;
    const geometry = initial ? readingPositions.get(room.id) : null;
    if (initial && restorePosition) query.resume = restorePosition.seq;
    const signal = chatRequests.signal;
    const result = await api('messages',undefined,query,{ signal }).catch(error => {
        if (!signal.aborted) throw error;
    });
    if (signal.aborted) return;
    if (current !== chatGeneration || revision!==historyRevision || !list.isConnected) return;
    const { messages,receipts,stale = [],changed = [],reactions = {},hasMore = messages.length===40 } = result;
    const latestPage = !older && !focus && !newer;
    if (replaceWindow) {
        clearChatWindow();
        restorePosition = undefined;
        newest = 0;
    } else if (latestPage && (historyGap || historyPagePending)) return;
    if (latestPage && result.clock) {
        const clock = Number(result.clock);
        if (messageClock && clock < messageClock) return;
        messageClock = clock;
    }
    const animateNew = !initial && !replaceWindow && allowScroll && latestPage;
    const heights = geometry && geometry.width===scroll.clientWidth ? geometry.heights : null;
    if (initial && restorePosition) {
        historyGap = Boolean(result.resumedGap);
        if (!messages.some(item=>item.id===restorePosition.id)) {
            const next = messages.find(item=>Number(item.seq)>=Number(restorePosition.seq));
            restorePosition = next ? { id:next.id,seq:next.seq,offset:0 } : undefined;
            allowScroll = !restorePosition && !historyGap;
        }
    }
    if (initial) list.setAttribute('aria-busy','false');
    if (initial || list.childElementCount===0) scroll.querySelector('.chat-history-loading,.chat-history-error')?.remove();
    const dayKey = lang()+new Date().toDateString();
    let layoutChanged = initial || replaceWindow || !latestPage || list.dataset.calendar!==dayKey;
    const responseIds = new Set(messages.map(item => item.id));
    const staleIds = new Set(stale);
    const removedLocal = new Set([...stale,...messages.filter(item=>Number(item.deleted)).map(item=>item.id)]);
    for (const [id,entry] of messageCache) {
        if (latestPage && Number(entry.item.seq)>=Number(messages[0]?.seq ?? 0) && !responseIds.has(id)) removedLocal.add(id);
    }
    if (removedLocal.size) forgetOfflineMessages(status.boot.user.id,[...removedLocal]).catch(() => {});
    const first = Number(messages[0]?.seq ?? 0);
    const currentHeight = older ? scroll.scrollHeight : 0;
    const previousFloor = olderBefore;
    const appendTarget = older || newer ? scroll.getBoundingClientRect() : null;
    const anchor = (older || newer) && !focus ? [...list.querySelectorAll('.message[data-entry]')]
        .find(node => node.getBoundingClientRect().bottom > appendTarget.top) : null;
    const anchorTop = anchor?.getBoundingClientRect().top;
    const disconnectedWindow = newest && messages.length && !messages.some(item => messageCache.has(item.id));
    const jump = Boolean(focus && disconnectedWindow);
    const catchUp = Boolean(latestPage && disconnectedWindow);
    if (jump || catchUp) {
        for (const entry of messageCache.values()) entry.node.remove();
        messageCache.clear();
        historyGap = jump;
    }
    for (const [id,entry] of messageCache) {
        if (latestPage && (staleIds.has(id) || ((!first || Number(entry.item.seq) >= first) && !responseIds.has(id)))) {
            entry.node.remove();
            messageCache.delete(id);
            layoutChanged = true;
        }
    }
    for (const item of [...messages,...changed]) {
        let entry = messageCache.get(item.id);
        if (!entry && !responseIds.has(item.id)) continue;
        const local = textOutbox.get(item.id);
        if (local?.room === room.id && item.sender === status.boot.user.id) {
            local.node?.remove();
            textOutbox.delete(item.id);
        }
        const signature = [item.deleted,item.wrapped,item.version,item.edited,item.group_admin,item.avatar,item.userRank,item.badge,Boolean(status.key),lang()].join(':');
        if (!entry || entry.signature !== signature || !entry.node.isConnected) {
            layoutChanged = true;
            const animate = animateNew && !entry && !local && Number(item.seq) > latestSeen;
            entry?.node.remove();
            entry = { item,signature };
            if (local && item.sender === status.boot.user.id && item.wrapped && !Number(item.deleted) && !Number(item.version)) {
                entry.payload = { header:local.header,data:new Uint8Array() };
                if (item.inline_body) rememberOfflineMessage(status.boot.user.id,status.key.id,room.id,item,item.inline_body);
            }
            Object.assign(entry,makeMessage(item,room,entry));
            entry.node.dataset.entry = item.id;
            const height = heights?.get(item.id);
            if (height && entry.pending) {
                entry.node.style.minHeight = height+'px';
                entry.pending.finally(() => entry.node.style.removeProperty('min-height'));
            }
            if (animate) entry.node.classList.add('message-enter');
            messageCache.set(item.id,entry);
        }
        if (entry.reactionActivity!==item.activity) {
            entry.reactionActivity = item.activity;
            if (!Number(item.deleted)) queueMicrotask(() => paintMessageReactions(entry,room,reactions[item.id] ?? []));
        }
        updateReceipts(entry.receipt,item,receipts);
    }
    // A poll can change only read receipts or reactions. Leave the scroller untouched in that case.
    if (layoutChanged) {
        list.dataset.calendar = dayKey;
        const sorted = [...messageCache.values()].sort((a,b) => Number(a.item.seq) - Number(b.item.seq));
        const overflow = Math.max(0,sorted.length-maxChatWindow);
        const trimEnd = older || (focus && !latestPage);
        const removed = overflow ? sorted.splice(trimEnd ? maxChatWindow : 0,overflow) : [];
        for (const entry of removed) {
            entry.node.remove();
            messageCache.delete(entry.item.id);
        }
        if (trimEnd && overflow) historyGap = true;
        if (newer) historyGap = hasMore;
        const dates = new Map([...list.querySelectorAll('.message-day')].map(node => [node.dataset.day,node]));
        const today = new Date();
        const yesterday = new Date(today.getFullYear(),today.getMonth(),today.getDate()-1);
        const dateFormat = chatFormat().date;
        let day, previous, position = list.firstElementChild;
        const place = node => {
            if (position === node) position = node.nextElementSibling;
            else list.insertBefore(node,position);
        };
        for (const entry of sorted) {
            const date = new Date(Number(entry.item.created)*1000);
            const key = date.toDateString();
            if (day !== key) {
                const label = dates.get(key) ?? el('div',{ class:'message-day','data-day':key });
                const title = key === today.toDateString() ? t('chatToday') :
                    key === yesterday.toDateString() ? t('chatYesterday') : dateFormat.format(date);
                if (label.textContent !== title) label.textContent = title;
                place(label);
                dates.delete(key);
                day = key;
                previous = null;
            }
            entry.node.classList.toggle('message-continues',previous?.sender === entry.item.sender &&
                !Number(previous.deleted) && !Number(entry.item.deleted) && Number(entry.item.created)-Number(previous.created) <= 120);
            place(entry.node);
            previous = entry.item;
        }
        for (const label of dates.values()) label.remove();
        if (selectedMessages) {
            for (const id of selectedMessages) if (!messageCache.has(id)) selectedMessages.delete(id);
            paintSelection();
        }
        olderBefore = sorted[0] ? Number(sorted[0].item.seq) : null;
        const olderControl = scroll.querySelector('#older-messages');
        if (!olderBefore) olderControl.hidden = true;
        else if (overflow && !trimEnd) olderControl.hidden = false;
        else if (!previousFloor || jump || catchUp || (older || focus) && first && first<=previousFloor) olderControl.hidden = !hasMore;
        scroll.querySelector('#newer-messages').hidden = !historyGap;
        const latestButton = scroll.closest('.chat-stage').querySelector('.to-latest');
        if (historyGap || restorePosition) latestButton.hidden = false;
        if (initial) alignReadingPosition(scroll);
        else if (anchor?.isConnected) {
            const id = anchor.dataset.entry;
            restorePosition = { id,seq:messageCache.get(id).item.seq,offset:anchorTop-appendTarget.top };
            allowScroll = false;
            latestButton.hidden = false;
            alignReadingPosition(scroll);
        }
        else if (older && !jump) scroll.scrollTop += scroll.scrollHeight-currentHeight;
        else if (allowScroll && latestPage) scrollToEnd();
    }

    const latest = messages.findLast(item => item.sender !== status.boot.user.id && !Number(item.deleted));
    if (latest && latestPage && !historyGap && !document.hidden && Number(room.writable ?? 1)) {
        const mode = document.hasFocus() && allowScroll ? 'seen' : 'delivered';
        const marker = [room.id,latest.seq,mode].join(':');
        if (status.receipt !== marker) {
            status.receipt = marker;
            api('receipt',{ room:room.id,seq:latest.seq,mode }).catch(() => { status.receipt = null; });
        }
    }
}

async function sync() {
    if (offlineMode || !status.boot?.user?.home || document.hidden || pendingChat) return;
    pendingChat = true;
    try {
        startIdentity().catch(error => {
            if (!status.key && status.boot?.user) handle(error);
        });
        const tasks = [syncRequests()];
        if (status.tab === 'chats') tasks.push(syncRooms(),syncStoryTray());
        const results = await Promise.allSettled(tasks);
        if (status.tab === 'chats' && status.room && status.key) await refreshChat();
        if (status.tab === 'map') refreshMapResidents?.();
        if (results.some(result => result.status==='rejected' && result.reason?.message==='network') && !document.hidden) {
            showSavedChats().catch(() => {});
        }
    } catch (error) {
        if (error.message==='network' && !document.hidden) showSavedChats().catch(() => {});
    } finally { pendingChat = false; }
}

async function renderAdmin(main) {
    main.classList.add('admin-workspace');
    main.append(el('div',{ class:'section-lead' },el('h1',{},t('admin'))));
    const { section,search:q,page,cursor,groupPage,groupQuery } = adminView;
    const result = await api('admin',undefined,{ section,q,page,cursor,groupPage,groupQuery });
    if (!main.isConnected) return;
    const tabs = ['reports','manageUsers','manageGroups','manageCities','market','details','auditTrail'];
    const metrics = [['manageUsers','users'],['online','online'],['manageGroups','groups'],['reports','reports']];
    main.append(el('dl',{ class:'stats dashboard-stats' },...metrics.map(([label,key]) =>
        el('div',{},el('dt',{},t(label)),el('dd',{},result.totals[key])))),
    el('div',{ class:'room-filters dashboard-tabs',role:'group','aria-label':t('admin') },...tabs.map(key =>
        el('button',{ type:'button',class:'filter-chip','aria-pressed':String(adminView.section === key),
            onclick:() => { adminView.section = key; adminView.cursor = ''; render(); } },t(key)))));
    const switcher = el('select',{ class:'admin-switcher','aria-label':t('admin'),
        onchange:event => { adminView.section = event.target.value; adminView.cursor = ''; render(); } },
        tabs.map(key => el('option',{ value:key },t(key))));
    switcher.value = section;
    main.append(switcher);
    if (adminView.section === 'market') {
        const section = await makeMarketAdmin(api,form,showToast,render,result.settings);
        section.prepend(await social64.manageCatalog(form));
        if (main.isConnected) main.append(section);
        return;
    }
    if (adminView.section !== 'details') {
        main.append(moderationPanel(result));
        return;
    }
    const settings = result.settings;
    const blueSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="#4899ff"></circle><path d="M7 12l3 3 7-7" fill="none" stroke="white" stroke-width="2"></path></svg>';
    const flags = ['showOffline','groups','groupCreation'];
    const values = ['homeMoves','messageXp','friendXp','xpInterval','xpDaily','characterStart','hoursPerYear'];
    const panel = el('div',{ class:'content-grid admin-grid' },
        el('section',{ class:'card stack' },el('h2',{},t('details')),
            form([field(t('name'),'name',{ value:settings.name,maxlength:60 }),
                field(t('domain'),'domain',{ value:settings.domain,dir:'ltr' }),
                ...flags.map(key => el('label',{ class:'toggle' },el('input',{ type:'checkbox',name:key,checked:settings[key] }),t(key))),
                el('div',{ class:'form-grid' },...values.map(key => field(t(key),key,{ value:settings[key],type:'number',min:0 }))),
                el('label',{ class:'field' },el('span',{},t('badWords')),
                    el('textarea',{ name:'badWords',rows:5,maxlength:2000,value:settings.badWords })),
            ],t('save'),async data => {
                for (const key of flags) data[key] = data[key] === 'on';
                await api('settings',data);
                applyBoot(await api('boot',undefined,{ refresh:1 }));
                showToast(t('saved'));
                render();
            })),
        el('div',{ class:'stack' },
            el('section',{ class:'card stack' },el('h2',{},t('badge')),
                actionButton('verificationBadge',async () => {
                    await api('badge',{ label:t('verificationBadge'),svg:blueSvg });
                    applyBoot(await api('boot',undefined,{ refresh:1 }));
                    showToast(t('saved'));
                    render();
                }),
                form([field(t('label'),'label',{ maxlength:50 }),el('label',{ class:'field' },el('span',{},t('svg')),
                    el('textarea',{ name:'svg',rows:4,dir:'ltr',maxlength:10000,required:true }))],t('addBadge'),async data => {
                    await api('badge',data);
                    applyBoot(await api('boot',undefined,{ refresh:1 }));
                    showToast(t('saved'));
                    render();
                }),
                form([field(t('username'),'username',{ maxlength:24,dir:'ltr' }),el('label',{ class:'field' },el('span',{},t('badge')),
                    el('select',{ name:'badge' },el('option',{ value:'' },'—'),
                        ...status.boot.badges.map(badge => el('option',{ value:badge.id },badge.label))))],t('assignBadge'),async data => {
                    await api('assignBadge',data);
                    applyBoot(await api('boot',undefined,{ refresh:1 }));
                    showToast(t('saved'));
                    render();
                }))));
    main.append(panel);
}

function moderationAction(label,target,action,confirm = false) {
    return actionButton(label,async () => {
        if (confirm && !await ask(t(label),t(action==='deleteGroup'?'deleteGroupWarning':'confirmAdmin'),t(label))) return;
        await api('review',{ id:target,action });
        showToast(t('saved'));
        render();
    });
}

function moderationPanel(result) {
    const key = adminView.section;
    const header = el('h2',{},t(key));
    const card = el('section',{ class:'card stack admin-records' },header);
    if (key === 'reports') {
        card.append(el('label',{ class:'toggle' },el('input',{ type:'checkbox',checked:adminView.showResolved,
            onchange:event => { adminView.showResolved = event.target.checked; render(); } }),t('showResolved')));
        const reports = result.reports.filter(report => adminView.showResolved || !Number(report.resolved));
        if (!reports.length) card.append(el('p',{ class:'muted' },t('none')));
        for (const report of reports) {
            const resolved = Number(report.resolved);
            const profile = report.kind === 'profile';
            card.append(el('article',{ class:'report stack' },
                el('div',{ class:'actions' },el('strong',{},t(profile ? 'reportProfile' : 'report')),
                    resolved ? el('span',{ class:'muted' },t('resolved')) : null),
                el('span',{ class:'muted fine',dir:'auto' },'@' + report.reporter + ' → @' + report.target),
                el('p',{ class:'report-evidence',dir:'auto' },report.evidence || t('noEvidence')),
                el('div',{ class:'actions' },
                    moderationAction(resolved ? 'reopenReport' : 'resolve',report.id,
                        (resolved ? 'reopen' : 'resolve') + (profile ? 'Profile' : 'Message')),
                    Number(report.removable) ? moderationAction('removeReported',report.id,'removeReported',true) : null,
                    button(t('manageUsers'),() => {
                        adminView.section = 'manageUsers';
                        adminView.search = report.target || '';
                        adminView.page = 0;
                        render();
                    }))));
        }
    } else if (key === 'manageUsers') {
        card.append(form([field(t('username'),'query',{ value:adminView.search,maxlength:24,required:false,dir:'ltr' })],
            t('searchUser'),async data => {
                adminView.search = data.query.trim().replace(/^@/,'');
                adminView.page = 0;
                render();
            }));
        for (const user of result.users) card.append(el('article',{ class:'report stack' },
            el('div',{ class:'person' },avatar(user),el('div',{ class:'stack' },
                el('strong',{},titleOf(user),badge(user)),el('span',{ class:'muted fine',dir:'auto' },
                    (user.username ? '@' + user.username + ' · ' : '') + user.xp + ' XP'))),
            el('div',{ class:'actions' },
                !Number(user.admin) ? moderationAction(Number(user.suspended) ? 'restoreUser' : 'suspendUser',
                    user.id,Number(user.suspended) ? 'restore' : 'suspend',!Number(user.suspended)) : null,
                user.home ? moderationAction('resetHome',user.id,'resetHome',true) : null,
                user.avatar ? moderationAction('removePhoto',user.id,'removeAvatar',true) : null)));
        if (!result.users.length) card.append(el('p',{ class:'muted' },t('none')));
        card.append(el('div',{ class:'actions' },
            button(t('back'),() => { adminView.page--; render(); },{ disabled:adminView.page === 0 }),
            button(t('more'),() => { adminView.page++; render(); },{ disabled:result.users.length < 30 })));
    } else if (key === 'manageGroups') {
        card.append(form([field(t('groupLookup'),'groupQuery',{ value:adminView.groupQuery,maxlength:100,required:false })],
            t('groupLookup'),async data => {
                adminView.groupQuery = data.groupQuery.trim();
                adminView.groupPage = 0;
                render();
            }));
        for (const group of result.groups) card.append(el('article',{ class:'report stack' },
            el('strong',{ dir:'auto' },group.name),el('span',{ class:'muted fine' },group.members + ' ' + t('members')),
            moderationAction(Number(group.closed) ? 'reopenGroup' : 'closeGroup',group.id,
                Number(group.closed) ? 'reopenGroup' : 'closeGroup',!Number(group.closed)),
            moderationAction('deleteGroup',group.id,'deleteGroup',true)));
        if (!result.groups.length) card.append(el('p',{ class:'muted' },t('none')));
        if (adminView.groupPage || result.moreGroups) card.append(el('div',{ class:'actions' },
            button(t('back'),() => { adminView.groupPage--; render(); },{ disabled:!adminView.groupPage }),
            button(t('next'),() => { adminView.groupPage++; render(); },{ disabled:!result.moreGroups })));
    } else if (key === 'manageCities') {
        card.append(social64.venueControls(result.venues,render,form));
        for (const city of result.cities) card.append(el('article',{ class:'report stack' },
            el('strong',{ dir:'auto' },lang() === 'fa' ? city.nameFa : city.name),
            form([field(t('cityNameEn'),'name',{ value:city.name,maxlength:60 }),
                field(t('cityNameFa'),'nameFa',{ value:city.nameFa,maxlength:60 }),
                city.buildable ? el('label',{ class:'toggle' },el('input',{ type:'checkbox',name:'enabled',checked:city.enabled }),
                    t('allowHomes')) : el('p',{ class:'muted' },t('noBuild'))],t('save'),async data => {
                await api('cityConfig',{ id:city.id,name:data.name,nameFa:data.nameFa,enabled:data.enabled === 'on' });
                showToast(t('saved'));
                render();
            })));
    } else if (key === 'auditTrail') {
        const labels = { staffSkinUpload:'staffUpload',staffSkinAssign:'staffAssign',staffSkinRevoke:'staffRevoke',
            suspend:'suspendUser',restore:'restoreUser',resetHome:'resetHome',removeAvatar:'removePhoto',
            deleteGroup:'deleteGroup',venueConfig:'newVenue',closeGroup:'closeGroup',reopenGroup:'reopenGroup',resolveMessage:'resolve',reopenMessage:'reopenReport',
            removeReported:'removeReported',resolveProfile:'resolve',reopenProfile:'reopenReport',cityConfig:'manageCities' };
        const navigate = cursor => { adminView.cursor = cursor; render(); };
        const pager = () => el('div',{ class:'audit-controls' },
            button(t('auditNewer'),() => navigate(result.newer),{ disabled:!result.newer }),
            button(t('auditLatest'),() => navigate('')),
            button(t('auditOlder'),() => navigate(result.older),{ disabled:!result.older }));
        card.classList.add('audit-log');
        card.append(pager());
        for (const item of result.audit) card.append(el('article',{ class:'report audit-row' },
            el('strong',{},t(labels[item.action] ?? item.action)),
            el('p',{ class:'muted fine',dir:'auto' },(item.username ? '@' + item.username : '—') + ' · ' +
                new Intl.DateTimeFormat(lang(),{ dateStyle:'medium',timeStyle:'short' }).format(item.created*1000)),
            el('code',{ class:'audit-id',dir:'ltr' },item.target)));
        if (!result.audit.length) card.append(el('p',{ class:'muted' },t('none')));
        if (result.older || result.newer) card.append(pager());
    }
    return card;
}

window.addEventListener('beforeinstallprompt',event => { event.preventDefault(); installPrompt = event; });
window.addEventListener('appinstalled',() => {
    installPrompt = null;
    retainInstalledMap();
    showToast(t('installed'));
});
launchMode.addEventListener('change',() => {
    if (installed()) retainInstalledMap();
    render();
});
function updateVisit(active = !document.hidden,renew = false) {
    if (!status.boot?.user?.home) return;
    const room = active && status.tab === 'chats' ? status.rooms.find(item => item.id === status.room) : null;
    const target = room?.peer && Number(room.writable) && !Number(room.closed) ? room.id : null;
    const sameRoom = visitRoom === target;
    if (sameRoom && (!renew || !target)) return;
    const mode = sameRoom ? 'hold' : target ? 'enter' : 'leave';
    const revision = sameRoom ? visitRevision : ++visitRevision;
    const tab = heartbeatTab;
    visitRoom = target;
    api('visit',{ tab,revision,mode,room:target },{},{ keepalive:mode === 'leave' }).then(result => {
        if (target && !result.active && tab === heartbeatTab && revision === visitRevision) visitRoom = null;
    }).catch(() => {
        if (target && tab === heartbeatTab && revision === visitRevision) visitRoom = null;
    });
}
function heartbeat(active = !document.hidden) {
    if (offlineMode || !status.boot?.user?.home) return Promise.resolve();
    return api('presence',{ tab:heartbeatTab,active },{},{ keepalive:!active });
}
document.addEventListener('visibilitychange',() => {
    heartbeat().catch(() => {});
    updateVisit();
    if (!document.hidden) {
        refreshTyping?.();
        sync();
    }
});
window.addEventListener('pagehide',() => { heartbeat(false).catch(() => {}); updateVisit(false); });
window.addEventListener('pageshow',() => updateVisit());
window.addEventListener('resize',updateAuthViewport);
window.addEventListener('pageshow',updateAuthViewport);
window.visualViewport?.addEventListener('resize',updateAuthViewport);
if (window.visualViewport) {
    let frame = 0;
    let settleTimer;
    const updateViewports = () => {
        updateChatViewport();
        updateAppViewport();
        updateMediaViewport();
    };
    const syncViewports = () => {
        if (!primaryNav && !dialog.classList.contains('media-screen')) return;
        if (!frame) frame = requestAnimationFrame(() => { frame = 0; updateViewports(); });
        if (ios) {
            // Older iOS PWAs can report the new viewport offset after the resize event.
            clearTimeout(settleTimer);
            settleTimer = setTimeout(updateViewports,60);
        }
    };
    window.visualViewport.addEventListener('resize',syncViewports);
    window.visualViewport.addEventListener('scroll',syncViewports);
    window.addEventListener('resize',syncViewports);
    window.addEventListener('pageshow',syncViewports);
}
if (ios) {
    for (const event of ['gesturestart','gesturechange']) {
        document.addEventListener(event,event => event.preventDefault(),{ passive:false });
    }
}
for (const name of ['pointerdown','keydown','touchstart']) {
    window.addEventListener(name,() => { lastInteraction = Date.now(); },{ passive:true });
}
offlineSessionEvents?.addEventListener('message',event => {
    if (event.data!=='sign-out') return;
    clearSession();
    status.boot = null;
    init();
});
window.addEventListener('offline',() => {
    if (status.boot?.user?.home) showSavedChats().catch(() => {});
});
window.addEventListener('online',() => {
    if (offlineMode || !status.boot) init();
    else { identityRetryAt = 0; sync(); }
});
setInterval(sync,6500);
setInterval(() => updateVisit(!document.hidden,true),20000);
setInterval(() => {
    if (offlineMode || !status.boot?.user?.home || document.hidden || Date.now() - lastInteraction > 120000) return;
    heartbeat().then(async () => {
        if (status.tab === 'profile') {
            const fresh = await api('boot',undefined,{ refresh:1 });
            applyBoot(fresh);
            const stats = document.querySelector('.stats');
            if (stats && status.tab === 'profile' && !dialog.open) stats.replaceWith(profileStats(fresh.user));
        }
    }).catch(() => {});
},22000);
if ('serviceWorker' in navigator && window.isSecureContext) {
    let checking=false,lastCheck=0;
    const inspect=()=>navigator.serviceWorker.controller?.postMessage({type:'release'});
    const checkUpdate=async()=>{
        if (checking || document.hidden || !navigator.onLine || Date.now()-lastCheck<15000) return;
        checking=true;
        try {
            const worker=await navigator.serviceWorker.getRegistration();
            if (worker) { await worker.update();lastCheck=Date.now();inspect(); }
        } catch { /* Retry when the app returns online. */ }
        finally { checking=false; }
    };
    navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(inspect).catch(()=>{});
    navigator.serviceWorker.addEventListener('controllerchange',inspect);
    window.addEventListener('pageshow',checkUpdate);
    window.addEventListener('online',checkUpdate);
    document.addEventListener('visibilitychange',()=>{
        if (!document.hidden) {checkUpdate();repairPush();}
    });
    setInterval(checkUpdate,300000);
    navigator.serviceWorker.ready.then(repairPush).catch(() => {});
    window.addEventListener('online',repairPush);
    navigator.serviceWorker.addEventListener('message',event => {
        if (event.data?.type==='release' && Number(event.data.release)>appVersion && !document.querySelector('.release-update')) {
            // Do not reload a recording, unsent draft or sign-in form.
            document.body.append(button(t('updateNow'),()=>location.reload(),{class:'button primary release-update'}));
        }
        if (event.data?.type==='pushTarget' && typeof event.data.hash==='string') openPushTarget(event.data.hash).catch(handle);
    });
}
if (installed()) retainInstalledMap();
initializeEmojiAppearance();
init();

