import type { CompanionTemplate, ZoneId } from '../content/types';
import { BALANCE, baseStage, companions, type RunState } from './state';
import { isKnown, neighbors, type PlaceId } from './world';

const personal: Record<CompanionTemplate, string> = {
  cook: 'BOND_COOK', crew: 'BOND_CREW', expert: 'BOND_EXPERT', hermit: 'BOND_HERMIT', generic: 'BOND_HOME',
};
const otherStories = ['BOND_HOME', 'BOND_RADIO', 'BOND_SHOE', 'BOND_PHOTO'];

// 동명이인이나 같은 직업의 동료도 합류할 때 받은 고유 번호로 구분한다.
export function eveningStory(s: RunState) {
  if (s.day < 8 || s.day >= BALANCE.maxDays || s.bed || s.voyage || s.pendingEnding || s.crisis || s.flags.brink ||
      s.day - (s.flags.lastBond ?? 0) < 3) return;
  for (const m of companions(s)) {
    if (m.memory || s.day - (m.joinedDay ?? 1) < 2) continue;
    const id = [personal[m.template ?? 'generic'], ...otherStories].find(key => !s.seen[key]);
    if (id) return { id, actor: m.id };
  }
}

export const expeditions: {
  day: number; title: string; sites: [ZoneId, ZoneId]; clues: [string, string];
  reward: 'materials' | 'water' | 'food'; prize: string; color: string;
}[] = [
  { day: 8, title: '파란 우편함', sites: ['beach', 'wreck'],
    clues: ['물에 씻긴 엽서에 객실 번호가 남았다.', '우편함 속엔 부치지 못한 엽서가 가득했다.'],
    reward: 'materials', prize: '자재', color: '#2979b8' },
  { day: 14, title: '물소리의 지도', sites: ['jungle', 'falls'],
    clues: ['나무에 새긴 물방울이 계곡으로 이어진다.', '물줄기 뒤에 바가지 두 개가 나란히 놓여 있다.'],
    reward: 'water', prize: '물', color: '#238267' },
  { day: 20, title: '두 개의 노을', sites: ['peak', 'lighthouse'],
    clues: ['산꼭대기 돌거울에 등대의 마지막 빛이 보였다.', '등대지기의 도시락 통에 마른 과일이 남아 있었다.'],
    reward: 'food', prize: '식량', color: '#bd422c' },
];

export function expeditionAt(s: RunState, z: ZoneId) {
  return expeditions.find(e => s.day >= e.day && e.sites.includes(z) && !s.flags['survey_' + z]);
}
export function completed(s: RunState, e: typeof expeditions[number]) {
  return e.sites.every(z => !!s.flags['survey_' + z]);
}

// 이미 열린 길은 바로 이동하고, 미지 구역은 연결된 첫 길까지만 안내한다.
export type TrailStep = { to: PlaceId; kind: 'travel' | 'explore' | 'survey' };
export function nextTrail(s: RunState, target: ZoneId): TrailStep | undefined {
  if (s.loc === target) return { kind: 'survey', to: target };
  if (isKnown(s, target)) return { kind: 'travel', to: target };
  const queue: PlaceId[] = [target];
  const seen = new Set(queue);
  for (const z of queue) {
    const adjacent = neighbors(z);
    if (adjacent.some(n => n.to === s.loc)) return { kind: 'explore', to: z };
    for (const { to } of adjacent) {
      if (seen.has(to)) continue;
      if (isKnown(s, to)) return { kind: 'travel', to };
      queue.push(to);
      seen.add(to);
    }
  }
}

export function campRank(s: RunState) {
  const level = Math.max(baseStage(s), s.facilities.length >= 6 ? 3 : s.facilities.length >= 3 ? 2 : 1);
  return s.facilities.length ? level : 0;
}
export const campNames = ['캠프', '작은 야영지', '바닷가 터전', '섬마을'];
