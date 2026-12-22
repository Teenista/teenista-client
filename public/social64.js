import { t,lang,errorText } from './i18n.js';
import { mountEmojiPicker } from './emoji-picker.js';
import { onContextAction,el,svg,icon,button,avatar,searchInput,messageText,field } from './ui.js';
import { mapUnit } from './map-motion.js';
import { uniqueId } from './crypto.js';

const number = n => Number(n).toLocaleString(lang());
const asset = id => 'collectibles/'+id+'.webp';
const art = (id,alt='',eager=false) => el('img',{src:asset(id),alt,loading:eager?'eager':'lazy',decoding:'async',draggable:'false'});
const kinds = {disco:'music',concert:'mic',market:'shop',hall:'people',lounge:'spark'};
const short = n => n<1000 ? String(n) : n<1e6 ? Math.floor(n/100)/10+'K' : Math.floor(n/1e5)/10+'M';
const color = id => 'tone-'+([...id].reduce((a,c)=>a+c.charCodeAt(0),0)%6);
const action = (label,onclick,symbol,className='button') => button(t(label),onclick,{icon:symbol,class:className});
const mini = (label,symbol,onclick) => button(t(label),onclick,{icon:symbol,iconOnly:true,class:'icon-button'});

export function rank(profile) {
    const n=Number(profile?.userRank ?? profile?.rank);
    if (!Number.isInteger(n) || n<1 || n>48) return null;
    const title=t('rankTitle')+' '+number(n)+' · '+t(['bronze','silver','gold'][(n-1)%3])+' · '+number((n-1)*10)+'h+';
    return el('img',{class:'identity-rank',src:asset('rank-'+n),alt:title,title,width:18,height:18,loading:'lazy'});
}

export function createSocial({api,show,close,ask,notify,handle,current,openProfile,openHandle,badge,titleOf,forwardMessage}) {
    const profile = id => openProfile(id).catch(handle);
    const run = work => async event => {
        const target=event.currentTarget;
        if (target.disabled) return;
        target.disabled=true;
        try { await work(); } catch(error) { handle(error); } finally { target.disabled=false; }
    };
    async function collection(owner) {
        const {items} = await api('collectibles',undefined,{owner});
        return items.map(item=>({...item,label:item.label || item.item}));
    }
    function detail(item,owner,back) {
        const own=owner===current().id;
        const by=item.giver ? el('div',{class:'gift-by'},t('giftedBy'),
            el('button',{type:'button',dir:'auto',onclick:()=>profile(item.giver)},item.name||item.username,badge(item))) : null;
        show(item.label,el('section',{class:'gift-detail stack'},
            el('div',{class:'gift-portrait '+color(item.item)},art(item.item,item.label)),by,
            el('div',{class:'gift-facts'},el('bdi',{dir:'ltr'},number(item.paid)+' XP'),
                el('time',{},new Date(Number(item.created)*1000).toLocaleDateString(lang()))),
            own ? action('removeNft',run(async()=>{
                if (await ask(t('removeNft'),t('removeNftHelp'),t('delete'))) {
                    await api('removeCollectible',{id:item.id});
                    notify(t('removedNft'));
                }
                await back();
            }),'trash','button danger') : null,action('back',back,'chevronBack')),'sheet gift-sheet');
    }
    function tile(item,open,price=false,eager=false) {
        const key=price?item.id:item.item;
        const name=price?item.name:item.label;
        return el('button',{type:'button',class:'gift-tile '+color(key),onclick:open,title:name},
            art(key,'',eager),el('strong',{class:'truncate',dir:'auto'},name),
            price ? el('bdi',{dir:'ltr'},number(item.price)+' XP') :
                item.giver ? el('small',{class:'truncate',dir:'auto'},icon('gift',13),item.name||item.username) : null);
    }
    async function shop(recipient=null,host=null,refresh=null) {
        const me=current();
        const {items,xp}=await api('collectibleCatalog');
        if (current()?.id!==me.id) return;
        if (host && !host.isConnected) return;
        me.xp=xp;
        const owner=recipient?.id ?? me.id;
        const headline=recipient ? t('sendGift')+' · '+titleOf(recipient) : t('nftStore');
        const balance=el('bdi',{class:'xp-chip',dir:'ltr'},number(xp)+' XP');
        const grid=el('div',{class:'gifts-grid'});
        const find=searchInput(t('findNft'),{dir:'auto',oninput:()=>paint()});
        const more=action('loadOlderNft',()=>paint(true),'down');
        const empty=el('p',{class:'muted',hidden:true},t('none'));
        let offset=0;
        function paint(append=false) {
            const term=find.value.trim().toLowerCase();
            const visible=items.filter(item=>item.name.toLowerCase().includes(term));
            if (!append) { grid.replaceChildren(); offset=0; }
            const batch=visible.slice(offset,offset+24);
            grid.append(...batch.map((item,i)=>tile(item,()=>confirm(item),true,i<9)));
            offset+=batch.length;
            more.hidden=offset>=visible.length;
            empty.hidden=visible.length>0;
        }
        const root=el('div',{class:'gift-store stack'},
            host ? null : el('div',{class:'gift-wallet'},el('span',{},t('xpBalance')),balance),
            el('label',{class:'search-box'},icon('search'),find),empty,grid,more);
        function display() {
            if (host) { host.replaceChildren(root);document.querySelector('.market-balance').textContent=balance.textContent; }
            else show(headline,root,'sheet gift-sheet');
        }
        function confirm(item) {
            const request=uniqueId();
            const top=root.parentElement.scrollTop;
            const back=()=>{if(host) close();else {display();root.parentElement.scrollTop=top;}};
            const submit=action(recipient?'confirmGift':'buyNft',run(async()=>{
                const result=await api('buyCollectible',{owner,item:item.id,price:item.price,request});
                me.xp=result.xp;
                balance.textContent=number(result.xp)+' XP';
                document.querySelectorAll('.market-balance').forEach(node=>node.textContent=balance.textContent);
                close();
                if (host?.isConnected) refresh();
                if (recipient) await openProfile(owner,null,true);
                else await mine();
                notify(t(recipient?'sentGift':'boughtNft'));
            }),'gift','button primary');
            submit.disabled=me.xp<item.price;
            show(item.name,el('section',{class:'gift-detail stack'},
                el('div',{class:'gift-portrait '+color(item.id)},art(item.id,item.name)),
                el('strong',{},headline),el('bdi',{dir:'ltr',class:'xp-chip'},number(item.price)+' XP'),
                submit.disabled ? el('small',{class:'form-error'},t('lowBalance')) : null,
                submit,action('back',back,'chevronBack')),'sheet gift-sheet');
        }
        paint();display();
    }
    function gallery(items,owner,back) {
        return items.length ? el('div',{class:'gifts-grid'},items.map((item,i)=>tile(item,()=>detail(item,owner,back),false,i<9))) :
            el('p',{class:'gift-empty muted'},t('emptyGifts'));
    }
    async function mine() {
        const owner=current().id;
        const items=await collection(owner);
        show(t('myNfts'),el('section',{class:'stack'},action('nftStore',run(()=>shop()),'shop','button primary'),
            gallery(items,owner,()=>mine().catch(handle))),'sheet gift-sheet');
    }
    function orbit(parent,items,owner,back) {
        if (!items.length) return;
        const choices=[...items];
        const halo=el('div',{class:'gift-halo'});
        for (let i=0;i<6 && choices.length;i++) {
            const item=choices.splice(Math.floor(Math.random()*choices.length),1)[0];
            const control=el('button',{type:'button',title:item.label,onclick:()=>detail(item,owner,back)},art(item.item,item.label));
            const image=control.firstElementChild;
            // A blurred copy preserves the actual colors of each transparent collectible.
            const glow=art(item.item,'',true);
            glow.className='gift-glow';
            glow.setAttribute('aria-hidden','true');
            control.insertBefore(glow,image);
            control.style.setProperty('--tilt',(Math.random()*36-18)+'deg');
            control.style.animationDelay=(-Math.random()*4)+'s';
            halo.append(control);
        }
        parent.append(halo);
    }
    function giftButton(person) {
        return action('sendGift',run(()=>shop(person)),'gift','button send-gift');
    }
    function venueMark(map,venue) {
        const label=venue.title+' · '+short(venue.total);
        const g=svg('g',{class:'venue-marker',role:'button',tabindex:0,'aria-label':label,'data-kind':venue.kind,'data-x':venue.x,'data-y':venue.y});
        g.append(svg('circle',{r:19}),svg('rect',{x:7,y:-24,width:35,height:17,rx:8.5}));
        const symbol=icon(kinds[venue.kind],21);
        symbol.setAttribute('x','-10.5');symbol.setAttribute('y','-10.5');
        const count=svg('text',{x:24,y:-12,'text-anchor':'middle',direction:'ltr'});
        count.textContent=short(venue.total);
        const title=svg('title',{});title.textContent=label;
        g.append(symbol,count,title);
        g.addEventListener('click',event=>{event.stopPropagation();openVenue(venue);});
        g.addEventListener('keydown',event=>{
            if (['Enter',' '].includes(event.key)) {event.preventDefault();event.stopPropagation();openVenue(venue);}
        });
        return g;
    }
    function mountVenues(map,panel,onChange) {
        const layer=svg('g',{class:'venue-layer'});
        map.append(layer);
        let venues=[],busy=false,signature,timer;
        const layout=()=>{
            const scale=mapUnit(map);
            venues.forEach((v,i)=>layer.children[i]?.setAttribute('transform','translate('+v.x+' '+v.y+') scale('+scale+')'));
        };
        async function update() {
            if (!map.isConnected || !panel.isConnected) {clearInterval(timer);return;}
            if (document.hidden || busy) return;
            busy=true;
            try {
                const result=await api('venues');
                const next=JSON.stringify(result.venues);
                if (map.isConnected && signature!==next) {
                    signature=next;
                    venues=result.venues;
                    layer.replaceChildren(...venues.map(v=>venueMark(map,v)));
                    layout();
                    onChange?.();
                }
            } catch { /* Try again on the next map refresh. */ }
            finally { busy=false; }
        }
        timer=setInterval(update,12000);
        queueMicrotask(update);
        return layout;
    }

    function openVenue(venue) {
        const id=venue.id;
        const me=current().id;
        const count=el('small',{},short(venue.total)+' '+t('online'));
        const header=el('button',{type:'button',class:'venue-identity',onclick:people},
            icon(kinds[venue.kind],26),el('span',{},el('strong',{dir:'auto'},venue.title),count),icon('people'));
        const list=el('div',{class:'venue-posts',role:'log'});
        const status=el('small',{class:'venue-status',role:'status'},t('loading'));
        const older=action('loadOlder',run(()=>load(true)),'up','text-button');
        older.hidden=true;
        const scroller=el('div',{class:'venue-scroll'},older,list,status);
        const members=el('section',{class:'venue-people',hidden:true});
        const input=el('textarea',{rows:1,dir:'auto',maxlength:1000,placeholder:t('messageText'),'aria-label':t('messageText')});
        const send=mini('send','plane',submit);
        const context=el('div',{class:'venue-context',hidden:true});
        const draft=el('div',{class:'venue-draft',hidden:true});
        const tray=el('div',{class:'venue-emoji',hidden:true});
        const smile=mini('emoji','smile',()=>{
            tray.hidden=!tray.hidden;
            if (tray.hidden || tray.childElementCount) return;
            const rail=el('div',{class:'emoji-category-rail'});
            const grid=el('div',{class:'venue-emoji-results'});
            const search=searchInput(t('emojiSearch'));
            tray.append(search,rail,grid);
            mountEmojiPicker(rail,grid,search,{account:me,insert:value=>{
                if (input.value.length+value.length>input.maxLength) return false;
                input.setRangeText(value,input.selectionStart,input.selectionEnd,'end');
            }}).catch(handle);
        });
        smile.classList.add('emoji-toggle');
        send.classList.add('venue-send');
        const composer=el('div',{class:'venue-composer'},smile,input,send);
        input.addEventListener('focus',()=>{tray.hidden=context.hidden=true;});
        const top=el('header',{},mini('back','chevronBack',()=>members.hidden?close():toggle(false)),header);
        const root=el('section',{class:'venue-chat','data-kind':venue.kind},top,
            el('div',{class:'venue-description'},t('venuePublic')),scroller,members,context,draft,composer,tray);
        let first=0,last=0,busy=false,renewAt=0,request,stopped=false,memberRevision=0;
        const post=data=>api('venueSession',{id,...data});
        function toggle(open) {
            members.hidden=!open;composer.hidden=scroller.hidden=open;
            context.hidden=tray.hidden=true;
            draft.hidden=open || !choice;
        }
        async function people() {
            if (!members.hidden) {toggle(false);return;}
            toggle(true);
            const version=++memberRevision;
            const rows=el('div',{class:'venue-members'});
            const more=action('loadMembers',run(loadPeople),'down');
            more.hidden=true;
            members.replaceChildren(el('h3',{},t('venuePeople')),rows,more);
            async function loadPeople(){
                const {people,more:hasMore}=await post({op:'people',offset:rows.childElementCount});
                if (!root.isConnected || version!==memberRevision) return;
                rows.append(...people.map(p=>el('button',{type:'button',class:'venue-member',onclick:()=>profile(p.id)},
                    avatar(p),el('strong',{dir:'auto'},titleOf(p),badge(p)),el('bdi',{dir:'ltr'},number(p.xp)+' XP'))));
                more.hidden=!hasMore;
            }
            await loadPeople().catch(handle);
        }
        let choice=null,previousText='',reload=false;
        const reactions=['❤️','👍','😂','😮','😢','🔥'];
        function cancelDraft(){
            if (choice?.op==='edit') input.value=previousText;
            choice=null;
            draft.hidden=true;
        }
        function choose(op,p) {
            cancelDraft();
            choice={op,seq:p.seq};
            previousText=input.value;
            if (op==='edit') input.value=p.body;
            draft.hidden=false;
            draft.replaceChildren(el('div',{},el('strong',{},t(op==='edit'?'editMessage':'reply')+' · '+titleOf(p)),
                el('div',{class:'truncate',dir:'auto'},p.body)),mini('cancel','close',cancelDraft));
            context.hidden=true;
            input.focus();
        }
        const react=(p,emoji)=>run(async()=>{
            await post({op:'react',seq:p.seq,emoji});
            context.hidden=true;
            await load();
        });
        function options(p) {
            tray.hidden=true;
            context.hidden=false;
            const hide=()=>{context.hidden=true;};
            const menuButton=(label,fn,symbol)=>action(label,fn,symbol,'text-button');
            context.replaceChildren(
                el('div',{class:'venue-options'},...reactions.map(emoji=>button(emoji,react(p,emoji),{class:'reaction-chip'})),
                    mini('close','close',hide)),
                el('div',{class:'venue-options'},
                    menuButton('reply',()=>choose('reply',p),'replyArrow'),
                    menuButton('copyMessage',run(async()=>{await navigator.clipboard.writeText(p.body);hide();notify(t('copied'));}),'copy'),
                    menuButton('forward',run(()=>forwardMessage({header:{type:'text',text:p.body},data:new Uint8Array()})),'forward'),
                    p.id===me ? menuButton('editMessage',()=>choose('edit',p),'pencil') : null,
                    p.id===me ? menuButton('delete',run(async()=>{
                        if (!window.confirm(t('deleteAll')+'?')) return;
                        await post({op:'delete',seq:p.seq});
                        if (choice?.seq===p.seq) cancelDraft();
                        hide();
                        await load();
                    }),'trash') : null));
        }
        function bubble(p,counts) {
            const own=p.id===me;
            const card=el('article',{class:'venue-bubble'+(own?' own':''),tabindex:0},
                !own ? el('button',{type:'button',dir:'auto',onclick:()=>profile(p.id)},titleOf(p),badge(p)) : null,
                p.quote ? el('blockquote',{dir:'auto'},el('bdi',{dir:'ltr'},'@'+p.quotedUser),' ',p.quote) : null,
                el('p',{dir:'auto'},messageText(p.body,openHandle)),
                ...counts.map(c=>button(c.emoji+' '+number(c.total),react(p,c.emoji),{class:'reaction-chip'+(Number(c.mine)?' mine':'')})),
                el('time',{},p.edited?t('editedMessage')+' · ':'',new Date(p.created*1000).toLocaleTimeString(lang(),{hour:'2-digit',minute:'2-digit'})));
            onContextAction(card,()=>options(p));
            const row=el('div',{class:'venue-line'+(own?' own':''),'data-seq':p.seq},
                own ? null : el('button',{type:'button',class:'venue-avatar','aria-label':titleOf(p),onclick:()=>profile(p.id)},avatar(p)),card);
            row.signature=JSON.stringify([p,counts]);
            return row;
        }
        async function load(past=false) {
            if (busy) {reload=true;return;}
            if (stopped || !root.isConnected || document.hidden) return;
            busy=true;
            const renew=Date.now()>=renewAt;
            try {
                const frame=scroller.getBoundingClientRect();
                const visible=past ? [] : [...list.children].filter(row=>{
                    const rect=row.getBoundingClientRect();
                    return rect.bottom>=frame.top && rect.top<=frame.bottom;
                }).slice(-40);
                const watch=visible.map(row=>row.dataset.seq);
                const data=await post({op:'read',renew,watch,...(past?{before:first}:{after:last})});
                if (stopped || !root.isConnected) return;
                if (renew) renewAt=Date.now()+15000;
                count.textContent=short(data.total)+' '+t('online');
                const posts=data.posts;
                const follow=!last || scroller.scrollHeight-scroller.scrollTop-scroller.clientHeight<64;
                const height=scroller.scrollHeight;
                const render=p=>bubble(p,data.reactions[p.seq] || []);
                const fresh=new Map(data.updates.map(p=>[String(p.seq),p]));
                for (const row of visible) {
                    const p=fresh.get(row.dataset.seq);
                    if (!p) row.remove();
                    else if (row.signature!==JSON.stringify([p,data.reactions[p.seq] || []])) row.replaceWith(render(p));
                }
                if (!last || past) older.hidden=!data.more;
                if (posts.length) {
                    if (!first || past) first=posts[0].seq;
                    if (past) list.prepend(...posts.map(render));
                    else { last=posts.at(-1).seq;list.append(...posts.map(render)); }
                }
                status.textContent=list.childElementCount?'':t('none');
                if (past) scroller.scrollTop+=scroller.scrollHeight-height;
                else if (follow) scroller.scrollTop=scroller.scrollHeight;
            } catch(error) {
                if (error.message==='groupsDisabled' && root.isConnected) {close();handle(error);}
                else status.textContent=errorText(error);
            } finally {busy=false;if(reload){reload=false;load();}}
        }
        async function submit(){
            const body=input.value.trim();
            if (!body || send.disabled) return;
            const target=choice;
            const edit=target?.op==='edit';
            const reply=target?.op==='reply'?target.seq:null;
            if (request?.body!==body || request.reply!==reply) request={body,reply,request:uniqueId()};
            send.disabled=true;
            try {
                await post(edit?{op:'edit',seq:target.seq,body}:{op:'send',...request});
                request=null;
                if (choice===target && input.value.trim()===body) {input.value='';cancelDraft();}
                tray.hidden=true;
                await load();
                if (!edit) scroller.scrollTop=scroller.scrollHeight;
            } catch(error){handle(error);}
            finally{send.disabled=false;}
        }
        input.addEventListener('keydown',event=>{
            if (event.key==='Enter' && !event.shiftKey && !event.isComposing) {event.preventDefault();submit();}
        });
        show(venue.title,root,'room-panel venue-screen');
        const dialog=root.closest('dialog');
        const stop=()=>{
            if (dialog.open && root.isConnected) return;
            stopped=true;
            clearInterval(timer);
            dialog.removeEventListener('close',stop);
            if (current()?.id===me) post({op:'leave'}).catch(()=>{});
        };
        const timer=setInterval(()=>{if (!root.isConnected || !dialog.open) stop();else if (members.hidden || Date.now()>=renewAt) load();},2500);
        dialog.addEventListener('close',stop);
        load();
    }

    function venueControls(venues,reload,form) {
        const save=async data=>{await api('venueConfig',data);reload();};
        return el('section',{class:'stack'},el('h3',{},t('newVenue')),
            form([field(t('name'),'title',{maxlength:72}),el('select',{name:'kind','aria-label':t('venueKind')},
                Object.keys(kinds).map(k=>el('option',{value:k},t('venue_'+k)))),
                el('div',{class:'form-grid'},...['x','y'].map(key=>field(key.toUpperCase(),key,{type:'number',min:0,max:1023})))],
                t('save'),save),
            venues.map(v=>el('div',{class:'venue-admin-row'},icon(kinds[v.kind]),el('strong',{dir:'auto'},v.title),
                el('small',{dir:'ltr'},v.x+', '+v.y),action(Number(v.enabled)?'disableVenue':'enableVenue',
                    run(()=>save({id:v.id,enabled:!Number(v.enabled)})),'eye','text-button'))));
    }
    async function manageCatalog(form) {
        let {items}=await api('catalogAdmin',{});
        const picker=el('select',{'aria-label':t('catalogAdmin'),dir:'auto',onchange:draw});
        const editor=el('div',{class:'stack'});
        function options(id) {
            picker.replaceChildren(...items.map(i=>el('option',{value:i.id,selected:i.id===id},
                i.name+' · '+number(i.price)+' XP'+(Number(i.removed)?' · '+t('deleted'):''))));
            draw();
        }
        function draw() {
            const item=items.find(i=>i.id===picker.value);
            if (!item) return;
            const removed=Number(item.removed);
            async function update(data) {
                const result=await api('catalogAdmin',{id:item.id,...data});
                items=result.items;
                options(item.id);
                notify(t('saved'));
            }
            editor.replaceChildren(art(item.id,item.name,true),
                form([field(t('name'),'name',{value:item.name,maxlength:80,dir:'auto'}),
                    field(t('catalogPrice'),'price',{type:'number',min:1,max:1000000000,value:item.price})],
                    t('save'),values=>update({...values,op:'save'})),
                action(removed?'catalogRestore':'catalogRemove',run(async()=>{
                    if (removed || await ask(t('catalogRemove'),t('catalogRemoveHelp'),t('delete')))
                        await update({op:removed?'restore':'remove'});
                }),removed?'plus':'trash',removed?'button':'button danger'));
        }
        options();
        return el('section',{class:'card stack catalog-editor'},el('h2',{},t('catalogAdmin')),picker,editor);
    }
    return {manageCatalog,shop,mine,collection,orbit,gallery,giftButton,mountVenues,venueControls};
}
