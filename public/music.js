import { t,lang,errorText } from './i18n.js?v=33';
import { button,el,icon,searchInput } from './ui.js?v=33';
import { isTrackSaved,removeTrack,saveTrack,savedTracks } from './music-storage.js?v=33';

const cover = 'neon-coast-cover.webp';
// Play a short silent PCM sample inside the tap before waiting for a remote track.
const silentPcm = 'UklGRiwAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQgAAACAgICAgICAgA==';
const extensions = { mp3:'audio/mpeg',m4a:'audio/mp4',aac:'audio/aac',wav:'audio/wav',ogg:'audio/ogg',
    opus:'audio/ogg',flac:'audio/flac',aif:'audio/aiff',aiff:'audio/aiff',caf:'audio/x-caf' };
const formats = new Set([...Object.values(extensions),'audio/webm']);
export const musicAccept = 'audio/*,'+Object.keys(extensions).map(ext => '.'+ext).join(',');

export function musicType(type,name) {
    const base = String(type ?? '').toLowerCase().split(';')[0].trim();
    const canonical = { 'audio/x-m4a':'audio/mp4','audio/x-wav':'audio/wav','audio/x-flac':'audio/flac',
        'audio/mp3':'audio/mpeg','audio/x-mp3':'audio/mpeg','audio/x-aac':'audio/aac','audio/x-aiff':'audio/aiff',
        'audio/caf':'audio/x-caf','audio/vnd.wave':'audio/wav','audio/opus':'audio/ogg',
        'application/ogg':'audio/ogg' }[base] ?? base;
    if (formats.has(canonical)) return canonical;
    const extension = name?.split('.').pop()?.toLowerCase();
    return !base || base.startsWith('audio/') || base==='application/octet-stream' ||
        (base==='video/mp4' && extension==='m4a') ? (extensions[extension] ?? '') : '';
}

export function musicFile(file) {
    const mime = musicType(file.type,file.name);
    if (!mime) return null;
    return file.type === mime ? file : new File([file],file.name,{ type:mime });
}

export const trackTitle = name => typeof name === 'string' ? name.replace(/\.[a-z0-9]{2,5}$/i,'').trim().slice(0,100) : '';

export function readDuration(file) {
    return new Promise(resolve => {
        const probe = document.createElement('audio');
        const url = URL.createObjectURL(file);
        const done = () => {
            clearTimeout(timer);
            probe.onloadedmetadata = probe.onerror = null;
            const duration = Number.isFinite(probe.duration) && probe.duration > 0 ? Math.round(probe.duration) : 0;
            probe.removeAttribute('src');
            probe.load();
            URL.revokeObjectURL(url);
            resolve(duration);
        };
        const timer = setTimeout(done,2800);
        probe.onloadedmetadata = probe.onerror = done;
        probe.preload = 'metadata';
        probe.src = url;
    });
}

const clock = seconds => {
    if (!Number.isFinite(seconds) || seconds<0) return '–:–';
    const whole = Math.floor(seconds);
    return Math.floor(whole/60)+':'+String(whole%60).padStart(2,'0');
};
const coverImage = () => el('img',{ class:'music-art',src:cover,alt:'',decoding:'async' });
const displayInfo = track => el('span',{ class:'music-info truncate' },
    el('strong',{ dir:'auto' },track.title),
    track.artist ? el('span',{ class:'muted',dir:'auto' },track.artist) : null);

export function createMusic({ dialog,present,account,notify,forward }) {
    const audio = new Audio();
    audio.preload = 'metadata';
    let active, source, queue = [], view, refreshLibrary, objectUrl, primer, loading, notice = '', repeat = false, shuffle = false;
    const miniTitle = el('button',{ type:'button',class:'music-mini-title',onclick:() => showPlayer(active,source,false) });
    const miniToggle = button(t('playMedia'),() => toggle(),{ icon:'play',iconOnly:true,class:'icon-button' });
    const miniProgress = el('progress',{ max:1,value:0,'aria-label':t('musicPlayer') });
    const globalMini = el('section',{ class:'global-music-mini music-mini',hidden:true,'aria-label':t('musicPlayer') },miniTitle,miniToggle,
        button(t('close'),() => clear(),{ icon:'close',iconOnly:true,class:'icon-button' }),miniProgress);
    let miniId;
    function paintGlobalMini() {
        const visible = Boolean(active && account() && !dialog.open);
        if (globalMini.hidden===visible) globalMini.hidden = !visible;
        globalMini.parentElement?.classList.toggle('has-global-music',visible);
        if (!visible) return;
        if (miniId!==active.id) { miniId=active.id;miniTitle.replaceChildren(coverImage(),displayInfo(active)); }
        miniToggle.disabled = Boolean(loading);
        paintToggle(miniToggle,Boolean(objectUrl && !audio.paused));
        miniProgress.value = Number.isFinite(audio.duration) && audio.duration>0 ? audio.currentTime/audio.duration : 0;
    }
    function mountMini(shell,atRoot=false) {
        const header = atRoot ? null : shell.querySelector('.conversation-head');
        const host = header?.parentElement ?? shell;
        if (globalMini.parentElement!==host) {
            globalMini.parentElement?.classList.remove('has-global-music');
            if (header) header.after(globalMini);
            else host.append(globalMini);
        }
        paintGlobalMini();
    }
    new MutationObserver(paintGlobalMini).observe(dialog,{ attributes:true,attributeFilter:['open'] });
    const report = error => {
        notice = error.name === 'NotAllowedError' ? t('musicTapPlay') : errorText(error);
        view?.();
    };

    function release() {
        loading?.abort();
        loading = null;
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        if (primer) URL.revokeObjectURL(primer);
        objectUrl = null;
        primer = null;
    }

    function clear() {
        active = source = view = refreshLibrary = null;
        queue = [];
        repeat = shuffle = false;
        notice = '';
        release();
        miniId = undefined;
        paintGlobalMini();
    }

    dialog.addEventListener('close',() => {
        // The previous dialog's close event may fire after the new player has mounted.
        if (dialog.open && (dialog.classList.contains('music-sheet') || dialog.querySelector('.profile-music-list'))) return;
        view = refreshLibrary = null;
        paintGlobalMini();
    });
    for (const event of ['timeupdate','durationchange','play','pause']) {
        audio.addEventListener(event,() => { view?.();paintGlobalMini(); });
    }
    audio.addEventListener('ended',() => { if (objectUrl) step(1); });
    audio.addEventListener('error',() => {
        if (objectUrl) report(new Error('musicPlayback'));
    });

    async function play(track,autoplay = true) {
        if (!track || !account()) return;
        if (active?.id === track.id && objectUrl) {
            if (autoplay && audio.paused) await audio.play().catch(report);
            return;
        }
        release();
        active = track;
        const owner = account();
        const request = new AbortController();
        loading = request;
        notice = t('loading');
        view?.();
        paintGlobalMini();
        try {
            const load = track.load(request.signal,fraction => {
                if (loading !== request) return;
                notice = t('loading') + ' ' + new Intl.NumberFormat(lang(),{style:'percent'}).format(fraction);
                view?.();
            });
            if (autoplay && !(load instanceof Blob) && navigator.userActivation?.isActive !== false) {
                primer = URL.createObjectURL(new Blob([Uint8Array.from(atob(silentPcm),character => character.charCodeAt(0))],{type:'audio/wav'}));
                audio.src = primer;
                audio.play().catch(() => {});
            }
            const file = load instanceof Blob ? load : await load;
            if (request.signal.aborted || loading !== request || account() !== owner) return;
            objectUrl = URL.createObjectURL(file);
            audio.src = objectUrl;
            if (primer) URL.revokeObjectURL(primer);
            primer = null;
            notice = '';
            if (autoplay) await audio.play();
        } catch (error) {
            if (!request.signal.aborted && loading === request) {
                if (error.name === 'NotSupportedError' || audio.error) report(new Error('musicPlayback'));
                else report(error);
            }
        } finally {
            if (loading === request) {
                loading = null;
                view?.();
                paintGlobalMini();
            }
        }
    }

    function step(direction) {
        const tracks = queue;
        const index = tracks.findIndex(track => track.id === active?.id);
        const choices = shuffle && tracks.length > 1 ? tracks.filter(track => track.id !== active?.id) : [];
        const next = choices.length ? choices[Math.floor(Math.random()*choices.length)] :
            tracks[index+direction] ?? (repeat && tracks.length ? tracks[direction === 1 ? 0 : tracks.length-1] : null);
        if (next?.id === active?.id && objectUrl) {
            audio.currentTime = 0;
            audio.play().catch(report);
        } else if (next) play(next).catch(report);
    }

    function toggle() {
        if (!active || loading) return;
        if (!objectUrl) play(active).catch(report);
        else if (audio.paused) {
            notice = '';
            audio.play().catch(report);
        } else audio.pause();
    }

    async function favorite(track,control,changed) {
        const owner = account();
        if (!track || !owner || control.disabled) return;
        control.disabled = true;
        try {
            const saved = await isTrackSaved(owner,track.id);
            if (saved) await removeTrack(owner,track.id);
            else await saveTrack(owner,track);
            if (account() !== owner) return;
            control.setAttribute('aria-pressed',String(!saved));
            notify(t(saved ? 'musicRemoved' : 'musicSaved'));
            await changed?.();
        } catch { notify(t('musicStorage')); }
        finally { control.disabled = false; }
    }

    async function download(track) {
        const blob = await track.load();
        const url = URL.createObjectURL(blob);
        const link = el('a',{ href:url,download:track.name });
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url),60_000);
    }

    function openActions(track) {
        if (!track) return;
        const save = button(t('musicFavorite'),() => favorite(track,save),{ icon:'heart' });
        isTrackSaved(account(),track.id).then(value => save.setAttribute('aria-pressed',String(value))).catch(() => {});
        const action = (label,symbol,run) => button(t(label),async event => {
            const control = event.currentTarget;
            control.disabled = true;
            try { await run(); }
            catch (error) { notify(errorText(error)); }
            finally { control.disabled = false; }
        },{ icon:symbol });
        present(track.title,el('div',{ class:'stack music-actions' },save,
            action('forward','replyArrow',() => forward(track)),action('download','download',() => download(track)),
            button(t('musicPlayer'),() => showPlayer(track,source,false),{ icon:'music' })),'sheet music-sheet');
    }

    function showPlayer(track = active,context = source,autoplay = true) {
        if (!track) return;
        if (context !== source) queue = context?.tracks() ?? [];
        source = context;
        if (!queue.some(item => item.id === track.id)) queue = [track,...queue];
        const details = el('div',{ class:'music-player-info' });
        const owner = account();
        const saved = button(t('musicFavorite'),() => favorite(active,saved),{ icon:'heart',iconOnly:true,class:'icon-button music-favorite' });
        saved.setAttribute('aria-pressed','false');
        const progress = el('input',{ type:'range',min:0,max:0,value:0,step:.1,dir:'ltr','aria-label':t('playbackPosition'),
            oninput:event => { if (Number.isFinite(audio.duration)) audio.currentTime = Number(event.currentTarget.value); } });
        const elapsed = el('span',{}), total = el('span',{});
        const toggleButton = button(t('playMedia'),toggle,{ icon:'play',iconOnly:true,class:'button primary music-play-button' });
        const feedback = el('p',{ class:'music-feedback muted',role:'status' });
        const performer = el('div',{ class:'music-sender' });
        const previous = button(t('back'),() => step(-1),{ icon:'previousTrack',iconOnly:true,class:'icon-button' });
        const next = button(t('next'),() => step(1),{ icon:'nextTrack',iconOnly:true,class:'icon-button' });
        const mix = button(t('musicShuffle'),() => { shuffle = !shuffle; view?.(); },{ icon:'shuffle',iconOnly:true,class:'icon-button' });
        const loop = button(t('musicRepeat'),() => { repeat = !repeat; view?.(); },{ icon:'repost',iconOnly:true,class:'icon-button' });
        const panel = el('section',{ class:'music-player' },
            el('header',{ class:'music-player-top' },
                button(t('back'),() => {
                    if (context?.back) return context.back();
                    if (context) return showLibrary(context);
                    dialog.close();
                },{ icon:'down',class:'icon-button',iconOnly:true }),
                el('div',{},el('strong',{},t('musicPlayer')),
                    el('small',{class:'muted'},t(context?.saved ? 'savedMusic' : 'sharedMusic'))),
                button(t('more'),() => openActions(active),{ icon:'more',iconOnly:true,class:'icon-button' })),
            coverImage(),
            el('div',{ class:'music-title-row' },details,saved),
            el('div',{ class:'music-seek' },progress,el('div',{ class:'music-durations',dir:'ltr' },elapsed,total)),
            el('div',{ class:'music-controls' },mix,previous,toggleButton,next,loop),
            feedback,performer,
            el('div',{ class:'music-player-footer' },
                context && !context.single ? button(t('musicQueue'),() => showLibrary(context),{ icon:'music',class:'text-button' }) : null,
                context?.single ? null : button(t('forward'),()=>Promise.resolve(forward(active)).catch(report),{ class:'icon-button',icon:'share',iconOnly:true })));
        present(t('musicPlayer'),panel,'sheet music-sheet music-player-sheet');
        let painted;
        view = () => {
            if (!panel.isConnected || !active) return;
            if (painted !== active.id) {
                painted = active.id;
                details.replaceChildren(displayInfo(active));
                performer.replaceChildren();
                if (active.sender) performer.append(icon('user',21),el('span',{dir:'auto'},t('sentTrackBy').replace('{name}',() => active.sender)));
                const id = painted;
                saved.setAttribute('aria-pressed','false');
                isTrackSaved(owner,id).then(value => {
                    if (panel.isConnected && id === active?.id) saved.setAttribute('aria-pressed',String(value));
                }).catch(() => {});
            }
            const length = objectUrl && audio.duration > 0 ? audio.duration : active.duration || 0;
            progress.max = Number.isFinite(length) ? length : 0;
            progress.disabled = !objectUrl || !Number.isFinite(audio.duration);
            progress.value = audio.currentTime || 0;
            progress.style.setProperty('--played',(progress.max>0 ? progress.value/progress.max*100 : 0)+'%');
            const index = queue.findIndex(track=>track.id===active.id);
            previous.disabled = !repeat && !shuffle && index<=0;
            next.disabled = !repeat && !shuffle && index>=queue.length-1;
            loop.disabled = queue.length===0;
            mix.disabled = queue.length<2;
            elapsed.textContent = clock(audio.currentTime);
            total.textContent = clock(length || NaN);
            const playing = !audio.paused && Boolean(objectUrl);
            paintToggle(toggleButton,playing);
            toggleButton.disabled = Boolean(loading);
            mix.setAttribute('aria-pressed',String(shuffle));
            loop.setAttribute('aria-pressed',String(repeat));
            feedback.textContent = notice;
        };
        play(track,autoplay).catch(report);
        view?.();
    }

    function profileList(root,context) {
        const search = searchInput(t('musicSearch'),{ hidden:true,oninput:() => paint() });
        const list = el('div',{ class:'profile-track-list' });
        const miniNext = button(t('next'),() => step(1),{ icon:'nextTrack',iconOnly:true,class:'icon-button' });
        const mini = el('footer',{ class:'music-mini profile-music-mini',hidden:true });
        const playing = el('strong',{ class:'truncate',dir:'auto' });
        const elapsed = el('small',{ class:'muted',dir:'ltr' });
        const feedback = el('p',{ class:'music-feedback muted',role:'status' });
        const controls = button(t('playMedia'),toggle,{ icon:'play',iconOnly:true,class:'icon-button' });
        const bar = el('progress',{ max:1,value:0,'aria-label':t('playbackPosition') });
        mini.append(el('div',{class:'profile-mini-info'},controls,playing),elapsed,
            miniNext,
            button(t('musicPlayer'),() => showPlayer(active,context,false),{ icon:'up',iconOnly:true,class:'icon-button' }),bar);
        const older = button(t('loadOlder'),async () => {
            older.disabled = true;
            try { await context.older(); paint(); }
            catch (error) { notify(errorText(error)); }
            finally { older.disabled = false; }
        },{ class:'text-button' });
        root.replaceChildren(el('div',{ class:'profile-tab-head' },el('h3',{},t('profileSharedMusic')),
            button(t('musicSearch'),() => { search.hidden = !search.hidden; if (!search.hidden) search.focus(); else { search.value=''; paint(); } },
                { icon:'search',iconOnly:true,class:'icon-button' })),search,list,older,feedback,mini);
        function paint() {
            if (!root.isConnected) return;
            const term = search.value.trim().toLocaleLowerCase(lang());
            const tracks = context.tracks().filter(track => [track.title,track.artist].join(' ').toLocaleLowerCase(lang()).includes(term));
            list.replaceChildren(...(tracks.length ? tracks.map(track => el('button',{ type:'button',class:'profile-track-row',
                'data-track':track.id,onclick:() => {
                    if (source===context && active?.id===track.id) { toggle(); return; }
                    source = context;
                    queue = tracks;
                    view = update;
                    play(track).catch(report);
                } },coverImage(),displayInfo(track),el('time',{ class:'muted',dir:'ltr' },clock(track.duration || NaN)),
                el('span',{ class:'profile-track-glyph' },icon('play',21)))) : [el('p',{ class:'muted',role:'status' },t(context.read ? 'musicEmpty' : 'loading'))]));
            older.hidden = !context.read || !context.hasOlder();
            update();
        }
        function update() {
            if (!root.isConnected) return;
            const current = source===context && active;
            mini.hidden = !current;
            for (const row of list.querySelectorAll('[data-track]')) {
                const isPlaying = current?.id===row.dataset.track && Boolean(objectUrl) && !audio.paused;
                row.classList.toggle('is-playing',Boolean(isPlaying));
                const glyph = row.lastElementChild;
                if (glyph.dataset.playing!==String(Boolean(isPlaying))) {
                    glyph.dataset.playing = String(Boolean(isPlaying));
                    glyph.replaceChildren(icon(isPlaying ? 'waveform' : 'play',21));
                }
            }
            if (!current) return;
            feedback.textContent = notice;
            miniNext.disabled = !repeat && !shuffle && queue.at(-1)?.id===current.id;
            controls.disabled = Boolean(loading);
            playing.textContent = current.title;
            const duration = (objectUrl && audio.duration) || current.duration;
            elapsed.textContent = clock(audio.currentTime)+' / '+clock(duration || NaN);
            bar.value = Number.isFinite(duration) && duration>0 ? audio.currentTime/duration : 0;
            paintToggle(controls,Boolean(objectUrl) && !audio.paused);
        }
        view = update;
        paint();
        return paint;
    }

    function paintToggle(control,playing) {
        const symbol = playing ? 'pause' : 'play';
        if (control.dataset.symbol === symbol) return;
        control.dataset.symbol = symbol;
        const label = t(playing ? 'musicPause' : 'playMedia');
        control.setAttribute('aria-label',label);
        control.title = label;
        control.replaceChildren(icon(symbol,22));
    }

    async function showLibrary(context) {
        source = context;
        const owner = account();
        const filters = el('div',{ class:'music-filters' });
        const list = el('div',{ class:'music-list' });
        const status = el('p',{ class:'muted',role:'status' });
        const search = searchInput(t('musicSearch'),{ oninput:() => paint() });
        const searchBox = el('div',{ class:'search-box' },icon('search',19),search);
        const miniTitle = el('button',{ type:'button',class:'music-mini-title',onclick:() => showPlayer(active,context,false) });
        const miniToggle = button(t('playMedia'),toggle,{ icon:'play',iconOnly:true,class:'icon-button' });
        const miniNext = button(t('next'),() => step(1),{ icon:'nextTrack',iconOnly:true,class:'icon-button' });
        const mini = el('footer',{ class:'music-mini',hidden:true },miniTitle,miniToggle,
            miniNext,
            button(t('musicPlayer'),() => showPlayer(active,context,false),{ icon:'up',iconOnly:true,class:'icon-button' }),
            el('progress',{ max:1,value:0,'aria-label':t('playbackPosition') }));
        const older = context.older ? button(t('loadOlder'),async () => {
            older.disabled = true;
            try { await context.older(); paint(); }
            catch (error) { status.textContent = errorText(error); }
            finally { older.disabled = false; }
        },{ class:'button' }) : null;
        const panel = el('section',{ class:'music-library' },searchBox,filters,status,list,older,mini);
        let mode = context.saved ? 'saved' : 'all', favorites = [], currentMini, renderedActive;

        function paint() {
            if (!panel.isConnected) return;
            const inputs = mode === 'saved' ? favorites : context.tracks();
            const term = search.value.trim().toLocaleLowerCase(lang());
            const tracks = inputs.filter(track => [track.title,track.artist,track.sender].join(' ').toLocaleLowerCase(lang()).includes(term));
            tracks.sort(mode === 'sender' ? (a,b) => a.sender.localeCompare(b.sender,lang()) || b.created-a.created :
                (a,b) => b.created-a.created);
            queue = tracks;
            renderedActive = active?.id;
            list.replaceChildren(...tracks.map(track => el('article',{ class:'music-row','data-playing':track.id===active?.id ? 'true' : null },
                el('button',{ type:'button',class:'music-row-track',onclick:() => showPlayer(track,context) },
                    coverImage(),el('span',{ class:'truncate' },displayInfo(track),
                        el('small',{ class:'muted',dir:'auto' },track.sender)),
                    el('time',{ class:'muted',dir:'ltr' },clock(track.duration || NaN))),
                button(t('more'),() => openActions(track),{ icon:'more',iconOnly:true,class:'icon-button' }))));
            const count = new Intl.NumberFormat(lang()).format(tracks.length);
            status.textContent = tracks.length ? t(tracks.length===1 ? 'musicOneTrack' : 'musicCount').replace('{count}',count) : t('musicEmpty');
            if (older) older.hidden = mode === 'saved' || !context.hasOlder();
        }

        view = () => {
            if (!panel.isConnected) return;
            const inLibrary = active && [...context.tracks(),...favorites].some(track => track.id===active.id);
            mini.hidden = !inLibrary;
            if (!inLibrary) return;
            if (renderedActive !== active.id) paint();
            if (currentMini !== active.id) {
                currentMini = active.id;
                miniTitle.replaceChildren(coverImage(),displayInfo(active));
            }
            paintToggle(miniToggle,!audio.paused && Boolean(objectUrl));
            miniNext.disabled = !queue.length || (!repeat && !shuffle && queue.at(-1)?.id===active.id);
            mini.querySelector('progress').value = Number.isFinite(audio.duration) && audio.duration>0 ? audio.currentTime/audio.duration : 0;
        };
        if (!context.saved) {
            for (const [key,label] of [['all','musicAll'],['sender','musicBySender'],['saved','musicFavorites']]) {
                filters.append(el('button',{ type:'button','aria-pressed':String(key === mode),onclick:event => {
                    mode = key;
                    for (const control of filters.children) control.setAttribute('aria-pressed',String(control === event.currentTarget));
                    paint();
                } },t(label)));
            }
        } else filters.hidden = true;
        present(t(context.saved ? 'savedMusic' : 'sharedMusic'),panel,'sheet music-sheet');
        refreshLibrary = paint;
        paint();
        view();
        try {
            favorites = await savedTracks(owner);
            if (panel.isConnected) { paint(); view?.(); }
        } catch { if (panel.isConnected && mode === 'saved') status.textContent = t('musicStorage'); }
    }

    return {
        clear,mountMini,showPlayer,showLibrary,profileList,refresh:() => refreshLibrary?.(),
        card(track,context) {
            return el('button',{ type:'button',class:'music-card',onclick:() => showPlayer(track,context) },
                el('span',{ class:'music-card-cover' },coverImage(),el('span',{ class:'music-card-play','aria-hidden':'true' },icon('play',20))),
                el('span',{class:'music-card-info'},displayInfo(track),el('small',{ class:'muted',dir:'ltr' },clock(track.duration || NaN))),
                icon('waveform',20));
        },
        save(track) {
            const owner = account();
            return (async () => {
                if (!owner || await isTrackSaved(owner,track.id)) return;
                await saveTrack(owner,track);
                if (account() === owner) notify(t('musicSaved'));
            })().catch(() => { if (account() === owner) notify(t('musicStorage')); });
        },
    };
}
