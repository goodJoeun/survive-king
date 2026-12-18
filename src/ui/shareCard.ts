/** 저장·공유 카드도 게임 안과 같은 도트 원화를 사용한다. */
import type { Stamp } from '../core/collection';
import { DIFFICULTY_NAME } from '../survival/state';
import { content } from '../content';
import { drawEndingScene } from '../art/endingArt';
import { drawItemIcon } from '../art/itemArt';
import { luckHighlights } from '../survival/engine';
import type { RunState } from '../survival/state';
import { titleName } from '../survival/titles';
import { GRADE_NAME } from './format';

const FONT = '"Galmuri11","Malgun Gothic",sans-serif';
const INK = '#2b2220', PAPER = '#fbf3df';

export function drawShareCard(run: RunState, stamp?: Stamp): HTMLCanvasElement {
  const W = 1080, H = 1350;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  const ending = content.endingMap[run.ending!.id];
  const accent = ending.grade === 'dead' ? '#b8321e' : ending.grade === 'maybe' ? '#765000' : '#1d6a6a';
  g.fillStyle = PAPER; g.fillRect(0, 0, W, H);
  g.strokeStyle = INK; g.lineWidth = 8; g.strokeRect(24, 24, W - 48, H - 48);
  g.fillStyle = INK; g.fillRect(28, 28, W - 56, 96);
  g.textAlign = 'center';
  g.fillStyle = '#e8b64c';
  g.font = `700 28px ${FONT}`;
  g.fillText('무인도에 가져갈 5가지', W / 2, 88);
  if (stamp) {
    g.fillStyle = '#ffe7a5';
    g.fillRect(738, 42, 300, 68);
    drawItemIcon(g, stamp.icon, 750, 52, 48);
    g.fillStyle = INK;
    g.font = `700 25px ${FONT}`;
    g.fillText(stamp.name, 915, 86, 218);
  }
  g.fillStyle = accent; fitText(g, GRADE_NAME[ending.grade], 52);
  g.fillText(GRADE_NAME[ending.grade], W / 2, 210);
  g.fillStyle = INK; fitText(g, ending.name, 64);
  g.fillText(ending.name, W / 2, 308);

  const scene = document.createElement('canvas'); scene.width = 240; scene.height = 64;
  drawEndingScene(scene.getContext('2d')!, run, 240);
  g.drawImage(scene, 60, 350, 960, 256);
  g.strokeStyle = INK; g.lineWidth = 6; g.strokeRect(57, 347, 966, 262);
  g.fillStyle = accent; g.font = `700 48px ${FONT}`;
  g.fillText(`${run.ending!.day}일 생존`, W / 2, 690);
  g.fillStyle = '#4a3d30'; g.font = `400 26px ${FONT}`;
  const job = content.jobs.find((j) => j.id === run.job)?.name;
  g.fillText(`${job} · ${DIFFICULTY_NAME[run.difficulty]} · 구역 ${run.stats.explored}곳 · 시설 ${run.facilities.length}개 · 동료 ${Math.max(0, run.people.length - 1)}명`, W / 2, 746, 940);
  g.fillStyle = INK; g.fillRect(60, 778, 960, 3);
  g.font = `700 30px ${FONT}`;
  const helps = run.stats.itemHelps ?? {};
  const best = run.bagItems.filter((id) => content.itemMap[id] && helps[id] > 0).sort((a, b) => helps[b] - helps[a])[0];
  const bag = run.drifted ? '표류 후 남은 물건' : '내 가방';
  g.fillText(best ? `${bag} · 가장 도움 된 물건은 ${content.itemMap[best].name} (${helps[best]}회)` : bag, W / 2, 835, 940);
  const slotW = 176, gap = 18, startX = 64;
  for (let i = 0; i < 5; i++) {
    const x = startX + i * (slotW + gap), y = 866, id = run.bagItems[i];
    g.fillStyle = id && id === best ? '#ffe7a5' : id ? '#fffdf6' : '#e6d2a6'; g.fillRect(x, y, slotW, 190);
    g.strokeStyle = INK; g.lineWidth = 4; g.strokeRect(x, y, slotW, 190);
    if (id) drawItemIcon(g, id, x + (slotW - 72) / 2, y + 16, 72);
    g.fillStyle = INK; g.font = `400 24px ${FONT}`;
    wrapCenter(g, id ? content.itemMap[id]?.name ?? id : '빈 칸', x + slotW / 2, y + 132, slotW - 16, 32);
  }
  const title = run.ending!.titles[0];
  g.fillStyle = INK;
  if (title) {
    fitText(g, `「${titleName(title)}」`, 40);
    g.fillText(`「${titleName(title)}」`, W / 2, 1136);
  }
  const luck = luckHighlights(run)[0];
  g.fillStyle = '#4a3d30'; g.font = `400 26px ${FONT}`;
  if (luck) wrapCenter(g, `${luck.good ? '행운' : '불운'}: ${luck.text}`, W / 2, title ? 1190 : 1136, 920, 34);
  g.fillStyle = INK; fitText(g, `섬 번호 ${run.seed}`, 28);
  g.fillText(`섬 번호 ${run.seed}`, W / 2, 1252);
  g.font = `400 26px ${FONT}`;
  g.fillText('이 배에서 살아남아 봐 · 너라면 뭘 챙길래?', W / 2, 1300);
  return c;
}
function fitText(g: CanvasRenderingContext2D, text: string, initial: number): void {
  let size = initial;
  do { g.font = `700 ${size}px ${FONT}`; if (g.measureText(text).width <= 940) break; size -= 2; } while (size >= 24);
}
function wrapCenter(g: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, lineH: number): void {
  const lines: string[] = [];
  let line = '';
  for (const ch of text) {
    if (g.measureText(line + ch).width > maxW && line) { lines.push(line.trim()); line = ''; }
    line += ch;
  }
  if (line) lines.push(line.trim());
  const visible = lines.slice(0, 2);
  if (lines.length > 2) visible[1] = visible[1].slice(0, -1) + '…';
  visible.forEach((value, i) => g.fillText(value, x, y + i * lineH));
}
export function challengeUrl(seed: string): string {
  const base = import.meta.env.MODE === 'native' ? import.meta.env.VITE_CHALLENGE_URL : window.location.href;
  if (!base) return '';
  const u = new URL(base); u.search = ''; u.hash = '';
  u.searchParams.set('seed', seed); return u.toString();
}
