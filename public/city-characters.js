import { t,lang } from './i18n.js?v=33';
import { svg } from './ui.js?v=33';

const palettes = [
    ['Nika','نیکا','#173e44','#c48160','#302532','#29b6ab',0,1],
    ['Lila','لیلا','#3e284b','#a55e42','#231d2e','#b46d99',1,2],
    ['Roya','رویا','#153951','#e1aa86','#302b4d','#5f99d8',2,3],
    ['Darya','دریا','#4c2c37','#d1977b','#4a263d','#c0646d',3,0],
    ['Samin','ثمین','#203c35','#b97759','#251f29','#83ae69',4,4],
    ['Ava','آوا','#232650','#d09174','#483e80','#8a81df',1,3],
    ['Hasti','هستی','#273d4c','#88503d','#201d2b','#73c5df',5,1],
    ['Mina','مینا','#512b3c','#c68e67','#6e2b50','#ad6089',6,0],
    ['Nora','نورا','#493337','#ebad92','#923c36','#e5a060',2,2],
    ['Baran','باران','#25443c','#c08465','#3b2b35','#43a67e',3,4],
    ['Arman','آرمان','#264740','#c28769','#3a2a27','#6bbb9b',7,0],
    ['Kian','کیان','#483238','#e1a383','#512b3c','#d07e6f',8,3],
    ['Rad','راد','#243755','#ba8367','#30273e','#728ddd',9,2],
    ['Soroush','سروش','#244952','#8c513d','#242231','#359c9f',10,1],
    ['Navid','نوید','#3d3b49','#cb9374','#646477','#9faec7',7,2],
    ['Omid','امید','#3f2a4d','#d5a188','#412855','#be81c6',11,3],
    ['Mahan','ماهان','#433836','#9f6549','#302c29','#d6a858',12,4],
    ['Sina','سینا','#273d52','#d39a78','#273047','#5799ba',13,1],
    ['Ramin','رامین','#4b2a46','#b9775a','#35212c','#c77c9d',9,0],
    ['Arash','آرش','#26384d','#e1a98a','#30374e','#7c9fcd',4,4],
];

const hairShapes = [
    'M30 50C24 24 33 11 50 10C70 9 78 23 72 49L65 42 60 26C52 35 40 34 31 48Z',
    'M26 50C14 46 20 34 17 29C15 20 24 13 32 13C33 3 48 6 54 9C67 4 75 13 75 19C86 22 86 39 74 48L62 30 55 27 44 31 36 27Z',
    'M23 58L24 35C25 5 66 3 75 28L78 62 68 58 66 35C58 39 50 35 42 26L31 43 33 58Z',
    'M27 55C22 23 34 10 54 12C68 12 77 25 73 43C75 53 73 66 70 77L64 66 65 34C52 37 51 24 45 21C42 37 31 40 31 47Z',
    'M25 67C22 51 20 33 27 23C36 9 59 9 69 17C79 25 75 58 79 72L67 72 65 32 57 29 44 31 35 44 33 68Z',
    'M26 47C21 31 28 16 39 13C48 4 61 10 63 15C75 17 77 28 71 44L65 25 57 23 44 24 33 38Z',
    'M25 40C24 22 37 12 51 12C67 13 75 23 76 41L65 36C62 30 57 27 50 27C38 28 33 31 33 45L33 66 23 86 17 68Z',
    'M28 44C25 29 28 19 41 16C47 8 64 10 72 20L70 43 64 33 61 24C51 26 41 29 33 35L33 43Z',
    'M23 38C23 13 36 7 50 8C64 8 76 18 76 40L68 39 67 34C51 30 38 30 26 38Z',
    'M28 43C23 25 33 16 42 13L67 14 74 23 70 41 64 28 50 26 37 30 33 42Z',
    'M26 47C21 29 29 24 28 20C36 10 64 11 72 22L74 43 66 42 64 30 35 29 33 43Z',
    'M26 44C20 37 21 24 26 21C26 14 36 13 40 13C43 5 61 8 66 13C80 13 79 30 73 43L63 26 52 24 44 27 35 25 33 42Z',
    'M29 40C26 24 33 17 43 15L57 15C69 17 74 27 71 40L65 26 35 26Z',
    'M24 35C24 19 35 11 50 11C67 11 74 19 75 33L91 37 72 41 56 34 25 40Z',
];

function node(tag,attrs) { return svg(tag,attrs); }

export function characterPortrait(id,classes = '') {
    id = Number(id);
    const data = Number.isInteger(id) ? palettes[id-1] : null;
    if (!data) return null;
    const [en,fa,back,skin,hair,coat,style,detail] = data;
    const portrait = node('svg',{ class:'character-portrait '+classes,viewBox:'0 0 100 100',
        role:'img','aria-label':lang()==='fa' ? fa : en });
    const path = (d,fill) => node('path',{d,fill});
    const ellipse = (cx,cy,rx,ry,fill) => node('ellipse',{cx,cy,rx,ry,fill});
    const line = (d,stroke,width=1.5) => node('path',{d,fill:'none',stroke,'stroke-width':width,'stroke-linecap':'round','stroke-linejoin':'round'});
    portrait.append(node('rect',{x:0,y:0,width:100,height:100,fill:back}),
        path('M0 72L67 0H82L0 90ZM35 100L100 26V50L62 100Z','#ffffff0a'),
        ellipse(52,47,37,35,'#f8f6dd10'),
        path('M4 100C8 86 24 78 44 75L60 75C76 78 92 85 98 100Z',coat),
        path('M10 100C20 90 30 85 42 81L47 100Z','#17293948'),
        path('M68 79C81 83 92 90 98 100H77Z','#ffffff23'),
        path('M43 69H58V84C54 89 47 88 43 84Z',skin),
        path('M42 70H59V80L44 77Z','#351e2b48'),
        path('M40 77L48 86 51 100H42L34 82ZM61 77L55 87 56 100H65L70 83Z','#1320334c'),
        ellipse(31,53,4,6,skin),ellipse(69,53,4,6,skin),
        path('M31 38C31 23 39 18 50 18C62 18 69 29 69 43L67 58C65 68 59 75 50 75C41 75 34 68 32 57Z',skin),
        path('M55 25C65 28 69 41 67 55C64 68 59 74 52 74L58 65 61 54 60 42Z','#38233440'),
        path(hairShapes[style],hair),
        path('M29 29C34 18 42 15 52 15C61 16 67 22 68 24C59 20 54 20 50 21C41 21 37 24 29 29Z','#ffffff25'),
        line('M36 43Q41 41 46 43M55 43Q60 41 64 43',hair,1.8),
        line('M37 48Q40 46 45 48M55 48Q59 46 63 48','#422b39'),
        ellipse(41,49,1.2,1.6,'#251d2b'),ellipse(59,49,1.2,1.6,'#251d2b'),
        line('M50 49L48 56 51 57','#733a43'),
        line('M45 62Q50 64 56 61','#6b3645',1.45));
    if (detail===1) {
        portrait.append(path('M27 31Q49 21 73 30L72 34Q48 28 27 36Z',coat),ellipse(68,58,2,2,'#f0d47a'));
    } else if (detail===2) {
        portrait.append(line('M33 46H46L47 53Q42 56 36 52Z M54 46H67L65 52Q59 56 54 53Z M47 48H54','#e5dbe7',1.3));
    } else if (detail===3) {
        portrait.append(path('M25 38Q48 24 75 30L76 35Q51 31 25 42Z','#16233291'));
    } else if (detail===4) {
        portrait.append(line('M43 82L36 91M59 83L67 92M32 57V64M69 57V62','#eed19c',1.75));
    }
    if (id===11 || id===15 || id===17) {
        portrait.append(path('M34 59Q42 65 50 65Q59 65 66 59C63 71 57 75 50 75C43 74 37 71 34 59Z',hair+'ae'));
    }
    if (id===19) portrait.append(line('M43 60Q47 57 50 59Q53 57 57 60',hair,1.8));
    return portrait;
}

export function characterCollection() {
    return palettes.map(([en,fa],index)=>({ id:index+1,name:lang()==='fa' ? fa : en,
        category:index<10 ? 'womenCharacters' : 'menCharacters' }));
}

export function characterLabel(id) {
    return t(palettes[id-1] ? 'selectedCharacter' : 'chooseCharacter');
}
