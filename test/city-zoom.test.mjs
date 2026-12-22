import test from 'node:test';
import assert from 'node:assert/strict';
import {bindMapPan,mapView,mapUnit,zoomMap,resetMap,mapPoint} from '../public/map-motion.js';

function setup(width,height) {
    globalThis.ResizeObserver=class {observe(){}};
    globalThis.document={createElement:()=>({setAttribute(){},getContext(){return null;}})};
    const controls=[{},{}],handlers={};
    const viewport={clientWidth:width,clientHeight:height,
        getBoundingClientRect:()=>({left:0,top:0}),addEventListener:(key,fn)=>{handlers[key]=fn;},
        parentElement:{querySelectorAll:()=>controls}};
    const map={setAttribute(){},classList:{toggle(){}},querySelector:()=>null};
    const surface={querySelector:()=>({addEventListener(){}}),append(){}};
    bindMapPan(map,surface,viewport,[23.5,22.5,155,155],{start(){},finish(){},layout(){}});
    return {map,controls,handlers};
}

test('the former closest view is now the overview on mobile and desktop',()=>{
    for(const [w,h] of [[360,800],[1440,900]]) {
        const {map,controls}=setup(w,h);
        const span=()=>Math.min(mapView(map).width,mapView(map).height);
        assert.equal(Math.round(span()),155);
        assert.equal(controls[1].disabled,true);
        zoomMap(map,.0001);
        assert.equal(span(),3);
        assert.equal(controls[0].disabled,true);
        assert.ok(Math.abs(mapView(map).x+mapView(map).width/2-101)<1e-5);
        assert.ok(Math.abs(mapView(map).y+mapView(map).height/2-100)<1e-5);
        for(let i=0;i<10;i++) {
            const screenWidth=56*mapUnit(map)*w/mapView(map).width;
            assert.ok(Math.abs(screenWidth-56)<1e-5);
            zoomMap(map,1.6);
        }
        resetMap(map);
        assert.equal(Math.round(span()),155);
    }
});
test('wheel zoom keeps the plot under the cursor',()=>{
    const {map,handlers}=setup(390,844);
    const event={clientX:110,clientY:295,deltaY:-120,preventDefault(){}};
    const before=mapPoint(map,event);
    handlers.wheel(event);
    const after=mapPoint(map,event);
    assert.ok(Math.hypot(before.x-after.x,before.y-after.y)<.0001);
});
