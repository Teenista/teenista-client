import { t, lang } from './i18n.js?v=33';
import { mapUnit, mapView } from './map-motion.js';

export function el(tag, attrs = {}, ...children) {
    const element = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
        if (value === undefined || value === null || value === false) continue;
        if (key.startsWith('on')) element.addEventListener(key.slice(2), value);
        else if (key === 'class') element.className = value;
        else if (key === 'checked') element.checked = Boolean(value);
        else if (key === 'value') {
            if (tag === 'option') element.setAttribute('value', value);
            else element.value = value;
        }
        else element.setAttribute(key, value === true ? '' : value);
    }
    const parts=children.flat().filter(child => child !== null && child !== undefined && child !== false);
    // Keep the rank beside the name in interface order, even in an auto-direction heading.
    const rankIndex=parts.findIndex(child=>child?.classList?.contains('identity-rank'));
    if (rankIndex>0 && typeof parts[rankIndex-1]==='string') {
        const name=el('bdi',{dir:'auto'},parts[rankIndex-1]);
        const pair=document.createElement('span');
        pair.className='ranked-name';
        pair.dir=lang()==='fa'?'rtl':'ltr';
        pair.append(name,parts[rankIndex]);
        parts.splice(rankIndex-1,2,pair);
    }
    element.append(...parts);
    return element;
}

export function channelTitle(channel) {
    if (!Number(channel.verified)) return channel.name;
    const label = t('verifiedChannel');
    return el('span',{ class:'verified-channel' },el('bdi',{ class:'truncate' },channel.name),
        el('span',{ class:'verified-mark',role:'img','aria-label':label,title:label },icon('tick',14)));
}

// Keep message data in text nodes. Only resolve a handle after an explicit tap.
export function messageText(value,openHandle,hashtag) {
    if (!hashtag && !value.includes('@')) return [value];
    const parts = [];
    let start = 0;
    for (const match of value.matchAll(/https?:\/\/[^\s<>]+|#[\p{L}\p{N}_]+|@[a-z0-9_]{3,24}(?![a-z0-9_])/giu)) {
        const [token] = match;
        let link;
        if (token.startsWith('@')) {
            if (match.index && /[\p{L}\p{N}_@./+\-]/u.test(value[match.index-1])) continue;
            link = el('button',{ type:'button',class:'message-handle',dir:'ltr',
                onclick:event => openHandle(token,event.currentTarget) },token);
        } else if (!hashtag) continue;
        else if (token.startsWith('#')) link = el('button',{ type:'button',class:'channel-tag',onclick:() => hashtag(token) },token);
        else link = el('a',{ href:token,dir:'ltr',target:'_blank',rel:'noopener noreferrer' },token);
        parts.push(value.slice(start,match.index),link);
        start = match.index+token.length;
    }
    parts.push(value.slice(start));
    return parts;
}

// Shared 24-unit artwork for navigation, management, messages and forms.
const paths = {
    gift:'M3 8h18v4H3zM5 12v9h14v-9M12 8v13M12 8c0-4-1.8-6-4-6a3 3 0 0 0 0 6h4c0-4 1.8-6 4-6a3 3 0 0 1 0 6z',
    conversations: 'M22 11.6a9.3 9.3 0 0 1-9.6 9.2 10.1 10.1 0 0 1-4.8-1.2l-5.3 1.7L4 16.4A9.1 9.1 0 0 1 2.5 11.6a9.75 9.75 0 0 1 19.5 0Z',
    feather: 'M3 21 17 7M7 17l-2 .5.7-5.1L14 4.1a4.3 4.3 0 0 1 6 6l-3.2 3.2h-4.1l1.8 1.7-3.4 3.4L5 19',
    atlas: 'M3 5.4 9 3l6 2.4L21 3v15.6L15 21l-6-2.4L3 21ZM9 3v15.6M15 5.4V21',
    shop: 'M6 7h12a2.1 2.1 0 0 1 2.1 2L21 18a2.6 2.6 0 0 1-2.6 2.9H5.6A2.6 2.6 0 0 1 3 18l.9-9A2.1 2.1 0 0 1 6 7ZM8.5 9V6a3.5 3.5 0 0 1 7 0v3',
    gear: 'M9.6 3.4a2.8 2.8 0 0 1 4.8 0l.5.8a2.2 2.2 0 0 0 2.1 1l1-.1a2.8 2.8 0 0 1 2.4 4.1l-.5 1a3.3 3.3 0 0 0 0 3.6l.5 1a2.8 2.8 0 0 1-2.4 4.1l-1-.1a2.2 2.2 0 0 0-2.1 1l-.5.8a2.8 2.8 0 0 1-4.8 0l-.5-.8a2.2 2.2 0 0 0-2.1-1l-1 .1a2.8 2.8 0 0 1-2.4-4.1l.5-1a3.3 3.3 0 0 0 0-3.6l-.5-1A2.8 2.8 0 0 1 6 5.1l1 .1a2.2 2.2 0 0 0 2.1-1ZM15.3 12a3.3 3.3 0 1 1-6.6 0 3.3 3.3 0 0 1 6.6 0Z',
    link: 'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 1 0-7-7L12 5m2 6a5 5 0 0 0-7.5-.5l-3 3a5 5 0 1 0 7 7L12 19',
    history: 'M3 5v5h5m-5 0a9 9 0 1 1 .3 5M12 7v5l4 2',
    userPlus: 'M13.5 7.3a3.8 3.8 0 1 1-7.6 0 3.8 3.8 0 0 1 7.6 0ZM2.5 20v-1.1c0-3.2 3.3-5.1 7.2-5.1 3.8 0 7.3 1.9 7.3 5.1V20m2-14v6m-3-3h6',
    broadcast: 'M4 8h5l11-5v17L9 15H4a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2ZM9 8v7m-4 0 2 6h4l-2-6',
    minus: 'M5 12h14',
    locate: 'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0ZM12 1v3m0 16v3M1 12h3m16 0h3M14.4 12a2.4 2.4 0 1 1-4.8 0 2.4 2.4 0 0 1 4.8 0Z',
    share: 'M21 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM9 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0Zm12 7a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM8.5 10.5l7-4m-7 7 7 4',
    launch: 'M5 19 19 5M6 5h13v13',
    calendar: 'M11 20H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2v4M3 9h17M8 2v4m7-4v4m7 11a5 5 0 1 1-10 0 5 5 0 1 1 10 0Zm-5-3v3l2 1',
    chats: 'M21 11.6a9 9 0 0 1-13 8.1L3 21l1.3-5A9 9 0 1 1 21 11.6Z',
    tweets: 'M4 5h16v13H9l-5 3V5Zm4 4h8m-8 4h5',
    map: 'M19.2 10.5c0 4.7-4.9 9.2-7.2 11.2-2.3-2-7.2-6.5-7.2-11.2a7.2 7.2 0 1 1 14.4 0ZM14.6 10.2a2.6 2.6 0 1 1-5.2 0 2.6 2.6 0 0 1 5.2 0Z',
    home: 'm3 11 9-8 9 8M6 9v12h12V9M10 21v-7h4v7',
    at: 'M16 8v6.2c0 3.6 5.5 1.4 5.5-3.1A9.5 9.5 0 1 0 16.3 20M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
    people: 'M14 8a3.7 3.7 0 1 1-7.4 0 3.7 3.7 0 0 1 7.4 0ZM3 20v-1.2c0-2.8 2.6-4.4 7.3-4.4s7.2 1.6 7.2 4.4V20ZM17 4.4a3.8 3.8 0 0 1 0 7.2m2 3.3c1.7.7 2.5 1.9 2.5 3.8V20',
    user: 'M16.2 7a4.2 4.2 0 1 1-8.4 0 4.2 4.2 0 0 1 8.4 0ZM4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1Z',
    plane: 'm3 11 18-8-5 18-5-7-8-3Zm8 3L21 3',
    arrow: 'M4 12h15m-6-6 6 6-6 6',
    back: 'M20 12H5m6-6-6 6 6 6',
    replyArrow: 'M10 6 4 12l6 6m-6-6h10a6 6 0 0 1 6 6v1',
    download: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
    lock: 'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3',
    lockRound: 'M8 10V7a4 4 0 1 1 8 0v3M7 10h10a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2Zm5 4v3',
    plus: 'M12 5v14M5 12h14',
    clip: 'm20 11-8.6 8.6a5.4 5.4 0 1 1-7.6-7.7l9.1-9.1a3.6 3.6 0 0 1 5.1 5.1l-9 9a1.8 1.8 0 0 1-2.5-2.6l8.4-8.4',
    mic: 'M8.4 6a3.6 3.6 0 0 1 7.2 0v5a3.6 3.6 0 0 1-7.2 0ZM5 11a7 7 0 0 0 14 0M12 18v4',
    smile: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM8 14a5 5 0 0 0 8 0m-7-4h.01m6 0h.01',
    more: 'M5 12h.01M12 12h.01M19 12h.01',
    close: 'm6 6 12 12M18 6 6 18',
    shield: 'm12 22 3-2a10 10 0 0 0 5-9V5l-8-3-8 3v6a10 10 0 0 0 5 9l3 2Zm-3-10 2 2 4-4',
    search: 'M18 10.7a7.3 7.3 0 1 1-14.6 0 7.3 7.3 0 0 1 14.6 0ZM16 16l5.2 5.2',
    bell: 'M9 19a3.2 3.2 0 0 0 6 0M5.5 10c0-4 2.7-7 6.5-7s6.5 3 6.5 7c0 3 1.4 4.1 2 5.3.6 1.3-.1 2.4-1.5 2.4H5c-1.4 0-2.1-1.1-1.5-2.4.6-1.2 2-2.3 2-5.3Z',
    spark: 'M12 2c1 6 4 9 10 10-6 1-9 4-10 10-1-6-4-9-10-10 6-1 9-4 10-10Z',
    edit: 'M12 5H6a3 3 0 0 0-3 3v10a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-6M18 3a2.1 2.1 0 0 1 3 3l-9.2 9.2-4 .9 1-3.9ZM16 5l3 3',
    settings: 'M3 7h3m5 0h10M3 17h10m5 0h3M11 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Zm7 10a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z',
    globe: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM3 12h18M12 3c-5.4 4.2-5.4 13.8 0 18M12 3c5.4 4.2 5.4 13.8 0 18Z',
    photo: 'M6 4h12a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3ZM3 16l4-4a2 2 0 0 1 3 0l6 6m-2-2 2-2a2 2 0 0 1 3 0l2 2M16 8.7a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z',
    file: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Zm0 0v5h5M9 12h6m-6 4h4',
    down: 'm6 9 6 6 6-6',
    up: 'm6 15 6-6 6 6',
    requests: 'M4 5h16v13H4Zm0 8h5l2 2h2l2-2h5m-8-6v4m-2-2h4',
    heart: 'M12 21c-4-3-9.6-7.3-9.6-12.4a5.2 5.2 0 0 1 9.6-2.8 5.2 5.2 0 0 1 9.6 2.8C21.6 13.7 16 18 12 21Z',
    repost: 'm16 3 4 4-4 4M20 7H7a3 3 0 0 0-3 3v2m4 9-4-4 4-4m-4 4h13a3 3 0 0 0 3-3v-2',
    shareTweet: 'M12 15V3m-4.5 4.4L12 3l4.5 4.4M6.5 10H5a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2h-1.5',
    phone: 'M7 3h10v18H7zm0 15h10m-5 1h.01',
    mobile: 'M8 3h8a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm4 14h.01',
    sms: 'M4 5h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H8l-5 4V6a1 1 0 0 1 1-1Zm4 6.5h.01m4 0h.01m4 0h.01',
    chevronBack: 'm15 5-7 7 7 7',
    pencil: 'm4 16 11-11a2.1 2.1 0 0 1 3 3L7 19l-4 1Zm9-9 3 3',
    eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Zm7 0a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
    eyeOff: 'm3 3 18 18M10 5.2c.7-.1 1.3-.2 2-.2 6 0 10 7 10 7a19 19 0 0 1-2.6 3.2M6.2 6.9A20 20 0 0 0 2 12s4 7 10 7c1.8 0 3.4-.6 4.8-1.4m-7.6-7.1a3 3 0 0 0 4.3 4.3',
    timer: 'M12 7v5l3 2M8 2h8m-4 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18Z',
    camera: 'M8 6l1.4-2h5.2L16 6h3a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3ZM16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
    waveform: 'M4 10v4m4-8v12m4-15v18m4-15v12m4-8v4',
    bolt: 'M13.5 2 4 14h6.4l-.3 8L20 10h-6.7Z',
    desktop: 'M3 4h18v13H3zm9 13v4m-5 0h10',
    pin: 'm10 3 10.5 10.5M11 4l-3.4 6.1L4 11l9 9 .9-3.6L20 13M8.5 15.5 3 21',
    mute: 'm4 8 4 0 5-4v16l-5-4H4V8Zm13 1 4 6m0-6-4 6',
    trash: 'M4 6h16M6 6l1 14h10l1-14M10 10v6m4-6v6M9 6V3h6v3',
    pause: 'M9 5v14m6-14v14',
    play: 'M7 4.6 20 12 7 19.4Z',
    music: 'M9 17.5V6l11-2.5v12M9 17.5a3.1 3.1 0 1 1-3-3l3-.2M20 15.5a3.1 3.1 0 1 1-3-3l3-.2M9 10l11-2.5',
    previousTrack: 'M5 5v14m14-14-10 7 10 7z',
    nextTrack: 'M19 5v14M5 5l10 7-10 7z',
    shuffle: 'M3 6h3c4 0 6 12 10 12h5m-4-4 4 4-4 4M3 18h3c1 0 2-1 3-3m4-6c1-2 2-3 3-3h5m-4-4 4 4-4 4',
    stop: 'M6 6h12v12H6z',
    market: 'M4 8h16l-2-4H6L4 8Zm0 0v12h16V8m-11 0v4h6V8',
    refresh: 'M20 4v6h-6m6 0a8.2 8.2 0 1 0-1.6 7.3',
    tick: 'm4 12 4.5 4.5L19 6',
    ticks: 'm1.7 12.5 4.8 4.4L16 7m-6 7.8 2.4 2.1L22.5 6.5',
    copy: 'M8 3H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h2m4-8h6l4 4v6a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2zm5 0v5h5',
    forward: 'M14 4v5c-6 0-9 3-10 9 2.5-2.8 5-4 10-4v5l7-7.5Z',
    select: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-13 .1 2.7 2.7L16 9.5',
    report: 'M5 21V4m0 1c5-4 8 4 14 0v10c-6 4-9-4-14 0',
    chevronForward: 'm9 5 7 7-7 7',
    palette: 'M12 3a9 9 0 1 0 0 18h1a2 2 0 0 0 1.5-3.3 2 2 0 0 1 1.5-3.4h1.7A3.3 3.3 0 0 0 21 11a9 9 0 0 0-9-8ZM7 12h.2M10 8h.2M15 8h.2M17 11h.2',
    logout: 'M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4m6-13 5 5-5 5m5-5H9',
    block: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM6 6l12 12',
    userMinus: 'M12 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM2 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2m2-10h6',
    chart: 'M4 20h16M6 16v-5m6 5V4m6 12V8',
    devices: 'M11 16H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v1M6 20h5m-2 0v-4m7-6h4a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1Z',
    storage: 'M3 14l2-8a2 2 0 0 1 2-1.5h10A2 2 0 0 1 19 6l2 8M6 13h12a3 3 0 0 1 3 3v1a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3v-1a3 3 0 0 1 3-3Zm1 3.5h.2m3 0h.2',
    crown: 'm3 6 5 4 4-7 4 7 5-4-2 10H5ZM6 20h12',
    mutedBell: 'm3 3 18 18M6 8a9 9 0 0 0-.5 3c0 3-2 4-2 5.5V17H17M10 20a3 3 0 0 0 4 0M9 4a6.4 6.4 0 0 1 9.5 5.5c0 1.5 0 2 .5 3',
    unpin: 'M3 3l18 18M10 3l11 11m-2-2-2 1M9 8l-1 2-4 1 9 9 1-4 1-1m-6 1-5 5',
    checkChat: 'M21 12a9 9 0 0 1-12 8.5l-6 1 1.5-5A9 9 0 1 1 21 12Zm-13 0 2.5 2.5 5-5',
    sticker: 'M20.5 13.5V8A4.5 4.5 0 0 0 16 3.5H8A4.5 4.5 0 0 0 3.5 8v8A4.5 4.5 0 0 0 8 20.5h5.5l7-7Zm-7 7V17a3.5 3.5 0 0 1 3.5-3.5h3.5M8 9h.1m5 0h.1M8 13q1 1.5 3 1.5',
};

const namespace = 'http://www.w3.org/2000/svg';
export function svg(tag, attrs) {
    const node = document.createElementNS(namespace, tag);
    for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
    return node;
}

const iconAliases = { person:'user',userplus:'userPlus',lock:'lockRound',phone:'mobile' };
export function icon(name, size = 21) {
    const symbol = iconAliases[name] ?? name;
    const image = svg('svg',{ width:size,height:size,viewBox:'0 0 24 24','aria-hidden':'true',
        focusable:'false','data-symbol':name });
    image.append(svg('path',{ d:paths[symbol],fill:'none',stroke:'currentColor',
        'stroke-width':symbol==='more' ? 3.4 : 1.8,'stroke-linecap':'round','stroke-linejoin':'round' }));
    return image;
}

const accent = {
    people:'sky',userPlus:'sky',userplus:'sky',at:'sky',chats:'sky',share:'sky',link:'sky',broadcast:'sky',
    shield:'mint',checkChat:'mint',lock:'mint',devices:'mint',chart:'mint',globe:'mint',tick:'mint',
    bell:'gold',timer:'gold',history:'gold',pin:'gold',unpin:'gold',crown:'gold',calendar:'gold',
    gift:'rose',music:'rose',heart:'rose',photo:'rose',palette:'rose',
};

export function optionRow(label,symbol,action,{value='',danger=false,next=false}={}) {
    return el('button',{ type:'button',class:'setting-row option-row'+(danger ? ' danger' : ''),
        'data-setting-key':label,'data-accent':danger ? 'danger' : accent[symbol] ?? 'violet',onclick:action },
        el('span',{ class:'setting-symbol' },icon(symbol,20)),
        el('span',{ class:'setting-label' },t(label)),
        value!=='' && value!=null ? el('bdi',{ class:'setting-value',dir:'auto' },value) : null,
        next ? el('span',{ class:'setting-chevron','aria-hidden':'true' },icon('chevronForward',16)) : null);
}

export const optionGroup = (...rows) => el('div',{ class:'setting-group option-group' },...rows);

export function button(text, onClick, options = {}) {
    return el('button', { type: 'button', class: options.class ?? 'button', onclick: onClick,
        title: options.iconOnly ? text : null, 'aria-label': options.iconOnly ? text : null, disabled: options.disabled },
    options.icon ? icon(options.icon) : null, options.iconOnly ? null : text);
}

export function avatar(profile, size = '') {
    const name = profile?.alias || profile?.name || [profile?.first, profile?.last].filter(Boolean).join(' ') || profile?.username || 'Teenista';
    const letters = name.trim().split(/\s+/).slice(0,2).map(part => [...part][0]).join('').toUpperCase();
    const color = [...String(profile?.peer || profile?.id || name)].reduce((sum, character) => sum + character.charCodeAt(0),0) % 6;
    const node = el('span', { class: 'avatar color-' + color + ' ' + size, 'aria-hidden': 'true' }, letters);
    if (profile?.localAvatar || profile?.avatar || profile?.thumb || profile?.group_photo) {
        const query = profile.group_photo ? new URLSearchParams({ r:'groupPhoto',id:profile.id,rev:profile.group_photo }) :
            new URLSearchParams({ r:profile.thumb?'avatarThumb':'avatarImage',id:profile.peer || profile.occupant || profile.id,rev:profile.thumb || profile.avatar });
        const photo = el('img',{ src:profile.localAvatar || 'api.php?' + query,alt:'',loading:'lazy' });
        photo.addEventListener('error',() => photo.remove(),{ once:true });
        node.append(photo);
    }
    return node;
}

export function field(label, key, options = {}) {
    const { type = 'text', value, placeholder, required = true, ...rest } = options;
    return el('label', { class: 'field' }, el('span', {}, label),
        el('input', { ...rest, name: key, type, value, placeholder, required }));
}

export function searchInput(label,options = {}) {
    return el('input',{ type:'text',role:'searchbox',enterkeyhint:'search',autocomplete:'off',
        placeholder:label,'aria-label':label,...options });
}

export function filePicker(label,name,options = {}) {
    const input = el('input',{ type:'file',name,accept:options.accept,multiple:options.multiple,class:'sr-only',tabindex:-1 });
    const status = el('span',{ class:'picker-caption',dir:'auto','aria-live':'polite' },options.hint);
    const control = el('button',{ type:'button',class:'picker-tile',onclick:() => input.click() },
        el('span',{ class:'picker-symbol' },icon(options.icon ?? 'photo',23)),
        el('span',{ class:'picker-label' },el('strong',{},label),status),icon('plus',18));
    input.addEventListener('change',() => {
        const files = [...input.files];
        status.textContent = files.length > 1 ? t('pickedImages').replace('{count}',new Intl.NumberFormat(lang()).format(files.length)) :
            files[0]?.name ?? options.hint;
        options.change?.(files);
    });
    return { root:el('div',{ class:'picker-field' },input,control),control };
}


export const cityMapAsset = 'Teenista-Afterglow.svg';

export function buildMap(design,{ afterglow = false } = {}) {
    const map = svg('svg', { class:'city-map neon-map',viewBox:'0 0 '+design.width+' '+design.height,
        'aria-label':t('cityMap'),role:'group' });
    const source = new URL(design.image,location.href);
    const matchingMap = source.origin===location.origin &&
        (source.pathname.endsWith('/Map.webp') || source.pathname.endsWith('/'+cityMapAsset)) &&
        Number(design.width)===1024 && Number(design.height)===1024;
    if (afterglow) map.dataset.afterglow = 'true';
    const picture = el('img',{ class:'map-raster'+(matchingMap ? ' night-map' : ''),src:matchingMap ? cityMapAsset : design.image,alt:'',decoding:'async',draggable:'false',
        width:design.width,height:design.height });
    picture.addEventListener('load',() => { map.dataset.loaded = 'true'; },{ once:true });
    picture.addEventListener('error',() => { map.dataset.loaded = 'error'; });
    const pattern = svg('pattern',{ id:'plot-grid',width:1,height:1,patternUnits:'userSpaceOnUse',x:-.5,y:-.5 });
    pattern.append(svg('circle',{ class:'plot-grid-dot',cx:.5,cy:.5,r:.02,fill:'#dbcaff' }));
    const defs = svg('defs',{});
    defs.append(pattern);
    map.append(defs,svg('rect',{ class:'plot-grid',width:1024,height:1024,fill:'url(#plot-grid)','pointer-events':'none' }),
        svg('g',{ class:'map-residents' }),svg('g',{ class:'map-pins' }));
    return { map,picture };
}

const residentOffsets = [];
for (let row = -3; row <= 3; row++) {
    for (let column = -3; column <= 3; column++) residentOffsets.push([column,row]);
}
residentOffsets.sort(([x,y],[otherX,otherY]) => x*x + y*y - otherX*otherX - otherY*otherY);

function residentCardPosition(plot,view,unit,placed,controls,afterglow) {
    // Include the card's stroke, bow, and clearance around the viewport edges.
    const cluster = afterglow === 'cluster';
    const side = cluster ? 18 : afterglow ? 36 : 29, above = cluster ? 18 : afterglow ? 58 : 45, below = cluster ? 18 : afterglow ? 20 : 5;
    const minX = view.x + side*unit, maxX = view.x + view.width - side*unit;
    const minY = view.y + above*unit, maxY = view.y + view.height - below*unit;
    if (maxX < minX || maxY < minY) return null;
    const width = (cluster ? 47 : afterglow ? 76 : 50)*unit, height = (cluster ? 48 : afterglow ? 82 : 46)*unit;
    const horizontalStep = afterglow ? 24*unit : width+2*unit, verticalStep = afterglow ? 24*unit : height+2*unit;
    for (const [column,row] of residentOffsets) {
        if (afterglow && !cluster && Math.hypot(column,row)>2) continue;
        const x = Math.max(minX,Math.min(maxX,plot.x + column*horizontalStep));
        const y = Math.max(minY,Math.min(maxY,plot.y + row*verticalStep));
        if (x + side*unit > controls.left && x - side*unit < controls.right &&
            y + below*unit > controls.top && y - above*unit < controls.bottom) continue;
        if (placed.every(card => {
            if (cluster && !card.cluster) {
                return Math.abs(card.x-x)>=57*unit || y<card.y-74*unit || y>card.y+43*unit;
            }
            return Math.abs(card.x-x)>=width || Math.abs(card.y-y)>=height;
        })) return { x,y };
    }
    return null;
}

export function paintResidents(map,plots,onPlot,own,visitActions,clusters=[]) {
    const pins = map.querySelector('.map-residents');
    const scale = mapUnit(map);
    const view = mapView(map);
    const panel = map.closest('.map-panel');
    const viewport = map.closest('.map-viewport').getBoundingClientRect();
    const toolbar = panel.querySelector('.map-overlay-header').getBoundingClientRect();
    const footer = panel.querySelector('.map-overlay-bottom').getBoundingClientRect();
    const controlBox = panel.querySelector('.map-controls').getBoundingClientRect();
    const top = view.y + Math.max(0,toolbar.bottom - viewport.top)*scale;
    const bottom = view.y + Math.min(viewport.height,footer.top - viewport.top)*scale;
    const cardView = { ...view,y:top,height:bottom-top };
    const controls = {
        left:view.x+(controlBox.left-viewport.left)*scale,right:view.x+(controlBox.right-viewport.left)*scale,
        top:view.y+(controlBox.top-viewport.top)*scale,bottom:view.y+(controlBox.bottom-viewport.top)*scale,
    };
    const cards = [], connectors = [], visiting = [];
    const placed = [...map.querySelectorAll('.venue-marker')].map(node => ({
        x:Number(node.dataset.x)+10*scale,y:Number(node.dataset.y)+12*scale
    }));
    const afterglow = map.dataset.afterglow==='true';
    const crowded = new Map();
    const anchor = plots.find(plot => plot.id === own);
    const distance = plot => Math.abs(plot.x-anchor.x) + Math.abs(plot.y-anchor.y);
    const ordered = anchor ? [...plots].sort((a,b) => distance(a)-distance(b)) : plots;
    const clustered = new Set();
    if (afterglow) {
        // Nearby occupied homes are a single tappable group when the
        // portraits would overlap, rather than moving them far apart.
        const groups = [];
        for (const plot of ordered) {
            if (!plot.occupant || plot.id===own || plot.visitors?.length) continue;
            const group = groups.find(items => Math.hypot(plot.x-items[0].x,plot.y-items[0].y)<56*scale);
            if (group) group.push(plot);
            else groups.push([plot]);
        }
        for (const [index,group] of groups.entries()) {
            if (group.length<2) continue;
            crowded.set('near:'+index,group);
            for (const plot of group) clustered.add(plot.id);
        }
    }
    for (const plot of ordered) {
        if (clustered.has(plot.id)) continue;
        const position = plot.occupant ? residentCardPosition(plot,cardView,scale,placed,controls,afterglow) : null;
        if (position) {
            placed.push(position);
            if (position.x !== plot.x || position.y !== plot.y) {
                const connector = svg('g',{ class:'resident-connector','aria-hidden':'true',
                    transform:'translate(' + plot.x + ' ' + plot.y + ') scale(' + scale + ')' });
                connector.append(
                    svg('line',{ x1:0,y1:0,x2:(position.x-plot.x)/scale,y2:(position.y-plot.y)/scale-8 }),
                    svg('circle',{ r:2.5 }));
                connectors.push(connector);
            }
        }
        if (afterglow && plot.occupant && !position && plot.id!==own && !plot.visitors?.length) {
            const key = Math.floor(plot.x/(60*scale))+':'+Math.floor(plot.y/(60*scale));
            if (!crowded.has(key)) crowded.set(key,[]);
            crowded.get(key).push(plot);
            continue;
        }
        const { x,y } = position ?? plot;
        const label = plot.label + (plot.username ? ' · @' + plot.username : '');
        const display = plot.alias || [plot.first,plot.last].filter(Boolean).join(' ') || plot.username || t('profile');
        const style = plot.id === own ? 'owned' : plot.occupant ? 'occupied' : 'taken';
        const point = svg('g',{ class:'plot ' + style + (plot.online ? ' live' : ''),
            transform:'translate(' + x + ' ' + y + ') scale(' + scale + ')',
            tabindex:0,'aria-label':plot.occupant ? display : label,role:'button' });
        point.dataset.plot = plot.id;
        if (position && afterglow) {
            const owned = plot.id===own;
            const radius = owned ? 28 : 23;
            const labelText = owned ? t('mapYou') : (plot.alias || plot.first || plot.username || display);
            const short = Array.from(labelText).slice(0,12).join('');
            const labelWidth = Math.max(42,Math.min(76,short.length*6.8+14));
            if (owned) point.append(svg('circle',{ class:'ag-own-halo',cy:-22,r:52 }),svg('circle',{ class:'ag-own-halo inner',cy:-22,r:39 }));
            point.append(svg('circle',{ class:'ag-resident-avatar',cy:-22,r:radius }));
            const initial = svg('text',{ x:0,y:-16,class:'ag-map-initial','text-anchor':'middle' });
            initial.textContent = Array.from(display)[0]?.toUpperCase() ?? '?';
            point.append(initial);
            if (plot.thumb || plot.avatar) {
                const query = new URLSearchParams({ r:plot.thumb?'avatarThumb':'avatarImage',id:plot.occupant,rev:plot.thumb || plot.avatar });
                const clip = 'ag-resident-'+cards.length;
                const shape = svg('clipPath',{ id:clip });
                shape.append(svg('circle',{ cy:-22,r:radius-3 }));
                point.append(shape,svg('image',{ href:'api.php?'+query,x:-radius+3,y:-22-radius+3,width:(radius-3)*2,height:(radius-3)*2,
                    preserveAspectRatio:'xMidYMid slice','clip-path':'url(#'+clip+')' }));
            }
            if (plot.online && !owned) point.append(svg('circle',{ class:'ag-resident-online',cx:radius-3,cy:-9,r:5 }));
            point.append(svg('rect',{ class:'ag-resident-label',x:-labelWidth/2,y:owned ? 8 : 3,width:labelWidth,height:19,rx:9 }));
            const text = svg('text',{ x:0,y:owned ? 21 : 16,class:'ag-map-name','text-anchor':'middle' });
            text.textContent = short;
            point.append(text);
        } else if (position) {
            const initial = svg('text',{ x:0,y:-16,class:'resident-initial','text-anchor':'middle' });
            initial.textContent = [...display][0]?.toUpperCase() ?? '?';
            point.append(svg('path',{ class:'resident-stem',d:'M-4 -9L0 0 4 -9Z' }),
                svg('rect',{ class:'resident-card',x:-18,y:-42,width:36,height:35,rx:11 }),
                svg('rect',{ class:'resident-avatar',x:-14,y:-38,width:28,height:27,rx:7 }),initial);
            if (plot.thumb) {
                const query = new URLSearchParams({ r:'avatarThumb',id:plot.occupant,rev:plot.thumb });
                point.append(svg('image',{ href:'api.php?' + query,x:-14,y:-38,width:28,height:27 }));
            }
            if (plot.gender === 'woman') point.append(svg('path',{ class:'resident-bow',
                d:'M14 -35C9 -42 4 -43 4 -37S8 -31 14 -33C10 -29 9 -26 10 -24L14 -27 17 -24C18 -27 17 -30 16 -33C22 -31 26 -32 26 -37S21 -42 16 -35Z' }));
        } else {
            point.append(svg('circle',{ r:6 }));
        }
        const title = svg('title',{});
        title.textContent = plot.occupant ? t('profile') : label;
        point.append(title);
        point.addEventListener('click',() => onPlot(plot,point));
        point.addEventListener('keydown',event => {
            if (['Enter',' '].includes(event.key)) {
                event.preventDefault();
                onPlot(plot,point);
            }
        });
        const visitors = (plot.visitors ?? []).map((visitor,index) => {
            const shift = index % 2 === 0 ? 37 + 10*index : -37 - 10*index;
            const spot = svg('g',{ class:'map-visitor',role:'button',tabindex:0,
                transform:'translate('+(plot.x+shift*scale)+' '+plot.y+') scale('+scale+')',
                'aria-label':t('mapVisiting').replace('{name}',visitor.label) });
            const label = svg('title',{});
            label.textContent = t('mapVisiting').replace('{name}',visitor.label);
            const picture = visitActions?.picture(visitor) ?? svg('image',{ href:'api.php?' + new URLSearchParams({
                r:'profileSkinImage',user:visitor.id,rev:visitor.outfit }) });
            for (const [attribute,value] of Object.entries({ x:-15,y:-43,width:30,height:41 })) {
                picture.setAttribute(attribute,value);
            }
            spot.append(label,svg('ellipse',{ cx:0,cy:-3,rx:11,ry:4 }),picture,
                svg('rect',{ x:-16,y:-44,width:32,height:45,fill:'transparent' }));
            spot.addEventListener('click',() => visitActions?.open(visitor.id));
            spot.addEventListener('keydown',event => {
                if (!['Enter',' '].includes(event.key)) return;
                event.preventDefault();
                visitActions?.open(visitor.id);
            });
            return spot;
        });
        cards.push(point);
        visiting.push(...visitors);
    }
    const markers = clusters.map(center => ({ center,size:center.count,open:()=>visitActions.zoomCluster(center) }));
    for (const group of crowded.values()) {
        const center = { x:group.reduce((sum,plot)=>sum+Number(plot.x),0)/group.length,
            y:group.reduce((sum,plot)=>sum+Number(plot.y),0)/group.length };
        markers.push({ center,size:group.length,open:()=>visitActions?.openCluster(group) });
    }
    for (const { center,size,open } of markers) {
        const position = residentCardPosition(center,cardView,scale,placed,controls,'cluster') ?? center;
        placed.push({ ...position,cluster:true });
        const marker = svg('g',{ class:'plot ag-map-cluster',transform:'translate('+position.x+' '+position.y+') scale('+scale+')',
            tabindex:0,role:'button','aria-label':t('nearbyCount').replace('{count}',size) });
        marker.append(svg('circle',{ r:size>99 ? 18 : 15 }));
        const count = svg('text',{ 'text-anchor':'middle',y:4 });
        count.textContent = new Intl.NumberFormat(lang(),{useGrouping:false}).format(size);
        marker.append(count);
        marker.addEventListener('click',open);
        marker.addEventListener('keydown',event => { if (['Enter',' '].includes(event.key)) { event.preventDefault();open(); } });
        cards.push(marker);
    }
    pins.replaceChildren(...connectors,...visiting,...cards);
}

// Native context menus, keyboard menus and stationary touch holds use the same action.
export function onContextAction(node,open) {
    let start,timer,ignoreUntil=0;
    const reset=()=>{clearTimeout(timer);start=null;};
    function trigger() {
        reset();
        if (!node.isConnected || performance.now()<ignoreUntil) return;
        ignoreUntil=performance.now()+800;
        open();
    }
    node.addEventListener('contextmenu',event=>{event.preventDefault();trigger();});
    node.addEventListener('keydown',event=>{
        if (event.key==='ContextMenu' || (event.shiftKey && event.key==='F10')) {
            event.preventDefault();trigger();
        }
    });
    node.addEventListener('pointerdown',event=>{
        reset();
        if (!event.isPrimary || event.pointerType==='mouse' || event.button!==0) return;
        start=event;
        timer=setTimeout(trigger,480);
    });
    // A held touch may end over the newly opened sheet. Cancel the synthetic
    // click before it can hit the backdrop or select a destructive action.
    node.addEventListener('touchend',event=>{
        if (performance.now()<ignoreUntil && event.cancelable) event.preventDefault();
    },{passive:false});
    node.addEventListener('pointermove',event=>{
        if (start && Math.hypot(start.clientX-event.clientX,start.clientY-event.clientY)>10) reset();
    });
    for (const name of ['pointerup','pointercancel','pointerleave']) node.addEventListener(name,reset);
    node.addEventListener('click',event=>{
        if (performance.now()<ignoreUntil) {event.preventDefault();event.stopImmediatePropagation();}
    },true);
    return node;
}
