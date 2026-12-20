import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir,readFile } from 'node:fs/promises';

globalThis.localStorage = {getItem:()=> 'fa'};
function element(tag) {
    return { tag,children:[],
        setAttribute(name,value) { this[name] = String(value); },
        addEventListener(event,action) { this[event] = action; },
        append(...nodes) { this.children.push(...nodes); },
    };
}
globalThis.document = {createElement:element,createElementNS:(_,tag)=>element(tag)};
const { icon,optionGroup,optionRow } = await import('../public/ui.js');

test('each literal action icon resolves to a path in the shared grid',async () => {
    const names = new Set(['userPlus','person','lock','phone','mutedBell','unpin','userMinus']);
    const dir = new URL('../public/',import.meta.url);
    for (const file of await readdir(dir)) {
        if (!file.endsWith('.js') || /-v\d+\.js$/.test(file)) continue;
        const js = await readFile(new URL(file,dir),'utf8');
        for (const match of js.matchAll(/(?:\bicon\s*[:(]\s*|\bglyph\s*:\s*|(?:menuAction|optionRow|settingRow|row)\('[\w]+',\s*)'(\w+)'/g)) names.add(match[1]);
    }
    assert.ok(names.size>40);
    for (const name of names) {
        const svg = icon(name,20);
        assert.equal(svg.viewBox,'0 0 24 24');
        assert.equal(svg['aria-hidden'],'true');
        assert.match(svg.children[0].d,/^[mM]/,name);
    }
});

test('rows keep zero counts, optional actions, Persian labels and destructive state',() => {
    const members = optionRow('groupMembers','people',()=>{},{value:0,next:true});
    const remove = optionRow('memberRemoved','userMinus',()=>{},{danger:true});
    const list = optionGroup(null,members,false,remove);
    assert.deepEqual(list.children,[members,remove]);
    assert.equal(members.children[1].children[0],'اعضا');
    assert.equal(members.children[2].tag,'bdi');
    assert.equal(members.children[2].children[0],0);
    assert.equal(members.children[3].children[0]['data-symbol'],'chevronForward');
    assert.equal(remove['data-accent'],'danger');
    assert.equal(remove.children.length,2);
});
