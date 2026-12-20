import { t, lang, errorText } from './i18n.js?v=55';
import { button, el } from './ui.js?v=50';
import { downloadEmojiArt, savedEmojiArt } from './emoji-art.js?v=55';
import { emojiData, emojiKey } from './emoji-catalog.js?v=55';
import { chooseEmojiAppearance, emojiAppearance, initializeEmojiAppearance, paintEmojiGlyph, useEmojiFont } from './emoji-appearance.js?v=55';

const categories = [
    ['Smileys & Emotion','emojiFaces','😀'], ['People & Body','emojiPeople','👋'],
    ['Animals & Nature','emojiNature','🐻'], ['Food & Drink','emojiFood','🍔'],
    ['Travel & Places','emojiTravel','🚗'], ['Activities','emojiActivities','⚽'],
    ['Objects','emojiObjects','💡'], ['Symbols','emojiSymbols','💟'], ['Flags','emojiFlags','🏳️'],
];
const pageSize = 96;
const normalizeQuery = text => text.toLocaleLowerCase().replace(/ي/g,'ی').replace(/ك/g,'ک').replace(/\u200c/g,' ');

export async function mountEmojiPicker(rail,grid,search,{ insert,account,offer }) {
    const storeKey = 'teenista:recent-emojis:'+account;
    const status = text => el('p',{ class:'muted fine',role:'status' },text);
    grid.replaceChildren(status(t('loading')));
    try {
        const {groups,entries,byKey,slots} = await emojiData();
        if (!grid.isConnected) return;
        let pageObserver;
        let recents = [];
        try {
            const saved = JSON.parse(localStorage.getItem(storeKey) ?? '[]');
            if (Array.isArray(saved)) recents = saved.filter(key => byKey.has(key)).slice(0,32);
        } catch { /* The picker can run without persistent storage. */ }
        let selected = recents.length ? 'recent' : categories[0][0];
        const controls = [];
        const choose = id => {
            selected = id;
            search.value = '';
            paint();
        };
        const recent = button(t('emojiRecent'),() => choose('recent'),{ class:'emoji-category',icon:'history',iconOnly:true });
        controls.push(['recent',recent]);
        for (const [id,label,mark] of categories) controls.push([id,el('button',{
            type:'button',class:'emoji-category',title:t(label),'aria-label':t(label),onclick:() => choose(id),
        },glyph(mark))]);
        rail.replaceChildren(...controls.map(([,control]) => control));

        function glyph(value) {
            const index = slots.get(emojiKey(value));
            const node = el('span',{ class:'emoji-glyph','aria-hidden':'true','data-emoji-slot':index },el('span',{},value));
            if (index!==undefined) paintEmojiGlyph(node);
            return node;
        }

        async function offerArtwork() {
            if (!offer) return;
            await initializeEmojiAppearance();
            let saved = await savedEmojiArt(entries.length);
            if (!grid.isConnected) return;
            const title = el('strong');
            const progress = el('small',{ class:'muted','aria-live':'polite' });
            const file = el('input',{ type:'file',accept:'.ttf,.otf,.woff,.woff2',hidden:true });
            const later = button(t('emojiPackLater'),() => { offer.hidden = true; },{ class:'text-button' });
            const custom = button(t('emojiFontChoose'),() => file.click(),{ class:'text-button' });
            const native = button(t('emojiUseNative'),() => perform(() => chooseEmojiAppearance('native'),'emojiFontError'),{ class:'text-button' });
            const download = button('',() => perform(async () => {
                if (!saved) await downloadEmojiArt(entries.length,(done,total) => {
                    if (!offer.isConnected) return;
                    const percent = new Intl.NumberFormat(lang(),{ style:'percent' }).format(done/total);
                    progress.textContent = t('emojiPackDownloading').replace('{percent}',percent);
                });
                saved = true;
                await chooseEmojiAppearance('noto');
            },'emojiPackError'),{ class:'text-button emoji-pack-download' });
            const actions = [later,download,custom,native];

            async function perform(work,errorKey) {
                for (const control of actions) control.disabled = true;
                progress.textContent = t('loading');
                try {
                    await work();
                    progress.textContent = '';
                } catch {
                    progress.textContent = t(errorKey);
                } finally {
                    for (const control of actions) control.disabled = false;
                    updateOffer();
                }
            }

            function updateOffer() {
                const active = emojiAppearance();
                title.textContent = t('emojiAppearance');
                later.hidden = active!=='native' || saved;
                download.hidden = active==='noto';
                download.textContent = t(saved ? 'emojiUseNoto' : 'emojiPackDownload');
                native.hidden = active==='native';
            }

            file.addEventListener('change',() => {
                const selected = file.files[0];
                file.value = '';
                if (selected) perform(() => useEmojiFont(selected),'emojiFontError');
            });
            offer.replaceChildren(el('details',{},el('summary',{},title,progress),
                el('div',{ class:'emoji-pack-actions' },...actions),file));
            updateOffer();
            offer.hidden = false;
        }

        function pick(value) {
            if (insert(value)===false) return;
            const key = emojiKey(value);
            recents = [key,...recents.filter(previous => previous!==key)].slice(0,32);
            try { localStorage.setItem(storeKey,JSON.stringify(recents)); } catch { /* Optional storage. */ }
        }

        function paint() {
            pageObserver?.disconnect();
            const query = normalizeQuery(search.value.trim());
            for (const [id,control] of controls) control.setAttribute('aria-pressed',String(!query && selected===id));
            const matches = query ? entries.filter(([value,en,fa]) => value.includes(query) || normalizeQuery(en).includes(query) ||
                normalizeQuery(fa).includes(query)) : selected==='recent' ? recents.map(key => byKey.get(key)) : groups[selected];
            grid.scrollTop = 0;
            const titles = lang()==='fa' ? 2 : 1;
            const empty = !query && selected==='recent' ? 'emojiRecentEmpty' : 'none';
            if (!matches.length) return grid.replaceChildren(status(t(empty)));
            const tiles = el('div',{ class:'emoji-picker-grid' });
            const more = button(t('emojiMore'),appendPage,{ class:'text-button emoji-more' });
            let shown = 0;
            function appendPage() {
                tiles.append(...matches.slice(shown,shown+pageSize).map(entry => {
                    const name = entry[titles] || entry[1];
                    return el('button',{ type:'button',class:'emoji-button',title:name,'aria-label':name,
                        onclick:() => pick(entry[0]) },glyph(entry[0]));
                }));
                shown += pageSize;
                more.hidden = shown>=matches.length;
                if (more.hidden) {
                    pageObserver?.disconnect();
                    if (document.activeElement===more) tiles.children[Math.max(0,shown-pageSize)]?.focus();
                }
            }
            grid.replaceChildren(tiles,more);
            if (matches.length>pageSize && typeof IntersectionObserver==='function') {
                pageObserver = new IntersectionObserver(([entry]) => {
                    if (!grid.isConnected) pageObserver?.disconnect();
                    else if (entry.isIntersecting && !more.hidden) appendPage();
                },{ root:grid,rootMargin:'0px 0px 28px 0px' });
                pageObserver.observe(more);
            }
            appendPage();
        }

        let searchFrame;
        search.addEventListener('input',() => {
            if (searchFrame) return;
            searchFrame = requestAnimationFrame(() => {
                searchFrame = undefined;
                if (grid.isConnected) paint();
            });
        });
        paint();
        offerArtwork();
    } catch (error) { if (grid.isConnected) grid.replaceChildren(status(errorText(error))); }
}
