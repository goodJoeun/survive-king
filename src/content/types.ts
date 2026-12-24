/**
 * 콘텐츠(물건·사건·엔딩·시설·직업) 스키마.
 * 데이터 자체는 src/content/*.yaml 에 있고, 기획자는 코드를 건드리지 않고 YAML만 고쳐 사건을 추가한다.
 */

export type ResId = 'water' | 'food' | 'ramen' | 'rice' | 'wood' | 'materials' | 'gold';
export const RES_IDS: ResId[] = ['water', 'food', 'ramen', 'rice', 'wood', 'materials', 'gold'];

export type Weather = 'sunny' | 'cloudy' | 'rain' | 'storm' | 'hot' | 'fog';
export const WEATHERS: Weather[] = ['sunny', 'cloudy', 'rain', 'storm', 'hot', 'fog'];

export type ZoneId = 'beach' | 'palm' | 'jungle' | 'cave' | 'peak' | 'wreck' | 'mangrove' | 'falls' | 'bamboo' | 'lighthouse';
export const ZONE_IDS: ZoneId[] = ['beach', 'palm', 'jungle', 'cave', 'peak', 'wreck', 'mangrove', 'falls', 'bamboo', 'lighthouse'];

/** 계절: 맑은 철 → 장마·무더위(섬마다 순서가 다르다) → 태풍철 */
export type Season = 'mild' | 'rainy' | 'dry' | 'storm';
export const SEASONS: Season[] = ['mild', 'rainy', 'dry', 'storm'];

/** 사건 무대 배경: 캠프(해변 거점), 구역 하나, 또는 항해 중인 바다 */
export type SceneId = 'camp' | ZoneId | 'sea';
export const SCENE_IDS: SceneId[] = ['camp', ...ZONE_IDS, 'sea'];

/** 사건 무대에 세우는 소품 (src/island/islandArt.ts 의 PROPS) */
export const PROP_IDS = [
  'castaway', 'crewman', 'hermit', 'boar', 'monkey', 'snake', 'bats', 'turtle', 'crabs', 'shark', 'whale',
  'ship', 'pirate', 'plane', 'meteor', 'bottle', 'crate', 'chest', 'mushroom', 'statue', 'footprints', 'sos',
  'volleyball', 'helicopter', 'lantern', 'lights', 'volcano', 'pot', 'lamp',
] as const;
export type PropId = (typeof PROP_IDS)[number];

export type StatusId = 'injury' | 'heatstroke' | 'poisoning' | 'infection' | 'depression' | 'cold' | 'hypothermia';
export const STATUS_IDS: StatusId[] = ['injury', 'heatstroke', 'poisoning', 'infection', 'depression', 'cold', 'hypothermia'];

/** 해적의 끄나풀: 숨어 있다 / 나만 안다 / 모두 안다 / 이쪽으로 돌아섰다 */
export type SpyState = 'hidden' | 'known' | 'exposed' | 'turned';
export const SPY_STATES: SpyState[] = ['hidden', 'known', 'exposed', 'turned'];

export type Trait = 'diligent' | 'lazy' | 'thief' | 'liar';
export const TRAITS: Trait[] = ['diligent', 'lazy', 'thief', 'liar'];

export type RoomId =
  | 'my_cabin'
  | 'next_cabin'
  | 'corridor'
  | 'dining'
  | 'kitchen'
  | 'infirmary'
  | 'storage'
  | 'lifeboat'
  | 'lounge'
  | 'engine'
  | 'bridge';
export const ROOM_IDS: RoomId[] = [
  'my_cabin',
  'next_cabin',
  'corridor',
  'dining',
  'kitchen',
  'infirmary',
  'storage',
  'lifeboat',
  'lounge',
  'engine',
  'bridge',
];

export type ItemTag =
  | 'food'
  | 'water'
  | 'fire'
  | 'tool'
  | 'shelter'
  | 'signal'
  | 'medical'
  | 'mental'
  | 'knowledge'
  | 'misc'
  | 'pet';

export type FacilityId =
  | 'campfire'
  | 'lean_to'
  | 'shelter'
  | 'rain_catcher'
  | 'hut'
  | 'smoker'
  | 'garden'
  | 'well'
  | 'stove'
  | 'bed'
  | 'fish_weir'
  | 'fence'
  | 'signal_tower'
  | 'raft'
  | 'storehouse'
  | 'town_hall';

export type RuleId =
  | 'ration'
  | 'work'
  | 'exile'
  | 'vote'
  | 'leader'
  | 'lottery'
  | 'hygiene'
  | 'festival'
  | 'watch';

export type JobId = 'office' | 'chef' | 'reservist';
export type Difficulty = 'easy' | 'normal' | 'hard' | 'survivalist';
export type CompanionTemplate = 'generic' | 'crew' | 'cook' | 'expert' | 'hermit';

export interface ItemDef {
  id: string;
  name: string;
  emoji: string;
  tag: ItemTag;
  heavy?: boolean;
  /** 주로 나오는 곳 (확률이 높은 방) */
  rooms: RoomId[];
  /** 주 용도 */
  use: string;
  /** 숨은 용도·조합 — 처음 발견하면 도감에 기록되고 다음 판 준비 단계에서 힌트로 보인다 */
  hidden: string;
  /** 운 요소 */
  luck: string;
  /** 사용 횟수 범위 [min, max] (판마다 무작위) */
  charges?: [number, number];
  /** 섬에서 손으로만 만들 수 있다 (배와 무작위 발견에는 나오지 않는다) */
  craftOnly?: boolean;
  /** 밤에 덮거나 입어 따뜻해지는 정도 */
  warm?: number;
}

/** 섬 재료 (src/content/crafting.yaml) */
export type MatId = 'fiber' | 'vine' | 'stone' | 'shell' | 'scrap' | 'herb' | 'bamboo' | 'clay' | 'resin' | 'hide';
export const MAT_IDS: MatId[] = ['fiber', 'vine', 'stone', 'shell', 'scrap', 'herb', 'bamboo', 'clay', 'resin', 'hide'];
/** 레시피 재료: 섬 재료 또는 땔감 */
export type IngredientId = MatId | 'wood';

export interface MatDef {
  id: MatId;
  name: string;
  emoji: string;
  desc: string;
}

export interface RecipeDef {
  id: string;
  /** 만들어지는 물건 id */
  item: string;
  /** 재료 묶음 (순서 없음, 같은 재료를 여러 번 적으면 그만큼 필요) */
  mix: IngredientId[];
  /** 플레이어에게 보이는 실마리 */
  hint: string;
  /** 사용 횟수가 있는 물건이면 손수 만든 것의 횟수 */
  charges?: number;
  /** 손수 만든 물건의 한계 */
  quality?: string;
  /** 손수 만든 도구가 밤사이 망가질 확률 */
  wear?: number;
}

/** 국면(대단원): 결말로 가는 준비 기간 (src/content/arcs.yaml) */
export type ArcId = 'heli' | 'ship' | 'raid' | 'beacon' | 'light' | 'voyage' | 'village' | 'diner' | 'home' | 'star' | 'storm' | 'volcano';
export const ARC_IDS: ArcId[] = ['heli', 'ship', 'raid', 'beacon', 'light', 'voyage', 'village', 'diner', 'home', 'star', 'storm', 'volcano'];

/** 국면 동안 할 수 있는 준비 하나 */
export interface ArcPrep {
  id: string;
  label: string;
  emoji: string;
  place: 'camp' | ZoneId;
  minutes: number;
  effort: 0 | 1 | 2;
  cost?: Partial<Record<ResId, number>>;
  /** 드는 섬 재료 */
  mats?: Partial<Record<MatId, number>>;
  /** 만족하지 않으면 목록에 나오지 않는다 */
  need?: Cond;
  desc: string;
  /** 마쳤을 때의 문장 */
  text: string;
  fx?: Effect[];
}

export interface ArcDef {
  id: ArcId;
  name: string;
  emoji: string;
  /** 띠에 보이는 한 줄: 지금 무엇을 앞두고 있는가 */
  desc: string;
  /** 정해진 날에 나오는 사건. 없으면 기한 없는 국면(출항 준비) */
  final?: string;
  /** good 기다리는 일 / bad 닥쳐오는 일 */
  tone: 'good' | 'bad';
  /** 에필로그에 남는 한 줄 */
  epilogue: string;
  /** 손수 하는 국면인데 준비를 하나도 못 했을 때 쓰는 한 줄 */
  epilogueIdle?: string;
  /** 날짜 대신 쌓이는 것으로 나아가는 국면 (봉화 당번의 '발견') */
  meter?: { flag: string; label: string };
  prep: ArcPrep[];
}

/** 요리 (src/content/cooking.yaml). 값은 한 사람 몫 */
export interface DishDef {
  id: string;
  name: string;
  emoji: string;
  desc: string;
  /** 냄비가 있어야 한다 */
  pot?: boolean;
  minutes: number;
  /** 한 사람에 드는 것 */
  cost: Partial<Record<ResId, number>>;
  /** 한 번 만들 때 드는 섬 재료 */
  mats?: Partial<Record<MatId, number>>;
  /** 한 번 만들 때 사용 횟수를 1 쓰는 물건 */
  use?: string;
  /** 만족하지 않으면 메뉴에 나오지 않는다 */
  need?: Cond;
  hunger?: number;
  thirst?: number;
  mental?: number;
  warmth?: number;
  hp?: number;
  /** 이 확률로 감기가 떨어진다 */
  cureCold?: number;
  /** 식중독이 하루 빨리 낫는다 */
  soothe?: boolean;
  /** 푸는 피로(분) */
  ease?: number;
  /** 동료와 나눠 먹으면 오르는 신뢰 */
  trust?: number;
  /** 혼자 몰래 먹을 수 있다 */
  solo?: boolean;
  text: string[];
}

export interface FacilityDef {
  id: FacilityId;
  name: string;
  emoji: string;
  stage: 1 | 2 | 3;
  cost: Partial<Record<ResId, number>>;
  /** 드는 섬 재료 */
  mats?: Partial<Record<MatId, number>>;
  /** 작업 한 번에 드는 시간(분). 없으면 세 시간 */
  minutes?: number;
  /** 완성까지 필요한 행동 횟수 */
  work: number;
  desc: string;
  /** 건설 조건 (만족하지 않으면 잠김) */
  requires?: Cond;
  reqText?: string;
  /** 3단계의 결: escape(구조·탈출) / settle(정착·사회). 둘 다 지을 수 있다 */
  path?: 'escape' | 'settle';
}

export type EndingBranch = 'rescue' | 'escape' | 'settle' | 'special' | 'fail';
export type EndingGrade = 'survived' | 'maybe' | 'dead';

export interface EndingDef {
  id: string;
  name: string;
  branch: EndingBranch;
  grade: EndingGrade;
  text: string;
  hint: string;
  clue: string;
}

export interface JobDef {
  id: JobId;
  name: string;
  emoji: string;
  trait: string;
  traitDesc: string;
  goal: string;
  goalTitle: string;
}

export interface RuleDef {
  id: RuleId;
  name: string;
  desc: string;
}

/** 조건. 적힌 키는 전부 AND. */
export interface Cond {
  dayMin?: number;
  dayMax?: number;
  weather?: Weather[];
  /** 가진 물건 (배열이면 전부) */
  has?: string | string[];
  /** 이 중 하나라도 */
  hasAny?: string[];
  lacks?: string | string[];
  facility?: FacilityId | FacilityId[];
  facilityAny?: FacilityId[];
  noFacility?: FacilityId | FacilityId[];
  /** 발견한 구역 (배열이면 전부) */
  zone?: ZoneId | ZoneId[];
  noZone?: ZoneId;
  /** 오늘 한 행동 태그 중 하나라도 (예: explore:cave, gather:palm, at:beach, signal, fish) */
  today?: string | string[];
  /** 전체 인원(주인공 포함) 최소/최대 */
  people?: number;
  peopleMax?: number;
  pet?: 'dog' | 'cat' | 'any';
  noPet?: boolean;
  status?: StatusId;
  noStatus?: StatusId;
  mentalMax?: number;
  mentalMin?: number;
  hpMax?: number;
  hpMin?: number;
  /** 자원 최소량 */
  res?: Partial<Record<ResId, number>>;
  /** 자원 최대량 */
  resMax?: Partial<Record<ResId, number>>;
  flag?: string | string[];
  noFlag?: string | string[];
  flagMin?: Record<string, number>;
  /** 기한이 있는 상태(예: 상어 출몰)가 오늘 유효한가 */
  timer?: string;
  noTimer?: string;
  rule?: RuleId;
  noRule?: RuleId;
  rulesMin?: number;
  rulesMax?: number;
  /** 동료 중 이 성향이 있는가 (숨겨진 성향 포함) */
  trait?: Trait;
  /** 사건 주인공(actor)의 성향 */
  actorTrait?: Trait;
  drifted?: boolean;
  /** 거점 단계 최소 */
  stage?: number;
  path?: 'escape' | 'settle' | 'none';
  job?: JobId;
  /** 진행 중인 국면 (배열이면 하나라도) */
  arc?: ArcId | ArcId[];
  noArc?: ArcId | ArcId[];
  /** 국면의 남은 날이 이 값 이하 */
  arcLeft?: Partial<Record<ArcId, number>>;
  /** 마친 준비 '국면.준비' (배열이면 전부) */
  prep?: string | string[];
  /** 국면마다 마친 준비 개수 최소 */
  prepMin?: Partial<Record<ArcId, number>>;
  leadershipMin?: number;
  leadershipMax?: number;
  /** 동료들의 평균 신뢰 최소 (동료가 없으면 거짓) */
  trustMin?: number;
  /** 사건 주인공의 신뢰 최소 */
  actorTrustMin?: number;
  /** 지금 무리의 리더가 나인가 */
  leader?: 'me' | 'other';
  /** 일행 속 해적의 끄나풀이 이 상태인가. none 이면 끄나풀이 없다 */
  spy?: SpyState | SpyState[] | 'none';
  actorSpy?: boolean;
  /** 주인공의 체온 */
  warmMax?: number;
  warmMin?: number;
  /** 옷이 젖은 정도 (0~100) 최소 */
  wetMin?: number;
  /** 오늘 밤 잠자리 */
  bed?: 'camp' | ZoneId | ('camp' | ZoneId)[];
  /** 오늘 밤 잠자리의 예상 온기가 이 값 이하 */
  nightMax?: number;
  /** 지금 불을 피울 수 있는가 */
  fire?: boolean;
  /** 해 진 뒤의 장면인가: true 면 저녁·밤에만 (낮의 현장 사건으로는 오지 않는다) */
  night?: boolean;
  /** 오늘 낮(07:00~16:30)에 썰물이 드는가. 사건 글의 {lowtide} 가 그 시각이 된다 */
  lowTide?: boolean;
  season?: Season | Season[];
  /** 해 본 요리 (배열이면 하나라도) / 해 본 가짓수 최소 */
  dish?: string | string[];
  dishesMin?: number;
  /** 섬 재료 최소량 */
  mat?: Partial<Record<MatId, number>>;
  /** 항해 중인가 */
  voyage?: boolean;
  /** 뗏목의 남은 선체 최대 */
  hullMax?: number;
  /** 무작위 관문 0~1 */
  chance?: number;
  /** 하위 조건 중 하나라도 */
  any?: Cond[];
  not?: Cond;
}

/** vote: 리더십과 신뢰로 갈리는 투표 / voyage: 남은 거리와 선체로 갈리는 항해의 끝 */
export type CheckKind = 'physical' | 'social' | 'luck' | 'normal' | 'vote' | 'voyage';

export interface Mod extends Cond {
  add: number;
}

export interface CheckDef {
  base: number;
  mods?: Mod[];
  kind?: CheckKind;
}

/** 효과 하나는 키 하나짜리 객체. 예: { res: { food: 2 } }, { hp: -5 }, { chain: D2, delay: 1 } */
export type Effect = Record<string, unknown>;

export interface Outcome {
  text?: string;
  fx?: Effect[];
  /** 가중치 무작위 결과 */
  pick?: (Outcome & { w?: number })[];
  /** 조건 분기 (첫 번째로 맞는 것) */
  cases?: (Outcome & { when?: Cond })[];
}

export interface ChoiceDef {
  label: string;
  /** 만족하지 않으면 선택지가 아예 보이지 않는다 (숨은 선택지) */
  need?: Cond;
  cost?: Partial<Record<ResId, number>>;
  /** 고르는 순간 물건 사용 횟수 1 소모 */
  use?: string;
  check?: CheckDef;
  ok?: Outcome;
  fail?: Outcome;
  crit?: Outcome;
  fumble?: Outcome;
  /** 판정 없는 결과 */
  out?: Outcome;
  /** 생존 백과사전이 있으면 보이는 힌트 */
  hint?: string;
}

/** N 밤과 추위, M 먹고 사는 일, Z 새로운 장소, W 봉화와 등대, K 화산, U 위기 (아침에 조짐이 보이고 그날 저녁 벌어진다) */
export type EventCat = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H' | 'I' | 'L' | 'X' | 'R' | 'S' | 'V' | 'N' | 'M' | 'Z' | 'W' | 'K' | 'U';

/** 무엇 때문에 다쳤나 (죽었을 때의 엔딩을 가른다) */
export const HURT_KINDS = ['thirst', 'hunger', 'cold', 'illness', 'beast', 'accident', 'overwork', 'wild', 'water', 'violence'] as const;
export type HurtKind = (typeof HURT_KINDS)[number];

export interface EventDef {
  id: string;
  cat: EventCat;
  title: string;
  text: string;
  /** 반복형 사건의 다른 문장들. 두 번째로 볼 때부터 차례로 쓴다 */
  textAlt?: string[];
  /** 위기(U) 사건: 그날 아침에 보이는 조짐 */
  omen?: string;
  /** 이 사건에서 깎인 체력의 원인. 없으면 분류에 따라 (E 짐승, H·M 병, N 추위, B·Z 험한 곳, C·V 물, S 사람, 나머지 사고) */
  harm?: HurtKind;
  tone?: 'good' | 'bad' | 'neutral';
  when?: Cond;
  weight?: number;
  /** 반복형: 다시 나올 수 있기까지의 날 수. 없으면 한 판에 한 번 */
  repeat?: number;
  /** 연쇄로만 등장 */
  trigger?: boolean;
  /** 조건이 맞으면 그날 반드시 등장 */
  priority?: boolean;
  /** morning: 행동 전에 등장 / evening(기본): 행동 뒤 */
  time?: 'morning' | 'evening';
  /** 사건 주인공 동료: any | prefer:<trait> | <trait> | spy(끄나풀) | innocent(끄나풀이 아닌 동료) */
  actor?: string;
  /** 카드가 나타나는 순간 적용 */
  fx?: Effect[];
  /** 사건 무대 배경. 없으면 오늘 간 구역·분류로 자동 선택 (src/island/scene.ts) */
  scene?: SceneId;
  /** 사건 무대에 함께 그릴 소품 (멧돼지, 떠밀려 온 병, 수평선의 배 …) */
  prop?: PropId;
  choices: ChoiceDef[];
}

/** 섬에 오게 된 사연 */
export interface StoryDef {
  name: string;
  emoji: string;
  desc: string;
}
