import test from 'node:test';
import assert from 'node:assert/strict';

// Only the text renderer is needed. A minimal element records attributes and user actions.
globalThis.localStorage = { getItem:() => 'fa' };
globalThis.document = {
    createElement(tag) {
        return {
            tag,
            setAttribute(key,value) { this[key] = value; },
            addEventListener(event,action) { this[event] = action; },
            append(...children) { this.children = children; },
        };
    },
};
const { messageText,channelTitle } = await import('../public/ui.js');
const elements = parts => parts.filter(part => typeof part!=='string');

test('resolve handles only on tap and keep Persian punctuation and casing',() => {
    const taps = [];
    const text = 'سلام @Teenista، (@ali_27) 👋';
    const parts = messageText(text,(token,target) => taps.push([token,target]));
    const buttons = elements(parts);
    assert.deepEqual(taps,[]);
    assert.equal(parts.map(part => part.children?.[0] ?? part).join(''),text);
    assert.deepEqual(buttons.map(b => b.dir),['ltr','ltr']);
    buttons[1].click({ currentTarget:buttons[1] });
    assert.deepEqual(taps,[['@ali_27',buttons[1]]]);
});

test('ignore email, URL, doubled @ and invalid lengths',() => {
    const text = 'a@domain.com https://example.com/@abc @@abc @ab @abcdefghijklmnopqrstuvwxyz';
    assert.deepEqual(messageText(text),[text]);
    assert.equal(elements(messageText('@'+'x'.repeat(24))).length,1);
});

test('channel hashtags and external links remain distinct from handles',() => {
    const parts = messageText('<b> #خبر @aaa https://example.org/@bbb',()=>{},()=>{});
    assert.equal(parts[0],'<b> ');
    const [tag,mention,link] = elements(parts);
    assert.equal(tag.className,'channel-tag');
    assert.equal(mention.className,'message-handle');
    assert.equal(link.href,'https://example.org/@bbb');
    assert.equal(link.rel,'noopener noreferrer');
});

test('a lookalike display name alone never grants a verified badge',() => {
    for (const verified of [undefined,false,0,'0']) {
        assert.equal(channelTitle({ name:'Teenista',verified }),'Teenista');
    }
});
