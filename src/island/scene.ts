/**
 * 사건 무대에 무엇을 세울지 정한다 (그림은 islandArt.ts, 여기는 DOM 없이 계산만).
 * - 어디서: 사건의 scene → 오늘 실제로 한 행동 중 사건 조건에 걸린 구역 → 분류별 기본값
 * - 누가: 캠프에서는 일행 전원, 다른 구역에서는 주인공과 사건 주인공(actor)만
 * - 어떤 모습: 직업·동료 유형은 옷으로, 상태이상과 게이지는 자세와 소품으로
 * - 어떤 반응: 판정 결과(대성공·성공·실패·대실패)와 저녁 모닥불 자리
 * - 얼마나 지났나: 날짜에 따라 그을리고, 머리가 자라고, 옷이 해진다
 */
import { content } from '../content';
import type { Cond, EventDef, JobId, PropId, SceneId, Weather, ZoneId } from '../content/types';
import { ZONE_IDS } from '../content/types';
import { petPresent } from '../survival/rules';
import { type BoatKind, type CheckResult, type Person, type RunState, ZONE_EMOJI, ZONE_NAMES, hasItem } from '../survival/state';
import { type PlaceId, SUNSET, jobPlace } from '../survival/world';
import { type Camp, CAMP_FACILITIES, ITEM_ART, YARD_FACILITIES } from './campArt';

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
  /** 섬에서 보낸 날이 쌓인 정도 0~3: 그을린 피부, 덥수룩한 머리, 해진 옷 */
  wear: number;
  /** 날이 갈수록 수염이 자라는가 (주인공만) */
  beardGrows: boolean;
}

/** 이 날부터 외모가 한 단계씩 바뀐다 */
export const WEAR_DAYS = [6, 14, 26];

export function wearOf(day: number): number {
  return WEAR_DAYS.filter((d) => day >= d).length;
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
  camp: Camp;
  /** 저녁 캠프에 모닥불이 있으면 불가에 둘러앉는다 */
  fireside: boolean;
  /** 선택지를 고른 뒤의 판정 결과. 주인공이 몸으로 반응한다 (판정 없는 선택지는 null) */
  reaction: CheckResult['result'] | null;
  prop: PropId | null;
  /** 등대에 불이 켜져 있는가 */
  lamp?: boolean;
  /** 바다 무대에서 타고 있는 배 */
  boat?: BoatKind | null;
}

export const SCENE_LABEL: Record<SceneId, { name: string; emoji: string }> = {
  camp: { name: '캠프', emoji: '🏕️' },
  sea: { name: '바다 위', emoji: '⛵' },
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
    case 'V':
      return 'sea';
    default:
      return 'camp';
  }
}

function strHash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function lookFor(p: Person, job: JobId, day = 1): Look {
  const has = (id: string) => p.statuses.some((st) => st.id === id);
  return {
    outfit: p.isPlayer ? job : (p.template ?? 'generic'),
    variant: p.isPlayer ? 0 : strHash(`${p.id}:${p.name}`),
    face: has('poisoning') ? 'green' : has('heatstroke') ? 'red' : has('infection') || has('hypothermia') || has('cold') ? 'pale' : 'normal',
    bandage: has('injury'),
    cloud: has('depression') || p.mental <= 20,
    sweat: has('heatstroke') || p.thirst <= 20,
    germ: has('infection'),
    hunched: p.hunger <= 20,
    sitting: p.health <= 25,
    // 동료도 같은 날 난파한 사람들이라 주인공과 같은 속도로 꾀죄죄해진다
    wear: wearOf(day),
    beardGrows: !!p.isPlayer,
  };
}

/** 사건 없이 지금 서 있는 곳: 낮 행동 화면에 주인공이 그 자리에 서 있는 모습을 보여 준다 */
export function placeStage(run: RunState): StageModel | null {
  if (run.people.length === 0) return null;
  const scene = run.loc as SceneId;
  const me = run.people[0];
  // 동료는 맡은 일터에 가 있고, 나머지는 캠프를 지킨다. 저녁이면 모두 캠프로 돌아온다
  const evening = run.clock >= SUNSET;
  const whereIs = (p: (typeof run.people)[number]): PlaceId => {
    const job = run.jobs?.[p.id];
    const at = job && !evening ? jobPlace(run, job) : null;
    return at ?? 'camp';
  };
  const others = run.people.slice(1).filter((p) => whereIs(p) === scene);
  const cast = [me, ...others].map((p) => ({
    id: p.id,
    name: p.name,
    isPlayer: p === me,
    look: lookFor(p, run.job, run.day),
  }));
  const pet = run.pet && petPresent(run) && (scene === 'camp' || run.pet.kind === 'dog') ? run.pet.kind : null;
  const fire = run.facilities.includes('campfire');
  const dusk = run.clock >= 17 * 60;
  return {
    scene,
    weather: run.weather,
    time: dusk ? 'evening' : 'morning',
    cast,
    pet,
    camp: campModel(run, fire, true),
    fireside: scene === 'camp' && dusk && fire,
    lamp: !!run.flags.lightOn,
    reaction: null,
    prop: null,
  };
}

/** 손수 만들어 지금 가지고 있는 물건. 챙겨 온 것에 보태 만든 것도 친다. 다 쓴 것은 빼고 */
export function madeItems(run: RunState): string[] {
  return content.recipes
    .filter((r) => ITEM_ART[r.item] && run.items.some((it) => it.id === r.item && it.charges !== 0 && (it.crafted || run.recipes?.includes(r.id))))
    .map((r) => r.item);
}

/** 캠프에 보이는 것: 집·불·지은 시설·짓다 만 시설·손수 만든 물건. roomy 면 앞마당까지 보여 준다 */
export function campModel(run: RunState, fire: boolean, roomy = false): Camp {
  const built = CAMP_FACILITIES.filter((f) => run.facilities.includes(f));
  const wip = CAMP_FACILITIES.filter((f) => !built.includes(f) && (run.buildProgress?.[f] ?? 0) > 0);
  const made = madeItems(run);
  return {
    shelter: campShelter(run),
    fire,
    built,
    wip,
    made,
    yard: roomy && (made.length > 0 || YARD_FACILITIES.some((f) => built.includes(f) || wip.includes(f))),
  };
}

/** 캠프의 집 */
export function campShelter(run: RunState): Camp['shelter'] {
  return (['hut', 'shelter', 'lean_to'] as const).find((f) => run.facilities.includes(f)) ?? 'bag';
}

/** 캠프 밖이어도 일행 모두가 모여 겪는 사건 */
const GATHER = new Set(['R1', 'R3', 'R3B', 'R3F', 'R5', 'R5F', 'R8', 'R8B', 'D8', 'P1', 'P2', 'V1', 'X8', 'X8B', 'I1S', 'T6', 'T7', 'W1', 'W2', 'W3', 'W4', 'W7', 'W8', 'D8B', 'M21', 'M22', 'K4', 'K5', 'K6', 'K7', 'K8', 'VT', 'VC', 'V9R']);

export function stageModel(run: RunState): StageModel | null {
  const def = run.current ? content.eventMap[run.current.id] : undefined;
  if (!def || run.people.length === 0) return null;
  // 낮의 현장 사건은 지금 서 있는 곳이 무대다
  // 배를 띄운 뒤에는 어떤 사건이든 바다 위에서 겪는다
  const usual = run.phase === 'field' && !def.scene ? (run.loc as SceneId) : sceneFor(def, run.today);
  // 다른 곳에서 밤을 보내면 캠프의 사건도 그곳에서 겪는다
  const scene: SceneId = run.phase === 'voyage' && def.id !== 'V9R' ? 'sea' : usual === 'camp' && !def.scene && run.bed && run.phase === 'evening' ? (run.bed as SceneId) : usual;
  const me = run.people[0];
  const actor = run.people.find((p) => p.id === run.current?.actorId && p !== me);
  // 캠프면 일행 전원, 낮의 현장이면 그곳에서 일하던 동료도 함께 선다
  const workingHere = (p: Person) => {
    const job = run.jobs?.[p.id];
    return run.phase === 'field' && !!job && jobPlace(run, job) === scene;
  };
  // 전야·결말의 날처럼 모두가 모이는 사건도 일행 전원이 선다
  const together = scene === 'camp' || scene === 'sea' || (!!run.bed && scene === run.bed) || GATHER.has(def.id);
  const others = run.people.filter((p) => p !== me && p !== actor && (together || workingHere(p)));
  const cast = [me, ...(actor ? [actor] : []), ...others].map((p) => ({
    id: p.id,
    name: p.name,
    isPlayer: p === me,
    look: lookFor(p, run.job, run.day),
  }));
  // 개는 탐험에도 따라오고, 고양이는 캠프를 지킨다
  const pet = run.pet && petPresent(run) && (together || run.pet.kind === 'dog') ? run.pet.kind : null;
  // 바다 위의 밤 사건은 밤에, 나머지는 낮에. 태풍이 지나간 아침은 저녁 큐에서 와도 아침이다
  const time =
    run.phase === 'voyage'
      ? ['V2', 'V9', 'V12', 'V14'].includes(def.id) ? 'evening' : 'morning'
      : run.phase === 'morning' || ['T6', 'T7', 'K7', 'K8', 'V9R'].includes(def.id) || (run.phase === 'field' && run.clock < 16 * 60 + 30)
        ? 'morning'
        : 'evening';
  // 태풍 속에서는 모닥불에 둘러앉을 수 없다
  const fire = run.facilities.includes('campfire') && !['T4', 'T5', 'K5', 'K6'].includes(def.id);
  return {
    scene,
    weather: ['T6', 'T7'].includes(def.id) ? 'sunny' : run.weather,
    time,
    cast,
    pet,
    camp: campModel(run, fire),
    fireside: scene === 'camp' && time === 'evening' && fire,
    reaction: run.current?.resolved?.check?.result ?? null,
    prop: def.prop && !(def.prop === 'volleyball' && !hasItem(run, 'volleyball')) ? def.prop : null,
    boat: run.voyage?.boat ?? null,
    lamp: !!run.flags.lightOn,
  };
}
