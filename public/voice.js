import { t } from './i18n.js?v=33';
import { el,button } from './ui.js?v=33';

let playing;
const voiceRates = [1,1.25,1.5,2];
let preferredRate = Number(localStorage.getItem('gap-voice-rate') ?? 1);
if (!voiceRates.includes(preferredRate)) preferredRate = 1;

function timerText(seconds) {
    const whole = Math.max(0,Math.floor(seconds));
    return Math.floor(whole / 60) + ':' + String(whole % 60).padStart(2,'0');
}

function waveform(peaks) {
    const values = Array.isArray(peaks) && peaks.length ? peaks.slice(0,40) :
        Array.from({ length:36 },(_,index) => 0.18 + (index * 19 % 11) / 35);
    const bars = values.map(value => {
        const level = Number.isFinite(value) ? Math.min(7,Math.max(1,Math.round(value*7))) : 1;
        return el('i',{ class:'wave-bar level-' + level });
    });
    return { node:el('div',{ class:'voice-wave','aria-hidden':'true' },...bars),bars };
}

export function voicePlayer(url, metadata = {}) {
    const audio = el('audio',{ src:url,preload:'metadata' });
    audio.playbackRate = preferredRate;
    const trace = waveform(metadata.peaks);
    const durationHint = Number.isFinite(metadata.duration) ? Math.min(120,metadata.duration) : 0;
    const seek = el('input',{ class:'voice-seek',type:'range',min:0,max:1000,step:1,value:0,disabled:true,
        'aria-label':t('seekVoice') });
    const clock = el('span',{ class:'voice-time' },timerText(durationHint));
    const rate = button(preferredRate+'×',() => {
        preferredRate = voiceRates[(voiceRates.indexOf(audio.playbackRate)+1)%voiceRates.length];
        localStorage.setItem('gap-voice-rate',String(preferredRate));
        updateRate();
    },{ class:'voice-rate' });
    function updateRate() {
        audio.playbackRate = preferredRate;
        rate.textContent = preferredRate+'×';
        rate.setAttribute('aria-label',t('voiceSpeed')+' '+rate.textContent);
    }
    updateRate();
    const display = (elapsed = false) => {
        const seconds = Number.isFinite(audio.duration) && audio.duration>0 ? audio.duration : durationHint;
        const current = seconds ? Math.min(1,audio.currentTime/seconds) : 0;
        seek.disabled = !seconds;
        seek.value = Math.round(current*1000);
        trace.bars.forEach((bar,index) => bar.classList.toggle('played',index/trace.bars.length < current));
        clock.textContent = timerText(elapsed ? audio.currentTime : seconds);
    };
    const control = button(t('playVoice'),async () => {
        if (!audio.paused) { audio.pause(); return; }
        if (playing && playing !== audio) playing.pause();
        updateRate();
        try { await audio.play(); }
        catch { root.classList.add('voice-error'); }
    },{ class:'voice-play icon-button',icon:'play',iconOnly:true });
    const root = el('div',{ class:'voice-player' },audio,control,
        el('div',{ class:'voice-summary' },el('div',{ class:'voice-progress' },trace.node,seek),
            el('div',{ class:'voice-bottom' },clock,rate)));
    for (const [name,text,style] of [['play','pauseVoice','is-playing'],['pause','playVoice',''],['ended','playVoice','']]) {
        audio.addEventListener(name,() => {
            if (name==='play') playing = audio;
            else if (playing===audio) playing = undefined;
            control.classList.toggle('is-playing',Boolean(style));
            control.setAttribute('aria-label',t(text));
            control.title = t(text);
            display(name==='play' || name==='pause');
        });
    }
    audio.addEventListener('loadedmetadata',() => display());
    audio.addEventListener('timeupdate',() => { if (!audio.paused) display(true); });
    seek.addEventListener('input',() => {
        const duration = Number.isFinite(audio.duration) ? audio.duration : durationHint;
        if (!duration) return;
        try { audio.currentTime = duration * Number(seek.value)/1000; display(true); }
        catch { /* Some voice containers do not expose seekable ranges until playback. */ }
    });
    return root;
}

function peakSummary(values) {
    if (!values.length) return [];
    const size = 38;
    return Array.from({ length:size },(_,index) => {
        const start = Math.floor(index * values.length / size);
        const end = Math.max(start+1,Math.floor((index+1) * values.length / size));
        return Math.max(.1,...values.slice(start,end));
    });
}

export async function captureVoice({ valid,send,onClose,onError }) {
    const stream = await navigator.mediaDevices.getUserMedia({ audio:true });
    const stopTracks = () => stream.getTracks().forEach(track => track.stop());
    if (!valid()) { stopTracks(); return null; }

    let recorder;
    try {
        const supported = ['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus']
            .find(type => MediaRecorder.isTypeSupported(type));
        recorder = supported ? new MediaRecorder(stream,{ mimeType:supported }) : new MediaRecorder(stream);
    } catch (error) {
        stopTracks();
        throw error;
    }

    let audioContext;
    let analyser;
    try {
        audioContext = new AudioContext();
        analyser = audioContext.createAnalyser();
        analyser.fftSize = 256;
        audioContext.createMediaStreamSource(stream).connect(analyser);
        audioContext.resume().catch(() => {});
    } catch { /* The voice recorder can work without a live level meter. */ }

    const chunks = [];
    const peaks = [];
    const samples = new Uint8Array(256);
    let elapsed = 0;
    let since = performance.now();
    let closed = false;
    let sendExplicitly = false;
    let previewUrl = '';
    let file;
    let metadata;
    const trace = waveform(Array.from({ length:25 },() => .1));
    const clock = el('span',{ class:'voice-time' },'0:00');
    const dot = el('span',{ class:'voice-dot','aria-hidden':'true' });
    const showTime = () => {
        const active = elapsed + (since === null ? 0 : performance.now()-since);
        clock.textContent = timerText(active/1000);
        return active;
    };
    const finish = () => {
        if (since !== null) { elapsed += performance.now()-since; since = null; }
        if (recorder.state !== 'inactive') recorder.stop();
    };
    const root = el('div',{ class:'record-strip',role:'group','aria-label':t('voice') });
    const cancel = () => {
        if (closed) return;
        closed = true;
        finish();
        stopTracks();
        clearInterval(interval);
        clearTimeout(deadline);
        if (audioContext?.state !== 'closed') audioContext?.close().catch(() => {});
        root.querySelector('audio')?.pause();
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        onClose();
    };
    const sendNow = async () => {
        if (!file || closed) return;
        sendButton.disabled = true;
        try {
            await send(file,metadata);
            cancel();
        } catch (error) {
            sendButton.disabled = false;
            onError(error);
        }
    };
    const playPause = el('span');
    const pause = button(t('pauseRecording'),() => {
        if (recorder.state === 'recording') {
            elapsed += performance.now()-since;
            since = null;
            recorder.pause();
            root.classList.add('voice-paused');
            pause.setAttribute('aria-label',t('resumeRecording'));
            pause.title = t('resumeRecording');
        } else if (recorder.state === 'paused') {
            since = performance.now();
            recorder.resume();
            root.classList.remove('voice-paused');
            pause.setAttribute('aria-label',t('pauseRecording'));
            pause.title = t('pauseRecording');
        }
    },{ class:'icon-button voice-pause',icon:'pause',iconOnly:true });
    playPause.append(pause);
    const stop = button(t('previewVoice'),finish,{ class:'icon-button voice-stop',icon:'stop',iconOnly:true });
    const cancelButton = button(t('cancel'),cancel,{ class:'text-button' });
    const sendButton = button(t('send'),() => {
        if (file) sendNow();
        else { sendExplicitly = true; finish(); }
    },{ class:'send-button icon-button',icon:'plane',iconOnly:true });

    const interval = setInterval(() => {
        if (recorder.state !== 'recording') return;
        const active = showTime();
        if (analyser) {
            analyser.getByteTimeDomainData(samples);
            const sum = samples.reduce((total,sample) => total + ((sample-128)/128)**2,0);
            const peak = Math.min(1,Math.max(.1,Math.sqrt(sum/samples.length)*5));
            peaks.push(peak);
            const recent = peaks.slice(-trace.bars.length);
            trace.bars.forEach((bar,index) => {
                const level = recent[recent.length-trace.bars.length+index] ?? .1;
                bar.className = 'wave-bar level-' + Math.min(7,Math.max(1,Math.round(level*7)));
            });
        }
        if (active >= 60000) finish();
    },110);
    const deadline = setTimeout(finish,120000);
    recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
    recorder.onerror = () => { cancel(); onError(new Error('voiceError')); };
    recorder.onstop = () => {
        stopTracks();
        clearInterval(interval);
        clearTimeout(deadline);
        if (audioContext?.state !== 'closed') audioContext?.close().catch(() => {});
        if (closed) return;
        if (!chunks.length) { cancel(); onError(new Error('voiceError')); return; }
        const type = recorder.mimeType;
        const extension = type.startsWith('audio/mp4') ? 'm4a' : type.startsWith('audio/ogg') ? 'ogg' : 'webm';
        file = new File(chunks,'voice.' + extension,{ type });
        metadata = { duration:Math.max(.2,elapsed/1000),peaks:peakSummary(peaks) };
        previewUrl = URL.createObjectURL(file);
        root.replaceChildren(voicePlayer(previewUrl,metadata),cancelButton,sendButton);
        if (sendExplicitly) sendNow();
    };
    try { recorder.start(250); }
    catch (error) { cancel(); throw error; }
    root.append(el('div',{ class:'record-clock' },dot,clock),trace.node,cancelButton,playPause,stop,sendButton);
    return { node:root,cancel };
}

