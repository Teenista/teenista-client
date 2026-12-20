import { t } from './i18n.js?v=33';
import { button,el,icon } from './ui.js?v=33';

export const photoTypes = 'image/*,.heic,.heif';

export async function decodePhoto(file) {
    if (!file?.size) throw new Error('avatarInvalid');
    if (file.size > 35_000_000) throw new Error('large');
    if (!file.type.startsWith('image/') && !/\.(jpe?g|png|gif|webp|avif|heic|heif|bmp)$/i.test(file.name)) {
        throw new Error('avatarInvalid');
    }
    try {
        return await createImageBitmap(file,{ imageOrientation:'from-image' });
    } catch {
        const url = URL.createObjectURL(file);
        try {
            const image = new Image();
            await new Promise((resolve,reject) => {
                image.onload = resolve;
                image.onerror = reject;
                image.src = url;
            });
            return image;
        } catch { throw new Error('photoDecode'); }
        finally { URL.revokeObjectURL(url); }
    }
}

export async function encodeJpeg(canvas,limit) {
    for (const quality of [.91,.79,.64,.48,.34,.23]) {
        const blob = await new Promise(resolve => canvas.toBlob(resolve,'image/jpeg',quality));
        if (blob?.size && blob.size <= limit) return blob;
    }
    throw new Error('large');
}

export async function photoStage(file,{ crop = false } = {}) {
    const source = await decodePhoto(file);
    const canvas = el('canvas',{ class:'studio-image',role:'img','aria-label':t('photoPreview') });
    const dimensions = { width:source.width,height:source.height };
    // Keep an orientation-corrected working copy so the device can release the original bitmap.
    const working = document.createElement('canvas');
    const scale = Math.min(1,1920/Math.max(dimensions.width,dimensions.height));
    working.width = Math.max(1,Math.round(dimensions.width*scale));
    working.height = Math.max(1,Math.round(dimensions.height*scale));
    working.getContext('2d').drawImage(source,0,0,working.width,working.height);
    source.close?.();
    const full = { x:0,y:0,w:1,h:1 };
    const strokes = [];
    let angle = 0, mirror = false, light = 100, frame = 0, cropBox = full, mode = '', drag;
    const clamp = (value,min,max) => Math.min(max,Math.max(min,value));
    const size = () => angle%2 ? [working.height,working.width] : [working.width,working.height];
    function draw(target,maxSide,showCrop = false) {
        const [wide,tall] = size();
        const bounds = showCrop ? full : cropBox;
        const width = wide*bounds.w, height = tall*bounds.h;
        const ratio = Math.min(1,maxSide/Math.max(width,height));
        const pixelsWide = Math.max(1,Math.round(width*ratio)), pixelsHigh = Math.max(1,Math.round(height*ratio));
        if (target.width !== pixelsWide) target.width = pixelsWide;
        if (target.height !== pixelsHigh) target.height = pixelsHigh;
        const context = target.getContext('2d',{ alpha:false,willReadFrequently:true });
        context.fillStyle = '#14191f';
        context.fillRect(0,0,target.width,target.height);
        context.save();
        context.scale(target.width/width,target.height/height);
        context.translate(wide*(.5-bounds.x),tall*(.5-bounds.y));
        context.scale(mirror ? -1 : 1,1);
        context.rotate(angle*Math.PI/2);
        context.drawImage(working,-working.width/2,-working.height/2);
        context.restore();
        if (light !== 100) {
            const image = context.getImageData(0,0,target.width,target.height);
            for (let i=0;i<image.data.length;i+=4) {
                for (let channel=0;channel<3;channel++) image.data[i+channel] *= light/100;
            }
            context.putImageData(image,0,0);
        }
        context.save();
        context.scale(target.width/width,target.height/height);
        context.translate(-wide*bounds.x,-tall*bounds.y);
        context.lineJoin = context.lineCap = 'round';
        for (const stroke of strokes) {
            const first = stroke.points[0];
            context.strokeStyle = context.fillStyle = stroke.color;
            context.lineWidth = Math.max(1,stroke.width*Math.min(wide,tall));
            context.beginPath();
            if (stroke.points.length === 1) {
                context.arc(first.x*wide,first.y*tall,context.lineWidth/2,0,2*Math.PI);
                context.fill();
            } else {
                context.moveTo(first.x*wide,first.y*tall);
                for (const point of stroke.points.slice(1)) context.lineTo(point.x*wide,point.y*tall);
                context.stroke();
            }
        }
        context.restore();
        if (showCrop) drawCropGuide(context,target.width,target.height);
    }
    function drawCropGuide(context,width,height) {
        const x = cropBox.x*width, y = cropBox.y*height, w = cropBox.w*width, h = cropBox.h*height;
        const line = Math.max(1,Math.min(width,height)/250);
        context.fillStyle = '#090816a3';
        context.fillRect(0,0,width,y);
        context.fillRect(0,y+h,width,height-y-h);
        context.fillRect(0,y,x,h);
        context.fillRect(x+w,y,width-x-w,h);
        context.strokeStyle = '#f9f6ff';
        context.lineWidth = line;
        context.strokeRect(x,y,w,h);
        context.strokeStyle = '#ffffff88';
        context.beginPath();
        for (const fraction of [1/3,2/3]) {
            context.moveTo(x+w*fraction,y);
            context.lineTo(x+w*fraction,y+h);
            context.moveTo(x,y+h*fraction);
            context.lineTo(x+w,y+h*fraction);
        }
        context.stroke();
        context.strokeStyle = '#ebd6ff';
        context.lineWidth = line*3;
        context.beginPath();
        for (const horizontal of [0,1]) for (const vertical of [0,1]) {
            const left = x+w*horizontal, top = y+h*vertical;
            context.moveTo(left+(horizontal ? -1 : 1)*Math.min(w/4,18*line),top);
            context.lineTo(left,top);
            context.lineTo(left,top+(vertical ? -1 : 1)*Math.min(h/4,18*line));
        }
        context.stroke();
    }
    function queue() {
        if (frame) return;
        frame = requestAnimationFrame(() => { frame = 0; draw(canvas,720,mode==='crop'); });
    }
    draw(canvas,720);
    const cropControl = crop ? button(t('freeCrop'),() => setMode(mode==='crop' ? '' : 'crop')) : null;
    const pen = crop ? button(t('drawPhoto'),() => setMode(mode==='ink' ? '' : 'ink')) : null;
    const color = el('input',{ type:'color',value:'#c6a9ff','aria-label':t('penColor') });
    const width = el('input',{ type:'range',min:2,max:22,value:6,'aria-label':t('penWidth') });
    const undo = button(t('undoStroke'),() => { strokes.pop(); undo.disabled = !strokes.length; queue(); });
    undo.disabled = true;
    const inkTools = el('div',{ class:'studio-mode-tools',hidden:true },color,width,undo);
    const cropTools = el('div',{ class:'studio-mode-tools',hidden:true },
        button(t('squareCrop'),() => {
            const [w,h] = size(), side = Math.min(w,h);
            cropBox = { x:(1-side/w)/2,y:(1-side/h)/2,w:side/w,h:side/h };
            queue();
        }),button(t('resetCrop'),() => { cropBox = full; queue(); }));
    function setMode(next) {
        mode = next;
        drag = undefined;
        canvas.dataset.mode = mode;
        canvas.tabIndex = mode === 'crop' ? 0 : -1;
        cropControl.setAttribute('aria-pressed',String(mode==='crop'));
        pen.setAttribute('aria-pressed',String(mode==='ink'));
        inkTools.hidden = mode !== 'ink';
        cropTools.hidden = mode !== 'crop';
        queue();
    }
    function remap(transform) {
        const a = transform({ x:cropBox.x,y:cropBox.y });
        const b = transform({ x:cropBox.x+cropBox.w,y:cropBox.y+cropBox.h });
        cropBox = { x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),w:Math.abs(b.x-a.x),h:Math.abs(b.y-a.y) };
        for (const stroke of strokes) stroke.points = stroke.points.map(transform);
        queue();
    }
    const tools = el('div',{ class:'studio-tools' },cropControl,pen,
        button(t('rotatePhoto'),() => { angle = (angle+(mirror ? 3 : 1))%4; remap(({x,y}) => ({x:1-y,y:x})); }),
        button(t('mirrorPhoto'),() => { mirror = !mirror; remap(({x,y}) => ({x:1-x,y})); }),
        crop ? cropTools : null,crop ? inkTools : null,
        el('label',{ class:'studio-brightness' },icon('spark',16),
            el('input',{ type:'range',min:60,max:145,value:100,'aria-label':t('brightnessPhoto'),
                oninput:event => { light = Number(event.target.value); queue(); } })));
    if (crop) {
        setMode('');
        const pointAt = event => {
            const box = canvas.getBoundingClientRect();
            const ratio = Math.min(box.width/canvas.width,box.height/canvas.height);
            const w = canvas.width*ratio, h = canvas.height*ratio;
            return { x:clamp((event.clientX-box.left-(box.width-w)/2)/w,0,1),
                y:clamp((event.clientY-box.top-(box.height-h)/2)/h,0,1),w,h };
        };
        canvas.addEventListener('pointerdown',event => {
            if (!mode || drag || event.button!==0) return;
            const point = pointAt(event);
            const old = cropBox;
            drag = { id:event.pointerId,point,old };
            canvas.setPointerCapture(event.pointerId);
            if (mode === 'ink') {
                const stroke = { color:color.value,width:Number(width.value)/500,points:[] };
                drag.stroke = stroke;
                strokes.push(stroke);
                undo.disabled = false;
            } else {
                const edge = (value,start,span,pixels) => {
                    if (Math.abs(value-start)*pixels <= 23) return -1;
                    if (Math.abs(value-start-span)*pixels <= 23) return 1;
                    return 0;
                };
                drag.horizontal = edge(point.x,old.x,old.w,point.w);
                drag.vertical = edge(point.y,old.y,old.h,point.h);
                drag.outside = !drag.horizontal && !drag.vertical &&
                    (point.x<old.x || point.x>old.x+old.w || point.y<old.y || point.y>old.y+old.h);
            }
            move(event);
        });
        function move(event) {
            if (drag?.id !== event.pointerId) return;
            const { x,y } = pointAt(event);
            const { point,old,horizontal,vertical,stroke,outside } = drag;
            if (stroke) {
                stroke.points.push({ x:old.x+x*old.w,y:old.y+y*old.h });
            } else if (outside) {
                if (Math.abs(x-point.x)>=.035 && Math.abs(y-point.y)>=.035) {
                    cropBox = { x:Math.min(x,point.x),y:Math.min(y,point.y),w:Math.abs(x-point.x),h:Math.abs(y-point.y) };
                }
            } else if (!horizontal && !vertical) {
                cropBox = { ...old,x:clamp(old.x+x-point.x,0,1-old.w),y:clamp(old.y+y-point.y,0,1-old.h) };
            } else {
                const left = horizontal<0 ? clamp(x,0,old.x+old.w-.035) : old.x;
                const right = horizontal>0 ? clamp(x,old.x+.035,1) : old.x+old.w;
                const top = vertical<0 ? clamp(y,0,old.y+old.h-.035) : old.y;
                const bottom = vertical>0 ? clamp(y,old.y+.035,1) : old.y+old.h;
                cropBox = { x:left,y:top,w:right-left,h:bottom-top };
            }
            queue();
        }
        canvas.addEventListener('pointermove',move);
        for (const event of ['pointerup','pointercancel','lostpointercapture']) {
            canvas.addEventListener(event,event => { if (drag?.id === event.pointerId) drag = undefined; });
        }
        canvas.addEventListener('keydown',event => {
            const delta = { ArrowLeft:[-.02,0],ArrowRight:[.02,0],ArrowUp:[0,-.02],ArrowDown:[0,.02] }[event.key];
            if (mode!=='crop' || !delta) return;
            event.preventDefault();
            const { x,y,w,h } = cropBox;
            cropBox = event.shiftKey ? { x,y,w:clamp(w+delta[0],.035,1-x),h:clamp(h+delta[1],.035,1-y) } :
                { x:clamp(x+delta[0],0,1-w),y:clamp(y+delta[1],0,1-h),w,h };
            queue();
        });
    }
    return {
        canvas,tools,
        async jpeg(maxSide,limit) {
            const output = document.createElement('canvas');
            draw(output,maxSide);
            return encodeJpeg(output,limit);
        },
        async compressed(quality) {
            const output = document.createElement('canvas');
            draw(output,quality === 'high' ? 1920 : 1500);
            const limit = quality === 'high' ? 3_900_000 : 1_600_000;
            const webp = await new Promise(resolve => output.toBlob(resolve,'image/webp',quality === 'high' ? .92 : .80));
            if (webp?.type === 'image/webp' && webp.size && webp.size <= limit) return webp;
            return encodeJpeg(output,limit);
        },
    };
}

export async function videoPoster(video,{ compact = false } = {}) {
    if (!video?.videoWidth || video.readyState < 2) return null;
    const canvas = document.createElement('canvas');
    const scale = Math.min(1,(compact ? 224 : 420)/Math.max(video.videoWidth,video.videoHeight));
    canvas.width = Math.max(1,Math.round(video.videoWidth*scale));
    canvas.height = Math.max(1,Math.round(video.videoHeight*scale));
    canvas.getContext('2d').drawImage(video,0,0,canvas.width,canvas.height);
    if (compact) return encodeJpeg(canvas,9_500).catch(() => null);
    return new Promise(resolve => canvas.toBlob(resolve,'image/jpeg',.76));
}

export async function videoFilePoster(blob,options) {
    const video = el('video',{ playsinline:true,preload:'auto' });
    video.muted = true;
    const url = URL.createObjectURL(blob);
    let timer;
    try {
        await new Promise(resolve => {
            const finish = () => resolve();
            timer = setTimeout(finish,2300);
            video.addEventListener('loadedmetadata',() => {
                if (video.duration > .2) video.currentTime = Math.min(.4,video.duration/4);
            },{once:true});
            video.addEventListener('seeked',finish,{once:true});
            video.addEventListener('loadeddata',() => { if (!video.seeking) finish(); },{once:true});
            video.addEventListener('error',finish,{once:true});
            video.src = url;
        });
        return await videoPoster(video,options);
    } finally {
        clearTimeout(timer);
        video.removeAttribute('src');
        video.load();
        URL.revokeObjectURL(url);
    }
}

export async function prepareVideo(file,source,quality,signal,progress) {
    const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (quality === 'original' || !globalThis.MediaRecorder ||
        !HTMLCanvasElement.prototype.captureStream || (!HTMLMediaElement.prototype.captureStream && !Audio) ||
        !Number.isFinite(source.duration) || source.duration <= 0 || source.duration > 90) return file;
    const matches = [/avc1|avc3/,/hvc1|hev1|dvh1|dvhe|av01|vp09/];
    const span = 196608;
    const samples = await Promise.all([file.slice(0,span).arrayBuffer(),file.slice(-span).arrayBuffer()]);
    const sample = samples.map(part => new TextDecoder('windows-1252').decode(part)).join('');
    const alreadyCompatible = file.type==='video/mp4' && matches[0].test(sample) && !matches[1].test(sample);
    if (alreadyCompatible && file.size<4_700_000) return file;
    const mime = ['video/mp4;codecs=avc1.42001f,mp4a.40.2','video/mp4;codecs=avc1,mp4a.40.2','video/mp4']
        .find(type => MediaRecorder.isTypeSupported(type));
    if (!mime) return file;
    const video = el('video',{ src:source.src,playsinline:true,preload:'auto' });
    const canvas = document.createElement('canvas');
    const scale = Math.min(1,(quality === 'high' ? 1080 : 720)/Math.max(source.videoWidth,source.videoHeight));
    canvas.width = Math.max(2,Math.round(source.videoWidth*scale/2)*2);
    canvas.height = Math.max(2,Math.round(source.videoHeight*scale/2)*2);
    const context = canvas.getContext('2d',{alpha:false});
    let recorder,stream,original,audio,frame,timer;
    try {
        // Start from the user's Send gesture. Keep the source audio track on supported browsers.
        if (typeof video.captureStream === 'function') {
            video.muted = true;
            const playback = video.play();
            original = video.captureStream();
            await playback;
            if (!original.getVideoTracks().length) return file;
        } else {
            audio = new Audio();
            const destination = audio.createMediaStreamDestination();
            audio.createMediaElementSource(video).connect(destination);
            original = destination.stream;
            await Promise.all([audio.resume(),video.play()]);
        }
        if (signal?.aborted) throw new DOMException('Canceled','AbortError');
        stream = canvas.captureStream(24);
        for (const track of original.getAudioTracks()) stream.addTrack(track);
        recorder = new MediaRecorder(stream,{ mimeType:mime,
            videoBitsPerSecond:quality === 'high' ? 2_500_000 : 1_200_000,audioBitsPerSecond:96000 });
        const chunks = [];
        return await new Promise((resolve,reject) => {
            const cancel = () => reject(new DOMException('Canceled','AbortError'));
            signal?.addEventListener('abort',cancel,{once:true});
            recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
            recorder.onerror = () => reject(new Error('videoEncode'));
            recorder.onstop = () => {
                signal?.removeEventListener('abort',cancel);
                const blob = new Blob(chunks,{ type:recorder.mimeType.split(';')[0] });
                resolve(blob.size && (!alreadyCompatible || blob.size < file.size) ? new File([blob],
                    file.name.replace(/\.[^.]+$/,'')+'.mp4',{ type:blob.type }) : file);
            };
            video.onerror = () => reject(new Error('videoEncode'));
            video.onended = () => { if (recorder.state === 'recording') recorder.stop(); };
            timer = setTimeout(() => reject(new Error('videoEncode')),(source.duration+8)*1000);
            const draw = () => {
                context.drawImage(video,0,0,canvas.width,canvas.height);
                progress?.(video.currentTime/source.duration);
                if (!video.ended) frame = requestAnimationFrame(draw);
            };
            draw();
            recorder.start(500);
        });
    } catch (error) {
        if (error.name === 'AbortError') throw error;
        return file;
    } finally {
        clearTimeout(timer);
        cancelAnimationFrame(frame);
        if (recorder?.state === 'recording') recorder.stop();
        stream?.getTracks().forEach(track=>track.stop());
        original?.getTracks().forEach(track=>track.stop());
        audio?.close().catch(() => {});
        video.pause();
        video.removeAttribute('src');
        video.load();
    }
}

