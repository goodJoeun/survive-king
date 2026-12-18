import type {
  ArcId,
  CompanionTemplate,
  Difficulty,
  FacilityId,
  HurtKind,
  IngredientId,
  JobId,
  MatId,
  ResId,
  RuleId,
  SpyState,
  StatusId,
  Season,
  Trait,
  Weather,
  ZoneId,
} from '../content/types';
import type { PlaceId } from './world';

/** 밸런싱 전 초안 수치. 한곳에 모아 두고 조정한다. 난이도 「쉬움」의 값이고, 보통·어려움은 아래 DIFFICULTY 가 덮어쓴다. */
export const BALANCE = {
  maxDays: 30,
  /** 밤사이 감소량 (낮에는 움직인 시간만큼 따로 준다) */
  hungerDrain: 12,
  thirstDrain: 13,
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
  naturalHeal: 3,
  shelterHeal: 4,
  hutHeal: 7,
  sleepingBagHeal: 3,
  restHeal: 14,
  restMental: 8,
  /** 하루에 여러 번 쉬면 회복이 준다 (첫 번째, 두 번째, …). 그늘 휴식은 반 번으로 친다 */
  restFalloff: [1, 0.8, 0.6, 0.4, 0.2],
  /** 밤이 얼마나 더 추운가 (climate.ts 의 밤 온기에서 뺀다) */
  nightCold: -2,
  /** 추운 밤에 깎이는 체력 배율 */
  chillHarm: 0.5,
  /** 추운 밤에 감기에 걸릴 확률 [추움, 얼어붙음] */
  coldChance: [0.12, 0.28],
  /** 불 없이 날것을 먹은 날 배탈이 날 확률 */
  rawRisk: 0.02,
  /** 급히 지은 집(바람막이·쉼터)이 비바람에 무너질 확률의 배율 */
  wearHome: 0.5,
  /** 과로: 여덟 시간을 넘긴 뒤 한 시간마다 깎이는 체력 (첫 시간, 둘째 시간, …) */
  overwork: [1, 1, 2, 2, 3],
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
  stage3Day: 16,
  /** 사건 카드 개수 확률 (1장/2장/3장) */
  eventCountWeights: [40, 45, 15],
  /** 판정 */
  checkMin: 5,
  checkMax: 95,
  critRange: 5, // 굴림 0~4: 대성공
  allocPlayerFirstHp: 35, // 주인공 체력이 이 아래면 기본 배분에서 물·식량을 맨 먼저 받는다
  fumbleFrom: 95, // 굴림 95~99: 대실패
  charmFumbleFrom: 97,
  cursedFumbleFrom: 90,
  /** 텃밭 수확까지 */
  gardenDays: 14,
  /** 모래 위 SOS: 이 날부터 매일 발견 확률 */
  sosDailyChance: 0.02,
  sosMinDay: 12,
  /** 구조 사건(배·비행기·무전)이 나오는 빈도 배율 */
  rescueWeight: 1,
  /** 구역 채집 고갈: 일거리 한 번에 +1, 밤마다 이만큼 회복 (비 오면 1.5배). 쌓인 만큼 수확이 준다 */
  harvestRegrow: 1.4,
  harvestMax: 4,
  /** 섬이 야위어 간다: [이 날부터, 회복 배율] */
  harvestLate: [
    [15, 0.8],
    [25, 0.6],
  ],
  /** 섬이 거칠어진다: [이 날부터, 사건에서 깎이는 체력 배율] */
  eventHarm: [[1, 1]],
  /** 위기: [이 날부터, 그날 저녁 위기가 예정될 확률]. 예정되면 아침에 조짐을 알려 준다 */
  crisisChance: [
    [1, 0],
    [7, 0.12],
    [16, 0.2],
  ],
  /** 위기와 위기 사이 최소 간격 (날) */
  crisisGap: 3,
  /** 위기 사건이 eventHarm(날이 갈수록 커지는 피해)의 늘어난 몫을 받는 비율. 1이면 어려움 막바지 위기가 네 배로 아파 너무 많이 죽는다 */
  crisisHarm: 0.3,
  /** 지친 몸: [이 날부터, 운이 아닌 판정에서 빼는 확률] */
  wearyCheck: [[1, 0]],
  /** 폭풍 가중치: [이 날부터, 가중치] (맑음 30·흐림 22·비 18 사이에서) */
  stormWeight: [
    [1, 6],
    [12, 9],
    [21, 12],
  ],
  /** 고갈 단계별 수확 배율 (0, 1, 2, 3, 4단계. 사이 값은 이어서 계산) */
  harvestLeft: [1, 0.8, 0.55, 0.35, 0.2],
  /** 야자숲 코코넛 [최소, 최대] 식량·물, 로프 없이 나무에서 미끄러질 확률 */
  palmFood: [0, 1],
  palmWater: [0, 2],
  palmSlip: 0.08,
  /** 땔감 1로 끓여 얻는 물 */
  distillWater: 2,
  /** 샘물 한 번에 긷는 물 (정글이 메마르면 준다) */
  springWater: 3,
  /** 날것이 썩기 시작하는 양 (보통, 더운 날) */
  spoilFrom: 10,
  spoilFromHot: 6,
  /** 판정 보호: 이 날까지는 대실패가 없다 */
  graceDays: 5,
  /** 대실패 뒤 이 날 수 동안은 대실패가 다시 나지 않는다 */
  fumbleCooldown: 3,
  /** 연속 실패 보정: 실패할 때마다 다음 판정 +5%, 최대 +15% */
  failStreakBonus: 5,
  failStreakMax: 15,
  /** 감염이 저절로 낫는 확률 (3일째부터 매일 밤) */
  infectionHeal: 0.15,
  /** 거점을 빼앗긴 뒤 이 기간 안에 쓰러지면 '거점을 빼앗김' 엔딩 */
  exileDays: 10,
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
  /** 대태풍·화산의 예고 (그날은 maxDays) */
  stormSign: 23,
  /** 봉화: 하룻밤에 쌓이는 '발견', 하룻밤에 드는 땔감 */
  beaconGain: 9,
  beaconWood: 2,
  /** 절정 사건(대단원·해적·항해)이 eventHarm 을 받는 비율 */
  climaxHarm: 0.5,
  /** 고비를 넘겼을 때의 체력 */
  reviveHealth: 25,
  /**
   * 낮의 현장 사건: 행동마다 정해진 확률에 곱하는 값, 하루 사건 장수를 넘겨 더 뽑을 수 있는 장수.
   * 오늘 한 일에 묶인 사건(정글의 뱀, 야자숲의 코코넛)은 그 자리에서만 벌어지므로 현장에서 넉넉히 뽑는다
   */
  fieldEventMul: 2,
  fieldEventSlack: 1,
  /** 독사에 물리면 어느 사건에서든 똑같이: 체력이 이만큼 깎이고 물린 자리가 부상이 된다 */
  snakeBite: -4,
  /** 항해: 하루 한 장, 다섯 장 뒤 마지막 장면 */
  seaLegs: 5,
  seaSpeed: 12,
  hullWear: 5,
} as const;

type Widen<T> = T extends number ? number : T extends readonly (readonly number[])[] ? readonly (readonly number[])[] : T extends readonly number[] ? readonly number[] : T;
export type Balance = { readonly [K in keyof typeof BALANCE]: Widen<(typeof BALANCE)[K]> };

/** 난이도별로 다른 섬 규칙 (적지 않은 값은 BALANCE 그대로) */
export const DIFFICULTY: Record<Difficulty, Partial<Balance>> = {
  easy: {},
  // 섬이 점점 거칠어진다: 물이 더 귀하고, 아흐레쯤부터 다치면 더 아프다
  normal: {
    thirstDrain: 17,
    hungerDrain: 14,
    thirstPerHour: [1.1, 1.75, 2.45],
    nightCold: 0,
    chillHarm: 0.65,
    coldChance: [0.14, 0.3],
    rawRisk: 0.04,
    wearHome: 1,
    distillWater: 1,
    harvestRegrow: 0.8,
    harvestLate: [
      [8, 0.8],
      [14, 0.57],
      [20, 0.36],
      [28, 0.23],
    ],
    eventHarm: [
      [1, 1],
      [8, 1.4],
      [15, 1.9],
      [22, 2.4],
      [30, 2.8],
    ],
    crisisChance: [
      [1, 0],
      [6, 0.15],
      [12, 0.25],
      [20, 0.3],
    ],
    crisisGap: 2,
    wearyCheck: [
      [9, 5],
      [15, 10],
      [22, 16],
      [30, 20],
    ],
  },
  // 매서운 섬: 처음부터 물이 귀하고, 날이 갈수록 채집·회복·판정이 모두 나빠지며, 배도 드물게 지나간다
  hard: {
    thirstDrain: 20,
    hungerDrain: 16,
    thirstPerHour: [1.3, 1.9, 2.8],
    hungerPerHour: [0.8, 1.3, 1.9],
    waterRestore: 36,
    foodRestore: 30,
    nightCold: 2,
    chillHarm: 0.8,
    coldChance: [0.18, 0.36],
    rawRisk: 0.06,
    wearHome: 1.3,
    distillWater: 1,
    harvestRegrow: 0.62,
    harvestLate: [
      [8, 0.75],
      [14, 0.46],
      [19, 0.26],
      [25, 0.14],
    ],
    eventHarm: [
      [1, 1],
      [6, 1.5],
      [12, 2.2],
      [18, 3],
      [24, 4],
    ],
    crisisChance: [
      [1, 0],
      [5, 0.2],
      [10, 0.27],
      [16, 0.33],
    ],
    crisisGap: 2,
    wearyCheck: [
      [8, 6],
      [14, 12],
      [20, 20],
    ],
    naturalHeal: 2,
    shelterHeal: 3,
    hutHeal: 5,
    rescueWeight: 0.6,
  },
  // 생존 전문가: 모든 것이 모자란 섬. 처음부터 다치면 더 아프고, 고비가 일찍 자주 오며, 배는 거의 지나가지 않는다.
  // 잘 고르고 잘 버텨도 운이 따라야 돌아온다
  survivalist: {
    thirstDrain: 22,
    hungerDrain: 20,
    thirstPerHour: [1.4, 2.0, 2.9],
    hungerPerHour: [0.9, 1.4, 2.1],
    waterRestore: 35,
    foodRestore: 27,
    nightCold: 4,
    chillHarm: 0.95,
    coldChance: [0.22, 0.42],
    rawRisk: 0.08,
    wearHome: 1.6,
    distillWater: 1,
    harvestRegrow: 0.52,
    harvestLate: [
      [6, 0.7],
      [11, 0.42],
      [16, 0.24],
      [22, 0.12],
    ],
    eventHarm: [
      [1, 1.2],
      [5, 1.8],
      [10, 2.8],
      [15, 3.9],
      [21, 5.2],
    ],
    crisisChance: [
      [1, 0],
      [4, 0.3],
      [9, 0.38],
      [14, 0.45],
    ],
    crisisGap: 2,
    crisisHarm: 0.4,
    wearyCheck: [
      [6, 7],
      [12, 14],
      [18, 22],
    ],
    naturalHeal: 1,
    shelterHeal: 2,
    hutHeal: 4,
    rescueWeight: 0.45,
    graceDays: 3,
  },
};

export const RULES: Record<Difficulty, Balance> = {
  easy: { ...BALANCE, ...DIFFICULTY.easy },
  normal: { ...BALANCE, ...DIFFICULTY.normal },
  hard: { ...BALANCE, ...DIFFICULTY.hard },
  survivalist: { ...BALANCE, ...DIFFICULTY.survivalist },
};

/** 이 판의 난이도에 맞는 수치 */
export function bal(s: { difficulty: Difficulty }): Balance {
  return RULES[s.difficulty] ?? RULES.normal;
}

export const DIFFICULTY_NAME: Record<Difficulty, string> = { easy: '쉬움', normal: '보통', hard: '어려움', survivalist: '생존 전문가' };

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
  /** 체온 0~100. 옛 저장에는 없다 (WARM_START 로 본다) */
  warmth?: number;
  statuses: StatusEntry[];
  trait?: Trait;
  traitRevealed?: boolean;
  trust: number;
  template?: CompanionTemplate;
  joinedDay?: number;
  memory?: { day: number; title: string; text: string };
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
  /** 만들려던 레시피 id (골랐을 때만) */
  goal?: string;
  /** 이 시도에서 새로 밝혀진 재료 (레시피 id → 재료) */
  found?: Record<string, IngredientId[]>;
}

export interface ZoneState {
  found: boolean;
  /** 자원량 배율 (섬 생성 때 무작위) */
  rich: number;
  visits: number;
}

/** 사건이 들고 있는 대상 (원숭이가 낚아챈 물건 등) */
export type Held = { kind: 'item'; id: string } | { kind: 'res'; res: ResId; n: number };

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
  /** person id 또는 'pet' → 오늘 먹고 마실 몫 (0~3). 옛 세이브는 true/false */
  food: Record<string, number>;
  water: Record<string, number>;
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
  /** 물건별로 도움이 된 횟수 (엔딩의 '가방 속 물건 활약') */
  itemHelps?: Record<string, number>;
}

export interface RunState {
  v: 1;
  seed: string;
  rng: number;
  job: JobId;
  difficulty: Difficulty;
  day: number;
  phase: Phase;
  /** 준비 단계에서 챙긴 것 (결과 카드용) */
  bagItems: string[];
  /** 섬 도착 때 들고 온 것을 펼쳐 보았는가 (화면용) */
  arrivalSeen?: boolean;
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
  /** 오늘 밤 잠자리. 없으면 캠프. 다음 날은 여기서 시작한다 */
  bed?: PlaceId;
  /** 이번 판에 해 본 요리 id */
  dishes?: string[];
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
  /** 낮의 현장 사건이 곧바로 이어 부른 사건: 저녁까지 미루지 않고 그 자리에서 겪는다 */
  fieldQueue?: string[];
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
  /** 레시피마다 알아낸 재료: 틀렸지만 맞게 넣은 것. 지난 판의 지식을 들고 시작한다 */
  recentEndings?: string[];
  recipeParts?: Record<string, IngredientId[]>;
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
  /** 사건별로 본 횟수 (문장 변주용) */
  seenCount?: Record<string, number>;
  /** 지금 사건이 들고 있는 대상 (원숭이가 낚아챈 물건 등) */
  held?: Held;
  /** 오늘 발동한 특성·조언 (행동 화면 위에 보인다) */
  alerts?: string[];
  /** 오늘 이미 쓴 물건 (하루 한 번 쓰는 물건) */
  usedToday?: string[];
  /** 오늘 저녁 예정된 위기 사건 (아침에 조짐을 알렸다) */
  crisis?: string;
  /** 요즘 무엇에 얼마나 다쳤나 (날마다 옅어진다). 죽으면 가장 큰 것이 사인이 된다 */
  hurt?: Partial<Record<HurtKind, number>>;
}

export const ZONE_NAMES: Record<ZoneId, string> = {
  beach: '해변',
  palm: '야자숲',
  jungle: '정글',
  cave: '동굴',
  peak: '산 정상',
  wreck: '난파선',
  mangrove: '맹그로브',
  falls: '폭포',
  bamboo: '대나무숲',
  lighthouse: '등대 곶',
};

export const ZONE_EMOJI: Record<ZoneId, string> = {
  beach: '🏖️',
  palm: '🌴',
  jungle: '🌿',
  cave: '🕳️',
  peak: '⛰️',
  wreck: '🚢',
  mangrove: '🦐',
  falls: '💦',
  bamboo: '🎋',
  lighthouse: '🏮',
};

export const ZONE_LINKS: [ZoneId, ZoneId][] = [
  ['beach', 'palm'],
  ['beach', 'wreck'],
  ['palm', 'jungle'],
  ['jungle', 'cave'],
  ['jungle', 'peak'],
  ['cave', 'peak'],
  ['palm', 'mangrove'],
  ['mangrove', 'jungle'],
  ['jungle', 'falls'],
  ['falls', 'peak'],
  ['cave', 'bamboo'],
  ['bamboo', 'peak'],
  ['palm', 'lighthouse'],
];

export const WEATHER_INFO: Record<Weather, { name: string; emoji: string }> = {
  sunny: { name: '맑음', emoji: '☀️' },
  cloudy: { name: '흐림', emoji: '☁️' },
  rain: { name: '비', emoji: '🌧️' },
  storm: { name: '폭풍', emoji: '⛈️' },
  hot: { name: '무더위', emoji: '🥵' },
  fog: { name: '안개', emoji: '🌫️' },
};

export const STATUS_INFO: Record<StatusId, { name: string; emoji: string; desc: string; cure: string }> = {
  injury: {
    name: '부상',
    emoji: '🩹',
    desc: '매일 체력 -3, 몸 쓰는 판정 -10%, 걷기가 느려진다. 이틀 방치하면 감염 위험',
    cure: '캠프에서 씻고 동여매기(30%, 덧나지 않는다) · 구급상자·소금·청테이프(가방에서 사용) · 약초와 섬유로 구급상자 만들기 · 나흘 지나면 저절로 낫기도',
  },
  heatstroke: {
    name: '일사병',
    emoji: '🥵',
    desc: '그날은 힘든 일을 못 하고, 다음 날 낮 12시 반까지 누워 있어야 한다',
    cure: '그날 캠프에서 푹 쉬면 낫고 다음 날 늦잠도 없다 · 그냥 자면 하루 지나 낫는다',
  },
  poisoning: { name: '식중독', emoji: '🤢', desc: '이틀간 체력 감소, 아침마다 두 시간 늦게 일어난다', cure: '이틀이면 낫는다 · 푹 쉬면 하루 빨라진다' },
  infection: {
    name: '감염',
    emoji: '🦠',
    desc: '매일 체력 -8',
    cure: '항생제(가방에서 사용) · 캠프에서 푹 쉬기(30%) · 사흘 지나면 밤마다 15% 저절로 (쉼터 +5%)',
  },
  cold: {
    name: '감기',
    emoji: '🤧',
    desc: '매일 체력 -2, 판정 -6%. 앓는 채 또 춥게 자면 폐렴(감염)이 될 수 있다',
    cure: '따뜻하게 자기 · 약초차나 뜨거운 국물 · 푹 쉬기 · 종합감기약(가방에서 사용)',
  },
  hypothermia: {
    name: '저체온',
    emoji: '🥶',
    desc: '매일 체력 -4, 몸 쓰는 판정 -10%, 걷기가 느려진다',
    cure: '체온을 45 위로 올리면 낫는다: 젖은 옷 말리기 · 불 쬐기 · 뜨거운 음식 · 핫팩',
  },
  depression: { name: '우울', emoji: '🌧️', desc: '매일 멘탈 -4', cure: '멘탈이 50을 넘으면 낫는다 (휴식·별 보기·동료·반려동물)' },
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

/** 게이지는 모두 '높을수록 좋다'. 이름도 그 방향으로 (배부름 100 = 배부르다) */
export const GAUGE_INFO = {
  hunger: { name: '배부름', emoji: '🍖' },
  thirst: { name: '수분', emoji: '💧' },
  health: { name: '체력', emoji: '❤️' },
  mental: { name: '멘탈', emoji: '🧠' },
  warmth: { name: '체온', emoji: '🌡️' },
} as const;

/** 섬에 닿았을 때의 체온 */
export const WARM_START = 70;
export function warmthOf(p: Person): number {
  return p.warmth ?? WARM_START;
}
/** 옷이 젖은 정도 0~100 */
export function wetOf(s: RunState): number {
  return s.flags.wet ?? 0;
}

export const SEASON_INFO: Record<Season, { name: string; emoji: string; desc: string }> = {
  mild: { name: '맑은 철', emoji: '🌤️', desc: '아직은 날씨가 봐주고 있다. 집과 불을 마련해 둘 때다.' },
  rainy: { name: '장마', emoji: '🌧️', desc: '비가 잦고 밤이 춥다. 젖은 옷과 감기를 조심해야 한다.' },
  dry: { name: '무더위', emoji: '🥵', desc: '비가 뜸하고 볕이 독하다. 물이 귀해진다.' },
  storm: { name: '태풍철', emoji: '🌪️', desc: '바람이 사나워지고 파도가 높다. 튼튼한 지붕이 필요하다.' },
};

/** 오늘의 계절. 장마와 무더위의 순서는 섬마다 다르다 */
export function seasonOf(s: { day: number; flags: Record<string, number> }, day = s.day): Season {
  if (day < 9) return 'mild';
  if (day < 16) return s.flags.dryFirst ? 'dry' : 'rainy';
  if (day < 23) return s.flags.dryFirst ? 'rainy' : 'dry';
  return 'storm';
}

/** 준비 단계: 남은 이 초마다 구명보트 비상 보관함에서 하나씩 더 챙긴다 */
export const BOARD_BONUS_STEP = 6;
export const BOARD_BONUS_MAX = 6;

/** 일찍 탈수록 비상 보관함을 더 챙긴다 (물 → 식량 → 물 … 순서) */
export function boardingBonus(timeLeft: number): { water: number; food: number } {
  const n = Math.max(0, Math.min(BOARD_BONUS_MAX, Math.floor(timeLeft / BOARD_BONUS_STEP)));
  return { water: Math.ceil(n / 2), food: Math.floor(n / 2) };
}

/** [이 날부터, 값] 표에서 오늘 값 */
export function byDay(table: readonly (readonly number[])[], day: number, base: number): number {
  let v = base;
  for (const [from, x] of table) if (day >= from) v = x;
  return v;
}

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
