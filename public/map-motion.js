const states = new WeakMap();
const WORLD = 1024;
// Span is measured across the short side. The old closest view is the new overview.
const MIN_SPAN = 3;
const MAX_SPAN = 155;
const clamp = (value,min,max) => Math.max(min,Math.min(max,value));

export const mapView = map => states.get(map).view;
export const mapUnit = map => 1 / states.get(map).scale;

function paint(state,x,y) {
    const { width,height } = state.view;
    state.view = { x:clamp(x,0,WORLD-width),y:clamp(y,0,WORLD-height),width,height };
    state.map.setAttribute('viewBox',[state.view.x,state.view.y,width,height].join(' '));
    paintStreets(state);
}

// Keep only a small overscan around the viewport. Scaling the entire SVG into a
// hardware layer at maximum zoom can otherwise create a 120,000px surface.
function paintStreets(state) {
    const { picture,canvas,ctx,view,scale,width,height } = state;
    if (!picture.naturalWidth || !width || !height) return;
    if (!ctx) {
        picture.style.display = 'block';
        picture.style.width = picture.style.height = (WORLD*scale)+'px';
        picture.style.transform = 'translate('+(-view.x*scale)+'px,'+(-view.y*scale)+'px)';
        return;
    }
    const pad = Math.min(128,Math.ceil(Math.min(width,height)*.25));
    const w = width+2*pad,h = height+2*pad;
    const ratio = Math.min(window.devicePixelRatio || 1,2,2300/Math.max(w,h));
    const x = view.x*scale,y = view.y*scale;
    const cache = state.tile;
    if (!cache || cache.w!==w || cache.h!==h || cache.scale!==scale ||
        Math.abs(x-cache.x)>pad || Math.abs(y-cache.y)>pad) {
        if (canvas.width!==Math.ceil(w*ratio) || canvas.height!==Math.ceil(h*ratio)) {
            canvas.width = Math.ceil(w*ratio);
            canvas.height = Math.ceil(h*ratio);
            canvas.style.width = w+'px';
            canvas.style.height = h+'px';
        }
        ctx.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
        ctx.clearRect(0,0,w,h);
        ctx.drawImage(picture,pad-x,pad-y,WORLD*scale,WORLD*scale);
        state.tile = { x,y,w,h,scale };
    }
    canvas.style.transform = 'translate3d('+(state.tile.x-x-pad)+'px,'+(state.tile.y-y-pad)+'px,0)';
}

function fit(state,center,focus) {
    if (!state.width || !state.height) return;
    const smaller = Math.min(state.width,state.height);
    const larger = Math.max(state.width,state.height);
    state.scale = Math.max(smaller,larger/4)/state.span;
    const width = state.width/state.scale, height = state.height/state.scale;
    state.view = { width,height };
    paint(state,center.x-(focus?.x ?? state.width/2)/state.scale,center.y-(focus?.y ?? state.height/2)/state.scale);
    state.zoomIn.disabled = state.span<=MIN_SPAN;
    state.zoomOut.disabled = state.span>=MAX_SPAN;
    // Fine intersections show one plot per step once neighboring homes fit onscreen.
    state.map.classList.toggle('street-zoom',state.scale>=26);
    state.map.querySelector('.plot-grid-dot')?.setAttribute('r',1.6/state.scale);
    state.layout();
}

function centerOf(view) {
    return { x:view.x+view.width/2,y:view.y+view.height/2 };
}

export function zoomMap(map,factor,point) {
    const state = states.get(map);
    state.span = clamp(state.span*factor,MIN_SPAN,MAX_SPAN);
    state.focus = point ?? state.focus ?? centerOf(state.view);
    fit(state,state.focus);
}

export function resetMap(map) {
    const state = states.get(map);
    state.span = MAX_SPAN;
    state.focus = centerOf(state.initial);
    fit(state,state.focus);
}

export function mapPoint(map,event) {
    const state = states.get(map);
    const rect = state.viewport.getBoundingClientRect();
    return { x:state.view.x+(event.clientX-rect.left)/state.scale,
        y:state.view.y+(event.clientY-rect.top)/state.scale };
}

export function bindMapPan(map,surface,viewport,initial,{ start,finish,layout }) {
    const [x,y,width,height] = initial;
    const [zoomIn,zoomOut] = viewport.parentElement.querySelectorAll('.map-controls button');
    const state = { map,surface,viewport,layout,zoomIn,zoomOut,initial:{ x,y,width,height },
        view:{ x,y,width,height },scale:1,span:clamp(width,MIN_SPAN,MAX_SPAN) };
    const picture = surface.querySelector('img');
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden','true');
    surface.append(canvas);
    Object.assign(state,{ picture,canvas,ctx:canvas.getContext('2d',{willReadFrequently:true}) });
    picture.addEventListener('load',()=>paintStreets(state),{once:true});
    state.focus = centerOf(state.initial);
    states.set(map,state);
    let gesture, frame = 0, resized = false, suppressClick = false;
    const resize = () => {
        state.width = viewport.clientWidth;
        state.height = viewport.clientHeight;
        fit(state,state.focus ?? centerOf(state.view));
    };
    resize();
    const observer = new ResizeObserver(() => {
        if (!viewport.isConnected) { observer.disconnect(); endGesture(); return; }
        if (state.width === viewport.clientWidth && state.height === viewport.clientHeight) return;
        if (gesture) { resized = true; return; }
        resize();
        finish();
    });
    observer.observe(viewport);

    function drawGesture() {
        frame = 0;
        if (!gesture?.dragged || !viewport.isConnected) return;
        paint(state,gesture.mapX,gesture.mapY);
    }

    function begin(kind,id,point) {
        suppressClick = false;
        gesture = { kind,id,x:point.clientX,y:point.clientY,mapX:state.view.x,mapY:state.view.y,resume:start() };
    }

    function move(point) {
        const dx = point.clientX-gesture.x, dy = point.clientY-gesture.y;
        if (!gesture.dragged && Math.hypot(dx,dy) < 4) return;
        state.focus = null;
        gesture.dragged = true;
        gesture.x = point.clientX;
        gesture.y = point.clientY;
        // Clamp each delta so reversing direction at the map edge responds immediately.
        gesture.mapX = clamp(gesture.mapX-dx/state.scale,0,WORLD-state.view.width);
        gesture.mapY = clamp(gesture.mapY-dy/state.scale,0,WORLD-state.view.height);
        if (!frame) frame = requestAnimationFrame(drawGesture);
    }

    function endGesture() {
        if (!gesture) return;
        const { kind,dragged,resume } = gesture;
        cancelAnimationFrame(frame);
        drawGesture();
        gesture = null;
        suppressClick = Boolean(dragged);
        if (kind === 'touch') {
            window.removeEventListener('touchend',onTouchEnd,true);
            window.removeEventListener('touchcancel',onTouchEnd,true);
        }
        if (viewport.isConnected && resized) resize();
        if (viewport.isConnected && (dragged || resume || resized)) finish();
        resized = false;
    }

    function pinch(touches) {
        const [a,b] = touches;
        const rect = viewport.getBoundingClientRect();
        return { x:(a.clientX+b.clientX)/2-rect.left,y:(a.clientY+b.clientY)/2-rect.top,
            distance:Math.max(1,Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)) };
    }

    function onTouchMove(event) {
        if (gesture?.kind !== 'touch') return;
        if (gesture.pinch) {
            if (event.cancelable) event.preventDefault();
            if (event.touches.length<2) return;
            const current = pinch(event.touches);
            state.span = clamp(gesture.span*gesture.pinch.distance/current.distance,MIN_SPAN,MAX_SPAN);
            state.focus = null;
            fit(state,gesture.anchor,current);
            gesture.mapX = state.view.x;
            gesture.mapY = state.view.y;
            return;
        }
        const finger = Array.from(event.changedTouches).find(touch => touch.identifier === gesture.id);
        if (!finger) return;
        if (!viewport.isConnected) { endGesture(); return; }
        if (event.cancelable) event.preventDefault();
        move(finger);
    }

    function onTouchEnd(event) {
        if (gesture?.pinch) {
            if (event.touches.length>=2) return;
            if (!event.touches.length) { endGesture(); return; }
            const finger = event.touches[0];
            Object.assign(gesture,{ pinch:null,id:finger.identifier,x:finger.clientX,y:finger.clientY });
            return;
        }
        if (Array.from(event.changedTouches).some(touch => touch.identifier === gesture?.id)) endGesture();
    }

    viewport.addEventListener('touchstart',event => {
        if (!gesture && event.touches.length>0 && event.touches.length<=2) {
            const finger = event.touches[0];
            begin('touch',finger.identifier,finger);
            window.addEventListener('touchend',onTouchEnd,true);
            window.addEventListener('touchcancel',onTouchEnd,true);
        }
        if (event.touches.length===2 && gesture?.kind==='touch') {
            cancelAnimationFrame(frame);
            drawGesture();
            const center = pinch(event.touches);
            Object.assign(gesture,{ pinch:center,dragged:true,span:state.span,
                anchor:{ x:state.view.x+center.x/state.scale,y:state.view.y+center.y/state.scale } });
            return;
        }
    },{ passive:true });
    // Touch moves stay targeted at the original element even when the finger crosses the viewport edge.
    // A non-passive listener registered before contact can cancel browser scrolling on the first move.
    viewport.addEventListener('touchmove',onTouchMove,{ capture:true,passive:false });

    viewport.addEventListener('wheel',event => {
        if (gesture || !event.deltaY) return;
        event.preventDefault();
        const delta = event.deltaY*(event.deltaMode===1 ? 16 : event.deltaMode===2 ? state.height : 1);
        const span = clamp(state.span*Math.exp(clamp(delta*.003,-.6,.6)),MIN_SPAN,MAX_SPAN);
        if (span===state.span) return;
        const rect = viewport.getBoundingClientRect();
        state.span = span;
        state.focus = null;
        fit(state,mapPoint(map,event),{ x:event.clientX-rect.left,y:event.clientY-rect.top });
        finish();
    },{ passive:false });

    function isPointer(event) {
        return gesture?.kind === 'pointer' && gesture.id === event.pointerId;
    }
    viewport.addEventListener('pointerdown',event => {
        if (event.pointerType === 'touch' || !event.isPrimary || event.button !== 0 || gesture) return;
        begin('pointer',event.pointerId,event);
    });
    viewport.addEventListener('pointermove',event => {
        if (!isPointer(event)) return;
        const wasDragging = gesture.dragged;
        move(event);
        if (gesture.dragged && !wasDragging) viewport.setPointerCapture(event.pointerId);
    });
    const end = event => { if (isPointer(event)) endGesture(); };
    for (const event of ['pointerup','pointercancel','lostpointercapture']) viewport.addEventListener(event,end);
    viewport.addEventListener('pointerleave',event => { if (!gesture?.dragged) end(event); });
    viewport.addEventListener('click',event => {
        if (!suppressClick || !event.detail) return;
        event.preventDefault();
        event.stopImmediatePropagation();
    },true);
    return () => Boolean(gesture);
}

