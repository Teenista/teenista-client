import { t } from './i18n.js?v=59';
import { el,icon } from './ui.js?v=59';

const symbols = { chats:'conversations',tweets:'feather',map:'atlas',contacts:'people',market:'shop',profile:'gear' };
const tabs = [
    ['chats','chats'], ['tweets','twitter'], ['map','map'],
    ['contacts','contacts'], ['market','market'], ['profile','settings'],
];

export function createPrimaryNav(select) {
    const indicator = el('span',{ class:'nav-indicator','aria-hidden':'true',hidden:true });
    const requestBadge = el('span',{ class:'request-badge',hidden:true });
    const items = tabs.map(([tab,label]) =>
        el('button',{ type:'button',class:'nav-item','data-tab':tab,onclick:() => {
            stopWheel();
            previewItem(null);
            select(tab);
        } },
            el('span',{ class:'nav-icon','aria-hidden':'true' },icon(symbols[tab],22)),
            el('span',{ class:'nav-label' },t(label)),
            tab === 'contacts' ? requestBadge : null));
    const nav = el('nav',{ class:'nav-rail' },
        el('img',{ src:'afterglow-mark.png',alt:'',width:40,height:40,class:'rail-logo' }),
        indicator,...items);
    let active = items[0], preview, gesture, skipClick = false, wheelTimer, wheelDistance = 0;

    function paint(item = preview ?? active, horizontal = null, position = null,metrics = item) {
        const { offsetLeft,offsetTop,offsetWidth,offsetHeight } = metrics;
        indicator.hidden = !offsetWidth || !offsetHeight;
        if (indicator.hidden) return;
        const x = horizontal === true ? position - offsetWidth / 2 : offsetLeft;
        const y = horizontal === false ? position - offsetHeight / 2 : offsetTop;
        indicator.style.setProperty('--nav-x',x+'px');
        indicator.style.setProperty('--nav-y',y+'px');
        indicator.style.setProperty('--nav-width',offsetWidth+'px');
        indicator.style.setProperty('--nav-height',offsetHeight+'px');
    }

    function previewItem(item) {
        if (preview === item) return;
        preview?.removeAttribute('data-preview');
        preview = item;
        preview?.setAttribute('data-preview','');
        nav.toggleAttribute('data-previewing',Boolean(item));
    }

    function stopWheel() {
        clearTimeout(wheelTimer);
        wheelTimer = undefined;
        wheelDistance = 0;
    }

    function commit(item) {
        previewItem(null);
        if (item && item !== active) select(item.dataset.tab);
        else paint();
    }

    nav.addEventListener('pointerdown',event => {
        const item = event.target.closest('.nav-item');
        if (!item || !event.isPrimary || event.button !== 0 || gesture) return;
        skipClick = false;
        stopWheel();
        previewItem(null);
        paint();
        const horizontal = getComputedStyle(nav).flexDirection === 'row';
        gesture = { id:event.pointerId,horizontal,x:event.clientX,y:event.clientY,dragging:false };
        item.setPointerCapture(event.pointerId);
    });

    nav.addEventListener('pointermove',event => {
        if (event.pointerId !== gesture?.id) return;
        const { horizontal } = gesture;
        const dx = event.clientX - gesture.x, dy = event.clientY - gesture.y;
        const along = Math.abs(horizontal ? dx : dy), across = Math.abs(horizontal ? dy : dx);
        if (!gesture.dragging && (along < 7 || along < across)) return;
        if (!gesture.dragging) {
            const rail = nav.getBoundingClientRect();
            gesture.origin = horizontal ? rail.left + nav.clientLeft : rail.top + nav.clientTop - nav.scrollTop;
            gesture.boxes = items.map(({offsetLeft,offsetTop,offsetWidth,offsetHeight}) =>
                ({offsetLeft,offsetTop,offsetWidth,offsetHeight}));
            gesture.centers = gesture.boxes.map(box => horizontal ? box.offsetLeft + box.offsetWidth/2 :
                box.offsetTop + box.offsetHeight/2);
            gesture.dragging = true;
            nav.setAttribute('data-dragging','');
        }
        const { centers,origin,boxes } = gesture;
        const point = (horizontal ? event.clientX : event.clientY) - origin;
        const position = Math.min(Math.max(...centers),Math.max(Math.min(...centers),point));
        const closest = centers.reduce((best,value,index) =>
            Math.abs(value - position) < Math.abs(centers[best] - position) ? index : best,0);
        previewItem(items[closest]);
        paint(items[closest],horizontal,position,boxes[closest]);
    });

    function endGesture(event) {
        if (event.pointerId !== gesture?.id) return;
        const { dragging } = gesture;
        gesture = null;
        nav.removeAttribute('data-dragging');
        if (!dragging) return;
        skipClick = true;
        commit(event.type === 'pointerup' ? preview : null);
    }
    for (const event of ['pointerup','pointercancel','lostpointercapture']) nav.addEventListener(event,endGesture);

    nav.addEventListener('click',event => {
        if (skipClick && event.detail) {
            skipClick = false;
            event.stopImmediatePropagation();
        }
    },true);

    nav.addEventListener('wheel',event => {
        if (gesture || event.ctrlKey || !event.target.closest('.nav-item')) return;
        const horizontalWheel = Math.abs(event.deltaX) > Math.abs(event.deltaY);
        const rtl = getComputedStyle(nav).direction === 'rtl';
        const movement = horizontalWheel ? event.deltaX * (rtl ? -1 : 1) : event.deltaY;
        if (!movement) return;
        event.preventDefault();
        wheelDistance += movement * (event.deltaMode ? 30 : 1);
        if (Math.abs(wheelDistance) >= 30) {
            const index = items.indexOf(preview ?? active) + Math.sign(wheelDistance);
            previewItem(items[Math.max(0,Math.min(items.length-1,index))]);
            wheelDistance = 0;
            paint();
        }
        clearTimeout(wheelTimer);
        wheelTimer = setTimeout(() => {
            const item = preview;
            stopWheel();
            commit(item);
        },180);
    },{ passive:false });

    const observer = new ResizeObserver(() => { if (!gesture?.dragging) paint(); });
    observer.observe(nav);
    return {
        node:nav,
        update(tab,requestCount) {
            active = items.find(item => item.dataset.tab === (tab === 'admin' ? 'profile' : tab)) ?? items[0];
            items.forEach((item,index) => {
                if (item === active) item.setAttribute('aria-current','page');
                else item.removeAttribute('aria-current');
                item.querySelector('.nav-label').textContent = t(tabs[index][1]);
            });
            requestBadge.textContent = requestCount > 99 ? '99+' : String(requestCount);
            requestBadge.hidden = !requestCount;
            if (!gesture?.dragging) paint();
        },
        destroy() {
            stopWheel();
            observer.disconnect();
        },
    };
}
