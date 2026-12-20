const states = new WeakMap();
const WORLD = 1024;
const MIN_SPAN = 155;
const MAX_SPAN = 450;
const MAX_VISIBLE = 620;
const clamp = (value,min,max) => Math.max(min,Math.min(max,value));

export const mapView = map => states.get(map).view;
export const mapUnit = map => 1 / states.get(map).scale;

function paint(state,x,y) {
    const { width,height } = state.view;
    state.view = { x:clamp(x,0,WORLD-width),y:clamp(y,0,WORLD-height),width,height };
    state.surface.style.transform = 'translate3d('+(-state.view.x*state.scale)+'px,'+
        (-state.view.y*state.scale)+'px,0) scale('+state.scale+')';
}

function fit(state,center) {
    if (!state.width || !state.height) return;
    const smaller = Math.min(state.width,state.height);
    const larger = Math.max(state.width,state.height);
    state.scale = Math.max(smaller/state.span,larger/MAX_VISIBLE);
    const width = state.width/state.scale, height = state.height/state.scale;
    state.view = { width,height };
    paint(state,center.x-width/2,center.y-height/2);
}

function centerOf(view) {
    return { x:view.x+view.width/2,y:view.y+view.height/2 };
}

export function zoomMap(map,factor,point) {
    const state = states.get(map);
    state.span = clamp(state.span*factor,MIN_SPAN,MAX_SPAN);
    fit(state,point ?? centerOf(state.view));
}

export function resetMap(map) {
    const state = states.get(map);
    state.span = state.initial.width;
    fit(state,centerOf(state.initial));
}

export function mapPoint(map,event) {
    const state = states.get(map);
    const rect = state.viewport.getBoundingClientRect();
    return { x:state.view.x+(event.clientX-rect.left)/state.scale,
        y:state.view.y+(event.clientY-rect.top)/state.scale };
}

export function bindMapPan(map,surface,viewport,initial,{ start,finish }) {
    const [x,y,width,height] = initial;
    const state = { surface,viewport,initial:{ x,y,width,height },view:{ x,y,width,height },scale:1,span:width };
    states.set(map,state);
    let gesture, frame = 0, resized = false, suppressClick = false;
    const resize = () => {
        state.width = viewport.clientWidth;
        state.height = viewport.clientHeight;
        fit(state,centerOf(state.view));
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

    function onTouchMove(event) {
        if (gesture?.kind !== 'touch') return;
        const finger = Array.from(event.changedTouches).find(touch => touch.identifier === gesture.id);
        if (!finger) return;
        if (!viewport.isConnected) { endGesture(); return; }
        if (event.cancelable) event.preventDefault();
        move(finger);
    }

    function onTouchEnd(event) {
        if (Array.from(event.changedTouches).some(touch => touch.identifier === gesture?.id)) endGesture();
    }

    viewport.addEventListener('touchstart',event => {
        if (gesture || event.touches.length !== 1) return;
        const finger = event.changedTouches[0];
        begin('touch',finger.identifier,finger);
        window.addEventListener('touchend',onTouchEnd,true);
        window.addEventListener('touchcancel',onTouchEnd,true);
    },{ passive:true });
    // Touch moves stay targeted at the original element even when the finger crosses the viewport edge.
    // A non-passive listener registered before contact can cancel browser scrolling on the first move.
    viewport.addEventListener('touchmove',onTouchMove,{ capture:true,passive:false });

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

