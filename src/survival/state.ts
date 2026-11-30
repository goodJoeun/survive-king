import type {
  ArcId,
  CompanionTemplate,
  Difficulty,
  FacilityId,
  JobId,
  MatId,
  ResId,
  RuleId,
  SpyState,
  StatusId,
  Trait,
  Weather,
  ZoneId,
} from '../content/types';
import type { PlaceId } from './world';

/** 밸런싱 전 초안 수치. 한곳에 모아 두고 조정한다. */
export const BALANCE = {
  maxDays: 40,
  /** 밤사이 감소량 (낮에는 움직인 시간만큼 따로 준다) */
  hungerDrain: 11,
  thirstDrain: 12,
  thirstDrainHot: 5,
  /** 낮 동안 시간당 감소량 [가벼운 일, 보통, 힘든 일]. 땡볕 아래 하루 종일 일하면 물 한 통으로는 모자라다 */
  hungerPerHour: [0.7, 1.1, 1.6],
  thirstPerHour: [1.0, 1.5, 2.2],
  thirstHotMul: 1.6,
  /** 배급 회복량 */
  foodRestore: 35,
  waterRestore: 42,
  /** 게이지 0일 때 체력 피해 */
  starveDamage: 15,
  dehydrateDamage: 40,
  /** 자연 회복 */
  naturalHeal: 4,
  shelterHeal: 4,
  hutHeal: 7,
  sleepingBagHeal: 3,
  restHeal: 14,
  restMental: 8,
  /** 구급상자 없이 상처 돌보기: 그 자리에서 아물 확률 (매일 돌보면 감염은 오지 않는다) */
  tendCure: 0.3,
  /** 푹 쉬면 감염이 가라앉을 확률 (항생제가 없어도 버틸 길) */
  restInfectionCure: 0.3,
  /** 멘탈 */
  lonelyMental: -4,
  groupMental: -1,
  madnessDays: 3,
  /** 거점 단계 해금 */
  stage2Day: 8,
  stage3Day: 21,
  /** 사건 카드 개수 확률 (1장/2장/3장) */
  eventCountWeights: [40, 45, 15],
  /** 판정 */
  checkMin: 5,
  checkMax: 95,
  critRange: 5, // 굴림 0~4: 대성공
  fumbleFrom: 95, // 굴림 95~99: 대실패
  charmFumbleFrom: 97,
  cursedFumbleFrom: 90,
  /** 텃밭 수확까지 */
  gardenDays: 14,
  /** 모래 위 SOS: 매일 발견 확률 */
  sosDailyChance: 0.03,
  /** 거점을 빼앗긴 뒤 이 기간 안에 쓰러지면 '거점을 빼앗김' 엔딩 */
  exileDays: 7,
  /** 보물섬의 주인: 이만큼 금화를 지니고 섬을 떠나야 한다 */
  treasureGold: 20,
  /** 리더십 (0~100): 처음 값, 추방 회의에 필요한 기본값 */
  leadershipStart: 30,
  /** 추방 회의를 열 수 있는 리더십 문턱 (증거에 따라) */
  expelNeed: { exposed: 25, known: 40, thief: 40, liar: 48, lazy: 55, none: 65 },
  /** '도둑질은 추방' 규칙이 있으면 문턱이 낮아진다 */
  expelRuleBonus: 10,
  /** 다른 사람에게 넘어간 리더 자리를 되찾으려면 */
  campaignNeed: 45,
  /** 끄나풀일 확률 (성향별). 한 판에 한 명뿐 */
  spyChance: { liar: 0.6, thief: 0.25, lazy: 0.18, diligent: 0.1 },
  /** 들키지 않은 끄나풀이 이만큼 머물면 해적을 부른다 */
  spyPatience: 9,
  /** 한 번 상륙한 해적이 다시 오기까지 */
  raidCalmDays: 6,
  /** 대태풍 예고와 상륙 (maxDays 와 같다) */
  stormSign: 33,
  /** 고비를 넘겼을 때의 체력 */
  reviveHealth: 25,
  /** 항해: 하루 한 장, 다섯 장 뒤 마지막 장면 */
  seaLegs: 5,
  seaSpeed: 12,
  hullWear: 5,
} as const;

export interface StatusEntry {
  id: StatusId;
  days: number;
}

export interface Person {
  id: string;
  name: string;
  emoji: string;
  isPlayer?: boolean;
  hunger: number; // 배부름 (0이면 굶주림)
  thirst: number; // 수분 (0이면 탈수)
  health: number;
  mental: number;
  statuses: StatusEntry[];
  trait?: Trait;
  traitRevealed?: boolean;
  trust: number;
  template?: CompanionTemplate;
  joinedDay?: number;
  zeroMentalDays: number;
  /** 해적의 끄나풀이면 그 상태. 아니면 없다 */
  spy?: SpyState;
  /** 내가 품은 의심 (0~2). 2가 되면 정체를 알아챈다 */
  suspect?: number;
  /** 뒤를 밟아 보고 의심을 거뒀다 */
  cleared?: boolean;
}

/** 일행에서 빠진 사람 (에필로그에 쓴다) */
export interface Departed {
  name: string;
  day: number;
  how: 'dead' | 'left' | 'expelled' | 'abandoned' | 'stayed' | 'fled' | 'taken' | 'held';
  trait?: Trait;
  spy?: boolean;
  /** 구하러 갈 수 있도록 남겨 둔 사람 (버리고 온 동료) */
  person?: Person;
}

/** 진행 중인 국면 */
export interface ArcRun {
  start: number;
  /** 결말 사건이 오는 날. 0이면 기한 없음 */
  due: number;
  /** 마친 준비 id */
  done: string[];
}

export type BoatKind = 'raft' | 'canoe' | 'dinghy' | 'pirate';

/** 항해 중 상태 */
export interface VoyageRun {
  boat: BoatKind;
  /** 선체 0~100. 0이면 배가 풀린다 */
  hull: number;
  /** 육지까지 온 거리 0~100 */
  dist: number;
  leg: number;
  chased: boolean;
  startDay: number;
}

export interface Pet {
  kind: 'dog' | 'cat';
  name: string;
  hunger: number;
  health: number;
  missing: boolean;
  alive: boolean;
}

export interface OwnedItem {
  uid: number;
  id: string;
  charges?: number;
  /** 핸드백 진품 여부 같은 숨은 값 */
  secret?: number;
  fromBag: boolean;
  /** 섬에서 손수 만든 것 */
  crafted?: boolean;
}

export type Resources = Record<ResId, number>;

export interface CraftTry {
  day: number;
  mix: string[];
  /** 'made' 성공 / 'near' 아깝다 / 'far' 엉뚱하다 */
  result: 'made' | 'near' | 'far';
  note: string;
}

export interface ZoneState {
  found: boolean;
  /** 자원량 배율 (섬 생성 때 무작위) */
  rich: number;
  visits: number;
}

export interface ScheduledChain {
  id: string;
  day: number;
  actorId?: string;
}

export interface JournalLine {
  text: string;
  kind?: 'weather' | 'action' | 'event' | 'night' | 'bonus' | 'alert' | 'luck';
  /** 사건의 결과 문장만 (제목·부가 문장 없이). 에필로그의 마지막 장면에 쓴다 */
  scene?: string;
}

export interface JournalPage {
  day: number;
  weather: Weather;
  /** 낮에 바뀐 날씨 (안개가 걷히거나 소나기가 오거나) */
  weatherLater?: Weather;
  lines: JournalLine[];
  deltas: Record<string, number>;
}

export interface LuckMoment {
  day: number;
  text: string;
  good: boolean;
}

export interface CheckResult {
  chance: number;
  roll: number;
  result: 'crit' | 'ok' | 'fail' | 'fumble';
}

export interface ActiveEvent {
  id: string;
  actorId?: string;
  /** 카드가 나타나며 생긴 일 */
  notes?: string[];
  /** 고른 뒤 결과 */
  resolved?: {
    choiceIndex: number;
    text: string;
    check?: CheckResult;
    deltas: Record<string, number>;
  };
}

/** field: 낮에 일하던 자리에서 벌어진 사건 */
/** voyage: 바다 위. 하루에 사건 한 장씩 겪는다 */
export type Phase = 'allocate' | 'morning' | 'actions' | 'field' | 'evening' | 'voyage' | 'journal' | 'ended';

export type CompanionJob = 'help' | 'water' | 'food' | 'wood' | 'rest';

export const JOB_INFO: Record<CompanionJob, { name: string; emoji: string; desc: string }> = {
  help: { name: '나를 돕는다', emoji: '🤝', desc: '내가 하는 채집에 일손을 보탠다' },
  water: { name: '물 구하기', emoji: '💧', desc: '저녁에 물을 가져온다 (야자숲을 알면 더)' },
  food: { name: '먹을 것 찾기', emoji: '🦀', desc: '저녁에 식량을 가져온다' },
  wood: { name: '땔감 모으기', emoji: '🪵', desc: '저녁에 땔감을 가져온다 (도끼가 있으면 더)' },
  rest: { name: '쉬게 한다', emoji: '😴', desc: '체력 +6, 멘탈 +6' },
};

export interface LastReport {
  title: string;
  text: string;
  notes: string[];
  deltas: Record<string, number>;
  from?: number;
  to?: number;
}

export interface Allocation {
  /** person id 또는 'pet' → 식량·물 배급 여부 */
  food: Record<string, boolean>;
  water: Record<string, boolean>;
}

export interface RunStats {
  ramenEaten: number;
  crits: number;
  fumbles: number;
  explored: number;
  built: number;
  fish: number;
  checks: number;
  companionsLost: number;
  /** 섬에서 걸어 다닌 시간(분) */
  walkedMin?: number;
}

export interface RunState {
  v: 1;
  seed: string;
  rng: number;
  scenario: 'cruise';
  job: JobId;
  difficulty: Difficulty;
  day: number;
  phase: Phase;
  /** 준비 단계에서 챙긴 것 (결과 카드용) */
  bagItems: string[];
  lostItems: string[];
  drifted: boolean;
  prepTimeLeft: number;
  items: OwnedItem[];
  nextUid: number;
  people: Person[];
  pet: Pet | null;
  res: Resources;
  facilities: FacilityId[];
  buildProgress: Partial<Record<FacilityId, number>>;
  gardenDay?: number;
  path: 'none' | 'escape' | 'settle';
  zones: Record<ZoneId, ZoneState>;
  /** 섬 생성: 구역 배치 변형 */
  layout: number;
  rules: RuleId[];
  flags: Record<string, number>;
  weather: Weather;
  forcedWeather?: Weather;
  /** 지금 있는 곳 */
  loc: PlaceId;
  /** 지금 시각 (자정부터 분) */
  clock: number;
  /** 오늘 움직일 수 있는 마지막 시각. 해 질 녘 기준, 야근 체질이면 더 버틴다 */
  dayEnd: number;
  /** 다음 날 아침을 통째로 잃는 횟수 (일사병 등). 1 = 3시간 */
  skipNext: number;
  /** 방금 한 행동의 결과 (행동 화면 위에 보여 준다) */
  lastReport?: LastReport;
  /** 동료에게 맡긴 오늘 일 (동료 id → 일). 없으면 나를 따라다니며 돕는다 */
  jobs?: Record<string, CompanionJob>;
  /** 오늘 걸은 길 (지도에 발자국) */
  walkedToday?: [PlaceId, PlaceId][];
  /** 오늘 한 일의 시간표 (시계 막대에 칸으로 그린다) */
  timeline?: { from: number; to: number; emoji: string; title: string; kind: string }[];
  today: string[];
  morningQueue: string[];
  eveningQueue: string[];
  current: ActiveEvent | null;
  /** 큐에 들어간 연쇄 사건의 주인공 (사건 id → 동료 id) */
  queueActors: Record<string, string>;
  chains: ScheduledChain[];
  seen: Record<string, number>; // 사건 id → 마지막으로 본 날
  badStreak: number;
  dayBad: boolean;
  dayGood: boolean;
  cursedUntil: number;
  blessedUntil: number;
  journal: JournalPage[];
  page: JournalPage;
  moments: LuckMoment[];
  stats: RunStats;
  /** 이번 판에 처음 발견한 숨은 용도 */
  discoveries: string[];
  /** 섬 재료 (덩굴·돌…). 예전 저장에는 없다 */
  mats?: Partial<Record<MatId, number>>;
  /** 이번 판에 알아낸 레시피 id */
  recipes?: string[];
  /** 작업대에서 해 본 조합과 그 느낌 (최근 것부터) */
  craftTries?: CraftTry[];
  /** 리더십 0~100. 예전 저장에는 없다 (처음 값으로 본다) */
  leadership?: number;
  /** 무리의 리더 (동료 id). 없으면 나 */
  leader?: string;
  /** 진행 중인 국면 */
  arcs?: Partial<Record<ArcId, ArcRun>>;
  /** 지나온 국면 (에필로그) */
  arcLog?: { id: ArcId; done: number; total: number; day: number }[];
  voyage?: VoyageRun;
  departed?: Departed[];
  pendingEnding?: { id: string; cause?: string };
  ending?: { id: string; day: number; titles: string[] };
  /** 오늘 배급 결과 */
  fedToday: boolean;
  lastAllocation?: Allocation;
}

export const ZONE_NAMES: Record<ZoneId, string> = {
  beach: '해변',
  palm: '야자숲',
  jungle: '정글',
  cave: '동굴',
  peak: '산 정상',
  wreck: '난파선',
};

export const ZONE_EMOJI: Record<ZoneId, string> = {
  beach: '🏖️',
  palm: '🌴',
  jungle: '🌿',
  cave: '🕳️',
  peak: '⛰️',
  wreck: '🚢',
};

export const ZONE_LINKS: [ZoneId, ZoneId][] = [
  ['beach', 'palm'],
  ['beach', 'wreck'],
  ['palm', 'jungle'],
  ['jungle', 'cave'],
  ['jungle', 'peak'],
  ['cave', 'peak'],
];

export const WEATHER_INFO: Record<Weather, { name: string; emoji: string }> = {
  sunny: { name: '맑음', emoji: '☀️' },
  cloudy: { name: '흐림', emoji: '☁️' },
  rain: { name: '비', emoji: '🌧️' },
  storm: { name: '폭풍', emoji: '⛈️' },
  hot: { name: '무더위', emoji: '🥵' },
  fog: { name: '안개', emoji: '🌫️' },
};

export const STATUS_INFO: Record<StatusId, { name: string; emoji: string; desc: string }> = {
  injury: { name: '부상', emoji: '🩹', desc: '매일 체력 -3, 몸 쓰는 판정 -10%. 이틀 방치하면 감염 위험. 캠프에서 씻고 동여매면 덧나지 않는다' },
  heatstroke: { name: '일사병', emoji: '🥵', desc: '그날은 힘든 일을 못 하고, 다음 날 낮 12시 반까지 누워 있어야 한다' },
  poisoning: { name: '식중독', emoji: '🤢', desc: '이틀간 체력 감소, 아침마다 두 시간 늦게 일어난다' },
  infection: { name: '감염', emoji: '🦠', desc: '매일 체력 -8. 항생제로 치료하거나, 캠프에서 푹 쉬면 가라앉기도 한다' },
  depression: { name: '우울', emoji: '🌧️', desc: '매일 멘탈 -4. 멘탈이 50을 넘으면 회복' },
};

export const TRAIT_INFO: Record<Trait, { name: string; emoji: string }> = {
  diligent: { name: '성실', emoji: '💪' },
  lazy: { name: '게으름', emoji: '😴' },
  thief: { name: '도둑', emoji: '🦝' },
  liar: { name: '거짓말쟁이', emoji: '🤥' },
};

export const RES_INFO: Record<ResId, { name: string; emoji: string }> = {
  water: { name: '물', emoji: '💧' },
  food: { name: '식량', emoji: '🍖' },
  ramen: { name: '컵라면', emoji: '🍜' },
  rice: { name: '쌀', emoji: '🍚' },
  wood: { name: '땔감', emoji: '🪵' },
  materials: { name: '자재', emoji: '🧱' },
  gold: { name: '금화', emoji: '🪙' },
};

export const GAUGE_INFO = {
  hunger: { name: '허기', emoji: '🍖' },
  thirst: { name: '갈증', emoji: '💧' },
  health: { name: '체력', emoji: '❤️' },
  mental: { name: '멘탈', emoji: '🧠' },
} as const;

export function player(s: RunState): Person {
  return s.people[0];
}

export function companions(s: RunState): Person[] {
  return s.people.slice(1);
}

export function hasItem(s: RunState, id: string): boolean {
  return s.items.some((it) => it.id === id && (it.charges === undefined || it.charges > 0));
}

export function getItem(s: RunState, id: string): OwnedItem | undefined {
  return s.items.find((it) => it.id === id && (it.charges === undefined || it.charges > 0));
}

export function baseStage(s: RunState): number {
  if (s.facilities.some((f) => ['signal_tower', 'raft', 'storehouse', 'town_hall'].includes(f))) return 3;
  if (s.facilities.some((f) => ['hut', 'smoker', 'garden', 'well'].includes(f))) return 2;
  return 1;
}

export function clamp(v: number, lo = 0, hi = 100): number {
  return Math.max(lo, Math.min(hi, v));
}
