import { t } from './i18n.js?v=33';
import { el,button,field } from './ui.js?v=33';

const emoji = [['love','❤️'],['laugh','😂'],['wow','😮'],['sad','😢'],['fire','🔥'],['clap','👏']];

export function createStickerInput() {
    const prompt = field(t('stickerPrompt'),'stickerPrompt',{ maxlength:160,dir:'auto' });
    const details = el('div',{ class:'stack' });
    const kind = el('select',{ name:'stickerKind',onchange:render },
        el('option',{ value:'' },t('noSticker')),
        el('option',{ value:'poll' },t('storyPoll')),
        el('option',{ value:'question' },t('storyQuestion')));
    const choices = Array.from({ length:4 },(_,index) => field(t('pollOption')+' '+(index+1),'choice'+index,
        { maxlength:65,required:index<2,dir:'auto' }));
    function render() {
        details.replaceChildren(...(kind.value ? [prompt,...(kind.value==='poll' ? choices : [])] : []));
    }
    const root = el('div',{ class:'story-sticker-editor stack' },
        el('label',{ class:'field' },el('span',{},t('storySticker')),kind),details);
    return { root,read:data => {
        if (!data.stickerKind) return null;
        const result = { kind:data.stickerKind,prompt:data.stickerPrompt };
        if (result.kind==='poll') result.choices = choices.map((_,index)=>data['choice'+index]?.trim()).filter(Boolean);
        return result;
    } };
}

function pollResult({ sticker,counts,owner,choice },vote) {
    const total = counts.reduce((sum,value) => sum+value,0);
    return [
        el('h3',{ dir:'auto' },sticker.prompt),
        el('div',{ class:'poll-options' },...sticker.choices.map((option,index) => {
            const count = counts[index] ?? 0;
            const label = counts.length ? el('strong',{},Math.round(count*100/Math.max(1,total))+'%') : null;
            const control = el('button',{ type:'button',class:'poll-choice',disabled:owner,
                'aria-pressed':String(index===choice),onclick:() => vote(index) },
                el('span',{ dir:'auto' },option),label);
            return el('div',{ class:'poll-result stack' },control,counts.length ?
                el('progress',{ max:Math.max(1,total),value:count,'aria-label':option }) : null);
        })),
        counts.length ? el('p',{ class:'muted fine' },t('pollVotes')+' '+total) : null,
    ];
}

export function createInlinePoll(id,api,handle) {
    const root = el('section',{ class:'story-inline-poll',role:'region','aria-label':t('storyPoll') },
        el('p',{ class:'muted' },t('loading')));
    let busy = false;
    async function update(index) {
        if (busy) return;
        busy = true;
        root.setAttribute('aria-busy','true');
        try {
            const result = index === undefined ? await api('storyInteractions',undefined,{ id }) :
                await api('storyResponse',{ id,mode:'vote',choice:index });
            if (!root.isConnected) return;
            if (result.sticker?.kind === 'poll') root.replaceChildren(...pollResult(result,update).filter(Boolean));
            else root.hidden = true;
        } catch (error) {
            if (!root.isConnected) return;
            if (index === undefined) root.replaceChildren(button(t('retry'),() => update(),{ class:'button' }));
            handle(error);
        } finally {
            busy = false;
            root.removeAttribute('aria-busy');
        }
    }
    return { root,load:() => update() };
}

export function createInteractionPanel(id,api,{ actionButton,form,handle,back,badge }) {
    const contents = el('div',{ class:'stack interaction-content' },el('p',{ class:'muted' },t('loading')));
    const root = el('div',{ class:'stack interaction-panel' },contents,button(t('back'),back));
    let page = 0;
    let pending = false;
    async function set(mode,data) {
        if (pending) return;
        pending = true;
        try {
            page = 0;
            const result = await api('storyResponse',{ id,mode,...data });
            if (root.isConnected) paint(result);
        } finally { pending = false; }
    }
    async function load(next = 0) {
        const response = await api('storyInteractions',undefined,{ id,page:next });
        if (!root.isConnected) return;
        page = next;
        paint(response);
    }
    function paint(data) {
        const pieces = [];
        const { sticker,owner } = data;
        if (sticker) {
            if (sticker.kind==='poll') {
                pieces.push(...pollResult(data,index => set('vote',{ choice:index }).catch(handle)));
            } else {
                pieces.push(el('h3',{ dir:'auto' },sticker.prompt));
            }
            if (sticker.kind==='question' && owner) {
                pieces.push(el('div',{ class:'stack' },
                    data.answers.length ? data.answers.map(answer => el('article',{ class:'story-private-answer' },
                        el('strong',{ dir:'auto' },'@'+answer.username,badge(answer)),el('p',{ dir:'auto' },answer.answer))) :
                        el('p',{ class:'muted' },t('noQuestionAnswers')),
                    el('div',{ class:'actions' },
                        page ? actionButton('back',()=>load(page-1)) : null,
                        data.more ? actionButton('more',()=>load(page+1)) : null)));
            } else if (sticker.kind==='question') {
                pieces.push(form([el('label',{ class:'field' },el('span',{},t('privateStoryAnswer')),
                    el('textarea',{ name:'answer',maxlength:600,rows:3,dir:'auto',required:true,value:data.answer }))],
                t('save'),({answer})=>set('answer',{ answer })),
                data.answer ? actionButton('removeStoryAnswer',()=>set('answer',{ answer:'' })) : null);
            }
        }
        pieces.push(el('div',{ class:'stack' },el('h3',{},t('storyReactions')),
            el('div',{ class:'story-emoji-picker' },...emoji.map(([key,symbol]) =>
                el('button',{ type:'button',class:'reaction-chip','aria-pressed':String(key===data.reaction),
                    'aria-label':t('storyReaction_'+key),onclick:() => set('react',{ reaction:key===data.reaction ? null : key }).catch(handle) },
                    symbol,data.reactions[key] ? ' '+data.reactions[key] : '')))));
        contents.replaceChildren(...pieces.filter(Boolean));
    }
    return { root,load };
}
