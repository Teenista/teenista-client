import { t,lang,errorText } from './i18n.js?v=50';
import { onContextAction,optionRow,optionGroup,channelTitle,messageText,avatar,button,el,field,icon,searchInput,filePicker } from './ui.js?v=50';
import { base64,uniqueId } from './crypto.js';
import { musicFile } from './music.js?v=33';
import { captureVoice } from './voice.js?v=33';

const formats = new Map();
function format() {
    const locale = lang();
    if (!formats.has(locale)) formats.set(locale,{
        numeric:new Intl.NumberFormat(locale),
        date:new Intl.DateTimeFormat(locale,{ dateStyle:'medium' }),
        clock:new Intl.DateTimeFormat(locale,{timeStyle:'short'}),
        stamp:new Intl.DateTimeFormat(locale,{ dateStyle:'short',timeStyle:'short' }),
    });
    return formats.get(locale);
}
const number = value => format().numeric.format(Number(value)||0);
const stamp = value => format().stamp.format(new Date(Number(value)*1000));
const route = (name,query) => 'api.php?'+new URLSearchParams({r:name,...query});
const labelOf = person => [person.first,person.last].filter(Boolean).join(' ') || person.username;
const stats = values => el('div',{ class:'room-manage-stats' },values.map(([key,value]) =>
    el('div',{},el('strong',{dir:'auto'},key==='netGrowth' && value>0 ? '+'+number(value) : number(value)),el('small',{},t(key)))));
const identity = (symbol,title,subtitle) => el('div',{ class:'room-manage-name' },symbol,
    el('span',{ class:'truncate' },el('strong',{ dir:'auto' },title),el('small',{},subtitle)));
const actions = (...buttons) => el('div',{ class:'room-panel-actions' },buttons);
const primary = (label,run,symbol) => button(t(label),run,{ icon:symbol,class:'button primary' });
const empty = () => el('p',{ class:'muted' },t('none'));
const check = (key,name,checked) => el('label',{ class:'toggle' },el('input',{ type:'checkbox',name,checked }),t(key));

async function copyURL(params) {
    const url = new URL(location.pathname,location.origin);
    url.search = new URLSearchParams(params);
    if (navigator.share) {
        try { await navigator.share({ url:url.href }); return; }
        catch (error) { if (error.name==='AbortError') return; }
    }
    await navigator.clipboard.writeText(url.href);
}

function jpegFile(file,maxSide,maxBytes) {
    return new Promise((resolve,reject) => {
        const img = new Image();
        const url = URL.createObjectURL(file);
        const finish = () => URL.revokeObjectURL(url);
        img.onerror = () => { finish(); reject(new Error('photoDecode')); };
        img.onload = () => {
            try {
                const scale = Math.min(1,maxSide/Math.max(img.naturalWidth,img.naturalHeight));
                const canvas = document.createElement('canvas');
                canvas.width = Math.max(1,Math.round(img.naturalWidth*scale));
                canvas.height = Math.max(1,Math.round(img.naturalHeight*scale));
                canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
                canvas.toBlob(async result => {
                    if (!result || result.size>maxBytes) { reject(new Error('channelPhotoLimit')); return; }
                    try { resolve(base64(new Uint8Array(await result.arrayBuffer()))); }
                    catch (error) { reject(error); }
                },'image/jpeg',.78);
            } catch (error) { reject(error); }
            finally { finish(); }
        };
        img.src = url;
    });
}

export function createRoomPanels({ api,openHandle,badge,forwardPost,present,form,row,notify,handle,close,ask,account,rooms,openRoom,refreshRooms,channelRemoved,playTrack,cropPhoto,mountChannel,offline,offlineFeed,rememberFeed,reconnect }) {
    let panelRevision = 0;
    let feedChanged = false;
    const handleLabel = channel => el('bdi',{dir:'ltr'},'@'+channel.handle);
    const channelDrafts = new Map();
    const run = work => async event => {
        const control = event?.currentTarget;
        if (control?.disabled) return;
        if (control) control.disabled = true;
        try { await work(); }
        catch (error) { handle(error); }
        finally { if (control) control.disabled = false; }
    };
    const listSection = (key,...content) => el('section',{ class:'room-manage-section' },
        el('h3',{ class:'section-caption' },t(key)),optionGroup(content));
    const eventNames = {promote:'eventPromoted',demote:'eventDemoted',restrict:'eventRestricted',
        unrestrict:'eventRestored',memberRemoved:'eventRemoved',channelLeft:'eventLeft',channelPostRemoved:'eventPostRemoved'};
    const activityList = items => el('div',{ class:'room-activity' },items.length ? items.map(item =>
        el('article',{ class:'room-event' },icon(({ promote:'shield',demote:'shield',memberAdded:'userPlus',
            channelJoined:'userPlus',memberRemoved:'userMinus',channelLeft:'logout',linkCreated:'link',
            channelPublished:'broadcast',channelPostRemoved:'trash',pinChanged:'pin' })[item.kind] ?? 'history',19),
            el('div',{},el('strong',{},t(eventNames[item.kind] ?? item.kind)),el('small',{ dir:'ltr' },'@'+(item.username ?? '–'),
                item.target ? ' → @'+item.target : '')),el('time',{},stamp(item.created)))) : empty());
    const linked = (label,params) => {
        const url = new URL('?'+new URLSearchParams(params),location.origin+location.pathname).href;
        return el('div',{ class:'room-invite-entry' },
            el('input',{ readonly:true,dir:'ltr','aria-label':t(label),value:url,onfocus:event=>event.target.select() }),
            button(t('copyLink'),run(async () => { await navigator.clipboard.writeText(url); notify(t('inviteCopied')); }),
                { icon:'copy',class:'icon-button',iconOnly:true }),
            button(t('share'),run(() => copyURL(params)),{ icon:'share',class:'icon-button',iconOnly:true }));
    };
    function revokeLink(revoke) {
        const cancel = button(t('cancel'),() => {
            confirm.hidden = true;
            trigger.hidden = false;
            trigger.focus({preventScroll:true});
        });
        const confirm = el('div',{class:'member-confirm',hidden:true},el('strong',{},t('confirmRevoke')),
            actions(cancel,button(t('revokeRoomInvite'),run(revoke),{class:'button danger'})));
        const trigger = optionRow('revokeRoomInvite','logout',() => {
            trigger.hidden = true;
            confirm.hidden = false;
            cancel.focus({preventScroll:true});
        },{danger:true});
        return optionGroup(trigger,confirm);
    }
    const insight = open => el('div',{ class:'room-insight-line' },
        el('span',{ class:'muted' },t('growthWeek')),
        button(t('viewInsights'),open('insights'),{ class:'text-button',icon:'chart' }));

    function memberCard(person,owner,controls) {
        const role = person.id===owner ? 'ownerRole' : Number(person.admin) ? 'roomAdmin' :
            person.restricted ? 'restrictedRole' : '';
        const name = labelOf(person);
        const info = el('div',{ class:'member-info' },avatar(person),
            el('span',{ class:'truncate' },el('strong',{ class:'truncate',dir:'auto' },name,badge(person)),
                el('small',{ dir:'ltr' },'@'+person.username)),
            role ? el('span',{ class:'member-role','data-role':role },t(role)) : null);
        const card = el('article',{ class:'member-card' });
        if (!controls.length) card.append(info);
        else {
            const options = optionGroup(controls);
            options.hidden = true;
            const toggle = el('button',{ type:'button',class:'member-toggle','aria-expanded':'false',
                onclick:() => {
                    const open = toggle.getAttribute('aria-expanded')!=='true';
                    card.querySelector('.member-confirm')?.remove();
                    const previous = card.parentElement.querySelector('.member-toggle[aria-expanded=true]');
                    if (previous && previous!==toggle) previous.click();
                    options.hidden = !open;
                    toggle.setAttribute('aria-expanded',String(open));
                } },info,icon('down',18));
            card.append(toggle,options);
        }
        return card;
    }

    // Groups fit in a single response. Channel searches and paging run on the server.
    function memberDirectory(initial,makeCard,remote) {
        const search = searchInput(t('searchPeople'),{ maxlength:80,dir:'auto' });
        const list = el('div',{ class:'member-list' });
        const note = el('p',{ class:'muted member-status',role:'status' });
        let offset = 0,serial = 0,timer,request;
        const more = button(t('loadMembers'),()=>load(true),{class:'text-button member-more',icon:'down'});
        const root = el('section',{ class:'member-directory' },
            el('label',{ class:'search-box' },icon('search',19),search),note,list,more);
        const normalize = value => value.normalize('NFKC').toLowerCase().replaceAll('ي','ی').replaceAll('ك','ک').replace(/[\s@\u200c]/gu,'');
        function paint(data,append=false) {
            if (!append) { list.replaceChildren();offset = 0; }
            list.append(...data.people.map(makeCard));
            offset += data.people.length;
            more.hidden = !data.more;
            note.textContent = offset ? '' : t(search.value ? 'memberSearchEmpty' : 'none');
        }
        async function load(append) {
            if (!root.isConnected) return;
            const version = ++serial;
            request?.abort();
            request = new AbortController();
            more.disabled = true;
            note.textContent = t('loading');
            try {
                const data = await remote(search.value.trim(),append ? offset : 0,request.signal);
                if (version===serial && root.isConnected) paint(data,append);
            } catch (error) {
                if (version===serial && root.isConnected && error.name!=='AbortError') note.textContent = errorText(error);
            } finally { if (version===serial) more.disabled = false; }
        }
        search.addEventListener('input',() => {
            if (!remote) return paint({ people:initial.people.filter(person=>
                normalize(labelOf(person)+' '+person.username).includes(normalize(search.value))) });
            clearTimeout(timer);
            serial++;
            request?.abort();
            more.hidden = true;
            timer = setTimeout(()=>load(false),210);
        });
        paint(initial);
        return root;
    }

    function memberOptions(person,owner,allowed,change,group) {
        if (!allowed || person.id===owner || person.id===account() || (Number(person.admin) && owner!==account())) return [];
        const role = Number(person.admin) ? 'demote' : 'promote';
        const restriction = person.restricted ? 'unrestrict' : 'restrict';
        const perform = (action,confirm=false) => {
            const submit = run(() => change(action,{ user:person.id }));
            if (!confirm) return submit;
            return event => {
                const trigger = event.currentTarget;
                const group = trigger.parentElement;
                const cancel = button(t('cancel'),() => {
                    confirmation.remove();
                    group.hidden = false;
                    trigger.focus({preventScroll:true});
                });
                const confirmation = el('div',{class:'member-confirm'},
                    el('strong',{},t(action)+' · ',el('bdi',{dir:'ltr'},'@'+person.username)),
                    actions(cancel,button(t(action),submit,{ class:'button primary' })));
                group.after(confirmation);
                group.hidden = true;
                cancel.focus({preventScroll:true});
            };
        };
        return [
            owner===account() ? optionRow(role,'shield',perform(role,true)) : null,
            group ? optionRow(restriction,person.restricted ? 'tick' : 'block',perform(restriction)) : null,
            optionRow('memberRemoved','userMinus',perform('memberRemoved',true),{ danger:true }),
        ];
    }
    const portrait = (room,channel=false) => {
        if (!channel) return avatar({ ...room,group_photo:room.photo });
        return room.localAvatar || room.revision ? el('img',{ class:'avatar',src:room.localAvatar || route('channelAsset',{ id:room.id,type:'avatar',rev:room.revision }),alt:'' }) :
            el('span',{ class:'avatar channel-default' },icon('broadcast',22));
    };

    function top(title,back,action) {
        return el('header',{ class:'room-panel-top' },
            button(t('back'),run(back),{ icon:'chevronBack',iconOnly:true,class:'icon-button' }),el('h2',{},t(title)),action);
    }

    async function groupPanel(id,page='home',updated=null) {
        const revision = ++panelRevision;
        const data = updated ?? await api('groupDashboard',undefined,{ room:id });
        if (revision!==panelRevision) return;
        const group = { ...data.group,id };
        const manage = async (action,values={},next=page) => {
            const result = await api('groupManage',{ room:id,action,...values });
            refreshRooms().catch(handle);
            if (revision===panelRevision) await groupPanel(id,next,result);
        };
        const open = next => run(() => groupPanel(id,next));
        const restricted = data.people.filter(person => person.restricted);
        const admins = data.people.filter(person => person.admin);
        const personRow = (person,controls) => el('article',{ class:'room-person-row' },avatar(person),
            el('span',{ class:'truncate' },el('strong',{ dir:'auto' },labelOf(person),badge(person)),el('small',{ class:'muted',dir:'ltr' },'@'+person.username)),
            controls);
        const home = () => groupPanel(id);
        const pageTitle = ({people:'groupMembers',admins:'roomAdministrators',restricted:'groupRestrictedMembers',requests:'groupJoinRequests',
            invite:'roomInvite',activity:'roomRecentActions',insights:'viewInsights',edit:'edit',permissions:'groupPermissions',
            slow:'groupSlow',add:'groupAddMembers'})[page] ?? 'groupSettings';
        let content;
        if (page==='home') {
            content = el('div',{ class:'room-panel-content' },
                el('section',{ class:'room-manage-card' },identity(portrait(group),group.name,t('privateGroup')),
                    stats([['groupMembers',data.people.length],['onlineNow',data.online],
                        group.admin ? ['netGrowth',data.growth] : ['roomAdministrators',admins.length]]),
                    group.admin ? insight(open) : null),
                group.admin ? actions(primary('groupAddMembers',open('add'),'userPlus'),button(t('roomInvite'),open('invite'),{ icon:'link' })) : null,
                listSection('groupPeople',group.admin ? row('groupJoinRequests','requests',open('requests'),number(data.requests.length)) : null,
                    row('groupMembers','people',open('people'),number(data.people.length)),
                    row('roomAdministrators','shield',open('admins'),number(admins.length))),
                group.admin ? listSection('groupModeration',
                    row('groupPermissions','settings',open('permissions'),t(Number(group.admins_only) ? 'roomAdministrators' : 'allMembers')),
                    row('groupSlow','timer',open('slow'),Number(group.slow_seconds) ? number(group.slow_seconds)+' '+t('secondsShort') : t('disabled')),
                    row('groupRestrictedMembers','block',open('restricted'),number(restricted.length)),
                    row('roomRecentActions','history',open('activity'))) : null);
        } else if (['people','admins','restricted'].includes(page)) {
            const selected = page==='people' ? data.people : page==='admins' ? admins : restricted;
            content = memberDirectory({ people:selected.sort((a,b)=>Number(b.owner)-Number(a.owner) || Number(b.admin)-Number(a.admin)) },
                person=>memberCard(person,group.owner,memberOptions(person,group.owner,group.admin,manage,true)));
        } else if (page==='requests' && group.admin) {
            content = data.requests.length ? memberDirectory({ people:data.requests },person => personRow(person,actions(
                button(t('accept'),run(() => manage('joinApproved',{ user:person.id })),{ icon:'tick',iconOnly:true }),
                button(t('decline'),run(() => manage('joinDeclined',{ user:person.id })),{ icon:'close',iconOnly:true })))) : empty();
        } else if (page==='invite' && group.admin) {
            content = el('div',{ class:'stack' },data.link ? [
                linked('roomInvite',{ join:data.link }),revokeLink(() => manage('linkRevoked')),
            ] : primary('createRoomInvite',run(() => manage('linkCreated')),'link'));
        } else if (page==='activity' && group.admin) content = activityList(data.activity);
        else if (page==='insights' && group.admin) content = el('div',{ class:'stack' },stats([
            ['groupMembers',data.people.length],['onlineNow',data.online],['netGrowth',data.growth]]),activityList(data.activity));
        else if (page==='permissions' && group.admin) content = form([check('groupAdminsOnly','adminsOnly',Boolean(Number(group.admins_only)))],
            t('save'),input => manage('permissionChanged',{ adminsOnly:Boolean(input.adminsOnly),slow:Number(group.slow_seconds) },'home'));
        else if (page==='slow' && group.admin) {
            const seconds = field(t('secondsShort'),'slow',{ type:'number',min:0,max:3600,value:group.slow_seconds });
            const input = seconds.querySelector('input');
            const choices = el('div',{ class:'slow-presets' },[0,10,30,60,300].map(value =>
                el('button',{ type:'button',onclick:() => { input.value = value; paint(); },
                    'data-seconds':value },value ? number(value)+' '+t('secondsShort') : t('disabled'))));
            function paint() {
                for (const item of choices.children) item.setAttribute('aria-pressed',String(item.dataset.seconds===input.value));
            }
            input.addEventListener('input',paint);
            paint();
            content = form([el('p',{ class:'muted' },t('slowHint')),choices,seconds],t('save'),
                values => manage('permissionChanged',{ adminsOnly:Boolean(Number(group.admins_only)),slow:Number(values.slow) },'home'));
        }
        else if (page==='edit' && group.admin) content = roomEditor(group,false,input => manage('roomEdited',input,'home'));
        else if (page==='add' && group.admin) {
            const { friends } = await api('social');
            if (revision!==panelRevision) return;
            const available = friends.filter(person=>person.state==='accepted' && !data.people.some(member=>member.id===person.id));
            content = available.length ? memberDirectory({ people:available },person=>personRow(person,
                button(t('groupAddMembers'),run(() => manage('memberAdded',{ user:person.id })),{ icon:'plus',iconOnly:true }))) : empty();
        } else return home();
        present(t(pageTitle),el('section',{ class:'room-management' },top(pageTitle,page==='home' ? close : home,
            page==='home' && group.admin ? button(t('roomEdit'),open('edit'),{ icon:'pencil' }) : null),content),'room-panel');
    }

    function roomEditor(room,channel,save) {
        let photo;
        const picture = filePicker(t('profilePhoto'),'photo',{ accept:'image/*' });
        const picker = picture.root.querySelector('input');
        const fields = [field(t('name'),'name',{ value:room.name,maxlength:80 })];
        if (channel) fields.push(field(t('username'),'handle',{ value:room.handle,maxlength:25,dir:'ltr' }),
            field(t('bio'),'about',{ value:room.about,maxlength:300,required:false }),check('channelPublicOption','public',room.is_public===undefined || Boolean(Number(room.is_public))));
        const editor = form([picture.root,...fields],t('save'),async values => {
            delete values.photo;
            if (channel) values.public = Number(room.verified) ? Boolean(Number(room.is_public)) : Boolean(values.public);
            await save({ ...values,photo });
        });
        if (channel && Number(room.verified)) {
            editor.elements.handle.readOnly = true;
            editor.elements.public.disabled = true;
        }
        picker.addEventListener('change',() => {
            const file = picker.files[0];
            if (!file) return;
            const submit = editor.querySelector('[type=submit]');
            submit.disabled = true;
            cropPhoto(file,editor,async result => {
                photo = result;
                picture.root.querySelector('.picker-symbol').replaceChildren(el('img',{ alt:'',src:'data:image/jpeg;base64,'+result }));
            }).catch(handle).finally(() => { submit.disabled = false; });
        });
        return editor;
    }

    function exitChannel(channel,fromDirectory=false) {
        const owner=channel.owner===account();
        if (!owner && !(channel.subscriber || Number(channel.subscribed))) return null;
        const action=owner?'channelDelete':'channelLeft';
        return optionRow(action,owner?'trash':'logout',run(async()=>{
            if (await ask(t(action),channel.name+' · '+t(action+'Help'),t(action))) {
                await api('channelChange',{channel:channel.id,action});
                channelDrafts.delete(account()+':'+channel.id);
                await channelRemoved(channel.id);
            }
            if (fromDirectory) await channels();
        }),{danger:true});
    }

    function channelActions(node,channel,fromDirectory=false) {
        if (offline()) return node;
        return onContextAction(node,()=>{
            const exit=exitChannel(channel,fromDirectory);
            present(channel.name,el('section',{class:'option-stack'},
                optionGroup(exit || optionRow('channelSubscribe','plus',run(async()=>{
                    await api('channelChange',{channel:channel.id,action:'channelJoined'});
                    await refreshRooms();
                    await channelPanel(channel.id);
                })))),'sheet option-sheet');
        });
    }

    async function channels() {
        let searchRevision = 0,timer,request;
        const list = el('div',{ class:'stack' });
        const find = searchInput(t('findChannels'),{ maxlength:80,dir:'auto',oninput:() => {
            searchRevision++;
            clearTimeout(timer);
            request?.abort();
            timer = setTimeout(update,210);
        } });
        const page = el('section',{ class:'room-management' },top('channelDirectory',close,
            primary('newChannel',() => present(t('newChannel'),roomEditor({},true,async input => {
                const result = await api('channelCreate',input);
                if (input.photo) await api('channelChange',{ channel:result.channel,action:'roomEdited',...input });
                await channelPanel(result.channel);
            }),'sheet'),'plus')),
            el('label',{ class:'search-box' },icon('search'),find),list);
        present(t('channelDirectory'),page,'room-panel');
        async function update() {
            if (!page.isConnected) return;
            const revision = ++searchRevision;
            request = new AbortController();
            try {
                const answer = await api('channels',undefined,{ q:find.value.trim() },{signal:request.signal});
                if (revision!==searchRevision || !page.isConnected) return;
                list.replaceChildren(...(answer.channels.length ? answer.channels.map(channel =>
                    channelActions(el('button',{ class:'channel-list-row',type:'button',onclick:run(() => channelPanel(channel.id)) },
                        identity(portrait(channel,true),channelTitle(channel),handleLabel(channel)),icon('chevronForward',18)),channel,true)) : [empty()]));
            } catch (error) { if (page.isConnected && revision===searchRevision) list.textContent = errorText(error); }
        }
        await update();
    }

    async function channelPanel(id,page='feed',resume=null,resolved=null) {
        const revision = ++panelRevision;
        const saved = offline();
        if (saved && page!=='feed') throw new Error('offlineReadOnly');
        const management = !['feed','scheduled'].includes(page);
        const data = saved ? await offlineFeed(id) : resolved ?? await api(management ? 'channelManagement' : 'channel',undefined,{ id,
            ...(management ? { page } : { feedOnly:1 }),
            ...(page==='scheduled' ? { scheduled:1 } : {}),
            ...(page==='feed' && resume?.post ? { before:Number(resume.post)+1 } : {}) });
        if (!data) throw new Error('offlineEmpty');
        if (revision!==panelRevision) return;
        const channel = data.channel;
        id = channel.id;
        const draftKey = account()+':'+id;
        const publicRef = Number(channel.is_public) && !Number(channel.handleConflict) ? '@'+channel.handle : id;
        const share = (post = null) => copyURL({ channel:publicRef,...(post ? { post:post.seq } : {}) });
        const open = next => run(() => channelPanel(id,next));
        let remember;
        const change = async (action,values={},next=page) => {
            const source = panelRevision;
            await api('channelChange',{ channel:id,action,...values });
            if (action==='channelPublished') channelDrafts.delete(draftKey);
            refreshRooms().catch(handle);
            if (source!==panelRevision) return;
            if (management && ['roomEdited','discussionChanged','reactionsChanged'].includes(action)) feedChanged = true;
            await channelPanel(id,next,next==='feed' && action!=='channelPublished' ? remember?.() : null);
        };
        const admin = !saved && channel.canPublish;
        const subtitle = number(channel.subscribers)+' '+t(Number(channel.subscribers)===1 ? 'subscriberSingular' : 'channelSubscribers').toLowerCase();
        const back = page==='feed' ? () => openRoom(null) : page==='settings' && !feedChanged ? close :
            () => channelPanel(id,page==='settings' ? 'feed' : 'settings');
        if (page==='feed') {
            if (!saved && !resume?.post) rememberFeed(channel,data);
            const cards = el('div',{ class:'channel-post-list messages' });
            const noResults = el('p',{ class:'muted channel-no-results',role:'status',hidden:true },t('channelNoResults'));
            const reader = searchInput(t('searchMessages'),{ hidden:!resume?.query,value:resume?.query ?? '',oninput:filter });
            function filter() {
                const term = reader.value.trim().toLocaleLowerCase(lang());
                let visible = 0, lastDay;
                for (const card of cards.children) {
                    const content = card.querySelector('.channel-post-body');
                    card.hidden = !content.textContent.toLocaleLowerCase(lang()).includes(term);
                    if (card.hidden) continue;
                    visible++;
                    const day = card.querySelector('.message-day');
                    day.hidden = lastDay===day.textContent;
                    lastDay = day.textContent;
                }
                noResults.hidden = !term || visible>0;
            }
            function toggleSearch() {
                reader.hidden = !reader.hidden;
                reader.parentElement.hidden = reader.hidden;
                if (reader.hidden) { reader.value=''; filter(); }
                else reader.focus();
            }
            const scroller = el('div',{ class:'channel-scroll message-scroll',id:'message-scroll',role:'log' },
                cards,noResults,data.posts.length ? null : el('div',{ class:'empty-chat muted' },icon('broadcast',26),t(saved ? 'offlineEmpty' : 'none')));
            let scrollPosition = resume?.top ?? 0;
            scroller.addEventListener('scroll',() => { if (scroller.isConnected) scrollPosition = scroller.scrollTop; });
            remember = () => ({ top:scroller.isConnected ? scroller.scrollTop : scrollPosition,query:reader.value,post:resume?.post });
            const returnToPost = () => channelPanel(id,'feed',remember());
            const comments = post => openComments(id,post,channel,returnToPost);
            const menu = (post) => {
                const pinned = post && channel.pinned==post.seq;
                const sharing = optionRow(post ? 'channelSharePost' : 'channelShare','share',run(() => share(post)));
                const opts = post ? [
                    optionGroup(channel.subscriber ? optionRow('reply','replyArrow',run(()=>comments(post)),{next:true}) : null,
                        optionRow('forward','forward',run(()=>forwardPost(channel,post)),{next:true}),
                        admin ? optionRow('editMessage','edit',run(() => {
                        present(t('editMessage'),form([
                            el('textarea',{ name:'body',rows:5,maxlength:4000,dir:'auto',value:post.body,'aria-label':t('messageText') }),
                        ],t('save'),values=>change('channelPostEdited',{ post:post.seq,body:values.body })), 'sheet');
                    }),{next:true}) : null,
                    admin ? optionRow(pinned ? 'channelUnpin' : 'channelPin',pinned ? 'unpin' : 'pin',
                        run(() => change('pinChanged',{ post:pinned ? null : post.seq }))) : null,sharing),
                    admin ? optionGroup(optionRow('channelPostRemoved','trash',run(async () => {
                        if (await ask(t('channelPostRemoved'),post.body || channel.name,t('delete'))) await change('channelPostRemoved',{ post:post.seq });
                    }),{danger:true})) : null,
                ] : [
                    identity(portrait(channel,true),channelTitle(channel),handleLabel(channel)),
                    channel.about ? el('p',{ dir:'auto',class:'muted' },channel.about) : null,
                    optionGroup(admin ? optionRow('channelSettings','settings',open('settings'),{next:true}) : null,sharing),
                    channel.subscriber || channel.owner===account() ? optionGroup(exitChannel(channel)) : null,
                ];
                present(t('more'),el('section',{class:'option-stack'},opts),'sheet option-sheet');
            };
            const showHashtag = term => {
                reader.hidden = false;
                reader.parentElement.hidden = false;
                reader.value = term;
                filter();
                reader.focus();
            };
            const makePost = post => channelPost(channel,post,() => menu(post),comments,
                async emoji => {
                    const result = await api('channelChange',{ channel:id,action:'channelReaction',post:post.seq,emoji });
                    if (!result.reactions) return returnToPost();
                    post.myReaction = result.myReaction;
                    post.reactions = result.reactions;
                    if (scroller.isConnected && !resume?.post && data.posts.includes(post)) rememberFeed(channel,data);
                },() => share(post),showHashtag,saved);
            const addPosts = (posts,prepend=false) => {
                const nodes = [...posts].reverse().map(makePost);
                if (prepend) cards.prepend(...nodes);
                else cards.append(...nodes);
                filter();
                if (!saved && posts.length) api('channelChange',{ channel:id,action:'viewed',posts:posts.map(post=>post.seq) }).then(refreshRooms).catch(() => {});
            };
            addPosts(data.posts);
            const pinned = data.posts.find(post=>post.seq==channel.pinned) ?? data.pinned;
            const reveal = post => {
                const card = [...cards.children].find(entry=>entry.dataset.post===String(post.seq));
                if (card) {
                    if (card.hidden) { reader.value=''; filter(); }
                    card.scrollIntoView({ block:'nearest' });
                    card.classList.add('message-highlight');
                    setTimeout(()=>card.classList.remove('message-highlight'),1300);
                } else present(t('channelPinned'),el('div',{ class:'stack' },makePost(post),
                    button(t('back'),run(returnToPost))),'sheet');
            };
            const older = button(t('loadOlder'),run(async () => {
                const first = cards.firstElementChild?.dataset.post;
                if (!first) return;
                const anchor = cards.firstElementChild;
                const offset = anchor.getBoundingClientRect().top;
                const more = await api('channel',undefined,{ id,before:first,feedOnly:1 });
                if (!scroller.isConnected) return;
                addPosts(more.posts,true);
                older.hidden = !more.older;
                scroller.scrollTop += anchor.getBoundingClientRect().top-offset;
            }),{ class:'text-button channel-older' });
            older.hidden = saved || !data.older;
            const pin = pinned ? el('div',{ class:'channel-pin-bar' },
                el('button',{ class:'group-pin',type:'button',onclick:() => reveal(pinned) },
                    icon('pin'),el('span',{},el('strong',{},t('channelPinned')),
                        el('small',{ dir:'auto' },Number(pinned.photo) ? t('chatPhoto')+' · ' : '',pinned.body || t('attachment')))),
                button(t('close'),() => { pin.hidden=true; },{ icon:'close',iconOnly:true,class:'icon-button' })) : null;
            const utility = (text,action,symbol) => button(t(text),action,{ icon:symbol,iconOnly:true,class:'icon-button' });
            const channelIdentity = el('button',{ type:'button',class:'chat-person',
                onclick:saved ? null : admin ? open('settings') : () => menu(),disabled:saved },
                portrait(channel,true),el('span',{ class:'truncate' },
                    el('strong',{ class:'chat-identity truncate',dir:'auto' },channelTitle(channel)),
                    el('small',{ class:'muted fine' },channel.subscribers==null ? handleLabel(channel) : subtitle)));
            channelActions(channelIdentity,channel);
            const memberFooter = () => el('footer',{ class:'composer-dock channel-reader-dock' },
                el('div',{ class:'channel-reader-tools' },
                    utility('channelShare',run(()=>share()),'share'),
                    channel.subscriber ? button(t(Number(channel.muted) ? 'channelUnmuteShort' : 'channelMuteShort'),
                        run(() => change('channelMute',{enabled:!Number(channel.muted)})),{ icon:'bell',class:'button channel-reader-main' }) :
                        primary('channelSubscribe',run(() => change('channelJoined')),'plus'),
                    utility('searchMessages',toggleSearch,'search')));
            const backButton = utility('back',run(back),'chevronBack');
            backButton.classList.add('mobile-back');
            const root = el('section',{ class:'channel-conversation','data-role':admin ? 'publisher' : 'reader' },
                el('header',{ class:'conversation-head' },backButton,channelIdentity,
                    utility('searchMessages',toggleSearch,'search'),
                    saved ? utility('retry',reconnect,'refresh') : utility('more',()=>menu(),'more')),
                el('div',{ class:'channel-find',hidden:reader.hidden },reader),pin,scroller);
            root.append(saved ? el('footer',{ class:'composer-dock offline-thread-notice' },
                el('span',{ class:'fine muted' },t('offlineReadOnly'))) :
                admin ? channelBroadcast(root,channel,draftKey,change,open,toggleSearch) : memberFooter());
            scroller.prepend(older);
            if (resume?.post && !saved) scroller.append(button(t('scrollLatest'),open('feed'),{ icon:'down',class:'text-button' }));
            feedChanged = false;
            mountChannel(id,root);
            if (resume?.post) {
                const target = data.posts.find(post=>String(post.seq)===String(resume.post));
                if (target) reveal(target);
                else scroller.scrollTop = scroller.scrollHeight;
            } else scroller.scrollTop = resume ? resume.top : scroller.scrollHeight;
            return;
        }
        if (!admin) return channelPanel(id);
        const info = data;
        const title = ({settings:'channelSettings',new:'channelNewPost',schedule:'channelSchedule',scheduled:'channelScheduled',
            discussion:'channelDiscussion',reactions:'channelReactions',activity:'roomRecentActions',members:'channelSubscribers',
            admins:'roomAdministrators',links:'roomInvites',insights:'viewInsights',edit:'edit'})[page];
        let content;
        if (page==='settings') content = el('div',{ class:'room-panel-content' },
            el('section',{ class:'room-manage-card' },identity(portrait(channel,true),channelTitle(channel),[t(Number(channel.is_public) ? 'publicChannel' : 'privateChannel')+' · ',handleLabel(channel)]),
                stats([['channelSubscribers',channel.subscribers],['channelAvgViews',data.stats.views],['netGrowth',data.stats.growth]]),insight(open)),
            Number(channel.handleConflict) ? el('p',{ class:'muted fine' },t('channelHandleConflict')) : null,
            actions(primary('channelNewPost',open('new'),'edit'),button(t('channelSchedule'),open('schedule'),{ icon:'calendar' })),
            listSection('channelPublishing',row('channelScheduled','timer',open('scheduled'),number(data.stats.scheduled)),
                row('channelDiscussion','chats',open('discussion'),channel.discussion ? t('channelLinked') : ''),
                row('channelReactions','smile',open('reactions'),t(Number(channel.reactions) ? 'enabled' : 'disabled'))),
            listSection('channelAccess',row('channelSubscribers','people',open('members'),number(channel.subscribers)),
                row('roomAdministrators','shield',open('admins'),number(info.adminCount)),
                row('roomInvites','link',open('links'),number(info.linkCount)),row('roomRecentActions','history',open('activity'))));
        else if (page==='edit') content = roomEditor(channel,true,values => change('roomEdited',values,'settings'));
        else if (page==='new' || page==='schedule') content = channelPostEditor(page==='schedule',async values => {
            await change('channelPublished',values,page==='schedule' ? 'scheduled' : 'feed');
        },channelDrafts.get(draftKey)?.body ?? '');
        else if (page==='activity') content = activityList(info.activity);
        else if (page==='insights') content = el('div',{ class:'stack' },stats([
            ['channelSubscribers',channel.subscribers],['channelAvgViews',data.stats.views],['netGrowth',data.stats.growth]]),activityList(info.activity));
        else if (page==='scheduled') content = el('div',{ class:'stack' },data.posts.length ? data.posts.map(post =>
            el('article',{ class:'room-timeline-row' },el('strong',{},stamp(post.published)),el('p',{ dir:'auto' },post.body || post.title),
                button(t('channelPostRemoved'),run(async () => {
                    if (await ask(t('channelPostRemoved'),post.body || channel.name,t('delete'))) await change('channelPostRemoved',{ post:post.seq });
                })))) : empty());
        else if (page==='reactions') content = form([check('channelReactions','enabled',Boolean(Number(channel.reactions)))],t('save'),
            values => change('reactionsChanged',{ enabled:Boolean(values.enabled) },'settings'));
        else if (page==='discussion') {
            const available = rooms().filter(room=>Number(room.group_admin) && !Number(room.closed));
            content = form([el('select',{ name:'room','aria-label':t('channelDiscussion') },el('option',{ value:'' },t('none')),
                available.map(room=>el('option',{ value:room.id,selected:room.id===channel.discussion },room.name)))],
                t('save'),values=>change('discussionChanged',{ room:values.room },'settings'));
        } else if (page==='links') content = el('div',{ class:'stack' },primary('createRoomInvite',run(() => change('linkCreated')),'link'),
            ...info.links.map(link => el('section',{ class:'stack' },linked('roomInvite',{ channel:id,invite:link.token }),
                revokeLink(() => change('linkRevoked',{ token:link.token })))));
        else {
            content = memberDirectory(info,person=>memberCard(person,channel.owner,
                memberOptions(person,channel.owner,channel.owner===account(),change,false)),
                (q,offset,signal) => api('channelManagement',undefined,{id,page,q,offset},{signal}));
        }
        present(t(title),el('section',{ class:'room-management' },top(title,back,page==='settings' ? button(t('roomEdit'),open('edit'),{ icon:'pencil' }) : null),content),'room-panel');
    }

    function channelBroadcast(root,channel,draftKey,change,open,toggleSearch) {
        const utility = (key,action,symbol) => button(t(key),action,{ icon:symbol,iconOnly:true,class:'icon-button' });
        const entry = channelDrafts.get(draftKey) ?? { body:'',request:uniqueId() };
        const input = el('textarea',{ name:'body',dir:'auto',maxlength:4000,rows:1,value:entry.body,
            placeholder:t('channelBroadcast'),'aria-label':t('channelBroadcast') });
        const send = el('button',{ type:'submit',class:'icon-button channel-send','aria-label':t('send'),title:t('send') },icon('plane'));
        const mic = utility('voice',run(record),'mic');
        mic.classList.add('voice-button');
        send.classList.add('send-button');
        const attachment = utility('attachment',open('new'),'clip');
        attachment.classList.add('composer-attach');
        const bar = el('form',{ class:'composer channel-broadcast' },
            el('div',{ class:'composer-frame' },el('div',{ class:'message-field channel-broadcast-field' },
                attachment,input,utility('channelSchedule',open('schedule'),'calendar'))),mic,send);
        const deck = el('footer',{ class:'composer-dock channel-broadcast-deck' },bar);
        let recording;
        function paint() {
            const hasText = Boolean(input.value.trim());
            send.hidden = !hasText;
            mic.hidden = hasText;
        }
        input.addEventListener('input',() => {
            channelDrafts.set(draftKey,{ body:input.value,request:uniqueId() });
            paint();
        });
        bar.addEventListener('submit',async event => {
            event.preventDefault();
            if (send.disabled || !input.value.trim()) return;
            const draft = channelDrafts.get(draftKey) ?? { body:input.value,request:uniqueId() };
            send.disabled = input.disabled = true;
            try {
                await change('channelPublished',draft);
            } catch (error) { handle(error); }
            finally { send.disabled = input.disabled = false; }
        });
        async function record() {
            if (recording) return;
            let observer;
            const request = uniqueId();
            const cleanup = () => {
                observer?.disconnect();
                recording?.node.remove();
                recording = null;
                bar.hidden = false;
                paint();
            };
            recording = await captureVoice({
                valid:() => root.isConnected,
                send:async file => {
                    if (!root.isConnected) throw new Error('missing');
                    if (file.size>3500000) throw new Error('channelAudioLimit');
                    await change('channelPublished',{ request,body:'',title:t('voice'),
                        audioType:file.type.split(';')[0],audio:base64(new Uint8Array(await file.arrayBuffer())) });
                },
                onClose:cleanup,onError:handle,
            });
            if (!recording) return;
            deck.append(recording.node);
            bar.hidden = true;
            observer = new MutationObserver(() => { if (!root.isConnected) recording?.cancel(); });
            observer.observe(document.querySelector('#app'),{childList:true,subtree:true});
        }
        paint();
        return deck;
    }

    function channelPostEditor(scheduled,save,draft='') {
        const request = uniqueId();
        const photo = filePicker(t('chatPhoto'),'image',{ accept:'image/*' });
        const track = filePicker(t('profileMusic'),'audio',{ accept:'audio/*,.mp3,.m4a',icon:'music' });
        const image = photo.root.querySelector('input');
        const audio = track.root.querySelector('input');
        const details = el('div',{class:'stack',hidden:true},field(t('musicTitle'),'title',{ required:false,maxlength:100 }),
            field(t('musicArtist'),'artist',{required:false,maxlength:80}));
        audio.addEventListener('change',()=> { details.hidden = !audio.files.length; });
        return form([el('textarea',{ name:'body',rows:4,maxlength:4000,dir:'auto',value:draft,placeholder:t('channelBroadcast'),'aria-label':t('channelNewPost') }),
            photo.root,track.root,details,
            scheduled ? field(t('channelPublishAt'),'at',{ type:'datetime-local' }) : null],t(scheduled?'channelSchedule':'channelNewPost'),async values => {
            const data = { body:values.body,request,title:values.title,artist:values.artist };
            if (image.files[0]) data.image = await jpegFile(image.files[0],1600,850000);
            if (audio.files[0]) {
                const track = musicFile(audio.files[0]);
                if (!track || track.size>3500000) throw new Error('channelAudioLimit');
                data.audioType = track.type;
                data.audio = base64(new Uint8Array(await track.arrayBuffer()));
                data.title ||= audio.files[0].name.replace(/\.[^.]+$/,'').slice(0,100);
            }
            if (scheduled) {
                data.published = Math.floor(new Date(values.at).getTime()/1000);
                if (!(data.published>Date.now()/1000)) throw new Error('input');
            }
            await save(data);
        });
    }

    function channelPost(channel,post,menu,comments,react,share,hashtag,saved=false) {
        const asset = type => route('channelAsset',{ id:channel.id,type,post:post.seq });
        const title = post.title || t('profileMusic');
        const music = !saved && Number(post.audio) ? el('button',{ type:'button',class:'channel-audio',onclick:() => playTrack({
            id:channel.id+':'+post.seq,name:title,title,artist:post.artist,duration:0,sender:channel.name,mime:post.audio_type,
            created:Number(post.published),load:async signal => {
                const response = await fetch(asset('audio'),{ signal });
                if (!response.ok) throw new Error('missing');
                return response.blob();
            },
        },()=>channelPanel(channel.id).catch(handle)) },el('span',{ class:'channel-audio-play' },icon('play')),el('span',{ class:'truncate' },el('strong',{ dir:'auto' },title),
            el('small',{ class:'muted',dir:'auto' },post.artist)),icon('waveform')) : null;
        const reactions = el('div',{ class:'channel-reactions' });
        const canReact = !saved && Number(channel.reactions) && channel.subscriber;
        let pending = false;
        const choose = async emoji => {
            if (pending) return;
            pending = true;
            reactions.setAttribute('aria-busy','true');
            try {
                await react(emoji);
                if (reactions.isConnected) paintReactions();
            } finally {
                pending = false;
                reactions.removeAttribute('aria-busy');
            }
        };
        function paintReactions() {
            reactions.replaceChildren(...(post.reactions ?? []).map(item =>
                el('button',{ type:'button',class:'reaction-chip','aria-pressed':String(item.emoji===post.myReaction),
                    disabled:!canReact,onclick:run(()=>choose(item.emoji)) },item.emoji+' '+number(item.total))));
            if (canReact) reactions.append(button(t('channelReactions'),() => {
                if (pending) return;
                present(t('channelReactions'),el('div',{ class:'channel-emoji' },['💜','🔥','❤️','👍','🎧','👏','✨','😂'].map(emoji =>
                    el('button',{ type:'button',class:'button',onclick:run(() => { close(); return choose(emoji); }) },emoji))),'sheet');
            },{ icon:'smile',iconOnly:true,class:'icon-button' }));
        }
        paintReactions();
        const posted = new Date(Number(post.published)*1000);
        const date = posted.toDateString()===new Date().toDateString() ? t('chatToday') :
            format().date.format(posted);
        const card=el('article',{ class:'channel-post','data-post':post.seq,tabindex:saved?null:0 },
            post.published ? el('div',{class:'message-day'},date) : el('div',{class:'message-day',hidden:true}),
            !saved && Number(post.photo) ? el('button',{ type:'button',class:'channel-image-preview','aria-label':t('postPhoto'),
                'aria-expanded':'false',onclick:({currentTarget:target}) => {
                    target.setAttribute('aria-expanded',String(target.getAttribute('aria-expanded')!=='true'));
                } },el('img',{ class:'channel-post-image',src:asset('image'),alt:'',loading:'lazy' })) : null,
            el('div',{ class:'channel-post-body bubble' },el('div',{ class:'channel-post-title' },el('strong',{},channelTitle(channel)),
                saved ? null : button(t('more'),menu,{ icon:'more',iconOnly:true,class:'icon-button' })),
                saved && (Number(post.photo) || Number(post.audio)) ? el('small',{ class:'muted' },t('offlineMediaMissing')) : null,
                post.body ? el('p',{ dir:'auto' },messageText(post.body,openHandle,hashtag)) : null,music,
                el('div',{ class:'channel-post-meta' },reactions,
                    el('span',{ class:'muted','aria-label':t('channelViews') },number(post.views),icon('eye',15)),
                    post.published ? el('time',{ class:'muted' },format().clock.format(posted)) : null),
                saved ? null : el('div',{ class:'channel-post-tools' },
                    button(number(post.comments)+' '+t(Number(post.comments)===1 ? 'channelSingleComment' : 'channelComments').toLowerCase(),
                        run(() => comments(post)),{ icon:'chats',class:'text-button channel-comments-button' }),
                    button(t('channelSharePost'),run(share),{ icon:'share',iconOnly:true,class:'icon-button' }))));

        if (!saved) bindPostMenu(card,menu);
        return card;
    }

    function bindPostMenu(card,open) {
        let press,timer,ignoreUntil=0;
        const cancel=()=>{clearTimeout(timer);press=null;};
        const show=()=>{
            cancel();
            if (!card.isConnected || performance.now()<ignoreUntil) return;
            ignoreUntil=performance.now()+700;
            open();
        };
        card.addEventListener('pointerdown',event=>{
            cancel();
            if (!event.isPrimary || event.button!==0 || event.target.closest('.reaction-chip,.channel-post-tools,.icon-button')) return;
            press={id:event.pointerId,x:event.clientX,y:event.clientY};
            timer=setTimeout(show,460);
        });
        card.addEventListener('pointermove',event=>{
            if (press?.id===event.pointerId && Math.hypot(event.clientX-press.x,event.clientY-press.y)>9) cancel();
        },{passive:true});
        for (const type of ['pointerup','pointercancel','pointerleave','dragstart']) card.addEventListener(type,cancel);
        card.addEventListener('contextmenu',event=>{event.preventDefault();show();});
        card.addEventListener('click',event=>{
            if (performance.now()<ignoreUntil) {event.preventDefault();event.stopImmediatePropagation();}
        },true);
        card.addEventListener('keydown',event=>{
            if (event.key==='ContextMenu' || event.shiftKey && event.key==='F10') {event.preventDefault();show();}
        });
    }

    async function openComments(id,post,channel,back) {
        const { comments } = await api('channelComments',undefined,{ id,post:post.seq });
        const discussion = rooms().find(room=>room.id===channel.discussion);
        present(t('channelComments'),el('div',{ class:'stack' },
            el('blockquote',{class:'channel-reply-target',dir:'auto'},post.body || post.title || t('attachment')),
            discussion ? button(t('channelDiscussion'),() => { close(); openRoom(discussion.id); },{ icon:'chats' }) : null,
            comments.map(item =>
            el('div',{ class:'room-timeline-row' },el('strong',{ dir:'auto' },labelOf(item),badge(item)),el('p',{ dir:'auto' },messageText(item.body,openHandle)))),
            channel.subscriber ? form([field(t('channelComments'),'body',{ maxlength:500,dir:'auto' })],t('send'),async values => {
                await api('channelChange',{ channel:id,action:'channelComment',post:post.seq,body:values.body });
                await openComments(id,post,channel,back);
            }) : null,button(t('back'),run(back))),'sheet');
    }

    return { groupPanel,channels,channelPanel,channelActions,cancelChannel:()=>{ panelRevision++; }, joinGroup:async token => {
        const result = await api('groupJoin',{ token });
        if (result.room) { await refreshRooms(); openRoom(result.room); }
        else notify(t('groupJoinSent'));
    }, clearDrafts:() => channelDrafts.clear(), joinChannel:async (channel,token,post) => {
        if (token && /^[a-f0-9]{32}$/.test(channel)) await api('channelChange',{ channel,action:'channelJoined',token });
        const seq = Number(post);
        await channelPanel(channel,'feed',Number.isSafeInteger(seq) && seq>0 ? { post:seq } : null);
    } };
}
