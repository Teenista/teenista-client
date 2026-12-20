let dataPromise;

export const emojiKey = text => typeof text==='string' ? text.replace(/\uFE0F/g,'') : '';
const emojiStart = /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|[#*0-9]\ufe0f?\u20e3)/u;
const pictograph = String.raw`[\p{Extended_Pictographic}\u{1F000}-\u{1FAFF}][\uFE0E\uFE0F]?[\u{1F3FB}-\u{1F3FF}]?`;
const emojiPattern = new RegExp(String.raw`\p{Regional_Indicator}{2}|[#*0-9]\uFE0F?\u20E3|${pictograph}(?:\u200D${pictograph})*(?:[\u{E0020}-\u{E007E}]+\u{E007F})?`,'gu');

export function emojiData() {
    dataPromise ??= import('./emoji-data.js?v=54').then(({default:groups}) => {
        const entries = Object.values(groups).flat();
        const byKey = new Map(), slots = new Map();
        entries.forEach((entry,index) => {
            const key = emojiKey(entry[0]);
            byKey.set(key,entry);
            slots.set(key,index);
        });
        return { groups,entries,byKey,slots };
    }).catch(error => { dataPromise = undefined; throw error; });
    return dataPromise;
}

export async function singleEmojiKey(draft) {
    if (!emojiStart.test(draft) || /\s/u.test(draft) || draft.length>32) return '';
    const key = emojiKey(draft);
    return (await emojiData()).byKey.has(key) ? key : '';
}

export function* emojiMatches(text,catalog) {
    for (const match of text.matchAll(emojiPattern)) {
        const value = match[0];
        const key = emojiKey(value);
        const entry = catalog.byKey.get(key);
        // Plain © and similar text symbols keep their text presentation.
        if (entry && (value===entry[0] || value.includes('\ufe0f') || value.includes('\u200d') || value==='❤')) {
            yield { value,index:match.index,slot:catalog.slots.get(key) };
        }
    }
}
