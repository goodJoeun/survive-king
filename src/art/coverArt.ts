/** 표지 전용 원화. 게임과 같은 팔레트·1px 격자·아이템 스프라이트를 쓴다. */
import { P, Pixels } from './pixels';
import { drawItemIcon } from './itemArt';
import { drawHero, HERO_AT } from './heroArt';

export const COVER_W = 256;
export const COVER_H = 208;

export function drawCover(ctx: CanvasRenderingContext2D, tick: number) {
  ctx.imageSmoothingEnabled = false;
  const p = new Pixels(ctx);
  const r = (color: string, x: number, y: number, w = 1, h = 1) => p.r(color, Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
  const poly = (color: string, points: [number, number][]) => {
    // Scanlines retain the same hard 1px edges as the in-game world.
    for (let y = 0; y < COVER_H; y++) {
      const xs: number[] = [];
      for (let i = 0; i < points.length; i++) {
        const a = points[i], b = points[(i + 1) % points.length];
        if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y))
          xs.push(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1]));
      }
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) r(color, Math.ceil(xs[i]), y, Math.floor(xs[i + 1]) - Math.ceil(xs[i]) + 1);
    }
  };
  r('#a5d9d1', 0, 0, 256, 208);
  r('#c5e6d8', 0, 44, 256, 33);
  r('#e2edce', 0, 70, 256, 14);
  // A warm horizon, quiet clouds and distant birds.
  r('#f4d175', 185, 19, 22, 26); r('#f4d175', 181, 23, 30, 18);
  r('#ffe6a0', 185, 22, 21, 18);
  const cloud = (x: number, y: number, w: number) => {
    r('#e7f2df', x + 5, y, w - 15, 3); r('#f3f0e6', x, y + 3, w, 4);
    r('#d4e8d9', x + 3, y + 7, w - 5, 2);
  };
  cloud(18, 28, 44); cloud(144, 43, 33); cloud(206, 51, 34);
  [[93, 26], [109, 31]].forEach(([x, y]) => {
    r('#3b6668', x, y, 3); r('#3b6668', x + 3, y + 1, 2); r('#3b6668', x + 5, y, 3);
  });
  r('#487e83', 0, 83, 256, 13);
  r('#347f88', 0, 96, 256, 50);
  r('#2a717d', 0, 146, 256, 62);
  // Island, its reef, and a shaded mountain with a jungle foothill.
  poly('#79b9ae', [[35,116],[51,99],[90,92],[151,96],[192,105],[218,124],[207,139],[154,150],[75,146],[34,132]]);
  poly('#e5d29b', [[40,116],[64,98],[100,94],[158,100],[193,113],[208,126],[187,138],[124,143],[66,136],[39,126]]);
  poly('#f7e6b7', [[41,116],[70,102],[123,104],[181,116],[199,128],[177,137],[107,138],[57,129]]);
  poly('#456d56', [[77,109],[94,80],[111,67],[121,65],[151,100],[160,119]]);
  poly('#759083', [[91,93],[111,67],[121,65],[139,88],[127,83],[116,90],[109,81],[101,94]]);
  poly('#335947', [[119,85],[127,83],[151,100],[160,119],[121,118]]);
  for (let i = 0; i < 14; i++) {
    const x = 67 + i * 7, y = 99 + (i * 7 % 11);
    r('#335f43', x, y, 11, 14); r('#517e4a', x - 3, y + 3, 15, 8);
    r('#70924f', x, y + 1, 8, 4);
  }
  const palm = (x: number, y: number, scale: number) => {
    const leaf = (c: string, points: [number, number][]) => poly(c, points.map(([a,b]) => [x+a*scale,y+b*scale]));
    leaf('#694b32', [[0,0],[4,0],[7,25],[4,34],[0,34],[3,24]]);
    p.line('#bc9257', Math.round(x+2*scale),Math.round(y+5*scale),Math.round(x+5*scale),Math.round(y+28*scale),Math.max(1,Math.round(scale)));
    leaf('#254e39', [[2,2],[-8,-6],[-18,-5],[-24,1],[-14,-1],[-5,2],[-15,6],[-18,14],[-10,9],[2,4],[10,9],[17,14],[15,5],[8,0],[18,3],[25,9],[21,-1],[11,-6],[4,-3],[6,-12],[1,-17],[-2,-10]]);
    leaf('#6b914e', [[1,0],[-9,-5],[-18,-3],[-6,-2],[1,3],[10,-2],[18,0],[11,-4],[5,-2],[1,-13],[-1,-8]]);
    r('#a8743f',x,y+2*scale,3*scale,3*scale);
  };
  palm(62, 100, .7); palm(152, 97, .75);
  // Tiny camp waiting on the beach.
  poly('#85583b', [[92,127],[107,112],[119,130]]);
  poly('#cf974e', [[92,127],[107,112],[106,129]]);
  poly('#e8b64c', [[107,112],[124,113],[134,128],[119,130]]);
  p.line('#f1d38d', 108,114,119,128);
  r('#714f32', 110,131,25,1);
  r('#9b7950', 78,125,4,2); r('#9b7950',83,129,3);
  // Short light strokes: the water and the hero's eyes move at six frames per second.
  for (let i = 0; i < 34; i++) {
    const x = (i * 47 + Math.floor(tick / 3) % 4) % 252;
    const y = 88 + i * 19 % 77;
    if (y > 98 && x > 29 && x < 221 && y < 145) continue;
    r(i % 3 ? '#70afa9' : '#b8d7c1', x, y, i % 4 + 3, 1);
  }
  // Foreground shore, with an open bag: all five slots are still yours to fill.
  poly('#8dc1b1', [[0,154],[41,160],[77,161],[131,153],[191,158],[256,147],[256,208],[0,208]]);
  poly('#f3dfab', [[0,163],[44,170],[89,167],[128,162],[187,166],[256,157],[256,208],[0,208]]);
  poly('#dfc18b', [[0,198],[42,191],[108,201],[176,194],[256,199],[256,208],[0,208]]);
  for(let i=0;i<36;i++) r(i%2?'#d4b47d':'#fff0c4', i*37%256,170+i*17%34,2,1);
  palm(23, 114, 1.6);
  // Three survivors stand just behind the supplies.
  for (const [x,y] of [[66,174],[123,178],[174,172]]) r('#bd9c70',x,y,24,2);
  drawHero(ctx, HERO_AT.x, HERO_AT.y, tick);
  // A red canvas bag, outlined and shaded like the inventory sprites.
  p.box(89, 153, 35, 12, '#574132');
  p.box(84, 162, 45, 31, P.redDark);
  r(P.red,86,164,39,20); r('#ec7151',87,165,4,16);
  p.box(97, 150, 16, 5, P.woodDark); r('#f3dfab',100,152,10,3);
  p.box(89, 165, 35, 6, '#5a3b2c');
  p.box(98, 174, 20, 14, '#c65035'); r(P.gold,104,174,7,3);
  r('#bd9c70',84,194,47,2);
  drawItemIcon(ctx, 'bottled_water', 58, 169, 24);
  drawItemIcon(ctx, 'radio', 131, 166, 24);
  drawItemIcon(ctx, 'knife', 136, 184, 24);
  drawItemIcon(ctx, 'ramen', 39, 182, 24);
  // 강아지는 주인공을 올려다본다
  ctx.save();
  ctx.translate(250, 166);
  ctx.scale(-1, 1);
  drawItemIcon(ctx, 'dog', 0, 0, 32);
  ctx.restore();
  // Shell and footprints connect the foreground to the distant island.
  r('#fff1cd',178,193,4,3); r('#c39b72',179,194,1,2);
  [[163,158],[159,155],[154,154],[151,151]].forEach(([x,y])=>r('#93b6a4',x,y,2,1));
}
