import { t, errorText } from './i18n.js?v=33';
import { el, button, field } from './ui.js?v=33';

export function createPlaybackPanel(room,api,tab,initialOwner,ios,loadAttachment,initialMessage=null) {
    const mediaSlot = el('div',{ class:'playback-screen' });
    const notice = el('p',{ class:'muted fine',role:'status' });
    const gate = button(t('enablePlayback'),() => {
        autoplayBlocked = false;
        if (mediaError && state) { loadMedia(); return; }
        if (gain && audioContext.state !== 'running') audioContext.resume().catch(() => {});
        synchronize();
    },{ class:'button primary' });
    const toggle = button(t('playMedia'),() => send('toggle',{ playing:!state?.playing }));
    const end = button(t('endPlayback'),() => send('end'),{ class:'button danger' });
    const seek = el('input',{ type:'range',min:0,max:0,step:1,value:0,disabled:true,
        onchange:event => send('seek',{ position:Number(event.target.value)*1000 }) });
    const volume = el('input',{ type:'range',min:0,max:100,step:1,value:100,
        onchange:event => send('volume',{ volume:Number(event.target.value) }) });
    const elapsed = el('output',{ dir:'ltr' });
    const controls = el('div',{ class:'stack playback-controls' },
        el('label',{ class:'field' },el('span',{},t('playbackPosition')),seek),
        el('label',{ class:'field' },el('span',{},t('sharedVolume')),volume),
        el('div',{ class:'actions' },toggle,end));
    const source = el('form',{ class:'stack',onsubmit:event => {
        event.preventDefault();
        const data = Object.fromEntries(new FormData(event.currentTarget));
        send('start',data);
    } },el('label',{ class:'field' },el('span',{},t('mediaKind')),el('select',{ name:'kind' },
        el('option',{ value:'video' },t('watchFilm')),el('option',{ value:'audio' },t('listenMusic')))),
        field(t('mediaLink'),'url',{ type:'url',maxlength:2048,dir:'ltr',placeholder:'https://' }),
        el('button',{ type:'submit',class:'button primary' },t('startPlayback')));
    const root = el('div',{ class:'stack playback-panel' },mediaSlot,notice,elapsed,gate,controls,source);
    let player, state, timer, ticker, pollPending, lastPoll = -Infinity, disposed, busy;
    let owner = initialOwner, autoplayBlocked = false, mediaError = false, playPending = false;
    let audioContext, gain, audioSource, attachmentRequest, attachmentUrl;
    const Audio = ios && (window.AudioContext || window.webkitAudioContext);
    let positionAt = 0, requestSerial = 0, lastApplied = 0;

    gate.hidden = true;
    source.hidden = !owner;
    controls.hidden = true;
    notice.textContent = t('loading');

    function targetPosition() {
        return (state.position + (state.playing ? performance.now()-positionAt : 0)) / 1000;
    }

    function synchronize() {
        if (!player || !state || document.hidden || disposed || mediaError) return;
        const duration = Number.isFinite(player.duration) ? player.duration : Infinity;
        const now = Math.max(0,Math.min(duration,targetPosition()));
        elapsed.textContent = new Date(now*1000).toISOString().slice(11,19);
        if (!seek.matches(':active') && document.activeElement !== seek) seek.value = String(Math.floor(now));
        if (player.readyState >= 1 && Math.abs(player.currentTime-now) > (state.playing ? 1.25 : .25)) {
            player.currentTime = now;
        }
        if (gain) gain.gain.value = state.volume/100;
        else player.volume = state.volume/100;
        player.muted = state.volume === 0;
        if (!state.playing || now >= duration) {
            if (!player.paused) player.pause();
            gate.hidden = true;
            if (owner && state.playing && now >= duration) send('end');
            return;
        }
        if (gain && audioContext.state !== 'running') {
            gate.hidden = false;
            return;
        }
        if (!player.paused || autoplayBlocked || playPending) return;
        const playing = player;
        playPending = true;
        playing.play().then(() => {
            if (player === playing) gate.hidden = true;
        }).catch(error => {
            if (player === playing && error.name === 'NotAllowedError') {
                autoplayBlocked = true;
                gate.hidden = false;
            }
        }).finally(() => {
            if (player === playing) playPending = false;
        });
    }

    function clearPlayer() {
        attachmentRequest?.abort();
        attachmentRequest = null;
        if (attachmentUrl) URL.revokeObjectURL(attachmentUrl);
        attachmentUrl = null;
        if (!player) return;
        audioSource?.disconnect();
        gain?.disconnect();
        audioSource = gain = null;
        player.pause();
        player.removeAttribute('src');
        player.load();
        player = null;
        mediaSlot.replaceChildren();
        gate.hidden = true;
    }

    async function loadMedia(useGain = Boolean(Audio && state.message)) {
        clearPlayer();
        playPending = mediaError = autoplayBlocked = false;
        seek.disabled = true;
        const node = el(state.kind === 'audio' ? 'audio' : 'video',
            { playsinline:true,'webkit-playsinline':true,preload:'auto',disablepictureinpicture:true,disableremoteplayback:true });
        player = node;
        if (useGain) {
            try {
                audioContext ??= new Audio();
                gain = audioContext.createGain();
                audioSource = audioContext.createMediaElementSource(node);
                audioSource.connect(gain);
                gain.connect(audioContext.destination);
            } catch {
                loadMedia(false);
                return;
            }
        }
        node.addEventListener('loadedmetadata',() => {
            if (node !== player) return;
            seek.disabled = !Number.isFinite(node.duration);
            seek.max = seek.disabled ? 0 : Math.floor(node.duration);
            synchronize();
        });
        node.addEventListener('error',() => {
            if (node !== player) return;
            if (useGain) {
                loadMedia(false);
                showNotice();
                return;
            }
            mediaError = true;
            gate.hidden = false;
            showNotice();
        });
        node.addEventListener('ended',() => {
            if (node === player && owner && state?.playing) send('end');
        });
        if (state.kind === 'audio') mediaSlot.append(el('div',{ class:'playback-audio' },t('listenMusic')));
        mediaSlot.append(node);
        if (state.message) {
            const request = new AbortController();
            attachmentRequest = request;
            mediaSlot.setAttribute('aria-busy','true');
            try {
                const blob = await loadAttachment(state.message,request.signal);
                if (request.signal.aborted || player!==node) return;
                attachmentUrl = URL.createObjectURL(blob);
                node.src = attachmentUrl;
            } catch {
                if (request.signal.aborted || player!==node) return;
                mediaError = true;
                gate.hidden = false;
                showNotice();
            } finally { if (player===node) mediaSlot.removeAttribute('aria-busy'); }
        } else node.src = state.url;
    }

    function showNotice() {
        const label = mediaError ? 'unsupportedPlayback' : state ? owner ? 'controllingPlayback' : 'followingPlayback' : 'noPlayback';
        notice.textContent = t(label) + (!mediaError && state && ios && !gain ? ' '+t('localVolume') : '');
    }

    function show(result,latency) {
        owner = result.owner;
        const next = result.media;
        const replaced = next?.id !== state?.id;
        state = next;
        positionAt = performance.now() - latency/2;
        source.hidden = !owner;
        controls.hidden = !owner || !state;
        elapsed.hidden = !state;
        if (replaced) {
            if (state) loadMedia();
            else clearPlayer();
        }
        if (!state) mediaError = false;
        showNotice();
        if (state) {
            if (!volume.matches(':active') && document.activeElement !== volume) volume.value = String(state.volume);
            toggle.textContent = t(state.playing ? 'pauseMedia' : 'playMedia');
            synchronize();
        }
    }

    async function request(action,changes = {}) {
        const serial = ++requestSerial;
        const start = performance.now();
        const result = await api('groupPlayback',{ room,tab,action,...changes });
        if (!disposed && !document.hidden && serial > lastApplied) {
            lastApplied = serial;
            show(result,performance.now()-start);
        }
    }

    function refresh(force = false) {
        if (disposed || document.hidden || busy || pollPending || (!force && performance.now()-lastPoll < 1000)) return;
        lastPoll = performance.now();
        pollPending = request('watch').catch(error => {
            if (!disposed) notice.textContent = errorText(error);
            if (['watchOwnerMissing','groupClosed','missing'].includes(error.message)) dispose();
        }).finally(() => { pollPending = null; });
    }

    async function send(action,changes = {}) {
        if (!owner || busy || disposed) return;
        busy = true;
        try {
            await request(action,{ ...changes,...(state ? { media:state.id } : {}) });
            if (action === 'start') source.reset();
        } catch (error) {
            if (!disposed) notice.textContent = errorText(error);
        } finally { busy = false; }
    }

    function leave() {
        player?.pause();
        lastApplied = ++requestSerial;
        api('groupPlayback',{ room,tab,action:'leave' },{},{ keepalive:true }).catch(() => {});
    }

    function visibility() {
        if (document.hidden) leave();
        else refresh(true);
    }

    function start() {
        if (initialMessage && owner) send('start',initialMessage);
        else refresh(true);
        timer = setInterval(refresh,5500);
        ticker = setInterval(synchronize,900);
        document.addEventListener('visibilitychange',visibility);
        window.addEventListener('pagehide',leave);
    }

    function dispose() {
        if (disposed) return;
        disposed = true;
        clearInterval(timer);
        clearInterval(ticker);
        document.removeEventListener('visibilitychange',visibility);
        window.removeEventListener('pagehide',leave);
        leave();
        clearPlayer();
        if (audioContext) audioContext.close().catch(() => {});
        source.hidden = controls.hidden = true;
    }
    return { root,start,dispose,refresh };
}
