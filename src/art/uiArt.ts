import { P, type Pixels } from './pixels';
import type { FacilityId, StatusId, Weather } from '../content/types';
type Draw = (p: Pixels) => void;
function sun(p: Pixels, x = 12, y = 11) {
  p.oval(x - 5, y - 5, 10, 10, P.gold);
  for (const [dx,dy] of [[0,-8],[0,7],[-8,0],[7,0],[-6,-6],[5,-6],[-6,5],[5,5]]) {p.r(P.ink,x+dx,y+dy,2,2);p.r(P.gold,x+dx,y+dy);}
  p.r(P.cream,x-2,y-3,3,1);
}
function cloud(p: Pixels, dark = false, y = 7) {
  const c = dark ? P.grey : P.white;
  p.oval(4,y,10,10,c); p.oval(10,y+2,10,8,c); p.box(2,y+6,20,6,c);
  p.r(c,4,y+5,15,4); p.r(dark ? P.blueDark : P.metal,4,y+10,16,1);
}
function heart(p: Pixels, color = P.red as string) {
  p.box(3,5,7,7,color); p.box(14,5,7,7,color); p.box(6,7,12,9,color);
  for(let y=12;y<=20;y++) {const half=Math.floor((20-y)/2);p.r(P.ink,11-half,y,half*2+2);if(half>0)p.r(color,12-half,y,half*2);}
  p.r(color,5,7,14,5);p.r(P.white,5,7,3,2);
}
function speaker(p: Pixels) {
  p.box(3,9,5,7,P.metal);
  for(let x=8;x<=13;x++){const d=x-8;p.r(P.ink,x,8-d,1,9+d*2);if(x<13)p.r(P.gold,x,9-d,1,7+d*2);}
}
export const UI_ART: Record<string, Draw> = {
  'ui-sunny': p => sun(p),
  'ui-cloudy': p => {sun(p,8,8);cloud(p);},
  'ui-rain': p => {cloud(p,false,3);for(const x of [6,12,18])p.line(P.blueDark,x,17,x-2,21);},
  'ui-storm': p => {cloud(p,true,2);p.r(P.gold,12,13,4,3);p.r(P.gold,10,16,4,2);p.r(P.gold,12,18,2,3);p.r(P.gold,11,21);},
  'ui-hot': p => {sun(p,9,9);p.box(17,5,4,14,P.white);p.r(P.red,18,9,2,10);p.oval(15,16,8,7,P.red);},
  'ui-fog': p => {cloud(p,false,3);p.r(P.grey,2,16,13,2);p.r(P.metal,6,19,16,2);p.r(P.grey,3,22,15,1);},
  'ui-health': p => heart(p),
  'ui-mental': p => {
    p.oval(3,4,10,14,'#e58fa8');p.oval(11,4,10,14,'#e58fa8');p.box(8,8,8,12,'#e58fa8');
    p.line(P.redDark,12,6,12,17);p.r(P.redDark,6,9,3,1);p.r(P.redDark,16,9,3,1);
    p.r(P.redDark,5,13,3,1);p.r(P.redDark,16,14,3,1);p.r(P.white,6,6,3,1);
  },
  'ui-trust': p => {
    p.box(2,9,6,8,P.teal);p.box(16,9,6,8,P.blueDark);p.box(7,7,10,10,P.cream);
    p.line(P.wood,9,8,15,14);p.line(P.wood,9,12,14,17);p.r(P.white,9,8,3,1);
  },
  'ui-injury': p => {
    p.box(3,7,18,10,P.cream);p.box(9,8,6,8,P.white);
    for(const x of [5,17])for(const y of [10,13])p.r(P.wood,x,y);
    p.r(P.red,11,9,2,6);p.r(P.red,10,11,4,2);
  },
  'ui-poisoning': p => {
    p.box(10,3,4,7,P.green);p.oval(6,8,14,13,P.green);p.box(4,14,8,5,P.green);
    p.r(P.green,10,9,6,7);p.r(P.cream,15,10,2,4);p.r(P.greenDark,9,16,5,2);
  },
  'ui-infection': p => {
    p.oval(5,5,14,14,P.green);for(const [x,y] of [[11,1],[11,20],[1,11],[20,11],[3,3],[18,3],[3,18],[18,18]])p.box(x,y,3,3,P.greenDark);
    p.r(P.greenDark,9,9,2,2);p.r(P.greenDark,14,13,2,2);p.r(P.white,8,7,3,1);
  },
  'ui-depression': p => {cloud(p,true,3);p.line(P.blue,8,17,7,21);p.line(P.blue,16,17,15,21);},
  'ui-bag': p => {
    p.box(8,2,8,5,P.woodDark);p.box(4,6,16,16,P.wood);p.r(P.gold,6,7,2,10);
    p.box(7,13,10,7,P.woodDark);p.r(P.gold,10,14,4,2);p.r(P.cream,6,8,12,1);
  },
  'ui-journal': p => {p.book(5,3,P.wood);p.r(P.gold,10,7,5,4);p.r(P.red,14,17,2,5);},
  'ui-menu': p => {for(const y of [4,10,16]){p.box(3,y,18,4,P.cream);p.r(P.gold,4,y+1,16,1);}},
  'ui-close': p => {p.line(P.ink,5,4,19,18,3);p.line(P.ink,18,4,4,18,3);p.line(P.red,6,5,19,18);p.line(P.red,18,5,5,18);},
  'ui-back': p => {p.line(P.ink,10,4,3,11,3);p.line(P.ink,3,11,10,18,3);p.box(5,10,17,5,P.cream);p.line(P.gold,10,6,4,12);p.line(P.gold,4,12,10,18);},
  'ui-dice': p => {p.box(3,3,18,18,P.white);for(const [x,y] of [[6,6],[15,6],[10,10],[6,15],[15,15]])p.r(P.ink,x,y,3,3);},
  'ui-sound-on': p => {speaker(p);p.line(P.teal,17,8,19,10);p.line(P.teal,19,10,19,15);p.line(P.teal,19,15,17,17);p.r(P.teal,22,8,1,10);},
  'ui-sound-off': p => {speaker(p);p.line(P.red,16,9,21,16,2);p.line(P.red,21,9,16,16,2);},
  'ui-pause': p => {p.box(5,4,5,17,P.gold);p.box(14,4,5,17,P.gold);p.r(P.cream,6,5,1,14);p.r(P.cream,15,5,1,14);},
  'ui-play': p => {for(let x=5;x<=19;x++){const half=Math.floor((19-x)/2);p.r(P.ink,x,11-half,1,half*2+2);if(half>0)p.r(P.green,x,12-half,1,half*2);}},
  'ui-book': p => {p.box(2,5,10,15,P.white);p.box(12,5,10,15,P.cream);p.r(P.wood,11,5,2,17);for(const y of [8,12,16]){p.r(P.grey,4,y,5,1);p.r(P.wood,15,y,5,1);}},
  'ui-challenge': p => {p.box(2,6,20,14,P.white);p.line(P.wood,3,7,12,14);p.line(P.wood,12,14,21,7);p.r(P.red,16,8,3,3);},
  'ui-lock': p => {p.oval(7,2,10,13,P.metal);p.oval(10,5,4,7,P.cream);p.box(5,11,14,11,P.gold);p.r(P.ink,11,14,2,4);p.r(P.white,7,13,1,6);},
  'ui-clock': p => {p.oval(2,2,20,20,P.cream);p.r(P.ink,11,5,2,8);p.r(P.ink,12,11,6,2);p.r(P.red,11,11,2,2);},
  'ui-dawn': p => {p.oval(6,8,12,12,P.gold);p.r(P.blueDark,2,17,20,2);p.r(P.blue,4,21,16,1);p.r(P.gold,11,3,2,3);p.r(P.gold,3,9,2,2);p.r(P.gold,19,9,2,2);},
  'ui-dusk': p => {p.oval(6,8,12,12,P.red);p.r(P.blueDark,2,17,20,2);p.r(P.blue,4,21,16,1);p.r(P.gold,11,3,2,3);p.r(P.gold,3,9,2,2);p.r(P.gold,19,9,2,2);},
  'ui-moon': p => {
    const inside=(x:number,y:number)=>((x-11)/8)**2+((y-11)/10)**2<=1&&((x-15)/8)**2+((y-8)/9)**2>=1;
    for(let y=1;y<=21;y++)for(let x=2;x<=20;x++)if(inside(x,y))p.r(!inside(x-1,y)||!inside(x+1,y)||!inside(x,y-1)||!inside(x,y+1)?P.ink:P.gold,x,y);
    p.r(P.gold,20,3,2,2);
  },
  'ui-tide': p => {for(const y of [6,11,16])for(const x of [2,10,18]){p.r(P.blueDark,x,y,4,2);p.r(P.blue,x+2,y+2,4,2);}},
  'ui-forecast': p => {p.box(3,4,18,18,P.white);p.r(P.red,4,5,16,4);p.r(P.ink,7,2,2,5);p.r(P.ink,16,2,2,5);p.oval(8,11,8,8,P.gold);},
  'ui-warning': p => {for(let y=3;y<=21;y++){const half=Math.floor((y-2)/2);p.r(P.ink,11-half,y,half*2+2);if(half)p.r(P.gold,12-half,y,half*2);}p.r(P.ink,11,10,2,5);p.r(P.ink,11,18,2,2);},
  'ui-pin': p => {p.oval(5,2,14,15,P.red);p.oval(9,5,6,6,P.cream);for(let y=14;y<=21;y++){const h=Math.floor((21-y)/2);p.r(P.ink,11-h,y,h*2+2);if(h)p.r(P.red,12-h,y,h*2);}},
  'ui-target': p => {p.oval(2,2,20,20,P.red);p.oval(5,5,14,14,P.white);p.oval(9,9,6,6,P.red);},
  'ui-share': p => {p.box(3,12,18,10,P.cream);p.r(P.cream,4,10,16,5);p.line(P.ink,11,3,11,15,3);p.line(P.ink,5,8,11,2,2);p.line(P.ink,11,2,17,8,2);p.line(P.teal,6,8,12,2);p.line(P.teal,12,2,18,8);},
  'ui-save': p => {p.box(3,3,18,19,P.blueDark);p.box(6,4,12,7,P.metal);p.r(P.ink,13,5,2,4);p.box(6,14,12,7,P.white);p.r(P.grey,9,16,6,1);p.r(P.grey,9,18,6,1);},
  'ui-lifebuoy': p => {p.oval(2,2,20,20,P.white);p.oval(7,7,10,10,P.cream);p.r(P.red,9,3,6,4);p.r(P.red,9,17,6,4);p.r(P.red,3,9,4,6);p.r(P.red,17,9,4,6);},
  'ui-person': p => {p.oval(7,2,10,11,P.cream);p.box(4,14,16,9,P.teal);p.r(P.ink,9,6);p.r(P.ink,14,6);p.r(P.wood,10,10,4,1);},
};
const EXTRA_UI_ART: Record<string,Draw> = {

  'ui-island': p => {p.oval(2,15,20,7,P.gold);p.r(P.blueDark,1,21,22,2);p.line(P.ink,12,17,14,6,2);p.line(P.wood,13,17,15,6);p.line(P.greenDark,14,6,7,3,2);p.line(P.green,14,6,20,3,2);p.line(P.green,14,6,20,9,2);},
  'ui-palm': p => {p.box(10,10,4,12,P.wood);for(const [x,y] of [[3,4],[19,3],[2,10],[20,10]])p.line(P.greenDark,12,7,x,y,2);p.r(P.green,4,5,7,2);p.r(P.green,13,4,7,2);p.r(P.gold,14,9,3,3);},
  'ui-tree': p => {p.box(10,12,4,11,P.wood);p.oval(3,2,18,16,P.greenDark);p.oval(4,3,13,10,P.green);p.r(P.gold,7,6,3,1);},
  'ui-peak': p => {for(let y=3;y<=21;y++){const h=Math.floor((y-2)/2);p.r(P.ink,11-h,y,h*2+2);if(h)p.r(y<9?P.white:P.grey,12-h,y,h*2);}p.line(P.metal,11,9,6,19);},
  'ui-cave': p => {p.oval(2,4,20,18,P.grey);p.box(7,11,11,11,P.ink);p.r(P.metal,5,7,4,2);p.r(P.wood,9,21,8,1);},
  'ui-ship': p => {p.box(2,12,20,6,P.blueDark);p.box(6,7,13,6,P.white);p.box(10,3,4,5,P.red);for(const x of [8,13,18])p.r(P.blue,x,9,2,2);p.r(P.red,3,14,18,1);p.r(P.blue,5,20,15,2);},
  'ui-plane': p => {p.box(2,10,20,5,P.white);p.box(10,3,5,18,P.metal);p.r(P.blue,16,11,3,2);p.r(P.red,3,9,3,2);p.r(P.ink,10,2,3,1);},
  'ui-film': p => {p.box(2,4,20,17,P.grey);p.r(P.ink,3,9,18,11);for(const x of [4,10,16])p.r(P.white,x,5,3,3);p.r(P.red,10,13,5,4);},
  'ui-hammer': p => {p.line(P.ink,7,20,16,5,3);p.line(P.wood,8,20,17,5);p.box(4,3,17,6,P.metal);p.r(P.white,5,4,14,1);},
  'ui-compass': p => {p.oval(2,2,20,20,P.gold);p.oval(5,5,14,14,P.cream);p.line(P.red,12,6,9,14,2);p.line(P.blueDark,13,10,11,17,2);p.r(P.ink,11,11,2,2);},
  'ui-walk': p => {p.oval(12,2,6,6,P.cream);p.line(P.ink,13,8,9,15,3);p.line(P.teal,13,9,10,14,2);p.line(P.ink,10,14,5,21,2);p.line(P.ink,10,14,16,20,2);p.line(P.wood,12,10,18,12,2);},
  'ui-signal': p => {p.box(9,17,7,5,P.metal);p.line(P.ink,12,6,12,17,2);for(const [x,y] of [[3,4],[7,7],[18,4],[16,7]])p.line(P.teal,x,y,x,y+7,2);p.r(P.red,11,4,3,3);},
  'ui-rest': p => {p.box(2,10,20,11,P.blueDark);p.box(4,12,7,7,P.white);p.r(P.blue,12,12,8,6);p.r(P.gold,16,2,6,1);p.line(P.gold,21,3,16,7);p.r(P.gold,16,8,6,1);},
  'ui-fatigue': p => {p.oval(3,3,18,18,P.cream);p.r(P.ink,6,10,4,1);p.r(P.ink,14,10,4,1);p.oval(10,14,5,4,P.ink);p.r(P.blue,19,4,2,5);},
  'ui-strength': p => {p.box(5,10,15,11,P.cream);p.box(4,5,6,10,P.cream);p.box(5,3,8,5,P.cream);p.r(P.wood,12,14,6,1);p.r(P.white,7,11,6,1);},
  'ui-thief': p => {p.oval(3,4,18,17,P.grey);p.r(P.ink,5,3,4,4);p.r(P.ink,16,3,4,4);p.box(4,9,16,6,P.ink);p.r(P.white,7,11,2,2);p.r(P.white,15,11,2,2);p.r(P.cream,10,16,5,3);},
  'ui-liar': p => {p.oval(3,3,17,18,P.cream);p.r(P.ink,7,9,2,2);p.box(12,12,11,4,P.wood);p.r(P.red,8,17,5,1);},
  'ui-talk': p => {p.box(2,3,20,15,P.white);p.r(P.ink,6,18,4,3);p.r(P.ink,5,20,2,2);for(const x of [6,11,16])p.r(P.teal,x,9,2,2);},
  'ui-leaf': p => {p.oval(3,3,18,16,P.green);p.line(P.ink,5,20,18,6);p.line(P.greenDark,8,14,7,8);p.line(P.greenDark,11,12,17,12);},
  'ui-berries': p => {p.line(P.greenDark,12,12,15,3,2);p.r(P.green,8,3,6,3);for(const [x,y] of [[4,9],[12,10],[8,16]])p.oval(x,y,8,8,P.blueDark);p.r(P.white,6,11,2,1);p.r(P.white,14,12,2,1);},
  'ui-coconut': p => {p.oval(3,4,18,18,P.wood);p.oval(5,4,14,10,P.white);p.oval(8,6,8,6,P.woodDark);p.r(P.cream,6,15,2,3);},
  'ui-crate': p => {p.box(3,5,18,17,P.wood);p.box(4,6,16,5,P.gold);p.r(P.woodDark,4,16,16,2);p.r(P.ink,11,6,2,15);p.r(P.cream,5,7,1,12);},
  'ui-tools': p => {p.line(P.ink,5,20,17,6,3);p.line(P.metal,6,20,18,6);p.oval(12,2,10,10,P.grey);p.r(P.cream,17,2,5,5);p.r(P.cream,19,5,3,3);},
  'ui-wind': p => {for(const y of [6,11,16]){p.r(P.blueDark,2,y,17,2);p.r(P.blue,6,y+2,13,1);}p.r(P.blueDark,19,4,2,4);p.r(P.blueDark,19,14,2,4);},
  'ui-lightbulb': p => {p.oval(5,2,14,15,P.gold);p.box(9,16,7,6,P.metal);p.r(P.white,8,5,3,2);p.line(P.wood,11,9,12,15);p.r(P.grey,10,18,5,1);},
  'ui-flag': p => {p.box(5,2,3,21,P.wood);p.box(8,3,14,10,P.green);p.r(P.gold,10,5,4,4);p.r(P.woodDark,3,22,10,1);},
  'ui-tower': p => {p.line(P.ink,11,3,4,22,2);p.line(P.ink,12,3,19,22,2);for(const y of [11,16,21])p.r(P.grey,7,y,10,2);p.r(P.red,11,2,3,3);p.r(P.blue,2,3,2,6);p.r(P.blue,21,3,2,6);},
  'ui-well': p => {p.box(3,13,18,9,P.grey);p.oval(4,12,16,6,P.metal);p.oval(7,13,10,3,P.blueDark);p.box(5,5,3,10,P.wood);p.box(17,5,3,10,P.wood);p.box(4,3,17,4,P.wood);},
  'ui-house': p => {p.box(4,9,16,14,P.wood);for(let y=2;y<=10;y++){const h=y-2;p.r(P.ink,11-h,y,h*2+2);if(h)p.r(P.gold,12-h,y,h*2);}p.box(10,14,6,9,P.woodDark);p.r(P.cream,6,13,3,4);},
  'ui-hall': p => {p.box(2,8,20,4,P.cream);p.r(P.ink,4,6,16,2);p.r(P.ink,7,3,10,3);for(const x of [4,10,16])p.box(x,12,4,9,P.white);p.box(2,21,20,3,P.metal);},
  'ui-crab': p => {p.oval(6,9,12,10,P.red);p.box(2,5,5,7,P.red);p.box(18,5,5,7,P.red);p.r(P.ink,8,7,2,2);p.r(P.ink,14,7,2,2);for(const x of [3,19]){p.r(P.red,x,14,3,2);p.r(P.red,x,19,3,2);}},
  'ui-fire': p => {p.oval(6,7,13,13,P.red);p.line(P.red,12,3,10,9,3);p.oval(9,10,7,10,P.gold);p.r(P.white,12,14,2,4);p.box(3,20,18,3,P.wood);},
  'ui-raft': p => {p.box(3,15,18,7,P.wood);p.r(P.woodDark,4,18,16,1);p.r(P.ink,6,16,1,5);p.r(P.ink,17,16,1,5);p.box(11,2,3,16,P.woodDark);for(let y=3;y<=13;y++)p.r(P.white,14,y,Math.max(1,Math.floor((y-2)*.7)),1);},
  'ui-pirate': p => {p.box(4,2,3,21,P.wood);p.box(7,3,15,12,P.ink);p.r(P.white,12,5,6,5);p.r(P.ink,13,7,2,2);p.r(P.ink,16,7,2,2);p.r(P.white,13,10,4,2);p.line(P.white,10,12,19,13);},
  'ui-heli': p => {p.r(P.ink,2,4,20,2);p.r(P.ink,11,4,2,5);p.box(6,9,13,9,P.white);p.r(P.blue,14,11,4,4);p.r(P.red,8,12,4,2);p.r(P.red,9,11,2,4);p.box(1,10,6,4,P.white);p.r(P.ink,1,7,2,6);p.r(P.ink,6,20,13,1);p.r(P.ink,8,18,1,2);p.r(P.ink,16,18,1,2);},
  'ui-lantern': p => {p.box(9,2,6,4,P.metal);p.box(6,6,12,14,P.gold);p.r(P.white,10,9,4,8);p.r(P.red,11,11,2,5);p.box(5,19,14,4,P.wood);p.r(P.ink,6,12,12,1);},
  'ui-door': p => {p.box(5,2,14,21,P.wood);p.r(P.woodDark,8,5,8,6);p.r(P.woodDark,8,14,8,6);p.box(14,11,3,3,P.gold);p.r(P.cream,6,3,1,18);},
  'ui-leader': p => {p.box(4,2,3,21,P.wood);p.box(7,3,14,9,P.red);p.r(P.gold,11,5,5,5);p.r(P.white,13,6,1,3);p.r(P.woodDark,2,22,8,1);},
  'ui-check': p => {p.box(3,3,18,18,P.green);p.line(P.white,7,12,10,16,2);p.line(P.white,10,16,17,7,2);},
  'ui-hand': p => {p.box(7,10,11,12,P.cream);for(const [x,y] of [[6,5],[9,2],[12,2],[15,5]])p.box(x,y,4,11,P.cream);p.box(16,11,5,6,P.cream);},
  'ui-spark': p => {p.line(P.gold,12,2,12,22,2);p.line(P.gold,2,12,22,12,2);p.line(P.cream,6,6,18,18);p.line(P.cream,18,6,6,18);p.r(P.white,10,10,5,5);},
};
Object.assign(EXTRA_UI_ART, {
  'ui-cold': p => {p.oval(3,4,18,17,P.cream);p.r(P.ink,7,10,3,1);p.r(P.ink,14,10,3,1);p.oval(9,11,6,6,P.red);p.r(P.blue,11,17,2,4);p.r(P.blueDark,3,3,18,3);p.r(P.blue,10,1,4,3);},
  'ui-freeze': p => {p.oval(3,4,18,17,P.blue);p.r(P.ink,7,10,3,1);p.r(P.ink,14,10,3,1);p.r(P.white,8,15,8,2);for(let x=8;x<16;x+=2)p.r(P.ink,x,15,1,2);p.line(P.white,5,6,8,3);p.line(P.white,18,6,15,3);p.r(P.white,11,1,2,4);},
  'ui-temp': p => {p.box(9,2,6,15,P.white);p.oval(6,13,12,10,P.red);p.r(P.red,11,6,2,10);p.r(P.ink,16,5,3,1);p.r(P.ink,16,8,2,1);p.r(P.ink,16,11,3,1);p.r(P.white,9,16,2,2);},
  'ui-wet': p => {p.box(4,4,16,12,P.teal);p.box(1,4,5,8,P.teal);p.box(18,4,5,8,P.teal);p.r(P.teal,4,5,16,4);for(const [x,y] of [[6,18],[11,20],[16,18]]){p.r(P.blueDark,x,y,2,3);p.r(P.blue,x,y+1,1,2);}p.r(P.white,9,5,6,1);},
  'ui-leanto': p => {for(let i=0;i<14;i++){p.r(P.ink,5+i,5+i,4,2);p.r(i%3?P.green:P.greenDark,6+i,6+i,3,1);}p.line(P.ink,6,4,6,21,2);p.line(P.wood,7,5,7,21);for(let i=0;i<5;i++)p.line(P.greenDark,9+i*2,9+i*2,5,20);p.r(P.woodDark,2,21,20,2);},
  'ui-stove': p => {p.box(2,8,20,14,P.grey);p.box(7,13,10,9,P.ink);p.oval(8,14,8,8,P.red);p.r(P.gold,11,17,3,4);p.box(8,3,8,5,P.metal);p.r(P.metal,4,10,4,2);p.r(P.metal,14,10,5,1);p.r('#b5673f',3,12,3,3);},
  'ui-bed': p => {p.box(1,12,22,6,P.green);p.r(P.greenDark,2,15,20,1);for(const x of [3,9,15,20])p.r(P.greenDark,x,13,1,4);p.box(2,17,4,6,P.wood);p.box(18,17,4,6,P.wood);p.box(2,8,8,5,P.cream);p.r(P.white,4,9,4,2);},
  'ui-weir': p => {for(const [x,y] of [[1,13],[6,15],[11,16],[16,15],[18,12]])p.box(x,y,6,6,P.grey);p.r(P.blueDark,2,20,20,2);p.oval(6,5,11,7,P.blue);p.r(P.blue,16,6,3,5);p.r(P.ink,8,8);p.r(P.white,9,6,4,1);},
  'ui-fence': p => {for(const x of [2,8,14,20]){p.box(x-1,6,4,16,P.wood);p.r(P.ink,x,4,2,2);p.r(P.cream,x,7,1,13);}p.box(0,10,24,3,P.woodDark);p.box(0,16,24,3,P.woodDark);},
  'ui-lighthouse': p => {p.box(8,8,8,14,P.white);p.r(P.red,9,11,6,3);p.r(P.red,9,17,6,3);p.box(9,3,6,6,P.gold);p.r(P.ink,8,2,8,2);p.r(P.gold,1,5,7,2);p.r(P.gold,16,5,7,2);p.box(4,21,16,3,P.grey);},
  'ui-falls': p => {p.box(1,2,22,7,P.grey);p.r(P.blue,7,4,10,15);for(const x of [8,11,14])p.r(P.white,x,5,1,12);p.r(P.greenDark,2,2,5,2);p.r(P.greenDark,17,2,5,2);p.oval(3,16,18,7,P.blueDark);p.r(P.white,6,17,12,2);},
  'ui-bamboo': p => {for(const x of [3,9,15,20]){p.r(P.ink,x-1,2,4,21);p.r(P.green,x,2,2,21);p.r(P.greenDark,x,8,2,1);p.r(P.greenDark,x,15,2,1);}p.r(P.green,5,4,4,2);p.r(P.green,17,6,3,2);},
  'ui-mangrove': p => {p.oval(3,1,18,11,P.greenDark);p.oval(5,2,11,7,P.green);p.line(P.ink,12,11,12,15,2);for(const x of [3,8,16,20])p.line(P.wood,12,14,x,21,1);p.r(P.blueDark,1,20,22,2);p.r(P.blue,4,22,16,1);},
  'ui-volcano': p => {for(let y=9;y<=22;y++){const h=3+Math.floor((y-9)*.6);p.r(P.ink,11-h,y,h*2+2);p.r(P.grey,12-h,y,h*2);}p.r(P.red,9,9,6,2);p.line(P.red,11,11,9,18,2);p.r(P.gold,13,11,1,5);p.oval(7,1,6,6,P.metal);p.oval(11,2,7,6,P.grey);},
  'ui-pan': p => {p.oval(1,8,16,12,P.ink);p.oval(3,10,12,8,P.grey);p.oval(6,11,6,5,P.white);p.r(P.gold,8,13,2,2);p.line(P.ink,16,13,21,8,3);p.line(P.metal,5,2,6,6);p.line(P.metal,10,2,11,6);},
  'ui-mask': p => {p.oval(3,3,18,18,P.cream);p.box(3,11,18,9,P.white);p.r(P.ink,7,8,2,2);p.r(P.ink,15,8,2,2);p.r(P.grey,5,14,14,1);p.r(P.grey,5,17,14,1);},
} satisfies Record<string, Draw>);
Object.assign(UI_ART, EXTRA_UI_ART);
export const UI_ICON_IDS: readonly string[] = Object.keys(UI_ART);
export const WEATHER_ART: Record<Weather,string> = { sunny:'ui-sunny',cloudy:'ui-cloudy',rain:'ui-rain',storm:'ui-storm',hot:'ui-hot',fog:'ui-fog' };
export const STATUS_ART: Record<StatusId,string> = { injury:'ui-injury',heatstroke:'ui-hot',poisoning:'ui-poisoning',infection:'ui-infection',depression:'ui-depression',cold:'ui-cold',hypothermia:'ui-freeze' };
export const UI_SYMBOLS: Record<string,string> = {
  '☀️':'ui-sunny','☀':'ui-sunny','🌤️':'ui-sunny','⛅':'ui-cloudy','☁️':'ui-cloudy','☁':'ui-cloudy','🌧️':'ui-rain','🌧':'ui-rain','⛈️':'ui-storm','⛈':'ui-storm','🌩️':'ui-storm','🌪️':'ui-storm','🌫️':'ui-fog','🌫':'ui-fog','🥵':'ui-hot',
  '❤️':'ui-health','❤':'ui-health','🧠':'ui-mental','🤝':'ui-trust','🤕':'ui-injury','🩹':'ui-injury','🤢':'ui-poisoning','🦠':'ui-infection','😔':'ui-depression',
  '🎒':'ui-bag','📔':'ui-journal','☰':'ui-menu','✕':'ui-close','✖':'ui-close','🎲':'ui-dice','🔊':'ui-sound-on','🔇':'ui-sound-off','⏸':'ui-pause','⏸️':'ui-pause','📖':'ui-book','📨':'ui-challenge','🔒':'ui-lock',
  '⏰':'ui-clock','🕒':'ui-clock','⏱':'ui-clock','⏱️':'ui-clock','🌅':'ui-dawn','🌇':'ui-dusk','🌙':'ui-moon','🌊':'ui-tide','🔮':'ui-forecast','⚠️':'ui-warning','⚠':'ui-warning','📍':'ui-pin','🎯':'ui-target','🛟':'ui-lifebuoy','👤':'ui-person',
};

Object.assign(UI_SYMBOLS, {
  '🏝️':'ui-island','🌴':'ui-palm','🌳':'ui-tree','🌲':'ui-tree','⛰️':'ui-peak','🪨':'ui-cave','🚢':'ui-ship','🛳️':'ui-ship','🛩️':'ui-plane','🎬':'ui-film','🏕️':'tent','⛺':'tent',
  '💪':'ui-strength','😴':'ui-rest','💤':'ui-rest','😮‍💨':'ui-fatigue','🦝':'ui-thief','🤥':'ui-liar','🔨':'ui-hammer','🧭':'ui-compass','🚶':'ui-walk','📡':'ui-signal','🗣️':'ui-talk','👀':'ui-compass',
  '🦀':'ui-crab','🥥':'ui-coconut','🍂':'ui-leaf','🌿':'ui-leaf','🫐':'ui-berries','🔩':'ui-tools','📦':'ui-crate','🔭':'magnifier','🫙':'water_jug','🌾':'rice','🥤':'resource_water','🍙':'resource_food','⚗️':'pot',
  '📜':'ui-book','✨':'ui-spark','💨':'ui-wind','🍾':'bottled_water','📢':'ui-sound-on','💡':'ui-lightbulb','🍀':'ui-leaf','🌑':'ui-moon','🏁':'ui-flag','🗼':'ui-tower','🕳️':'ui-well','🏠':'ui-house','🏚️':'ui-house','🛖':'ui-house','🏛️':'ui-hall','🥩':'resource_food','⛵':'ui-ship',
});

Object.assign(UI_SYMBOLS, {'🥬':'ui-leaf','⛲':'ui-well','🛶':'ui-ship','🏖️':'ui-island'});

Object.assign(UI_SYMBOLS, {'🔥':'ui-fire','🛶':'ui-raft','⛵':'ui-raft'});
export const FACILITY_ART: Record<FacilityId,string> = {
  campfire:'ui-fire',shelter:'tent',rain_catcher:'water_jug',hut:'ui-house',smoker:'resource_food',garden:'ui-leaf',well:'ui-well',signal_tower:'ui-tower',raft:'ui-raft',storehouse:'ui-crate',town_hall:'ui-hall',
  lean_to:'ui-leanto',stove:'ui-stove',bed:'ui-bed',fish_weir:'ui-weir',fence:'ui-fence',
};

Object.assign(UI_SYMBOLS, {
  '🚁':'ui-heli','🏴‍☠️':'ui-pirate','🕯️':'ui-lantern','🚪':'ui-door','🚩':'ui-leader','✅':'ui-check','✋':'ui-hand',
  '✏️':'ui-journal','🔱':'ui-tools','🪧':'ui-flag','🪢':'rope','🪞':'mirror','💥':'ui-warning',
});

Object.assign(UI_SYMBOLS, {
  '🌡️':'ui-temp','🤧':'ui-cold','🥶':'ui-freeze','🏮':'ui-lighthouse','💦':'ui-falls','🎋':'ui-bamboo','🦐':'ui-mangrove','🌋':'ui-volcano','🍳':'ui-pan','😷':'ui-mask',
  '🍢':'resource_food','🍃':'ui-leaf','🥘':'pot','🌶️':'gochujang','🍵':'thermos','☕':'coffee','🥃':'whiskey','🥣':'clay_pot','🤫':'ramen','🧹':'ui-tools',
  '🤿':'snorkel','🟤':'mat_clay','🟠':'mat_resin','🟫':'mat_hide','🚿':'ui-falls','🐟':'ui-weir','🌱':'seeds','🎇':'firework','🪜':'ui-tools','⚙️':'mat_scrap','🪑':'ui-crate','🧺':'fish_trap','🛟':'ui-lifebuoy',
  '🧱':'ui-stove','🛏️':'ui-bed','🚧':'ui-fence','🔍':'magnifier','📖':'ui-book','💧':'resource_water','🍚':'rice','🍜':'ramen','🐚':'mat_shell',
  '🔭':'binoculars','🔱':'spear',
});
