/**
 * 사건 무대에 무엇을 세울지 정한다 (그림은 islandArt.ts, 여기는 DOM 없이 계산만).
 * - 어디서: 사건의 scene → 오늘 실제로 한 행동 중 사건 조건에 걸린 구역 → 분류별 기본값
 * - 누가: 캠프에서는 일행 전원, 다른 구역에서는 주인공과 사건 주인공(actor)만
 * - 어떤 모습: 직업·동료 유형은 옷으로, 상태이상과 게이지는 자세와 소품으로
 */
import { content } from '../content';
import type { Cond, EventDef, JobId, SceneId, Weather, ZoneId } from '../content/types';
import { ZONE_IDS } from '../content/types';
import { petPresent } from '../survival/rules';
import { type Person, type RunState, ZONE_EMOJI, ZONE_NAMES } from '../survival/state';

export type Outfit = JobId | 'generic' | 'crew' | 'cook' | 'expert' | 'hermit';
export type Face = 'normal' | 'red' | 'green' | 'pale';

export interface Look {
  outfit: Outfit;
  /** 머리색·피부색·옷 색 변형 (동료마다 고정) */
  variant: number;
  face: Face;
  bandage: boolean;
  /** 머리 위 먹구름 (우울) */
  cloud: boolean;
  /** 땀방울 (일사병, 심한 갈증) */
  sweat: boolean;
  /** 머리 위 세균 (감염) */
  germ: boolean;
  /** 굽은 등 (심한 허기) */
  hunched: boolean;
  /** 주저앉음 (체력 바닥) */
  sitting: boolean;
}

export interface StageActor {
  id: string;
  name: string;
  isPlayer: boolean;
  look: Look;
}

export interface StageModel {
  scene: SceneId;
  weather: Weather;
  time: 'morning' | 'evening';
  /** 앞에서부터 주인공, 사건 주인공, 나머지 */
  cast: StageActor[];
  pet: 'dog' | 'cat' | null;
  camp: { shelter: 'bag' | 'shelter' | 'hut'; fire: boolean };
}

export const SCENE_LABEL: Record<SceneId, { name: string; emoji: string }> = {
  camp: { name: '캠프', emoji: '🏕️' },
  ...(Object.fromEntries(ZONE_IDS.map((z) => [z, { name: ZONE_NAMES[z], emoji: ZONE_EMOJI[z] }])) as Record<
    ZoneId,
    { name: string; emoji: string }
  >),
};

/** 조건에 적힌 '오늘 한 행동' 태그를 any 안쪽까지 모은다 */
function todayTags(cond: Cond | undefined): string[] {
  if (!cond) return [];
  const own = cond.today === undefined ? [] : Array.isArray(cond.today) ? cond.today : [cond.today];
  return [...own, ...(cond.any ?? []).flatMap(todayTags)];
}

function tagZone(tag: string): ZoneId | null {
  if (tag === 'fish' || tag === 'dig') return 'beach';
  const z = /^(?:explore|gather|at):(.+)$/.exec(tag)?.[1];
  return z && (ZONE_IDS as string[]).includes(z) ? (z as ZoneId) : null;
}

/** 오늘 마지막으로 간 구역 */
function lastZone(today: string[]): ZoneId | null {
  for (let i = today.length - 1; i >= 0; i--) {
    if (today[i].startsWith('at:')) {
      const z = tagZone(today[i]);
      if (z) return z;
    }
  }
  return null;
}

export function sceneFor(def: Pick<EventDef, 'scene' | 'cat' | 'when'>, today: string[]): SceneId {
  if (def.scene) return def.scene;
  const did = new Set(today);
  for (const tag of todayTags(def.when)) {
    const z = did.has(tag) ? tagZone(tag) : null;
    if (z) return z;
  }
  switch (def.cat) {
    case 'B':
      return lastZone(today) ?? 'camp';
    case 'C':
    case 'D':
    case 'L':
      return 'beach';
    default:
      return 'camp';
  }
}

function strHash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function lookFor(p: Person, job: JobId): Look {
  const has = (id: string) => p.statuses.some((st) => st.id === id);
  return {
    outfit: p.isPlayer ? job : (p.template ?? 'generic'),
    variant: p.isPlayer ? 0 : strHash(`${p.id}:${p.name}`),
    face: has('poisoning') ? 'green' : has('heatstroke') ? 'red' : has('infection') ? 'pale' : 'normal',
    bandage: has('injury'),
    cloud: has('depression') || p.mental <= 20,
    sweat: has('heatstroke') || p.thirst <= 20,
    germ: has('infection'),
    hunched: p.hunger <= 20,
    sitting: p.health <= 25,
  };
}

export function stageModel(run: RunState): StageModel | null {
  const def = run.current ? content.eventMap[run.current.id] : undefined;
  if (!def || run.people.length === 0) return null;
  const scene = sceneFor(def, run.today);
  const me = run.people[0];
  const actor = run.people.find((p) => p.id === run.current?.actorId && p !== me);
  const others = scene === 'camp' ? run.people.filter((p) => p !== me && p !== actor) : [];
  const cast = [me, ...(actor ? [actor] : []), ...others].map((p) => ({
    id: p.id,
    name: p.name,
    isPlayer: p === me,
    look: lookFor(p, run.job),
  }));
  // 개는 탐험에도 따라오고, 고양이는 캠프를 지킨다
  const pet = run.pet && petPresent(run) && (scene === 'camp' || run.pet.kind === 'dog') ? run.pet.kind : null;
  return {
    scene,
    weather: run.weather,
    time: run.phase === 'morning' ? 'morning' : 'evening',
    cast,
    pet,
    camp: {
      shelter: run.facilities.includes('hut') ? 'hut' : run.facilities.includes('shelter') ? 'shelter' : 'bag',
      fire: run.facilities.includes('campfire'),
    },
  };
}
