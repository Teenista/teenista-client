import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

async function preview({item,locked=false,fail=false,kind="message"}={}) {
    let shown;
    const context = {
        importScripts() {},
        self: {
            addEventListener() {},
            registration:{ showNotification(title,options) {shown={title,...options};} },
            pushCrypto:{
                localRead:async()=>locked ? null : {privateKey:'local'},
                verifyDevices:async()=>{},
                decrypt:async()=>({header:{type:'text',text:'Hi  there'}}),
            },
        },
        URL,URLSearchParams,AbortSignal,setTimeout,clearTimeout,
        fetch:async (url,opts)=>{
            if (fail) throw Error('unavailable');
            assert.equal(opts.cache,'no-store');
            assert.equal(opts.credentials,'same-origin');
            return {ok:true,json:async()=>({item,recipient:'user',device:'device'})};
        },
    };
    const source=await readFile(new URL('../public/sw.js',import.meta.url),'utf8');
    runInNewContext(source,context);
    const room='a'.repeat(32);
    await context.displayPush({room,seq:2,kind});
    assert.equal(shown.data.hash,kind==='test'?'#gap-chats':'#gap-chat='+room);
    return shown;
}

const item={name:'Alex',sender:'peer',avatar:'revision',wrapped:'wrapped',ciphertext:'payload'};
test('notification uses sender and local preview',async()=>{
    const shown=await preview({item});
    assert.equal(shown.title,'Alex');
    assert.equal(shown.body,'Hi there');
    assert.match(shown.icon,/r=avatarImage&id=peer&rev=revision/);
});
test('unavailable previews disclose no message content',async()=>{
    for (const data of [{item,locked:true},{item:null},{fail:true}]) {
        const shown=await preview(data);
        assert.equal(shown.body,'New message');
    }
});

test('the device test notification needs no chat or message content',async()=>{
    const result=await preview({kind:'test',fail:true});
    assert.equal(result.body,'Test notification');
    assert.equal(result.tag,'gap-test');
});
