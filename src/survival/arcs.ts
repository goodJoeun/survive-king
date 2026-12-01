/**
 * 국면: 결말로 가는 준비 기간.
 * 구조 신호가 닿거나, 배가 완성되거나, 해적이 온다는 걸 알게 되면 국면이 열린다.
 * 남은 날 동안 준비를 하고, 정해진 날에 결말 사건이 온다. 준비한 만큼 그 사건이 쉬워진다.
 * 내용은 src/content/arcs.yaml 에 있다.
 */
import { content } from '../content';
import type { ArcDef, ArcId, ArcPrep } from '../content/types';
import { ARC_IDS } from '../content/types';
import type { ArcRun, RunState } from './state';

export interface ActiveArc {
  def: ArcDef;
  run: ArcRun;
  /** 남은 날. 기한이 없으면 null */
  left: number | null;
}

/** 결말 사건까지 남은 날. 기한이 없으면 null */
export function arcLeft(s: RunState, id: ArcId): number | null {
  const a = s.arcs?.[id];
  return a && a.due > 0 ? Math.max(0, a.due - s.day) : null;
}

export function activeArcs(s: RunState): ActiveArc[] {
  return ARC_IDS.filter((id) => s.arcs?.[id] && content.arcMap[id])
    .map((id) => ({ def: content.arcMap[id], run: s.arcs![id]!, left: arcLeft(s, id) }))
    .sort((a, b) => (a.left ?? 99) - (b.left ?? 99));
}

export function arcDone(s: RunState, id: ArcId, prep: string): boolean {
  return !!s.arcs?.[id]?.done.includes(prep);
}

/** '국면.준비' 를 마쳤는가 */
export function prepDone(s: RunState, key: string): boolean {
  const [arc, prep] = key.split('.');
  return arcDone(s, arc as ArcId, prep);
}

export function prepDef(key: string): { arc: ArcDef; prep: ArcPrep } | undefined {
  const [arcId, prepId] = key.split('.');
  const arc = content.arcMap[arcId];
  const prep = arc?.prep.find((p) => p.id === prepId);
  return arc && prep ? { arc, prep } : undefined;
}

/** 국면을 연다. 이미 열려 있으면 더 이른 날로만 당긴다. 새로 열렸으면 true */
export function startArc(s: RunState, id: ArcId, days: number): boolean {
  const due = days > 0 ? s.day + days : 0;
  const cur = s.arcs?.[id];
  if (cur) {
    if (due && cur.due) cur.due = Math.min(cur.due, due);
    return false;
  }
  (s.arcs ??= {})[id] = { start: s.day, due, done: [] };
  return true;
}

/** 국면을 닫고 에필로그에 쓸 기록을 남긴다 */
export function endArc(s: RunState, id: ArcId): void {
  const a = s.arcs?.[id];
  if (!a) return;
  (s.arcLog ??= []).push({ id, done: a.done.length, total: content.arcMap[id]?.prep.length ?? 0, day: s.day });
  delete s.arcs![id];
  // 불빛을 보고 온 것이 그냥 떠났으면, 봉화를 다시 올려 다른 누군가를 부를 수 있다
  if ((id === 'ship' || id === 'raid') && s.flags.beaconOver) {
    delete s.flags.beaconOver;
    delete s.flags.told;
    s.flags.beaconSeen = 45;
    delete s.seen.W2;
    delete s.seen.W3;
  }
}

/** 예고 없이 열리는 국면: 배가 생기면 출항 준비가 시작된다 */
export function syncArcs(s: RunState): void {
  if (s.voyage) return;
  const boat = s.facilities.includes('raft') || (s.flags.boat ?? 0) > 0 || (s.flags.pirateShip ?? 0) > 0;
  if (boat && !s.arcs?.voyage) startArc(s, 'voyage', 0);
  if (!boat && s.arcs?.voyage) delete s.arcs.voyage;
  // 신호탑은 세우는 것으로 끝나지 않는다: 밤마다 불을 지키는 봉화 당번이 시작된다
  if (s.facilities.includes('signal_tower') && !s.arcs?.beacon && !s.flags.beaconOver) startArc(s, 'beacon', 0);
}
