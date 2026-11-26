/**
 * 공유 카드 이미지 (canvas). 챙긴 물건, 생존 일수, 엔딩, 칭호를 한 장에.
 * "밈에서 왔으니 다시 밈으로."
 */
import { content } from '../content';
import { luckHighlights } from '../survival/engine';
import type { RunState } from '../survival/state';
import { titleName } from '../survival/titles';
import { GRADE_NAME } from './format';

const FONT = '"Pretendard","Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';
const EMOJI = '"Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';

export function drawShareCard(run: RunState): HTMLCanvasElement {
  const W = 1080;
  const H = 1350;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const ending = content.endingMap[run.ending!.id];
  const dead = ending.grade === 'dead';

  // 배경: 바다 → 모래
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, dead ? '#1b2228' : '#0f3a52');
  bg.addColorStop(0.62, dead ? '#2a3238' : '#1f6f8f');
  bg.addColorStop(0.63, dead ? '#6d6a60' : '#e8d39f');
  bg.addColorStop(1, dead ? '#57544c' : '#d4b878');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);

  // 파도선
  g.strokeStyle = 'rgba(255,255,255,0.35)';
  g.lineWidth = 6;
  g.beginPath();
  for (let x = 0; x <= W; x += 20) g.lineTo(x, H * 0.625 + Math.sin(x / 40) * 8);
  g.stroke();

  g.textAlign = 'center';
  g.fillStyle = 'rgba(255,255,255,0.75)';
  g.font = `600 34px ${FONT}`;
  g.fillText('무인도 서바이벌 — 다섯 칸만 챙겨라', W / 2, 90);

  // 등급 도장
  g.save();
  g.translate(W / 2, 190);
  g.rotate(-0.05);
  g.strokeStyle = dead ? '#ff6b5b' : ending.grade === 'maybe' ? '#ffd84d' : '#7dffb0';
  g.lineWidth = 6;
  g.font = `900 56px ${FONT}`;
  const gradeText = GRADE_NAME[ending.grade];
  const gw = g.measureText(gradeText).width + 60;
  g.strokeRect(-gw / 2, -50, gw, 84);
  g.fillStyle = g.strokeStyle;
  g.fillText(gradeText, 0, 12);
  g.restore();

  // 엔딩 이름
  g.fillStyle = '#ffffff';
  g.font = `900 92px ${FONT}`;
  g.fillText(ending.name, W / 2, 350);

  // 생존 일수
  g.font = `800 64px ${FONT}`;
  g.fillStyle = '#ffd84d';
  g.fillText(`${run.ending!.day}일 생존`, W / 2, 450);

  // 챙긴 물건
  g.fillStyle = 'rgba(255,255,255,0.85)';
  g.font = `700 38px ${FONT}`;
  g.fillText(run.drifted ? '내가 챙긴 것 (표류 후 남은 것)' : '내가 챙긴 다섯 가지', W / 2, 560);
  const slotW = 176;
  const gap = 18;
  const startX = (W - (slotW * 5 + gap * 4)) / 2;
  for (let i = 0; i < 5; i++) {
    const x = startX + i * (slotW + gap);
    const y = 600;
    const id = run.bagItems[i];
    g.fillStyle = id ? 'rgba(255,255,255,0.92)' : 'rgba(255,255,255,0.18)';
    roundRect(g, x, y, slotW, 210, 24);
    g.fill();
    if (id) {
      const d = content.itemMap[id];
      g.font = `96px ${EMOJI}`;
      g.fillText(d?.emoji ?? '?', x + slotW / 2, y + 120);
      g.fillStyle = '#2b2b2b';
      g.font = `700 26px ${FONT}`;
      wrapCenter(g, d?.name ?? id, x + slotW / 2, y + 168, slotW - 16, 30);
    } else {
      g.fillStyle = 'rgba(255,255,255,0.6)';
      g.font = `600 28px ${FONT}`;
      g.fillText('빈 칸', x + slotW / 2, y + 115);
    }
  }

  // 칭호
  const title = run.ending!.titles[0];
  g.fillStyle = dead ? '#f0e6d0' : '#3b2f22';
  g.font = `900 60px ${FONT}`;
  if (title) g.fillText(`「${titleName(title)}」`, W / 2, 960);

  // 행운·불운 한 줄
  const luck = luckHighlights(run)[0];
  if (luck) {
    g.font = `600 34px ${FONT}`;
    g.fillStyle = dead ? '#e8dcc4' : '#5a4630';
    wrapCenter(g, `${luck.good ? '🍀' : '🌑'} ${luck.text}`, W / 2, 1050, W - 160, 44);
  }

  // 하단
  g.fillStyle = dead ? '#e8dcc4' : '#5a4630';
  g.font = `700 36px ${FONT}`;
  g.fillText(`섬 번호 ${run.seed} · 이 배에서 살아남아 봐`, W / 2, 1230);
  g.font = `500 28px ${FONT}`;
  g.fillText('너라면 뭘 챙길래?', W / 2, 1280);
  return c;
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function wrapCenter(g: CanvasRenderingContext2D, text: string, cx: number, y: number, maxW: number, lineH: number) {
  const words = text.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (g.measureText(test).width > maxW && line) {
      lines.push(line);
      line = w;
    } else line = test;
  }
  if (line) lines.push(line);
  lines.slice(0, 2).forEach((l, i) => g.fillText(l, cx, y + i * lineH));
}

export function challengeUrl(seed: string): string {
  const u = new URL(window.location.href);
  u.search = '';
  u.hash = '';
  u.searchParams.set('seed', seed);
  return u.toString();
}
