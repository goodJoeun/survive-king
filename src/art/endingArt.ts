import type { RunState } from '../survival/state';
import { ENDING_SCENES, endingStage } from '../island/endingScene';
import { STAGE_H, drawStage } from '../island/islandArt';
import { drawItemIcon } from './itemArt';

/** 섬과 같은 1px 외곽선·팔레트로 그리는 정지 에필로그. */
export function drawEndingScene(ctx: CanvasRenderingContext2D, run: RunState, width: number): void {
  const model = endingStage(run);
  drawStage(ctx, model, width, 3);
  const spec = run.ending && ENDING_SCENES[run.ending.id];
  if (!spec) return;
  const r = (c: string, x: number, y: number, w = 1, h = 1) => {
    ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), w, h);
  };
  const ink = '#2b2220', white = '#f3f0e6', wood = '#a8743f';
  const x = Math.max(16, Math.round(width * .2));
  if (spec.detail === 'helicopter') {
    const hx = Math.round(width * .73), hy = 10;
    r(ink, hx - 17, hy - 3, 35, 1); r(ink, hx, hy - 3, 2, 5);
    r(ink, hx - 5, hy, 15, 9); r(white, hx - 4, hy + 1, 13, 7);
    r(ink, hx + 9, hy + 2, 4, 5); r('#6fc3ee', hx + 4, hy + 1, 5, 4);
    r('#d9493a', hx - 3, hy + 5, 5, 2);
    r(ink, hx - 15, hy + 3, 11, 3); r(white, hx - 14, hy + 4, 9, 1);
    r(ink, hx - 16, hy, 2, 7);
    r(ink, hx - 3, hy + 9, 1, 3); r(ink, hx + 7, hy + 9, 1, 3);
    r(ink, hx - 6, hy + 12, 17, 1);
  }
  if (spec.detail === 'raft' || spec.detail === 'broken-raft') {
    const broken = spec.detail === 'broken-raft';
    const rx = broken ? Math.floor(width / 2) - 12 : x, ry = broken ? 43 : 33;
    for (let i = 0; i < 3; i++) {
      const offset = broken ? (i - 1) * 3 : 0;
      r(ink, rx + offset, ry + i * 3, 26, 3); r(wood, rx + 1 + offset, ry + i * 3, 24, 2);
      r('#e8d9b0', rx + 3 + offset, ry + i * 3, 1, 2);
    }
    if (!broken) {
      r(ink, rx + 12, ry - 20, 2, 22);
      for (let y = 0; y < 15; y++) r(y === 0 || y === 14 ? ink : white, rx + 14, ry - 19 + y, Math.max(1, Math.floor(y * .85)), 1);
      r('#6b4a30', rx + 5, ry, 1, 9); r('#6b4a30', rx + 20, ry, 1, 9);
    }
  }
  if (spec.detail === 'flag') {
    r(ink, x, 14, 2, 40); r(wood, x + 1, 15, 1, 38);
    r(ink, x + 2, 15, 18, 11); r('#6b8a45', x + 3, 16, 16, 9);
    r('#e8d9b0', x + 5, 18, 3, 3);
  }
  if (spec.keepsake) drawItemIcon(ctx, spec.keepsake, x - 8, STAGE_H - 25);
}
