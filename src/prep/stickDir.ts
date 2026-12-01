/**
 * 터치 조이스틱의 방향 계산 (순수 함수).
 * 손가락을 떼지 않고 밀기만 해도 방향이 바뀌고, 경계에서 방향이 파르르 떨리지 않게 여유(히스테리시스)를 둔다.
 */
import type { Dir } from './prepSim';

export interface StickDir {
  dir: Dir;
  /** 비스듬히 밀었을 때의 옆 방향: dir(위·아래)로 못 가면 이쪽으로 걷는다 → 걷다가 사다리에 닿으면 탄다 */
  alt: Dir | null;
}

/** 이만큼(반지름 비율) 밀어야 방향으로 친다 */
const DEAD_IN = 0.24;
/** 한번 밀린 뒤에는 이 안으로 돌아와야 놓은 것으로 친다 */
const DEAD_OUT = 0.15;
/** 수평에서 이 각도까지는 그냥 옆으로 걷기. 엄지는 비스듬히 움직이므로 넉넉하게 */
const WALK_DEG = 36;
/** 이 각도부터는 똑바로 위·아래. 그 사이는 비스듬히 */
const CLIMB_DEG = 62;
/** 지금 방향을 벗어나려면 경계를 이만큼 더 넘어야 한다 */
const SLACK_DEG = 7;

/** 가운데에서 (dx, dy)만큼 민 조이스틱의 방향. 화면 좌표라 dy는 아래가 + */
export function stickDir(dx: number, dy: number, radius: number, prev: StickDir | null = null): StickDir | null {
  const dist = Math.hypot(dx, dy);
  if (dist < radius * (prev ? DEAD_OUT : DEAD_IN)) return null;
  const side: Dir = dx < 0 ? 'left' : 'right';
  const vert: Dir = dy < 0 ? 'up' : 'down';
  const deg = (Math.atan2(Math.abs(dy), Math.abs(dx)) * 180) / Math.PI;
  // 같은 사분면 안에서만 여유를 준다. 반대로 확 꺾으면 바로 바뀐다
  const wasSide = prev && !prev.alt && prev.dir === side;
  const wasVert = prev && !prev.alt && prev.dir === vert;
  const wasDiag = prev?.alt === side && prev.dir === vert;
  const walk = WALK_DEG + (wasSide ? SLACK_DEG : wasDiag ? -SLACK_DEG : 0);
  const climb = CLIMB_DEG + (wasVert ? -SLACK_DEG : wasDiag ? SLACK_DEG : 0);
  if (deg < walk) return { dir: side, alt: null };
  if (deg > climb) return { dir: vert, alt: null };
  return { dir: vert, alt: side };
}

/** 손가락이 멀리 나가면 기준점이 따라온다 → 반대쪽으로 조금만 밀어도 바로 꺾인다 */
export function leash(cx: number, cy: number, x: number, y: number, max: number): [number, number] {
  const d = Math.hypot(x - cx, y - cy);
  if (d <= max) return [cx, cy];
  const k = (d - max) / d;
  return [cx + (x - cx) * k, cy + (y - cy) * k];
}

export const sameStick = (a: StickDir | null, b: StickDir | null): boolean => a?.dir === b?.dir && a?.alt === b?.alt;
