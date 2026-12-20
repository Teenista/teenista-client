import { t,errorText } from './i18n.js?v=33';
import { el,button } from './ui.js?v=33';
import { base64 } from './crypto.js';
import { decodePhoto,encodeJpeg } from './media-studio.js?v=33';

const size = 512;

export async function makeAvatarEditor(file, save, cancel) {
    const image = await decodePhoto(file);

    const canvas = el('canvas',{ width:size,height:size,class:'crop-canvas',tabindex:0,
        'aria-label':t('cropPhoto') });
    const output = document.createElement('canvas');
    output.width = output.height = size;
    const context = canvas.getContext('2d');
    const renderer = output.getContext('2d',{ alpha:false,willReadFrequently:true });
    const state = { angle:0, flip:false, zoom:1, light:100, x:0, y:0 };
    let pointer = null;
    let pending = false;
    let disposed = false;

    function draw() {
        const quarter = state.angle % 2 !== 0;
        const width = quarter ? image.height : image.width;
        const height = quarter ? image.width : image.height;
        const scale = size / Math.min(width,height) * state.zoom;
        const maxX = Math.max(0,(width * scale - size) / 2);
        const maxY = Math.max(0,(height * scale - size) / 2);
        state.x = Math.min(maxX,Math.max(-maxX,state.x));
        state.y = Math.min(maxY,Math.max(-maxY,state.y));
        renderer.fillStyle = '#111a21';
        renderer.fillRect(0,0,size,size);
        renderer.save();
        renderer.translate(size / 2 + state.x,size / 2 + state.y);
        renderer.rotate(state.angle * Math.PI / 2);
        renderer.scale(state.flip ? -scale : scale,scale);
        renderer.drawImage(image,-image.width / 2,-image.height / 2);
        renderer.restore();
        if (state.light !== 100) {
            const frame = renderer.getImageData(0,0,size,size);
            const light = state.light / 100;
            for (let index = 0; index < frame.data.length; index += 4) {
                for (let channel = 0; channel < 3; channel++) frame.data[index + channel] *= light;
            }
            renderer.putImageData(frame,0,0);
        }
        context.drawImage(output,0,0);
        context.beginPath();
        context.rect(0,0,size,size);
        context.arc(size / 2,size / 2,size / 2 - 1,0,Math.PI * 2);
        context.fillStyle = 'rgba(0,0,0,.68)';
        context.fill('evenodd');
        context.beginPath();
        context.arc(size / 2,size / 2,size / 2 - 2,0,Math.PI * 2);
        context.strokeStyle = '#a4f6df';
        context.lineWidth = 2;
        context.stroke();
    }
    function queue() {
        if (pending) return;
        pending = true;
        requestAnimationFrame(() => { pending = false; if (!disposed) draw(); });
    }
    canvas.addEventListener('pointerdown',event => {
        if (pointer) return;
        pointer = { id:event.pointerId,x:event.clientX,y:event.clientY };
        canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener('pointermove',event => {
        if (pointer?.id !== event.pointerId) return;
        const factor = size / canvas.clientWidth;
        state.x += (event.clientX - pointer.x) * factor;
        state.y += (event.clientY - pointer.y) * factor;
        pointer = { id:event.pointerId,x:event.clientX,y:event.clientY };
        queue();
    });
    for (const name of ['pointerup','pointercancel','lostpointercapture']) {
        canvas.addEventListener(name,() => { pointer = null; });
    }
    canvas.addEventListener('keydown',event => {
        const steps = { ArrowLeft:[-6,0],ArrowRight:[6,0],ArrowUp:[0,-6],ArrowDown:[0,6] };
        if (!steps[event.key]) return;
        event.preventDefault();
        state.x += steps[event.key][0];
        state.y += steps[event.key][1];
        queue();
    });
    const slider = (key,label,min,max,step) => el('label',{ class:'crop-range' },
        el('span',{},t(label)),el('input',{ type:'range',min,max,step,value:state[key],
            oninput:event => { state[key] = Number(event.target.value); queue(); } }));
    const feedback = el('p',{ class:'form-error',role:'alert' });
    const apply = button(t('savePhoto'),async () => {
        apply.disabled = true;
        feedback.textContent = '';
        try {
            draw();
            const jpeg = await encodeJpeg(output,250_000);
            const thumbnail = document.createElement('canvas');
            thumbnail.width = thumbnail.height = 96;
            thumbnail.getContext('2d').drawImage(output,0,0,96,96);
            const small = await encodeJpeg(thumbnail,18_000);
            if (!disposed) await save(base64(new Uint8Array(await jpeg.arrayBuffer())),
                base64(new Uint8Array(await small.arrayBuffer())));
        } catch (error) { feedback.textContent = errorText(error); }
        finally { apply.disabled = false; }
    },{ class:'button primary' });
    const root = el('div',{ class:'avatar-editor stack' },canvas,
        el('div',{ class:'actions crop-tools' },
            button(t('rotatePhoto'),() => { state.angle = (state.angle + 1) % 4; queue(); }),
            button(t('mirrorPhoto'),() => { state.flip = !state.flip; queue(); })),
        slider('zoom','zoomPhoto',1,4,.02),slider('light','brightnessPhoto',60,145,1),feedback,
        el('div',{ class:'actions' },button(t('cancel'),cancel),apply));
    draw();
    return { root,dispose:() => { disposed = true; image.close?.(); } };
}
