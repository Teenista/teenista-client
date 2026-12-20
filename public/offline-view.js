import { t,lang,errorText } from './i18n.js?v=55';
import { messageText,avatar,button,el,icon } from './ui.js?v=50';
import { decrypt,localRead } from './crypto.js';
import { loadMedia } from './media-transfer.js?v=48';
import { readOfflineMessages } from './offline-store.js?v=50';
import { stickerVisual } from './sticker-packs.js?v=55';

const clock = () => new Intl.DateTimeFormat(lang(),{ hour:'2-digit',minute:'2-digit' });
const displayName = item => [item.first,item.last].filter(Boolean).join(' ') || item.username || t('chats');

export async function renderOfflineThread(stage,room,snapshot,back,refresh,openHandle,mountMusic) {
    const session = snapshot?.session;
    const pair = session && await localRead('identity:'+session.owner).catch(() => null);
    if (!stage.isConnected || stage.dataset.offlineRoom!==room.id) return;
    const own = pair ? { ...pair,id:session.device } : null;
    const scroller = el('div',{ class:'message-scroll offline-messages',id:'message-scroll',role:'log','aria-busy':'true' },
        el('p',{ class:'muted' },t('loading')));
    stage.replaceChildren(el('header',{ class:'conversation-head' },
        button(t('back'),back,{ icon:'chevronBack',iconOnly:true,class:'icon-button mobile-back' }),
        el('div',{ class:'chat-person' },avatar(room),el('span',{ class:'truncate' },
            el('strong',{ class:'chat-identity truncate',dir:'auto' },room.name),
            el('small',{ class:'muted fine' },t('offlineMode')))),
        button(t('retry'),refresh,{ icon:'refresh',iconOnly:true,class:'icon-button' })),
        scroller,el('footer',{ class:'composer-dock offline-thread-notice' },
            el('span',{ class:'muted fine' },t('offlineReadOnly'))));
    mountMusic();
    const active = () => scroller.isConnected && stage.dataset.offlineRoom===room.id;
    const dateFormat = clock();
    const calendar = new Intl.DateTimeFormat(lang(),{ dateStyle:'medium' });
    try {
        const entries = own ? await readOfflineMessages(session,room.id) : [];
        const messages = [];
        let lastDay;
        for (const entry of entries) {
            if (!active()) return;
            let payload;
            try { payload = await decrypt(room.id,entry,own,entry.ciphertext); }
            catch { continue; }
            const { header,data } = payload;
            let body;
            if (header.type==='text' && typeof header.text==='string') {
                body = el('p',{ dir:'auto' },messageText(header.text,openHandle));
            } else if (header.type==='file') {
                const name = typeof header.name==='string' ? header.name.slice(0,200) : t('attachment');
                const mime = typeof header.mime==='string' ? header.mime : 'application/octet-stream';
                const details = el('p',{ class:'muted fine',role:'status' });
                const file = button(name,async () => {
                    file.disabled = true;
                    details.textContent = t('loading');
                    try {
                        const blob = header.media ? await loadMedia(async () => { throw new Error('offlineMediaMissing'); },
                            entry.id,header.media,mime,undefined,undefined,session.owner) : new Blob([data],{ type:mime });
                        if (!file.isConnected) return;
                        const url = URL.createObjectURL(blob);
                        const download = el('a',{ href:url,download:name });
                        if (/^audio\/(ogg|webm|wav|mpeg|mp4)(?:;|$)/.test(mime)) {
                            file.after(el('audio',{ src:url,controls:true,preload:'none' }));
                        } else download.click();
                        details.textContent = '';
                        if (!mime.startsWith('audio/')) setTimeout(() => URL.revokeObjectURL(url),15000);
                    } catch (error) { details.textContent = errorText(error); }
                    finally { file.disabled = false; }
                },{ class:'button offline-file',icon:'download' });
                body = el('div',{ class:'offline-file-row' },file,details);
            } else if (header.type==='sticker' && header.sticker) {
                body = el('div',{ class:'sticker-offline' },stickerVisual(header.sticker,{ offline:true }));
            } else if (header.type==='localSticker') {
                const mime = header.items?.[header.featured]?.mime;
                body = ['image/webp','image/png','image/gif','image/jpeg'].includes(mime) ?
                    el('div',{ class:'sticker-offline' },stickerVisual({ mime },{ blob:new Blob([data],{ type:mime }) })) :
                    el('p',{ class:'muted' },t('chatSticker'));
            } else body = el('p',{ class:'muted' },t('attachment'));
            const outgoing = entry.sender===session.owner;
            const timestamp = new Date(Number(entry.created)*1000);
            const day = calendar.format(timestamp);
            if (day!==lastDay) {
                messages.push(el('div',{ class:'message-day' },day));
                lastDay = day;
            }
            const sticker = body.classList.contains('sticker-offline');
            messages.push(el('article',{ class:'message offline-message'+(outgoing ? ' outgoing' : '')+(sticker ? ' sticker-chat-message' : '') },
                el('div',{ class:'bubble' },
                    room.peer || outgoing ? null : el('strong',{ class:'offline-sender',dir:'auto' },displayName(entry)),
                    header.reply?.text ? el('blockquote',{ dir:'auto' },String(header.reply.text).slice(0,220)) : null,
                    body,el('time',{ class:'muted' },dateFormat.format(timestamp)))));
        }
        if (!active()) return;
        scroller.replaceChildren(...messages.length ? messages : [el('p',{ class:'muted' },t('offlineEmpty'))]);
        scroller.setAttribute('aria-busy','false');
        scroller.scrollTop = scroller.scrollHeight;
    } catch {
        if (active()) scroller.replaceChildren(el('p',{ class:'muted' },t('offlineStorage')));
    }
    const urls = new MutationObserver(records => {
        for (const record of records) for (const node of record.removedNodes) {
            if (!(node instanceof Element) || node.isConnected) continue;
            for (const audio of node.querySelectorAll('audio')) URL.revokeObjectURL(audio.src);
        }
        if (!scroller.isConnected) urls.disconnect();
    });
    if (active()) urls.observe(document.querySelector('#app'),{ childList:true,subtree:true });
}
