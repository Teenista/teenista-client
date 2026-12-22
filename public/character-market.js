import { t,lang,errorText } from './i18n.js?v=33';
import { button,el,field,icon } from './ui.js?v=33';
import { characterPortrait } from './city-characters.js?v=33';
import { base64 } from './crypto.js';

const imageUrl = (route,query) => 'api.php?' + new URLSearchParams({ r:route,...query });
const number = value => new Intl.NumberFormat(lang()).format(value);

export function profileOutfit(profile,classes='') {
    const key = profile.outfit;
    if (key?.startsWith('legacy-')) return characterPortrait(Number(key.slice(7)),classes);
    if (!key) return characterPortrait(profile.character,classes);
    return el('img',{ class:'character-portrait outfit-image '+classes,
        src:imageUrl('profileSkinImage',{ user:profile.id,rev:key }),alt:t('profileCharacter'),decoding:'async' });
}

function skinImage(key,eager=false) {
    return el('img',{ src:imageUrl('marketSkinImage',{ id:key }),alt:'',decoding:'async',loading:eager ? 'eager' : 'lazy' });
}

export function backgroundUrl(id,thumb=false) {
    const key = Number.isInteger(id) && id>=0 && id<=123 ? id : 0;
    return 'backgrounds-v66/'+(thumb ? 'thumb-' : '')+key+'.webp';
}

export function mountMarket(main,{ api,ask,notify,onEquip,onBackground,invite,settings,nfts,mine,initial }) {
    const balance = el('strong',{ class:'market-balance','aria-live':'polite' },t('loading'));
    const grid = el('div',{ class:'market-grid' });
    const owned=button(t('marketOwned'),() => { view='owned';page=0;load(); },{icon:'market'});
    const headline=el('header',{class:'market-header'},el('h1',{},t('market')),owned);
    const collection=button(t('myNfts'),mine,{icon:'gift'});
    const wallet = el('div',{ class:'market-wallet' },el('div',{},balance,el('span',{},t('xpBalance'))),
        button(t('earnXp'),invite,{ class:'button primary',icon:'plus' }));
    const shelf = el('div',{ class:'market-filters','aria-label':t('marketFilters') });
    const nav = el('div',{ class:'market-pagination' });
    const defaultCard = el('section',{ class:'market-current' });
    const resultLine = el('p',{ class:'form-error','aria-live':'polite' });
    const characters=el('div',{class:'market-section'},defaultCard,shelf,resultLine,grid,nav);
    const catalog=el('div',{class:'market-section',hidden:true});
    const tabs=el('div',{class:'store-tabs',role:'group','aria-label':t('market')},
        button(t('charactersStore'),()=>select('characters'),{icon:'market'}),
        button('NFT',()=>select('nft'),{icon:'gift',class:'button nft-entry'}),
        button(t('backgroundsStore'),()=>select('backgrounds'),{icon:'photo',class:'button background-entry'}));
    const layout=el('div',{class:'market-page'},headline,wallet,tabs,characters,catalog);
    const ownedBackgrounds = button(t('marketOwned'),()=>select('backgrounds',true),{icon:'photo'});
    function select(section,onlyOwned=false) {
        const isNft=section==='nft', isBackground=section==='backgrounds';
        characters.hidden=isNft || isBackground;
        catalog.hidden=!characters.hidden;
        const active=isNft ? 1 : isBackground ? 2 : 0;
        [...tabs.children].forEach((tab,i)=>tab.setAttribute('aria-pressed',String(i===active)));
        headline.lastElementChild.replaceWith(isNft ? collection : isBackground ? ownedBackgrounds : owned);
        catalog.replaceChildren();
        if (!characters.hidden) return load();
        ++loading;
        const host=el('div',{class:'market-catalog'},t('loading'));
        catalog.replaceChildren(host);
        const retry=()=>select(section,onlyOwned);
        const request=isBackground ? backgrounds(host,onlyOwned) : nfts(host,retry);
        request.catch(error=>host.replaceChildren(errorText(error),button(t('retry'),retry)));
    }

    async function backgrounds(host,onlyOwned) {
        const data=await api('backgrounds');
        if (!host.isConnected) return;
        const filters=el('div',{class:'market-filters'});
        const list=el('div',{class:'background-grid'});
        const pages=el('div',{class:'market-pagination'});
        let current=0,busy=false;
        const label=id=>id ? t('backgroundName')+' '+number(id) : t('defaultBackground');
        const image=(id,thumb)=>el('img',{src:backgroundUrl(id,thumb),alt:label(id),
            class:'background-preview',loading:thumb && id>5?'lazy':'eager',decoding:'async'});
        async function choose(item) {
            if (busy || item.id===data.equipped) return;
            busy=true;
            const buy=!item.owned;
            try {
                if (buy && !await ask(label(item.id),t('confirmBackground').replace('{xp}',number(item.price)),
                    t('buyBackground'),image(item.id,false))) return;
                if (!host.isConnected) return;
                list.setAttribute('aria-busy','true');
                const result=await api('background',{id:item.id,action:buy?'buy':'wear',price:item.price});
                onBackground(result);
                if (!host.isConnected) return;
                item.owned=true;
                Object.assign(data,result);
                paint();
                notify(t('backgroundApplied'));
            } catch(error) { notify(errorText(error)); }
            finally { busy=false;list.removeAttribute('aria-busy'); }
        }
        function paint() {
            balance.textContent=number(data.xp)+' XP';
            const visible=data.items.filter(item=>!onlyOwned || item.owned);
            const size=12;
            filters.replaceChildren(...[false,true].map(value=>el('button',{type:'button',
                'aria-pressed':String(value===onlyOwned),onclick:()=>{ onlyOwned=value;current=0;paint(); }},
                t(value?'marketMine':'marketAll'))));
            list.replaceChildren(...visible.slice(current*size,(current+1)*size).map(item=>{
                const active=item.id===data.equipped;
                return el('button',{type:'button',class:'background-tile','data-background':item.id,
                    'aria-pressed':String(active),disabled:active,onclick:()=>choose(item)},
                    image(item.id,true),el('span',{class:'background-meta'},
                        el('strong',{},label(item.id)),el('small',{dir:'auto'},item.price ? number(item.price)+' XP' : t('free'))),
                    el('span',{class:'background-action'},active?icon('tick',15):null,
                        t(active?'equippedSkin':item.owned?'wearSkin':'buyBackground')));
            }));
            const change=delta=>{ current+=delta;paint();filters.scrollIntoView({block:'start'}); };
            pages.hidden=visible.length<=size;
            pages.replaceChildren(button(t('back'),()=>change(-1),{disabled:!current}),
                el('bdi',{dir:'ltr'},number(current+1)+' / '+number(Math.ceil(visible.length/size))),
                button(t('next'),()=>change(1),{disabled:(current+1)*size>=visible.length}));
        }
        host.replaceChildren(filters,list,pages);
        paint();
    }
    main.replaceChildren(layout);
    let view = 'all', page = 0, loading = 0, updating = false;

    async function wear(id,price,label) {
        if (updating) return;
        updating = true;
        layout.setAttribute('data-purchase-pending','');
        resultLine.textContent = '';
        try {
            if (price && !await ask(t('buySkin'),t('confirmSkin').replace('{name}',label).replace('{xp}',number(price)),t('buySkin'))) return;
            if (!layout.isConnected) return;
            const result = await api('outfit',{ id,action:price ? 'buy' : 'wear' });
            onEquip(result);
            notify(t('skinEquipped'));
            await load();
        } catch (error) { resultLine.textContent = errorText(error); }
        finally { updating = false;layout.removeAttribute('data-purchase-pending'); }
    }

    function tile(item,equipped,staff=false,eager=false) {
        const name = staff ? item.label : t(item.price ? 'vipSkin' : 'freeSkin')+' '+number(item.number);
        const price = staff || item.owned ? 0 : item.price;
        const active = equipped === item.id;
        return el('article',{ class:'market-skin'+(item.price ? ' vip-skin' : ''),
            'data-skin':item.id,'data-equipped':String(active) },el('div',{ class:'skin-preview' },skinImage(item.id,eager)),
            el('div',{ class:'skin-name',dir:'auto' },name),
            el('small',{ class:'muted' },staff ? t('staffSkinLabel') : item.price ? number(item.price)+' XP' : t('free')),
            button(t(active ? 'equippedSkin' : price ? 'buySkin' : 'wearSkin'),() => wear(item.id,price,name),
                { class:'button '+(price ? 'buy-skin' : ''),disabled:active }));
    }

    async function load() {
        const revision = ++loading;
        const requestedPage = page;
        nav.querySelectorAll('button').forEach(button=>button.disabled=true);
        grid.setAttribute('aria-busy','true');
        try {
            const result = await api('market',undefined,{ view,page });
            if (revision !== loading || !layout.isConnected) return;
            const { xp,equipped,items,assigned,more } = result;
            balance.textContent = number(xp)+' XP';
            shelf.replaceChildren(...[['all','marketAll'],['free','free'],['vip','vip'],['owned','marketMine']].map(([key,label]) =>
                el('button',{ type:'button','aria-pressed':String(key===view),onclick:() => { view = key; page = 0; load(); } },t(label))));
            defaultCard.replaceChildren(skinImage(result.default,true),el('div',{},el('strong',{},t('defaultSkin')),
                el('small',{ class:'muted' },t('defaultSkinHelp'))),
                button(t(equipped === result.default ? 'equippedSkin' : 'wearSkin'),
                    () => wear('default',0,t('defaultSkin')),{ disabled:equipped === result.default }));
            const cards = [...items.map((item,index) => tile(item,equipped,false,index<6)),
                ...assigned.map(item => tile(item,equipped,true))];
            if (cards.length) grid.replaceChildren(...cards);
            else grid.replaceChildren(el('div',{ class:'market-empty' },icon('market',28),
                el('p',{},t(result.gender ? 'noMarketSkins' : 'marketGenderHelp')),
                !result.gender ? button(t('settings'),settings) : null));
            nav.replaceChildren(button(t('back'),() => { page--; load(); },{ disabled:!page }),
                el('span',{},number(page+1)),button(t('next'),() => { page++; load(); },{ disabled:!more }));
            nav.hidden = !more && !page;
            if (grid.dataset.page && grid.dataset.page!==String(requestedPage)) shelf.scrollIntoView({block:'start'});
            grid.dataset.page = String(requestedPage);
            resultLine.textContent = '';
        } catch (error) {
            if (revision === loading) {
                resultLine.textContent = errorText(error);
                nav.replaceChildren(button(t('retry'),load));
                nav.hidden = false;
            }
        } finally { if (revision === loading) grid.removeAttribute('aria-busy'); }
    }

    select(initial);
}

export async function makeMarketAdmin(api,form,notify,reload,settings) {
    const { skins } = await api('staffSkins');
    const upload = el('label',{ class:'field' },el('span',{},t('staffUploadFile')),
        el('input',{ type:'file',name:'image',accept:'image/webp,.webp',required:true }));
    const genders = el('label',{ class:'field' },el('span',{},t('gender')),
        el('select',{ name:'gender' },...['any','man','woman'].map(key =>
            el('option',{ value:key },t(key === 'any' ? 'marketAll' : key)))));
    const root = el('div',{ class:'stack market-admin' },
        el('section',{ class:'card stack' },el('h2',{},t('referralRewards')),
            form([field(t('referralMinimum'),'minimum',{ type:'number',min:0,max:1000000,value:settings.referralMin }),
                field(t('referralMaximum'),'maximum',{ type:'number',min:0,max:1000000,value:settings.referralMax })],
            t('save'),async data => {
                await api('marketConfig',data);
                notify(t('saved'));
                reload();
            })),
        el('section',{ class:'card stack' },el('h2',{},t('staffSkins')),
            form([field(t('name'),'label',{ maxlength:60 }),genders,upload],t('staffUpload'),async (data,node) => {
                const file = node.elements.image.files[0];
                if (!file?.size || file.size > 600000) throw new Error('skinImage');
                await api('staffSkin',{ action:'upload',label:data.label,gender:data.gender,
                    image:base64(new Uint8Array(await file.arrayBuffer())) });
                notify(t('saved'));
                reload();
            })));
    if (skins.length) root.append(el('section',{ class:'card stack' },
        form([el('label',{ class:'field' },el('span',{},t('chooseCharacter')),
            el('select',{ name:'id' },...skins.map(skin=>el('option',{ value:skin.id },skin.label)))),
        field(t('username'),'username',{ maxlength:25,dir:'ltr' }),
        el('label',{ class:'field' },el('span',{},t('staffSkinAction')),el('select',{ name:'action' },
            el('option',{ value:'assign' },t('staffAssign')),el('option',{ value:'revoke' },t('staffRevoke'))))],
        t('save'),async data => {
            await api('staffSkin',{ ...data,username:data.username.trim().replace(/^@/,'') });
            notify(t('saved'));
        })));
    return root;
}

