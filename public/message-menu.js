import { icon,svg } from './ui.js?v=33';

const paths = {
    copy: 'M8 3H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h2m4-8h6l4 4v6a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2zm5 0v5h5',
    forward: 'M14 4v5c-6 0-9 3-10 9 2.5-2.8 5-4 10-4v5l7-7.5Z',
    select: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-13 .1 2.7 2.7L16 9.5',
    report: 'M5 21V4m0 1c5-4 8 4 14 0v10c-6 4-9-4-14 0',
};

export function messageMenuIcon(name) {
    if (!paths[name]) return icon(name,19);
    const glyph = svg('svg',{ width:19,height:19,viewBox:'0 0 24 24','aria-hidden':'true' });
    glyph.append(svg('path',{ d:paths[name],fill:'none',stroke:'currentColor',
        'stroke-width':1.65,'stroke-linecap':'round','stroke-linejoin':'round' }));
    return glyph;
}

let drag;

const matchingTouch = event => drag?.contact.touchId != null &&
    [...event.changedTouches].find(point => point.identifier === drag.contact.touchId);

// Register before contact begins so WebKit and Chromium can cancel panning after the hold.
window.addEventListener('touchstart',event => {
    if (drag && event.touches.length > 1) drag.finish();
},{ capture:true,passive:true });
window.addEventListener('touchmove',event => {
    const point = matchingTouch(event);
    if (!point) return;
    if (event.cancelable) event.preventDefault();
    event.stopPropagation();
    drag.move(point.clientX,point.clientY);
},{ capture:true,passive:false });
for (const name of ['touchend','touchcancel']) {
    window.addEventListener(name,event => {
        const point = matchingTouch(event);
        if (!point) return;
        if (event.cancelable) event.preventDefault();
        if (name === 'touchend') drag.finish(point.clientX,point.clientY);
        else drag.finish();
    },{ capture:true,passive:false });
}
for (const name of ['pointermove','pointerup','pointercancel']) {
    window.addEventListener(name,event => {
        if (!drag || drag.contact.touchId != null || drag.contact.pointerId !== event.pointerId) return;
        if (name === 'pointermove') drag.move(event.clientX,event.clientY);
        else if (name === 'pointerup') drag.finish(event.clientX,event.clientY);
        else drag.finish();
    },true);
}

export function wireContextSurface(dialog,panel,preview,anchor,contact) {
    const width = panel.offsetWidth, height = panel.offsetHeight;
    const safe = getComputedStyle(document.documentElement);
    const top = Math.max(10,parseFloat(safe.getPropertyValue('--safe-top')) || 0);
    const bottom = Math.max(10,parseFloat(safe.getPropertyValue('--safe-bottom')) || 0);
    const trailing = (panel.dataset.side === 'end') !== (document.dir === 'rtl');
    const x = panel.classList.contains('room-context-panel') ? anchor.left+(anchor.width-width)/2 :
        trailing ? anchor.right-width : anchor.left;
    panel.style.left = Math.max(10,Math.min(dialog.clientWidth-width-10,x))+'px';
    const y = Math.max(top,Math.min(dialog.clientHeight-height-bottom,anchor.top-preview.offsetTop));
    panel.style.top = y+'px';
    preview.style.setProperty('--message-lift',Math.max(-30,Math.min(30,anchor.top-y-preview.offsetTop))+'px');

    const lifetime = new AbortController();
    const { signal } = lifetime;
    const actions = panel.querySelector('.message-context-actions');
    const preventSelection = event => event.preventDefault();
    dialog.addEventListener('selectstart',preventSelection,{ capture:true,signal });
    dialog.addEventListener('contextmenu',preventSelection,{ capture:true,signal });
    let active, starting = contact, moved = false, frame = 0, last;
    // A native click from the opening finger must never activate a second action.
    let holdingClick = Boolean(contact);
    const getButton = (clientX,clientY) => {
        const button = document.elementFromPoint(clientX,clientY)?.closest('button');
        return button && panel.contains(button) && !button.disabled ? button : null;
    };
    function highlight(button) {
        if (button === active) return;
        active?.removeAttribute('data-message-highlight');
        const row = button && actions.contains(button);
        actions.toggleAttribute('data-highlight-moving',Boolean(row && active && actions.contains(active)));
        actions.toggleAttribute('data-row-highlight',Boolean(row));
        if (row) {
            actions.style.setProperty('--highlight-top',button.offsetTop+'px');
            actions.style.setProperty('--highlight-height',button.offsetHeight+'px');
        }
        active = button;
        active?.setAttribute('data-message-highlight','');
    }
    function edgeScroll() {
        frame = 0;
        if (!last || !moved || actions.scrollHeight <= actions.clientHeight) return;
        const box = actions.getBoundingClientRect();
        if (last.x < box.left || last.x > box.right || last.y < box.top || last.y > box.bottom) return;
        const edge = 22;
        const step = last.y < box.top+edge ? -5 : last.y > box.bottom-edge ? 5 : 0;
        if (!step) return;
        const before = actions.scrollTop;
        actions.scrollTop += step;
        if (actions.scrollTop === before) return;
        highlight(getButton(last.x,last.y));
        frame = requestAnimationFrame(edgeScroll);
    }
    function move(clientX,clientY) {
        if (!starting) return;
        if (!moved && Math.hypot(clientX-starting.x,clientY-starting.y)<12) return;
        moved = true;
        last = { x:clientX,y:clientY };
        highlight(getButton(clientX,clientY));
        if (!frame) frame = requestAnimationFrame(edgeScroll);
    }
    function finish(clientX,clientY) {
        const target = moved && clientX != null && getButton(clientX,clientY);
        if (drag?.finish === finish) drag = undefined;
        starting = last = undefined;
        cancelAnimationFrame(frame);
        frame = 0;
        highlight(null);
        panel.removeAttribute('data-message-dragging');
        if (target && dialog.open && panel.isConnected) target.click();
    }
    if (contact) {
        const selection = document.getSelection();
        if (selection && !selection.isCollapsed) selection.removeAllRanges();
        drag?.finish();
        drag = { contact,move,finish };
        panel.setAttribute('data-message-dragging','');
    }
    dialog.addEventListener('pointerdown',() => { holdingClick = false; },{ capture:true,signal });
    dialog.addEventListener('click',event => {
        if (!panel.isConnected) return;
        if (holdingClick && event.detail !== 0) {
            holdingClick = false;
            event.preventDefault();
            event.stopImmediatePropagation();
        } else if (event.target === dialog) dialog.close();
    },{ capture:true,signal });
    dialog.addEventListener('close',() => {
        if (panel.isConnected && dialog.open) return;
        finish();
        lifetime.abort();
    },{ signal });
}
