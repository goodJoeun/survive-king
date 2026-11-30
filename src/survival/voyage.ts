/**
 * 항해: 출항은 한 번의 주사위가 아니라 며칠에 걸친 마지막 장이다.
 * 하루에 사건 한 장씩, 거리·선체·물·식량을 다투다 '수평선의 불빛'에서 결말이 난다.
 * 사건 내용은 src/content/events/V-voyage.yaml 에 있다.
 */
import { arcDone } from './arcs';
import { BALANCE, type BoatKind, type RunState, clamp, hasItem } from './state';

export const BOAT_NAME: Record<BoatKind, string> = { raft: '뗏목', canoe: '카누', dinghy: '낡은 보트', pirate: '빼앗은 해적선' };
const BOAT_HULL: Record<BoatKind, number> = { raft: 54, canoe: 54, dinghy: 42, pirate: 88 };
const BOAT_SPEED: Record<BoatKind, number> = { raft: 0, canoe: 2, dinghy: 0, pirate: 5 };

export function boatKind(s: RunState): BoatKind | null {
  if (s.flags.pirateShip) return 'pirate';
  if (s.facilities.includes('raft')) return 'raft';
  if (s.flags.boat === 2) return 'canoe';
  if (s.flags.boat) return 'dinghy';
  return null;
}

/** 하루에 가는 거리 */
export function seaSpeed(s: RunState, boat: BoatKind): number {
  let v: number = BALANCE.seaSpeed + BOAT_SPEED[boat];
  if (arcDone(s, 'voyage', 'sail')) v += 3;
  if (arcDone(s, 'voyage', 'oars')) v += 1;
  if (hasItem(s, 'sea_map')) v += 2;
  if (hasItem(s, 'compass')) v += 1;
  return v;
}

export function startHull(s: RunState, boat: BoatKind): number {
  let h = BOAT_HULL[boat];
  if (arcDone(s, 'voyage', 'hull')) h += 22;
  if (arcDone(s, 'voyage', 'trial')) h += 8;
  if (arcDone(s, 'voyage', 'caulk')) h += 10;
  if (hasItem(s, 'life_vest')) h += 4;
  if (hasItem(s, 'rope')) h += 5;
  return clamp(h, 10, 100);
}

export function startDist(s: RunState): number {
  return (arcDone(s, 'voyage', 'stars') ? 8 : 0) + (arcDone(s, 'voyage', 'trial') ? 4 : 0);
}

/** 사람 수만큼 며칠 치 물·식량이 실렸는가 (0~1) */
export function supplyRatio(s: RunState): number {
  const need = s.people.length * BALANCE.seaLegs;
  const water = Math.min(1, s.res.water / need);
  const food = Math.min(1, (s.res.food + s.res.ramen) / need);
  return water * 0.65 + food * 0.35;
}

/** 항로마다 다른 어려움: 뱃길과 이웃 섬은 가깝고, 남쪽 육지는 멀다 */
export function courseMod(s: RunState): number {
  if (s.flags.pirateShip) return 0;
  return { 1: 8, 2: 6, 3: -14 }[s.flags.course ?? 0] ?? -8;
}

/** 지금 떠나면 어떨지 어림잡은 확률 (출항을 정하기 전에 보여 준다) */
export function voyageEstimate(s: RunState): number {
  const boat = boatKind(s);
  if (!boat) return BALANCE.checkMin;
  const dist = startDist(s) + seaSpeed(s, boat) * BALANCE.seaLegs;
  const hull = startHull(s, boat) - BALANCE.hullWear * BALANCE.seaLegs;
  const c = 34 + (dist - 60) * 0.9 + (hull - 40) * 0.35 + (supplyRatio(s) - 0.6) * 35 + courseMod(s);
  return clamp(Math.round(c), BALANCE.checkMin, BALANCE.checkMax);
}

/** '수평선의 불빛' 판정에 더해지는 값: 얼마나 멀리 왔고 배가 얼마나 남았는가 */
export function landfallBonus(s: RunState): number {
  const v = s.voyage;
  if (!v) return -40;
  return Math.round((v.dist - 66) * 0.95 + (v.hull - 35) * 0.3) + courseMod(s);
}

/** 돛을 올린다 */
export function makeVoyage(s: RunState, chased: boolean): void {
  const boat = boatKind(s) ?? 'raft';
  s.voyage = { boat, hull: startHull(s, boat), dist: startDist(s), leg: 0, chased, startDay: s.day };
}
