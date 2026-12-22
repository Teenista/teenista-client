import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';

globalThis.localStorage={getItem:()=>'en',setItem(){}};
function element(tag) {
    return {
        tag,children:[],listeners:{},isConnected:true,
        classList:{contains:()=>false},
        append(...children){this.children.push(...children);},
        setAttribute(key,value){this[key]=value;},
        addEventListener(type,handler){this.listeners[type]=handler;}
    };
}
globalThis.document={createElement:element,documentElement:{}};
const {el,onContextAction}=await import('../public/ui.js');
const {setLanguage}=await import('../public/i18n.js?v=33');

test('language chooses rank position independently of name direction',()=>{
    for (const locale of ['en','fa']) {
        setLanguage(locale);
        for (const name of ['علی','Alex']) {
            const rank={classList:{contains:key=>key==='identity-rank'}};
            const [pair]=el('strong',{dir:'auto'},name,[rank,null]).children;
            assert.equal(pair.dir,locale==='fa'?'rtl':'ltr');
            assert.equal(pair.children[0].tag,'bdi');
            assert.equal(pair.children[0].children[0],name);
            assert.equal(pair.children[1],rank);
        }
    }
});

test('touch hold opens once, ignores release and cancels on scroll',async()=>{
    let opened=0,prevented=0;
    const press={isPrimary:true,pointerType:'touch',button:0,clientX:10,clientY:10};
    const event={cancelable:true,preventDefault(){prevented++;}};
    const actions=onContextAction(element('button'),()=>opened++).listeners;
    actions.pointerdown(press);
    actions.pointermove({...press,clientY:30});
    await delay(510);
    assert.equal(opened,0);
    actions.pointerdown(press);
    await delay(510);
    actions.contextmenu(event);
    actions.touchend(event);
    assert.equal(opened,1);
    assert.equal(prevented,2);
});

test('right-click and keyboard context actions use the same menu',()=>{
    for (const type of ['contextmenu','keydown']) {
        let opened=false;
        const actions=onContextAction(element('button'),()=>{opened=true;}).listeners;
        actions[type]({key:'ContextMenu',preventDefault(){}});
        assert.ok(opened);
    }
});
