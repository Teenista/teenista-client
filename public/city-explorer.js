import { t } from './i18n.js?v=33';
import { el,svg,icon,searchInput } from './ui.js?v=33';
import { mapUnit,mapView } from './map-motion.js';

export const places = [
    { name:'pineHeadlands',type:'placeNature',x:110,y:71 },
    { name:'westMarina',type:'placeLandmark',x:125,y:318 },
    { name:'harborDistrict',type:'placeDistrict',x:139,y:436 },
    { name:'lakeOverlook',type:'placeNature',x:418,y:131 },
    { name:'copperRidge',type:'placeLandmark',x:510,y:227 },
    { name:'eastMarket',type:'placeDistrict',x:899,y:255 },
    { name:'bayGardens',type:'placeNature',x:483,y:507 },
    { name:'cedarHills',type:'placeNature',x:759,y:576 },
    { name:'summitTrail',type:'placeLandmark',x:96,y:753 },
    { name:'southernAvenues',type:'placeDistrict',x:817,y:749 },
    { name:'southDocks',type:'placeLandmark',x:857,y:893 },
];

export const socialIntents = ['friends','talk','play'];
export const intentLabel = intent => t(intent==='friends' ? 'intentFriends' : intent==='talk' ? 'intentTalk' :
    intent==='play' ? 'intentPlay' : 'everyoneNearby');

export function createCityExplorer(map,onIntent,onNavigate) {
    const layer = svg('g',{ class:'city-place-layer' });
    map.insertBefore(layer,map.querySelector('.map-pins'));
    const search = searchInput(t('searchPlaces'));
    const list = el('div',{ class:'city-place-list' });
    const explorable = el('div',{ class:'city-search-panel',hidden:true },
        el('div',{ class:'search-box' },icon('search',17),search),list);
    const filter = el('select',{ 'aria-label':t('discoveryModes'),
        onchange:event => onIntent(event.target.value || null) },
        el('option',{ value:'' },t('everyoneNearby')),
        ...socialIntents.map(intent=>el('option',{ value:intent },intentLabel(intent))));
    const filters = el('label',{ class:'city-filter' },el('span',{},t('discoveryModes')),filter);
    const tab = (tabName,active,handler) => el('button',{ type:'button',class:'filter-chip',
        'aria-pressed':String(active),onclick:handler },t(tabName));
    const people = tab('nearbyPeople',true,()=>switchMode(false));
    const city = tab('exploreCity',false,()=>switchMode(true));
    let selected, exploring = false, rendered;
    const root = el('div',{ class:'city-explorer' },el('div',{ class:'city-tabs' },people,city),filters,explorable);

    function select(place) {
        selected = place;
        onNavigate(place);
        showResults();
    }

    function paint() {
        const view = mapView(map);
        const signature = exploring ? [view.x,view.y,view.width,view.height,selected?.name].join(':') : '';
        if (signature===rendered) return;
        rendered = signature;
        layer.replaceChildren();
        if (!exploring) return;
        const scale = mapUnit(map);
        for (const place of places) {
            if (place.x<view.x || place.x>view.x+view.width || place.y<view.y || place.y>view.y+view.height) continue;
            const mark = svg('g',{ class:'city-place-mark'+(selected===place ? ' city-place-current' : ''),
                transform:'translate('+place.x+' '+place.y+') scale('+scale+')',
                role:'button',tabindex:0,'aria-label':t(place.name) });
            const label = svg('text',{ y:-15,'text-anchor':'middle' });
            label.textContent = t(place.name);
            mark.append(svg('circle',{ r:selected===place ? 9 : 6 }),label);
            mark.addEventListener('click',()=>select(place));
            mark.addEventListener('keydown',event => {
                if (event.key==='Enter' || event.key===' ') {
                    event.preventDefault();
                    select(place);
                    layer.querySelector('.city-place-current')?.focus();
                }
            });
            layer.append(mark);
        }
    }

    function showResults() {
        const phrase = search.value.trim().toLocaleLowerCase();
        const results = places.filter(place => [t(place.name),t(place.type)].some(value=>value.toLocaleLowerCase().includes(phrase)));
        list.replaceChildren(...results.map(place => el('button',{ type:'button',class:'city-place','aria-pressed':String(place===selected),
            onclick:() => select(place) },el('strong',{},t(place.name)),el('span',{ class:'muted fine' },t(place.type)))));
        if (!results.length) list.append(el('p',{ class:'muted fine' },t('noPlaces')));
    }

    function switchMode(active) {
        exploring = active;
        city.setAttribute('aria-pressed',String(active));
        people.setAttribute('aria-pressed',String(!active));
        filters.hidden = active;
        explorable.hidden = !active;
        if (active) showResults();
        onIntent(active ? null : filter.value || null);
        paint();
    }
    search.addEventListener('input',showResults);
    return { root,paint };
}
