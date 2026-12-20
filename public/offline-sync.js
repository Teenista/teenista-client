import { base64,verifyDevices } from './crypto.js';
import { rememberOfflineMessage,rememberOfflinePortrait } from './offline-store.js?v=50';

export function portraitReference(room) {
    if (room.revision) return [room.revision,{ r:'channelAsset',id:room.id,type:'avatar',rev:room.revision }];
    if (room.group_photo) return [room.group_photo,{ r:'groupPhoto',id:room.id,rev:room.group_photo }];
    if (room.avatar && room.peer) return [room.avatar,{ r:'avatarImage',id:room.peer,rev:room.avatar }];
    return [];
}

export function createOfflineSync(api,active) {
    const saved = new Map(), portraits = new Set();
    let task, wave;
    function cancel() {
        clearTimeout(task);
        wave?.abort();
        saved.clear();
        portraits.clear();
    }

    async function recent(item,owner,device,signal) {
        const page = await api('messages',undefined,{ room:item.id,limit:30,inline:0 },{ signal });
        const eligible = page.messages.filter(message=>message.wrapped && message.inline_body && !Number(message.deleted));
        const devices = new Map(eligible.map(message=>[message.device,{
            id:message.device,user:message.sender,publicKey:message.publicKey
        }]));
        const trusted = new Set();
        for (const sender of devices.values()) {
            try {
                await verifyDevices(owner,[sender],()=>false);
                trusted.add(sender.id);
            } catch { /* Leave untrusted messages for the normal conversation. */ }
        }
        if (signal.aborted || !active(owner,device)) return;
        for (const message of eligible) {
            if (trusted.has(message.device)) rememberOfflineMessage(owner,device,item.id,message,message.inline_body);
        }
        saved.set(item.id,item.latest);
    }

    async function portrait(room,owner,device,signal) {
        const [revision,query] = portraitReference(room);
        if (!revision || portraits.has(revision)) return;
        const response = await fetch('api.php?'+new URLSearchParams(query),{ signal,credentials:'same-origin',cache:'force-cache' });
        if (!response.ok || response.headers.get('Content-Type')?.split(';')[0]!=='image/jpeg') return;
        let photo = await response.blob();
        if (photo.size>125000) {
            const bitmap = await createImageBitmap(photo,{ resizeWidth:112,resizeHeight:112,resizeQuality:'medium' });
            try {
                const canvas = document.createElement('canvas');
                canvas.width = canvas.height = 112;
                canvas.getContext('2d').drawImage(bitmap,0,0,112,112);
                photo = await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.78));
            } finally { bitmap.close(); }
        }
        if (!photo || signal.aborted || !active(owner,device)) return;
        await rememberOfflinePortrait(owner,revision,'data:image/jpeg;base64,'+base64(new Uint8Array(await photo.arrayBuffer())));
        portraits.add(revision);
    }

    function warm(rooms,channels,owner,device) {
        clearTimeout(task);
        task = setTimeout(async () => {
            if (!active(owner,device)) return;
            wave?.abort();
            wave = new AbortController();
            const { signal } = wave;
            const work = [
                ...rooms.filter(item=>item.latest && saved.get(item.id)!==item.latest).slice(0,16)
                    .map(item=>()=>recent(item,owner,device,signal)),
                ...[...rooms.slice(0,30),...channels.slice(0,10)].map(item=>()=>portrait(item,owner,device,signal)),
            ];
            await Promise.all(Array.from({ length:2 },async () => {
                while (work.length && !signal.aborted && active(owner,device)) {
                    try { await work.shift()(); } catch { /* A later online sync can fill missing data. */ }
                }
            }));
        },350);
    }
    return { warm,cancel };
}
