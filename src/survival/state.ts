import type {
  CompanionTemplate,
  Difficulty,
  FacilityId,
  JobId,
  ResId,
  RuleId,
  StatusId,
  Trait,
  Weather,
  ZoneId,
} from '../content/types';

/** 밸런싱 전 초안 수치. 한곳에 모아 두고 조정한다. */
export const BALANCE = {
  maxDays: 40,
  baseActions: 2,
  /** 하루 감소량 */
  hungerDrain: 18,
  hungerDrainLabor: 6, // 몸 쓰는 행동 2회 이상이면 추가
  thirstDrain: 22,
  thirstDrainHot: 12,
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
  /** 정착 엔딩 */
  villagePeople: 3,
  villageRules: 5,
  paradiseDays: 30,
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
}

export type Resources = Record<ResId, number>;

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
}

export interface JournalPage {
  day: number;
  weather: Weather;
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
  /** 고른 뒤 결과 */
  resolved?: {
    choiceIndex: number;
    text: string;
    check?: CheckResult;
    deltas: Record<string, number>;
  };
}

export type Phase = 'allocate' | 'morning' | 'actions' | 'evening' | 'journal' | 'ended';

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
  actionsLeft: number;
  actionsUsed: number;
  skipNext: number;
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
  injury: { name: '부상', emoji: '🩹', desc: '매일 체력 -3, 몸 쓰는 판정 -10%. 이틀 방치하면 감염 위험' },
  heatstroke: { name: '일사병', emoji: '🥵', desc: '하루 행동 불가. 쉼터와 물이 있으면 빨리 회복' },
  poisoning: { name: '식중독', emoji: '🤢', desc: '이틀간 체력 감소, 행동 -1' },
  infection: { name: '감염', emoji: '🦠', desc: '매일 체력 -8. 항생제로 치료' },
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
