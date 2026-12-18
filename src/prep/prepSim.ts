/**
 * 준비 단계 시뮬레이션: 60초, 가방 5칸. 옆에서 본 배 단면을 좌우로 걷고 사다리로 오르내린다.
 * 배는 아래층부터 물에 잠긴다 — C데크, 그다음 B데크. 물이 차오르는 층은 걷기가 느려지고,
 * 완전히 잠기면 그 층의 물건은 꺼낼 수 없다. 제한 시간 안에 맨 위 갑판의 구명보트에 타면 되고,
 * 일찍 탈수록 구명보트 비상 보관함을 더 챙긴다.
 * 렌더러(Phaser)와 HUD(React)는 이 객체를 읽기만 하고, 입력은 메서드로 넘긴다.
 */
import { content } from '../content';
import type { Difficulty } from '../content/types';
import { Rng } from '../core/rng';
import { boardingBonus } from '../survival/state';
import {
  CONTAINERS,
  DECK_NAMES,
  EMPTY_SEARCH,
  type Furniture,
  H,
  type Room,
  type ShipLayout,
  T,
  W,
  WALK_ROWS,
  bfsAll,
  findPath,
  generateShip,
  idx,
  ladderEnds,
} from './shipGen';

export const PREP_SECONDS = 60;
export const BAG_SIZE = 5;
/** 한 칸 걷는 초 */
export const BASE_STEP = 0.16;
/** 사다리 한 칸은 걷기의 두 배 (+100%) */
export const CLIMB_SLOW = 1.0;
const HEAVY_SLOW = 0.3; // 무거운 물건 하나당 +30%
/** 물이 무릎까지 차면 걷기가 이만큼 더 느려진다 (완전히 잠기면 최대) */
const WADE_SLOW = 1.5;
/** 남은 시간이 이만큼일 때 경보 */
const ALARMS = [10, 5];

/** 층별 침수 일정 (경과 초): start에 물이 차오르기 시작해 full에 완전히 잠긴다 */
export interface FloodStage {
  deck: number;
  start: number;
  full: number;
}
export const FLOODS: Record<Difficulty, FloodStage[]> = {
  easy: [
    { deck: 3, start: 25, full: 35 },
    { deck: 2, start: 42, full: 52 },
  ],
  normal: [
    { deck: 3, start: 20, full: 30 },
    { deck: 2, start: 37, full: 47 },
  ],
  hard: [
    { deck: 3, start: 15, full: 25 },
    { deck: 2, start: 32, full: 42 },
  ],
  survivalist: [
    { deck: 3, start: 12, full: 21 },
    { deck: 2, start: 27, full: 36 },
  ],
};

/** 칸의 y로 층 번호 (사다리 칸은 아래층에 속한다) */
/** 구명보트 쪽으로 이끄는 표시: 다음에 탈 사다리 또는 구명보트 */
export interface GuideTarget {
  kind: 'ladder' | 'boat';
  /** 사다리를 오르는가 내려가는가 (구명보트는 'up') */
  dir: 'up' | 'down';
  /** 칸 좌표 (사다리는 발 딛는 칸, 구명보트는 가운데) */
  x: number;
  y: number;
}

export function deckOfY(y: number): number {
  for (let d = 0; d < WALK_ROWS.length; d++) if (y <= WALK_ROWS[d]) return d;
  return WALK_ROWS.length - 1;
}

export type Dir = 'up' | 'down' | 'left' | 'right';
const DIRS: Record<Dir, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

export interface PrepResult {
  seed: string;
  boarded: boolean;
  bag: string[];
  lost: string[];
  timeLeft: number;
  pet: 'dog' | 'cat';
  searchedCount: number;
  roomsVisited: number;
  roomsTotal: number;
}

export interface ContextAction {
  kind: 'pickup' | 'search' | 'open' | 'board' | 'empty' | 'climb' | 'none';
  label: string;
}

type Target = { type: 'furniture'; fid: number } | { type: 'item'; uid: number } | null;

/**
 * 3D 입체 화면(자유 이동)에서 지금 손이 닿는 것. 앞뒤(z)로도 걷는 화면은 칸 좌표만으로는 무엇 앞에 섰는지 알 수 없어
 * 렌더러가 매 프레임 정해 준다. 줍기·뒤지기·사다리·구명보트 규칙은 2D와 같은 메서드를 그대로 탄다.
 */
export type Focus = { type: 'item'; uid: number } | { type: 'furniture'; fid: number } | { type: 'ladder'; x: number } | null;

const BASE_ANNOUNCE: { at: number; text: string }[] = [
  { at: 0, text: '“승객 여러분, 침착하게… 아니, 그냥 뛰세요.”' },
  { at: 8, text: '“구명보트는 맨 위 갑판에 있습니다. 일찍 오시는 분께 비상 보관함을 드립니다.”' },
  { at: 28, text: '“귀중품은 포기… 하실 분은 포기하세요.”' },
  { at: 50, text: '“10초! 선장은 이미 탔습니다.”' },
  { at: 55, text: '“5초! 4! 3!…”' },
];

function buildAnnounce(floods: FloodStage[]): { at: number; text: string }[] {
  const out = [...BASE_ANNOUNCE];
  for (const f of floods) {
    out.push({ at: f.start, text: `“${DECK_NAMES[f.deck]}에 물이 들어옵니다! ${f.full - f.start}초 안에 위층으로!”` });
    out.push({ at: f.full, text: `“${DECK_NAMES[f.deck]} 폐쇄. 아래층은 포기하세요.”` });
  }
  return out.sort((a, b) => a.at - b.at);
}

export class PrepSim {
  readonly layout: ShipLayout;
  readonly difficulty: Difficulty;
  readonly knownHidden: Set<string>;
  readonly floods: FloodStage[];
  private readonly announces: { at: number; text: string }[];
  /** 완전히 잠긴 층 (알림을 한 번만 띄우려고) */
  private sunk = new Set<number>();
  private rng: Rng;
  /** 사다리 머리·발 칸 (물건을 내려놓지 않는다) */
  private ladderEnds = new Set<number>();

  phase: 'peek' | 'run' | 'done' = 'peek';
  private guideKey = '';
  private guideCache: GuideTarget | null = null;
  paused = false;
  peekLeft: number;
  elapsed = 0;

  // 플레이어
  px: number;
  py: number;
  fromX: number;
  fromY: number;
  stepT = 1;
  stepDur = BASE_STEP;
  facing: Dir = 'right';
  /** 마지막으로 바라본 좌우 (그림 뒤집기용) */
  side: 'left' | 'right' = 'right';
  heldDir: Dir | null = null;
  heldAlt: Dir | null = null;
  path: { x: number; y: number }[] = [];
  pendingTarget: Target = null;
  /**
   * 3D 입체(자유 이동) 화면: 좌우·앞뒤 걷기는 렌더러가 하고 발밑 칸만 freeStep으로 알려 준다.
   * 이 칸 좌표로 방·침수·길잡이·사다리를 2D와 똑같이 따지므로 판의 규칙은 같다. 사다리는 여기서 탄다.
   */
  free = false;
  /** 자유 이동에서 손 닿는 것 (렌더러가 정한다) */
  focus: Focus = null;

  bag: string[] = [];
  searching: { fid: number; t: number; dur: number } | null = null;
  openFid: number | null = null;
  pendingSwap: { id: string; from: { type: 'floor'; uid: number } | { type: 'furniture'; fid: number } } | null = null;
  confirmBoard = false;
  /** 들어가 본 방 (방 키) */
  visited = new Set<string>();
  /** 사다리 위처럼 방 밖에 있을 때도 간판에 보일 마지막 방 */
  lastRoom: Room | null = null;
  announce = '';
  announceIdx = -1;
  toast: { text: string; until: number } | null = null;
  result: PrepResult | null = null;
  searchedCount = 0;
  /** 이벤트 훅 (사운드 등) */
  onEvent?: (e: 'pickup' | 'search' | 'warn' | 'board' | 'timeout' | 'denied' | 'drop' | 'deck' | 'rung' | 'flood') => void;

  private version = 0;
  private listeners = new Set<() => void>();
  private lastTenth = -1;

  constructor(seed: string, difficulty: Difficulty, knownHidden: Iterable<string> = []) {
    this.difficulty = difficulty;
    this.layout = generateShip(seed, difficulty);
    this.floods = FLOODS[difficulty];
    this.announces = buildAnnounce(this.floods);
    this.rng = new Rng(`${seed}:prep`);
    this.knownHidden = new Set(knownHidden);
    for (const l of this.layout.ladders) {
      const { head, foot } = ladderEnds(l);
      this.ladderEnds.add(idx(head.x, head.y));
      this.ladderEnds.add(idx(foot.x, foot.y));
    }
    this.px = this.fromX = this.layout.start.x;
    this.py = this.fromY = this.layout.start.y;
    this.peekLeft = difficulty === 'easy' ? 20 : difficulty === 'normal' ? 10 : 0;
    const start = this.currentRoom();
    if (start) this.visited.add(start.key);
    this.lastRoom = start;
    this.visited.add('deck'); // 바깥 갑판은 창밖으로 보인다
    if (this.peekLeft <= 0) this.startRun();
  }

  // ─────────── 구독 (React HUD) ───────────
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getVersion = () => this.version;
  private bump() {
    this.version++;
    for (const fn of this.listeners) fn();
  }

  get timeLeft(): number {
    return Math.max(0, PREP_SECONDS - this.elapsed);
  }

  get heavyCount(): number {
    return this.bag.filter((id) => content.itemMap[id]?.heavy).length;
  }

  // ─────────── 침수 ───────────
  /** 층의 물 높이 0~1 (1 = 완전히 잠김) */
  waterLevel(deck: number): number {
    if (this.phase === 'peek') return 0;
    const f = this.floods.find((x) => x.deck === deck);
    if (!f || this.elapsed <= f.start) return 0;
    return Math.min(1, (this.elapsed - f.start) / (f.full - f.start));
  }

  isFlooded(deck: number): boolean {
    return this.waterLevel(deck) >= 1;
  }

  /** 아직 잠기지 않은 다음 침수 (HUD 표시용) */
  nextFlood(): { deck: number; name: string; secs: number; rising: boolean } | null {
    if (this.phase !== 'run') return null;
    for (const f of this.floods) {
      if (this.elapsed >= f.full) continue;
      return { deck: f.deck, name: DECK_NAMES[f.deck], secs: f.full - this.elapsed, rising: this.elapsed > f.start };
    }
    return null;
  }

  /** 지금 서 있는 층 */
  get deck(): number {
    return deckOfY(this.py);
  }

  /** 잠긴 층으로 내려가려는가 (잠긴 층 안에 있으면 막지 않는다 — 빠져나와야 하니까) */
  private intoFlood(y: number): boolean {
    const d = deckOfY(y);
    return this.isFlooded(d) && this.deck !== d;
  }

  /** 아침 결과용: 일찍 탈수록 구명보트 비상 보관함에서 더 챙긴다 */
  boardingBonus(): { water: number; food: number } {
    return boardingBonus(this.timeLeft);
  }

  private tileAt(x: number, y: number): T {
    return x < 0 || y < 0 || x >= W || y >= H ? T.Out : this.layout.tiles[idx(x, y)];
  }

  roomByKey(key: string | null): Room | null {
    return key ? (this.layout.rooms.find((r) => r.key === key) ?? null) : null;
  }

  currentRoom(): Room | null {
    return this.roomByKey(this.layout.roomOf[idx(this.px, this.py)]);
  }

  isRoomVisible(key: string): boolean {
    return this.phase === 'peek' || this.visited.has(key);
  }

  /** 발 딛는 칸 기준 가구 */
  furnitureAt(x: number, y: number): Furniture | undefined {
    return this.layout.furniture.find((f) => y === f.y && x >= f.x && x < f.x + f.w);
  }

  /** 그림 영역 기준 가구 (탭 판정) */
  furnitureHit(x: number, y: number): Furniture | undefined {
    return this.layout.furniture.find((f) => x >= f.x && x < f.x + f.w && y <= f.y && y > f.y - f.h);
  }

  itemAt(x: number, y: number) {
    return this.layout.floorItems.find((f) => f.x === x && f.y === y);
  }

  walkable = (i: number): boolean => {
    const t = this.layout.tiles[i];
    return t === T.Floor || t === T.Door || t === T.Ladder;
  };

  onLadder(): boolean {
    return this.tileAt(this.px, this.py) === T.Ladder;
  }

  // ─────────── 진행 ───────────
  startRun() {
    if (this.phase !== 'peek') return;
    this.phase = 'run';
    this.peekLeft = 0;
    this.setAnnounce(0);
    this.bump();
  }

  togglePause() {
    if (this.phase === 'done') return;
    this.paused = !this.paused;
    this.bump();
  }

  update(dt: number) {
    if (this.paused || this.phase === 'done') return;
    if (this.phase === 'peek') {
      this.peekLeft -= dt;
      const tenth = Math.ceil(this.peekLeft);
      if (tenth !== this.lastTenth) {
        this.lastTenth = tenth;
        this.bump();
      }
      if (this.peekLeft <= 0) this.startRun();
      return;
    }
    const before = this.timeLeft;
    this.elapsed += dt;
    for (const a of ALARMS) if (before > a && this.timeLeft <= a) this.onEvent?.('warn');
    // 선내 방송
    for (let i = this.announces.length - 1; i >= 0; i--) {
      if (this.elapsed >= this.announces[i].at) {
        if (i !== this.announceIdx) this.setAnnounce(i);
        break;
      }
    }
    this.updateFlood(before);
    if (this.toast && this.elapsed > this.toast.until) {
      this.toast = null;
      this.bump();
    }
    this.updateSearch(dt);
    this.updateMove(dt);
    if (this.elapsed >= PREP_SECONDS) this.timeout();
    const tenth = Math.floor(this.elapsed * 10);
    if (tenth !== this.lastTenth) {
      this.lastTenth = tenth;
      this.bump();
    }
  }

  private setAnnounce(i: number) {
    this.announceIdx = i;
    this.announce = this.announces[i].text;
    this.bump();
  }

  private updateFlood(timeLeftBefore: number) {
    const elapsedBefore = PREP_SECONDS - timeLeftBefore;
    for (const f of this.floods) {
      if (elapsedBefore < f.start && this.elapsed >= f.start) {
        this.onEvent?.('flood');
        if (this.deck >= f.deck) this.say(`🌊 ${DECK_NAMES[f.deck]}에 물이 차오른다! 위층으로!`, 2.4);
      }
      if (!this.sunk.has(f.deck) && this.elapsed >= f.full) {
        this.sunk.add(f.deck);
        this.onEvent?.('flood');
        // 잠긴 층에서 하던 일은 끝난다
        if (this.searching) {
          const sf = this.layout.furniture.find((x) => x.fid === this.searching!.fid);
          if (sf && deckOfY(sf.y) === f.deck) this.searching = null;
        }
        const of = this.openFurniture();
        if (of && deckOfY(of.y) === f.deck) this.openFid = null;
        if (this.pendingSwap?.from.type === 'furniture') {
          const sf = this.layout.furniture.find((x) => x.fid === (this.pendingSwap!.from as { fid: number }).fid);
          if (sf && deckOfY(sf.y) === f.deck) this.pendingSwap = null;
        } else if (this.pendingSwap?.from.type === 'floor') {
          const it = this.layout.floorItems.find((x) => x.uid === (this.pendingSwap!.from as { uid: number }).uid);
          if (it && deckOfY(it.y) === f.deck) this.pendingSwap = null;
        }
        this.say(`🌊 ${DECK_NAMES[f.deck]}가 물에 잠겼다. 그 층 물건은 이제 꺼낼 수 없다.`, 2.6);
      }
    }
  }

  private say(text: string, secs = 2.2) {
    this.toast = { text, until: this.elapsed + secs };
    this.bump();
  }

  private timeout() {
    if (this.phase === 'done') return;
    // 구명보트를 놓쳤다 → 바다로 뛰어든다. 반려동물 말고 무작위 2개를 잃는다
    const nonPet = this.bag.filter((id) => id !== 'dog' && id !== 'cat');
    const lost: string[] = [];
    for (let i = 0; i < 2 && nonPet.length; i++) {
      lost.push(nonPet.splice(this.rng.int(0, nonPet.length - 1), 1)[0]);
    }
    const bag = [...this.bag];
    for (const l of lost) bag.splice(bag.indexOf(l), 1);
    this.finish(false, bag, lost);
    this.onEvent?.('timeout');
  }

  private finish(boarded: boolean, bag: string[], lost: string[]) {
    this.phase = 'done';
    this.searching = null;
    this.openFid = null;
    this.pendingSwap = null;
    this.confirmBoard = false;
    this.result = {
      seed: this.layout.seed,
      boarded,
      bag,
      lost,
      timeLeft: boarded ? this.timeLeft : 0,
      pet: this.layout.pet,
      searchedCount: this.searchedCount,
      roomsVisited: this.layout.rooms.filter((r) => this.visited.has(r.key)).length,
      roomsTotal: this.layout.rooms.length,
    };
    this.bump();
  }

  // ─────────── 이동 ───────────
  private busy(): boolean {
    return !!this.openFid || !!this.pendingSwap || this.confirmBoard;
  }

  /** alt: 조이스틱을 비스듬히 밀었을 때의 옆 방향. dir로 못 가면 이쪽으로 걷는다 */
  setDir(dir: Dir | null, alt: Dir | null = null) {
    // 같은 쪽으로 밀고 있는 손가락이 살짝 흔들린 것으로는 뒤지던 일을 그만두지 않는다
    const before = [this.heldDir, this.heldAlt];
    const steady = !!dir && (before.includes(dir) || (!!alt && before.includes(alt)));
    this.heldDir = dir;
    this.heldAlt = dir ? alt : null;
    if (dir) {
      // 자유 이동에서 path는 사다리 타는 중인 길뿐이다: 방향키로 끊으면 사다리 가운데 멈춘다
      if (!this.free) {
        this.path = [];
        this.pendingTarget = null;
      }
      if (this.searching && !steady) {
        this.searching = null;
        this.bump();
      }
      if (this.openFid !== null) {
        this.openFid = null;
        this.bump();
      }
    }
  }

  /** 그 방향 옆 칸. 못 가는 곳이면 없다 (옆이면 몸만 돌린다) */
  private stepTo(d: Dir): { x: number; y: number } | undefined {
    const [dx, dy] = DIRS[d];
    const x = this.px + dx;
    const y = this.py + dy;
    if (dx) {
      this.facing = d;
      this.side = d as 'left' | 'right';
    }
    return x >= 0 && y >= 0 && x < W && y < H && this.walkable(idx(x, y)) ? { x, y } : undefined;
  }

  private updateMove(dt: number) {
    if (this.stepT < 1) {
      this.stepT = Math.min(1, this.stepT + dt / this.stepDur);
      if (this.stepT < 1) return;
      this.onArrive();
    }
    if (this.phase !== 'run' || this.searching || this.busy()) return;
    let next: { x: number; y: number } | undefined;
    if (this.path.length) {
      next = this.path[0];
      if (!this.walkable(idx(next.x, next.y))) {
        this.path = [];
        this.pendingTarget = null;
        return;
      }
      this.path.shift();
    } else if (this.free) {
      return;
    } else if (this.heldDir) {
      next = this.stepTo(this.heldDir);
      // 비스듬히 밀 때: 사다리가 없거나 물에 잠겼으면 옆으로 걷는다
      if (this.heldAlt && (!next || this.intoFlood(next.y))) next = this.stepTo(this.heldAlt) ?? next;
    } else if (this.pendingTarget) {
      this.resolveTarget();
      return;
    }
    if (!next) return;
    if (this.intoFlood(next.y)) {
      this.path = [];
      this.pendingTarget = null;
      this.heldDir = this.heldAlt = null;
      this.say(`${DECK_NAMES[deckOfY(next.y)]}는 물에 잠겼다. 내려갈 수 없다.`, 1.4);
      this.onEvent?.('denied');
      return;
    }
    const vertical = next.y !== this.py;
    if (next.x > this.px) this.facing = this.side = 'right';
    else if (next.x < this.px) this.facing = this.side = 'left';
    else if (next.y > this.py) this.facing = 'down';
    else if (next.y < this.py) this.facing = 'up';
    this.fromX = this.px;
    this.fromY = this.py;
    this.px = next.x;
    this.py = next.y;
    // 물속에서는 느리다 (사다리를 오를 때는 물 밖으로 나오는 중이라 덜 느리다)
    const wade = this.waterLevel(deckOfY(next.y)) * WADE_SLOW * (vertical ? 0.3 : 1);
    this.stepDur = BASE_STEP * (1 + HEAVY_SLOW * this.heavyCount) * (vertical ? 1 + CLIMB_SLOW : 1) * (1 + wade);
    this.stepT = 0;
  }

  private onArrive() {
    // One contact per two tiles keeps running footsteps clear of the countdown.
    if ((this.px + this.py) % 2 === 0) this.onEvent?.(this.py === this.fromY ? 'deck' : 'rung');
    this.noteRoom();
    if (this.path.length === 0 && this.pendingTarget) this.resolveTarget();
  }

  /** 들어선 방을 기록한다: 처음 들어간 방이면 이름을 띄운다 */
  private noteRoom() {
    const r = this.currentRoom();
    if (r) {
      this.lastRoom = r;
      if (!this.visited.has(r.key)) {
        this.visited.add(r.key);
        this.say(r.name, 1.2);
      }
    }
  }

  // ─────────── 3D 자유 이동 ───────────
  /** 지금 걸을 수 있는가: 뒤지는 중·메뉴·사다리 위·일시정지에는 서 있는다 */
  freeCanWalk(): boolean {
    return this.phase === 'run' && !this.paused && !this.searching && !this.busy() && this.stepT >= 1 && this.path.length === 0 && !this.onLadder();
  }

  /** 걷기 빠르기 (칸/초): 2D에서 한 칸 걷는 시간과 같은 규칙 — 무거운 짐, 무릎까지 찬 물 */
  freeSpeed(): number {
    const wade = this.waterLevel(this.deck) * WADE_SLOW;
    return 1 / (BASE_STEP * (1 + HEAVY_SLOW * this.heavyCount) * (1 + wade));
  }

  /** 렌더러가 옮긴 발밑 칸 x (같은 층 걷는 줄 안에서). 처음 들어간 방은 2D처럼 이름을 띄운다 */
  freeStep(x: number) {
    if (!this.free || this.phase !== 'run' || x === this.px || this.stepT < 1) return;
    if (x < 0 || x >= W || !this.walkable(idx(x, this.py))) return;
    this.fromX = this.px;
    this.fromY = this.py;
    this.px = x;
    this.noteRoom();
  }

  /** 발소리 (자유 이동은 칸이 아니라 걸은 거리로 친다) */
  footstep() {
    this.onEvent?.('deck');
  }

  private resolveTarget() {
    const t = this.pendingTarget;
    this.pendingTarget = null;
    if (!t) return;
    if (t.type === 'item') {
      const it = this.layout.floorItems.find((f) => f.uid === t.uid);
      if (it && it.x === this.px && it.y === this.py) this.pickupFloor(it.uid);
    } else {
      const f = this.layout.furniture.find((x) => x.fid === t.fid);
      if (f && this.isAdjacent(f)) this.useFurniture(f);
    }
  }

  /** 노란 표지를 누르면 한 층만 이동한다. 보트에서는 기존 탑승 확인을 거친다. */
  tapGuide() {
    const target = this.guideTarget();
    if (!target || this.paused || this.free) return;
    if (target.kind === 'boat') this.tapTile(Math.floor(target.x), target.y);
    else this.tapTile(target.x, target.y + (target.dir === 'up' ? -1 : 1));
  }

  /** 화면 탭/클릭 → 길 찾기. 방 안 허공을 누르면 그 방 바닥으로 간다 */
  tapTile(x: number, y: number) {
    if (this.phase !== 'run' || this.paused) return;
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    if (this.openFid !== null || this.pendingSwap || this.confirmBoard) return;
    this.heldDir = this.heldAlt = null;
    if (this.searching) {
      this.searching = null;
      this.bump();
    }
    const here = { x: this.px, y: this.py };
    // 사다리 몸통을 눌러도 중간 칸에서 멈추지 않는다.
    if (this.tileAt(x, y) === T.Ladder) {
      const ladder = this.layout.ladders.find(l => {
        const { head, foot } = ladderEnds(l);
        return l.x === x && head.y < y && y < foot.y;
      });
      if (ladder) {
        const { head, foot } = ladderEnds(ladder);
        const dest = this.py <= head.y || (this.onLadder() && this.py < y) ? foot : head;
        if (this.intoFlood(dest.y)) {
          this.say('물에 잠긴 층으로는 내려갈 수 없다.', 1.2);
          this.bump();
          return;
        }
        const path = findPath(here, (ax, ay) => ax === x && ay === dest.y, this.walkable);
        if (path) {
          this.path = path;
          this.pendingTarget = null;
        }
        this.bump();
        return;
      }
    }
    const f = this.furnitureHit(x, y);
    const tapDeck = f ? deckOfY(f.y) : deckOfY(this.roomByKey(this.layout.roomOf[idx(x, y)])?.y1 ?? y);
    if (this.isFlooded(tapDeck) && f && f.kind !== 'boat') {
      this.say(`${DECK_NAMES[tapDeck]}는 물에 잠겼다. 꺼낼 수 없다.`, 1.2);
      this.bump();
      return;
    }
    if (this.intoFlood(this.roomByKey(this.layout.roomOf[idx(x, y)])?.y1 ?? y)) {
      this.say(`${DECK_NAMES[tapDeck]}는 물에 잠겼다. 내려갈 수 없다.`, 1.2);
      this.bump();
      return;
    }
    if (f) {
      if (this.isAdjacent(f) && this.stepT >= 1) {
        this.path = [];
        this.useFurniture(f);
        return;
      }
      const p = findPath(here, (ax, ay) => this.isAdjacentTile(f, ax, ay), this.walkable);
      if (p) {
        this.path = p;
        this.pendingTarget = { type: 'furniture', fid: f.fid };
      } else this.say('갈 수 없다.', 1);
      this.bump();
      return;
    }
    let ty = y;
    if (!this.walkable(idx(x, y))) {
      const t = this.tileAt(x, y);
      const r = this.roomByKey(this.layout.roomOf[idx(x, y)]);
      if (r) ty = r.y1;
      else if (t === T.DoorTop) ty = y + 1;
      else return;
    }
    if (x === this.px && ty === this.py) {
      const it = this.itemAt(x, ty);
      if (it) this.pickupFloor(it.uid);
      return;
    }
    const it = this.itemAt(x, ty);
    const p = findPath(here, (ax, ay) => ax === x && ay === ty, this.walkable);
    if (p) {
      this.path = p;
      this.pendingTarget = it ? { type: 'item', uid: it.uid } : null;
    }
    this.bump();
  }

  /**
   * 구명보트로 가는 길의 다음 목표: 이 층에서 탈 사다리(발 딛는 칸), 갑판에 올라왔으면 구명보트.
   * 실제로 걸어갈 수 있는 길을 따라 찾고, 들어갈 수 없는 잠긴 층은 피해 간다.
   */
  guideTarget(): GuideTarget | null {
    if (this.phase !== 'run') return null;
    const sunk = DECK_NAMES.map((_, d) => (this.isFlooded(d) ? 1 : 0)).join('');
    const key = `${this.px},${this.py},${sunk}`;
    if (key === this.guideKey) return this.guideCache;
    this.guideKey = key;
    const boat = this.layout.furniture.find((f) => f.kind === 'boat');
    this.guideCache = null;
    if (!boat) return null;
    const here = { x: this.px, y: this.py };
    const walk = (i: number) => this.walkable(i) && !this.intoFlood(Math.floor(i / W));
    const path = this.isAdjacent(boat) ? [] : findPath(here, (ax, ay) => this.isAdjacentTile(boat, ax, ay), walk);
    if (!path) return null;
    let prev = here;
    for (const p of path) {
      if (p.y !== prev.y) {
        this.guideCache = { kind: 'ladder', dir: p.y < prev.y ? 'up' : 'down', x: prev.x, y: prev.y };
        return this.guideCache;
      }
      prev = p;
    }
    this.guideCache = { kind: 'boat', dir: 'up', x: boat.x + boat.w / 2, y: boat.y };
    return this.guideCache;
  }

  private isAdjacentTile(f: Furniture, x: number, y: number): boolean {
    return y === f.y && x >= f.x && x < f.x + f.w;
  }

  private isAdjacent(f: Furniture): boolean {
    return this.isAdjacentTile(f, this.px, this.py);
  }

  /** 지금 서 있는 곳에서 사다리를 탈 수 있는 방향 */
  ladderDir(): 'up' | 'down' | null {
    if (this.stepT < 1) return null;
    if (this.onLadder()) return this.facing === 'down' ? 'down' : 'up';
    if (this.tileAt(this.px, this.py - 1) === T.Ladder) return 'up';
    if (this.tileAt(this.px, this.py + 1) === T.Ladder) return 'down';
    return null;
  }

  /** 사다리 끝까지 오르거나 내려간다 */
  private climb(dir: 'up' | 'down') {
    const dy = dir === 'up' ? -1 : 1;
    if (dir === 'down' && this.intoFlood(this.py + 1)) {
      this.say(`${DECK_NAMES[deckOfY(this.py + 1)]}는 물에 잠겼다. 내려갈 수 없다.`, 1.4);
      this.onEvent?.('denied');
      return;
    }
    const path: { x: number; y: number }[] = [];
    let y = this.py;
    for (;;) {
      y += dy;
      if (y < 0 || y >= H || !this.walkable(idx(this.px, y))) break;
      path.push({ x: this.px, y });
      if (this.tileAt(this.px, y) !== T.Ladder) break;
    }
    if (!path.length) return;
    this.path = path;
    this.pendingTarget = null;
    this.bump();
  }

  // ─────────── 상호작용 ───────────
  contextAction(): ContextAction {
    if (this.phase !== 'run') return { kind: 'none', label: '' };
    if (this.free) return this.freeContext();
    const sunk = this.isFlooded(this.deck);
    const it = this.itemAt(this.px, this.py);
    if (it && this.stepT >= 1 && !sunk) return { kind: 'pickup', label: `줍기: ${this.itemLabel(it.id)}` };
    const f = this.adjacentFurniture();
    if (f) return this.furnitureAction(f, sunk);
    const ld = this.ladderDir();
    if (ld) return { kind: 'climb', label: ld === 'up' ? '사다리 오르기 ↑' : '사다리 내려가기 ↓' };
    return { kind: 'none', label: '' };
  }

  private furnitureAction(f: Furniture, sunk: boolean): ContextAction {
    if (sunk && f.kind !== 'boat') return { kind: 'empty', label: '물에 잠겼다. 사다리로 올라가자!' };
    if (f.kind === 'boat') return { kind: 'board', label: '구명보트 타기' };
    if (!f.searched) return { kind: 'search', label: `뒤지기: ${CONTAINERS[f.kind].name}` };
    if (f.contents.length) return { kind: 'open', label: `열기: ${CONTAINERS[f.kind].name} (${f.contents.length})` };
    return { kind: 'empty', label: `${CONTAINERS[f.kind].name}: 비었다` };
  }

  /** 자유 이동: 렌더러가 정한 손 닿는 것 */
  private freeContext(): ContextAction {
    const fc = this.focus;
    if (!fc || this.stepT < 1) return { kind: 'none', label: '' };
    const sunk = this.isFlooded(this.deck);
    if (fc.type === 'item') {
      const it = this.layout.floorItems.find((i) => i.uid === fc.uid);
      return it && !sunk ? { kind: 'pickup', label: `줍기: ${this.itemLabel(it.id)}` } : { kind: 'none', label: '' };
    }
    if (fc.type === 'furniture') {
      const f = this.layout.furniture.find((x) => x.fid === fc.fid);
      return f ? this.furnitureAction(f, sunk) : { kind: 'none', label: '' };
    }
    // 3D에서는 사다리·구멍 모두 ↑(그쪽으로 걸어 들어가기)로 탄다: 화살표는 화면(PrepScreen)이 붙인다
    const ld = this.ladderDirAt(fc.x);
    return ld ? { kind: 'climb', label: ld === 'up' ? '사다리 오르기' : '사다리 내려가기' } : { kind: 'none', label: '' };
  }

  /** 이 층 걷는 줄의 x에서 사다리를 탈 수 있는 방향 */
  ladderDirAt(x: number): 'up' | 'down' | null {
    if (this.tileAt(x, this.py - 1) === T.Ladder) return 'up';
    if (this.tileAt(x, this.py + 1) === T.Ladder) return 'down';
    return null;
  }

  adjacentFurniture(): Furniture | undefined {
    if (this.stepT < 1) return undefined;
    if (this.free) {
      const fc = this.focus;
      return fc?.type === 'furniture' ? this.layout.furniture.find((x) => x.fid === fc.fid) : undefined;
    }
    return this.furnitureAt(this.px, this.py);
  }

  interact() {
    if (this.phase !== 'run' || this.stepT < 1) return;
    if (this.openFid !== null) {
      this.openFid = null;
      this.bump();
      return;
    }
    if (this.pendingSwap || this.confirmBoard) return;
    const sunk = this.isFlooded(this.deck);
    if (this.free) {
      this.freeInteract(sunk);
      return;
    }
    const it = this.itemAt(this.px, this.py);
    if (it && !sunk) {
      this.pickupFloor(it.uid);
      return;
    }
    const f = this.adjacentFurniture();
    if (f && !(sunk && f.kind !== 'boat')) {
      this.useFurniture(f);
      return;
    }
    const ld = this.ladderDir();
    if (ld) this.climb(ld);
  }

  private freeInteract(sunk: boolean) {
    const fc = this.focus;
    if (!fc) return;
    if (fc.type === 'item') {
      if (!sunk && this.layout.floorItems.some((i) => i.uid === fc.uid)) this.pickupFloor(fc.uid);
      return;
    }
    if (fc.type === 'furniture') {
      const f = this.layout.furniture.find((x) => x.fid === fc.fid);
      if (f && !(sunk && f.kind !== 'boat')) this.useFurniture(f);
      return;
    }
    // 사다리: 그 사다리 칸에 서서 끝까지 오르내린다
    const ld = this.ladderDirAt(fc.x);
    if (!ld) return;
    this.fromX = this.px = fc.x;
    this.fromY = this.py;
    this.climb(ld);
  }

  private useFurniture(f: Furniture) {
    if (f.kind === 'boat') {
      this.confirmBoard = true;
      this.bump();
      return;
    }
    if (this.isFlooded(deckOfY(f.y))) {
      this.say('물에 잠겨 꺼낼 수 없다.', 1.2);
      return;
    }
    if (!f.searched) {
      this.searching = { fid: f.fid, t: 0, dur: CONTAINERS[f.kind].search * (f.contents.length ? 1 : EMPTY_SEARCH) };
      this.onEvent?.('search');
      this.bump();
      return;
    }
    if (f.contents.length) {
      this.openFid = f.fid;
      this.bump();
    } else this.say(`${CONTAINERS[f.kind].name}: 비었다.`, 1);
  }

  private updateSearch(dt: number) {
    if (!this.searching) return;
    this.searching.t += dt;
    if (this.searching.t < this.searching.dur) return;
    const f = this.layout.furniture.find((x) => x.fid === this.searching!.fid)!;
    this.searching = null;
    f.searched = true;
    this.searchedCount++;
    if (f.contents.length) this.openFid = f.fid;
    else this.say(`${CONTAINERS[f.kind].name}: 아무것도 없다.`, 1.2);
    this.bump();
  }

  searchProgress(): number {
    return this.searching ? Math.min(1, this.searching.t / this.searching.dur) : 0;
  }

  openFurniture(): Furniture | undefined {
    return this.openFid === null ? undefined : this.layout.furniture.find((f) => f.fid === this.openFid);
  }

  closeContainer() {
    this.openFid = null;
    this.bump();
  }

  takeFromContainer(i: number) {
    const f = this.openFurniture();
    if (!f || this.phase !== 'run') return;
    const id = f.contents[i];
    if (!id) return;
    if (id === 'cat' && this.catFlees(f)) return;
    this.tryAdd(id, { type: 'furniture', fid: f.fid });
  }

  private pickupFloor(uid: number) {
    const it = this.layout.floorItems.find((f) => f.uid === uid);
    if (!it) return;
    if (this.isFlooded(deckOfY(it.y))) {
      this.say('물에 잠겨 꺼낼 수 없다.', 1.2);
      return;
    }
    if (it.id === 'cat' && this.catFlees(null, it.uid)) return;
    this.tryAdd(it.id, { type: 'floor', uid });
  }

  /** 고양이는 불러도 오지 않을 확률이 높다 */
  private catFlees(from: Furniture | null, floorUid?: number): boolean {
    if (!this.rng.chance(0.45)) return false;
    const r = from?.room ?? this.currentRoom()?.key ?? null;
    const others = this.layout.furniture.filter((x) => x.room === r && x.kind !== 'boat' && x !== from);
    if (from) from.contents.splice(from.contents.indexOf('cat'), 1);
    if (floorUid !== undefined) this.layout.floorItems = this.layout.floorItems.filter((f) => f.uid !== floorUid);
    const dest = others.length ? this.rng.pick(others) : from;
    if (dest) {
      dest.contents.push('cat');
      dest.searched = false;
    }
    if (this.openFid !== null && from && from.contents.length === 0) this.openFid = null;
    this.say('고양이가 손을 할퀴고 다른 데로 숨었다!', 1.8);
    this.onEvent?.('denied');
    return true;
  }

  private tryAdd(id: string, from: { type: 'floor'; uid: number } | { type: 'furniture'; fid: number }) {
    if (this.bag.length >= BAG_SIZE) {
      this.pendingSwap = { id, from };
      this.bump();
      return;
    }
    this.removeFromSource(id, from);
    this.bag.push(id);
    this.onEvent?.('pickup');
    this.say(`${this.itemLabel(id)} 챙겼다${content.itemMap[id]?.heavy ? ' (무거워서 느려진다)' : ''}`, 1.4);
  }

  private removeFromSource(id: string, from: { type: 'floor'; uid: number } | { type: 'furniture'; fid: number }) {
    if (from.type === 'floor') {
      this.layout.floorItems = this.layout.floorItems.filter((f) => f.uid !== from.uid);
    } else {
      const f = this.layout.furniture.find((x) => x.fid === from.fid);
      if (f) {
        f.contents.splice(f.contents.indexOf(id), 1);
        if (f.contents.length === 0 && this.openFid === f.fid) this.openFid = null;
      }
    }
  }

  chooseSwap(bagIndex: number) {
    const sw = this.pendingSwap;
    if (!sw) return;
    const dropped = this.bag[bagIndex];
    this.removeFromSource(sw.id, sw.from);
    this.bag[bagIndex] = sw.id;
    this.pendingSwap = null;
    this.placeOnFloor(dropped);
    this.onEvent?.('pickup');
    this.say(`${this.itemLabel(dropped)} 버리고 ${this.itemLabel(sw.id)} 챙겼다`, 1.6);
  }

  cancelSwap() {
    this.pendingSwap = null;
    this.bump();
  }

  dropBagItem(i: number) {
    const id = this.bag[i];
    if (!id || this.phase !== 'run') return;
    this.bag.splice(i, 1);
    this.placeOnFloor(id);
    this.onEvent?.('drop');
    this.bump();
  }

  /** 가장 가까운 빈 바닥 (가구 앞·사다리 끝·문은 피한다) */
  private placeOnFloor(id: string) {
    const free = (x: number, y: number) => {
      const i = idx(x, y);
      return this.layout.tiles[i] === T.Floor && !this.ladderEnds.has(i) && !this.furnitureAt(x, y) && !this.itemAt(x, y);
    };
    let spot = free(this.px, this.py) ? { x: this.px, y: this.py } : null;
    if (!spot) {
      const p = findPath({ x: this.px, y: this.py }, (x, y) => free(x, y), this.walkable);
      spot = p && p.length ? p[p.length - 1] : { x: this.px, y: this.py };
    }
    const uid = Math.max(0, ...this.layout.floorItems.map((f) => f.uid)) + 1000;
    this.layout.floorItems.push({ uid, id, x: spot.x, y: spot.y });
  }

  board() {
    if (!this.confirmBoard) return;
    this.onEvent?.('board');
    this.finish(true, [...this.bag], []);
  }

  /** 열린 메뉴(가구·교체·탑승 확인)를 닫는다. 화면을 탭하거나 좌우로 움직이면 메뉴를 닫고 바로 움직이게 */
  dismissMenus() {
    this.openFid = null;
    this.pendingSwap = null;
    this.confirmBoard = false;
    this.bump();
  }

  cancelBoard() {
    this.confirmBoard = false;
    this.bump();
  }

  itemLabel(id: string): string {
    const d = content.itemMap[id];
    return d ? d.name : id;
  }

  /** 렌더링용: 보간된 플레이어 위치 */
  renderPos(): { x: number; y: number } {
    const t = this.stepT;
    return { x: this.fromX + (this.px - this.fromX) * t, y: this.fromY + (this.py - this.fromY) * t };
  }

  /** 디버그·테스트: 시작점에서 갈 수 있는 칸 수 */
  reachableCount(): number {
    return bfsAll(this.layout.start, this.walkable).size;
  }
}
