import { dailySeed } from './rng';
import type { Meta } from './save';
import type { RunState } from '../survival/state';

export interface DailyRecord {
  date: string;
  progress: number;
  completed: string[];
}

const goals = [
  { label: '새 구역 발견', target: 1, unit: '곳', gain: (a, b) => b.stats.explored - a.stats.explored },
  { label: '물 모으기', target: 2, unit: '개', gain: (a, b) => b.res.water - a.res.water },
  { label: '걸어서 이동', target: 40, unit: '분', gain: (a, b) => (b.stats.walkedMin ?? 0) - (a.stats.walkedMin ?? 0) },
  { label: '식량 모으기', target: 3, unit: '개', gain: (a, b) => b.res.food - a.res.food },
  { label: '다음 아침 맞기', target: 2, unit: '번', gain: (a, b) => b.phase === 'ended' ? 0 : b.day - a.day },
] satisfies { label: string; target: number; unit: string; gain: (a: RunState, b: RunState) => number }[];

export function dailyGoal(meta: Meta, date = dailySeed()) {
  const y = Number(date.slice(4, 8)), m = Number(date.slice(8, 10)), d = Number(date.slice(10));
  const day = Math.floor(Date.UTC(y, m - 1, d) / 86400000);
  const goal = goals[((day % goals.length) + goals.length) % goals.length];
  const done = !!meta.daily?.completed.includes(date);
  const progress = done ? goal.target : meta.daily?.date === date ? meta.daily.progress : 0;
  return { ...goal, date, done, progress };
}

// 한 번의 상태 전환에서 늘어난 만큼만 센다. 시작 물품과 이어하기는 제외한다.
export function advanceDaily(meta: Meta, before: RunState, after: RunState, date = dailySeed()): Meta {
  const goal = dailyGoal(meta, date);
  if (goal.done || before === after || before.seed !== after.seed) return meta;
  const gain = goal.gain(before, after);
  if (!(gain > 0)) return meta;
  const progress = Math.min(goal.target, goal.progress + gain);
  const completed = meta.daily?.completed ?? [];
  return { ...meta, daily: { date, progress, completed: progress === goal.target ? [...completed, date] : completed } };
}

export function stamps(meta: Meta) {
  const days = meta.daily?.completed.length ?? 0;
  return [
    { id: 'first', name: '첫 발자국', icon: 'diary', label: '판 마치기', count: meta.runs, target: 1 },
    { id: 'day', name: '아침 당번', icon: 'pot', label: '일일 목표 달성', count: days, target: 1 },
    { id: 'three', name: '단골 표류객', icon: 'volleyball', label: '일일 목표 달성', count: days, target: 3 },
    { id: 'seven', name: '섬의 터줏대감', icon: 'tent', label: '일일 목표 달성', count: days, target: 7 },
    { id: 'tools', name: '가방의 달인', icon: 'knife', label: '숨은 용도 발견', count: meta.hiddenFound.length, target: 5 },
    { id: 'stories', name: '섬의 이야기꾼', icon: 'radio', label: '사건 수집', count: meta.eventsSeen.length, target: 20 },
    { id: 'routes', name: '수평선 너머', icon: 'flare', label: '엔딩 수집', count: Object.keys(meta.endings).length, target: 3 },
  ].map((s) => ({ ...s, unlocked: s.count >= s.target }));
}

export type Stamp = ReturnType<typeof stamps>[number];

export function selectedStamp(meta: Meta) {
  return stamps(meta).find((s) => s.id === meta.stamp && s.unlocked);
}

export function newStamps(before: Meta, after: Meta) {
  const owned = new Set(stamps(before).filter((s) => s.unlocked).map((s) => s.id));
  return stamps(after).filter((s) => s.unlocked && !owned.has(s.id));
}
