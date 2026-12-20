import { t,lang } from './i18n.js?v=33';
import { button,el,field } from './ui.js?v=33';

const storage = 'gap-registration-referral';
const pattern = /^[a-f0-9]{56}$/;

export function parseReferral(value) {
    const clean = value.trim().toLowerCase();
    if (pattern.test(clean)) return clean;
    try {
        const code = new URL(value.trim()).searchParams.get('ref')?.toLowerCase();
        if (pattern.test(code ?? '')) return code;
    } catch { /* Also accept a plain invitation code. */ }
    return '';
}

export function storeReferral(value) {
    if (value) localStorage.setItem(storage,value);
    else localStorage.removeItem(storage);
}

const fromUrl = parseReferral(new URL(location.href).searchParams.get('ref') ?? '');
if (fromUrl) {
    storeReferral(fromUrl);
    const manifest = document.querySelector('link[rel=manifest]');
    const link = 'manifest.php?ref=' + fromUrl;
    if (manifest && manifest.getAttribute('href') !== link) manifest.href = link;
}

export const pendingReferral = () => parseReferral(localStorage.getItem(storage) ?? '');

export function consumeReferral() {
    storeReferral('');
    if (new URL(location.href).searchParams.has('ref')) {
        const current = new URL(location.href);
        current.searchParams.delete('ref');
        if (/\/invite\.php$/.test(current.pathname)) current.pathname = current.pathname.replace(/invite\.php$/,'');
        history.replaceState(history.state,'',current);
    }
}

export function referralField() {
    const code = pendingReferral();
    return el('details',{ class:'signup-referral' },
        el('summary',{},t(code ? 'referralLinked' : 'haveReferral')),
        field(t('referralInput'),'referral',{ value:code,required:false,maxlength:512,dir:'ltr',autocomplete:'off' }));
}

export async function makeReferralCard(api,notify) {
    const info = await api('referrals');
    const share = new URL('invite.php',location.href);
    share.searchParams.set('ref',info.code);
    const link = el('input',{ value:share.href,readonly:true,dir:'ltr','aria-label':t('inviteLink') });
    const copy = button(t('copyLink'),async () => {
        try {
            await navigator.clipboard.writeText(share.href);
            notify(t('copied'));
        } catch { link.focus(); link.select(); }
    },{ class:'button primary' });
    const format = new Intl.NumberFormat(lang());
    const range = info.minimum === info.maximum ? format.format(info.minimum) :
        format.format(info.minimum)+'–'+format.format(info.maximum);
    return el('section',{ class:'stack referral-card' },
        el('p',{},t('referralExplainer').replace('{xp}',range)),
        el('dl',{ class:'stats' },
            el('div',{},el('dt',{},t('referralCompleted')),el('dd',{},format.format(info.completed))),
            el('div',{},el('dt',{},t('referralEarned')),el('dd',{},format.format(info.earned),' XP'))),
        link,el('div',{ class:'actions' },copy,navigator.share ? button(t('share'),async () => {
            try { await navigator.share({ title:t('inviteFriends'),url:share.href }); }
            catch (error) { if (error.name !== 'AbortError') { link.focus(); link.select(); } }
        }) : null));
}

