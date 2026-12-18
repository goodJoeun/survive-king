/**
 * 브라우저 로컬 저장 (로그인 없이 바로 시작).
 * - meta: 도감(물건 숨은 용도·사건·엔딩)·칭호·판 수 → 죽어도 남아 다음 판이 달라진다
 * - run: 진행 중인 생존 단계 (하루 단위로 이어하기)
 * 저장이 막힌 환경(시크릿 창 등)에서도 게임은 돌아가야 하므로 모든 접근을 try/catch로 감싼다.
 */
import type { DailyRecord } from './collection';
import { content } from '../content';
import { type IngredientId, ZONE_IDS } from '../content/types';
import { mergeParts } from '../survival/craft';
import { BALANCE, type RunState, WARM_START } from '../survival/state';

const META_KEY = 'island-meta-v1';
const RUN_KEY = 'island-run-v1';

export interface EndingRecord {
  count: number;
  bestDay: number;
  firstSeed: string;
}

export interface Meta {
  daily?: DailyRecord;
  recentEndings?: string[];
  stamp?: string;
  v: 1;
  runs: number;
  itemsSeen: string[];
  hiddenFound: string[];
  /** 한 번이라도 만들어 본 레시피 */
  recipesFound: string[];
  /** 틀리면서 알아낸 재료 (레시피 id → 재료) */
  recipeParts: Record<string, IngredientId[]>;
  eventsSeen: string[];
  endings: Record<string, EndingRecord>;
  titles: string[];
  bestDay: number;
}

export function emptyMeta(): Meta {
  return { v: 1, runs: 0, itemsSeen: [], hiddenFound: [], recipesFound: [], recipeParts: {}, eventsSeen: [], endings: {}, titles: [], bestDay: 0 };
}

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* 저장 불가 — 무시 */
  }
}

export function loadMeta(): Meta {
  const m = read<Meta>(META_KEY);
  return m && m.v === 1 ? { ...emptyMeta(), ...m } : emptyMeta();
}

export function saveMeta(m: Meta): void {
  write(META_KEY, m);
}

export function loadRun(): RunState | null {
  const r = read<RunState>(RUN_KEY);
  if (!r || r.v !== 1 || r.phase === 'ended') return null;
  // 콘텐츠가 바뀌어 사라진 사건을 가리키고 있으면 버린다
  if (r.current && !content.eventMap[r.current.id]) return null;
  // 종전 장기 저장은 지난 기록과 준비 상황을 보존하고 남은 재난만 앞당긴다.
  for (const arc of [r.arcs?.storm, r.arcs?.volcano]) {
    if (arc && arc.due > BALANCE.maxDays) arc.due = Math.max(r.day, BALANCE.maxDays);
  }
  // 시계가 생기기 전 저장: 캠프에서 아침을 맞은 것으로 이어 간다
  if (typeof r.clock !== 'number') r.clock = 6 * 60 + 30;
  if (typeof r.dayEnd !== 'number') r.dayEnd = 18 * 60 + 30;
  if (!r.loc) r.loc = 'camp';
  // 새 장소가 생기기 전 저장: 아직 못 가 본 곳으로 채운다
  for (const z of ZONE_IDS) r.zones[z] ??= { found: false, rich: 1, visits: 0 };
  // 체온이 생기기 전 저장
  for (const p of r.people) p.warmth ??= WARM_START;
  return r;
}

export function saveRun(r: RunState | null): void {
  write(RUN_KEY, r);
}

export interface RunRecordDiff {
  newEnding: boolean;
  newStamps?: string[];
  newTitles: string[];
  newHidden: string[];
  newEvents: number;
  /** 처음 본 사건들 (도감에서 바로 짚어 주려고) */
  newEventIds?: string[];
  /** 이번 판의 엔딩 */
  endingId?: string;
}

/** 판이 끝났을 때 도감에 기록 (순수 함수) */
export function recordRun(meta: Meta, run: RunState): { meta: Meta; diff: RunRecordDiff } {
  const m: Meta = structuredClone(meta);
  const ending = run.ending!;
  m.runs++;
  m.recentEndings = [ending.id, ...(m.recentEndings ?? [])].slice(0, 3);
  const union = (a: string[], b: string[]) => [...new Set([...a, ...b])];
  const ownedIds = [...run.bagItems, ...run.items.map((i) => i.id)];
  m.itemsSeen = union(m.itemsSeen, ownedIds);
  const newHidden = run.discoveries.filter((id) => !m.hiddenFound.includes(id));
  m.hiddenFound = union(m.hiddenFound, run.discoveries);
  m.recipesFound = union(m.recipesFound ?? [], run.recipes ?? []);
  m.recipeParts ??= {};
  for (const r of content.recipes) {
    const parts = mergeParts(r, m.recipeParts[r.id] ?? [], run.recipeParts?.[r.id] ?? []);
    if (parts.length) m.recipeParts[r.id] = parts;
  }
  const seenEvents = Object.keys(run.seen);
  const newEventIds = seenEvents.filter((id) => !m.eventsSeen.includes(id));
  const newEvents = newEventIds.length;
  m.eventsSeen = union(m.eventsSeen, seenEvents);
  const rec = m.endings[ending.id];
  const newEnding = !rec;
  m.endings[ending.id] = {
    count: (rec?.count ?? 0) + 1,
    bestDay: Math.max(rec?.bestDay ?? 0, ending.day),
    firstSeed: rec?.firstSeed ?? run.seed,
  };
  const newTitles = ending.titles.filter((t) => !m.titles.includes(t));
  m.titles = union(m.titles, ending.titles);
  m.bestDay = Math.max(m.bestDay, ending.day);
  return { meta: m, diff: { newEnding, newTitles, newHidden, newEvents, newEventIds, endingId: ending.id } };
}
