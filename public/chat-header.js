const compactViewport = matchMedia('(max-width:760px)');
const pullStep = 62;
const snap = value => Math.max(0,Math.min(2,Math.round(value)));

export function bindChatHeader(pane,heading,list,search,searchToggle) {
    let level = search.value ? 1 : 0;
    let gesture, wheelPull, wheelTimer;
    const searchActive = () => search.value || heading.querySelector('#chat-list-search').contains(document.activeElement);

    function show(next) {
        level = Math.max(searchActive() ? 1 : 0,next);
        if (heading.dataset.reveal===String(level) && searchToggle.hasAttribute('aria-expanded')) return;
        heading.dataset.reveal = String(level);
        searchToggle.setAttribute('aria-expanded',String(level >= 1));
    }

    function preview(value) {
        const progress = Math.max(searchActive() ? 1 : 0,Math.min(2,value));
        if (!heading.hasAttribute('data-dragging')) heading.dataset.dragging = '';
        const searchProgress = Math.min(1,progress), storyProgress = Math.max(0,progress-1);
        heading.style.setProperty('--reveal-search',searchProgress+'fr');
        heading.style.setProperty('--reveal-stories',storyProgress+'fr');
        heading.style.setProperty('--search-opacity',searchProgress);
        heading.style.setProperty('--stories-opacity',storyProgress);
        return progress;
    }

    function finish(value) {
        show(snap(value));
        delete heading.dataset.dragging;
        heading.style.removeProperty('--reveal-search');
        heading.style.removeProperty('--reveal-stories');
        heading.style.removeProperty('--search-opacity');
        heading.style.removeProperty('--stories-opacity');
    }

    searchToggle.setAttribute('aria-controls','chat-list-search');
    searchToggle.addEventListener('click',() => {
        show(Math.max(1,level));
        search.focus({ preventScroll:true });
    });
    search.addEventListener('keydown',event => {
        if (event.key !== 'Escape' || !compactViewport.matches) return;
        searchToggle.focus({ preventScroll:true });
        show(0);
    });
    list.addEventListener('scroll',() => {
        if (compactViewport.matches && list.scrollTop > 3 && gesture?.mode !== 'reveal' && wheelPull === undefined) show(0);
    },{ passive:true });
    pane.addEventListener('touchstart',event => {
        if (!compactViewport.matches || event.touches.length !== 1) return endTouch();
        const point = event.touches[0];
        gesture = { x:point.clientX,y:point.clientY,previousY:point.clientY,start:level,value:level,
            fromHeader:heading.contains(event.target) };
    },{ passive:true });
    pane.addEventListener('touchmove',event => {
        if (!gesture || event.touches.length !== 1) return endTouch();
        const point = event.touches[0];
        const dx = point.clientX-gesture.x, dy = point.clientY-gesture.y;
        if (!gesture.mode) {
            if (Math.max(Math.abs(dx),Math.abs(dy)) < 8) return;
            if (Math.abs(dx) >= Math.abs(dy)) {
                gesture = undefined;
                return;
            }
            const reveal = event.cancelable && list.scrollTop <= 1 && !searchActive() && (dy > 0 || gesture.start);
            gesture.mode = reveal ? 'reveal' : gesture.fromHeader ? 'header' : 'native';
        }
        const change = gesture.previousY-point.clientY;
        gesture.previousY = point.clientY;
        const atEdge = change < 0 ? list.scrollTop <= 0 : list.scrollTop+list.clientHeight >= list.scrollHeight-1;
        // Stop outward drags at either end, including on iOS versions that still chain scrolling.
        if (event.cancelable && (gesture.mode !== 'native' || atEdge)) event.preventDefault();
        if (gesture.mode === 'header') list.scrollTop += change;
        if (gesture.mode === 'reveal') {
            gesture.value = preview(gesture.start+dy/pullStep);
            if (gesture.start) list.scrollTop = Math.max(0,-dy-gesture.start*pullStep);
        }
    },{ passive:false });
    function endTouch() {
        if (gesture?.mode === 'reveal') finish(gesture.value);
        gesture = undefined;
    }
    pane.addEventListener('touchend',endTouch);
    pane.addEventListener('touchcancel',endTouch);
    pane.addEventListener('wheel',event => {
        if (event.ctrlKey || !event.cancelable || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
        const delta = event.deltaY*(event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? list.clientHeight : 1);
        const reveal = compactViewport.matches && list.scrollTop <= 1 && !searchActive() &&
            (wheelPull !== undefined || (delta < 0 && level < 2) || (delta > 0 && level > 0));
        if (wheelPull === 0 && delta > 0) {
            clearTimeout(wheelTimer);
            finish(0);
            wheelPull = undefined;
        }
        else if (reveal) {
            event.preventDefault();
            wheelPull = preview((wheelPull ?? level)-delta/pullStep);
            clearTimeout(wheelTimer);
            wheelTimer = setTimeout(() => {
                finish(wheelPull);
                wheelPull = undefined;
            },130);
            return;
        }
        if (!heading.contains(event.target)) return;
        event.preventDefault();
        list.scrollTop += delta;
    },{ passive:false });
    show(level);
}
