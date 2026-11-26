/**
 * 준비 단계 시뮬레이션: 60초, 가방 5칸, 15초마다 기울고 아래층부터 침수.
 * 렌더러(Phaser)와 HUD(React)는 이 객체를 읽기만 하고, 입력은 메서드로 넘긴다.
 */
import { content } from '../content';
import type { Difficulty, RoomId } from '../content/types';
import { Rng } from '../core/rng';
import {
  CONTAINERS,
  FLOOD_ROWS,
  type Furniture,
  H,
  ROOM_NAMES,
  type ShipLayout,
  T,
  W,
  bfsAll,
  findPath,
  generateShip,
  idx,
  neighbors,
} from './shipGen';

export const PREP_SECONDS = 60;
export const BAG_SIZE = 5;
export const STAGE_TIMES = [15, 30, 45]; // 경과 초
const WARN_LEAD = 3;
const BASE_STEP = 0.15; // 한 칸 이동 초
const HEAVY_SLOW = 0.3; // 무거운 물건 하나당 +30%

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
  floodLost: number;
}

export interface ContextAction {
  kind: 'pickup' | 'search' | 'open' | 'board' | 'empty' | 'none';
  label: string;
}

type Target = { type: 'furniture'; fid: number } | { type: 'item'; uid: number } | null;

const ANNOUNCE: { at: number; text: string }[] = [
  { at: 0, text: '“승객 여러분, 침착하게… 아니, 그냥 뛰세요.”' },
  { at: 12, text: '“선체가 기울고 있습니다. 아래층 승객은 위로 올라와 주세요.”' },
  { at: 27, text: '“물이 들어옵니다. 귀중품은 포기… 하실 분은 포기하세요.”' },
  { at: 42, text: '“구명보트가 곧 출발합니다. 반려동물도 승객입니다.”' },
  { at: 50, text: '“10초! 선장은 이미 탔습니다.”' },
  { at: 55, text: '“5초! 4! 3!…”' },
];

export class PrepSim {
  readonly layout: ShipLayout;
  readonly difficulty: Difficulty;
  readonly knownHidden: Set<string>;
  private rng: Rng;

  phase: 'peek' | 'run' | 'done' = 'peek';
  paused = false;
  peekLeft: number;
  elapsed = 0;
  stage = 0;
  warnStage = 0;
  flooded: boolean[] = new Array(W * H).fill(false);

  // 플레이어
  px: number;
  py: number;
  fromX: number;
  fromY: number;
  stepT = 1;
  stepDur = BASE_STEP;
  facing: Dir = 'up';
  heldDir: Dir | null = null;
  path: { x: number; y: number }[] = [];
  pendingTarget: Target = null;
  stun = 0;

  bag: string[] = [];
  searching: { fid: number; t: number; dur: number } | null = null;
  openFid: number | null = null;
  pendingSwap: { id: string; from: { type: 'floor'; uid: number } | { type: 'furniture'; fid: number } } | null = null;
  confirmBoard = false;
  visited = new Set<RoomId>();
  announce = '';
  announceIdx = -1;
  toast: { text: string; until: number } | null = null;
  result: PrepResult | null = null;
  searchedCount = 0;
  floodLost = 0;
  /** 이벤트 훅 (사운드 등) */
  onEvent?: (e: 'pickup' | 'search' | 'flood' | 'warn' | 'board' | 'timeout' | 'denied' | 'drop' | 'step') => void;

  private version = 0;
  private listeners = new Set<() => void>();
  private lastTenth = -1;

  constructor(seed: string, difficulty: Difficulty, knownHidden: Iterable<string> = []) {
    this.difficulty = difficulty;
    this.layout = generateShip(seed, difficulty);
    this.rng = new Rng(`${seed}:prep`);
    this.knownHidden = new Set(knownHidden);
    this.px = this.fromX = this.layout.start.x;
    this.py = this.fromY = this.layout.start.y;
    this.peekLeft = difficulty === 'easy' ? 20 : difficulty === 'normal' ? 10 : 0;
    this.visited.add('my_cabin');
    this.visited.add('corridor');
    this.visited.add('lifeboat');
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

  currentRoom(): RoomId | null {
    return this.layout.roomOf[idx(this.px, this.py)];
  }

  isRoomVisible(r: RoomId): boolean {
    return this.phase === 'peek' || this.visited.has(r);
  }

  furnitureAt(x: number, y: number): Furniture | undefined {
    return this.layout.furniture.find((f) => y === f.y && x >= f.x && x < f.x + f.w);
  }

  itemAt(x: number, y: number) {
    return this.layout.floorItems.find((f) => f.x === x && f.y === y);
  }

  walkable = (i: number): boolean => {
    const t = this.layout.tiles[i];
    if (t !== T.Floor && t !== T.Door) return false;
    if (this.flooded[i]) return false;
    const x = i % W;
    const y = Math.floor(i / W);
    return !this.furnitureAt(x, y);
  };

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
    this.elapsed += dt;
    // 선내 방송
    for (let i = ANNOUNCE.length - 1; i >= 0; i--) {
      if (this.elapsed >= ANNOUNCE[i].at) {
        if (i !== this.announceIdx) this.setAnnounce(i);
        break;
      }
    }
    // 침수 경고·침수
    for (let s = 1; s <= 3; s++) {
      if (this.warnStage < s && this.elapsed >= STAGE_TIMES[s - 1] - WARN_LEAD) {
        this.warnStage = s;
        this.onEvent?.('warn');
        this.bump();
      }
      if (this.stage < s && this.elapsed >= STAGE_TIMES[s - 1]) this.flood(s);
    }
    if (this.toast && this.elapsed > this.toast.until) {
      this.toast = null;
      this.bump();
    }
    if (this.stun > 0) {
      this.stun -= dt;
    } else {
      this.updateSearch(dt);
      this.updateMove(dt);
    }
    if (this.elapsed >= PREP_SECONDS) this.timeout();
    const tenth = Math.floor(this.elapsed * 10);
    if (tenth !== this.lastTenth) {
      this.lastTenth = tenth;
      this.bump();
    }
  }

  private setAnnounce(i: number) {
    this.announceIdx = i;
    this.announce = ANNOUNCE[i].text;
    this.bump();
  }

  private say(text: string, secs = 2.2) {
    this.toast = { text, until: this.elapsed + secs };
    this.bump();
  }

  private flood(stage: number) {
    this.stage = stage;
    const row = FLOOD_ROWS[stage];
    for (let y = row; y < H; y++) for (let x = 0; x < W; x++) this.flooded[idx(x, y)] = true;
    // 잠긴 바닥 물건은 잃는다
    const before = this.layout.floorItems.length;
    this.layout.floorItems = this.layout.floorItems.filter((f) => !this.flooded[idx(f.x, f.y)]);
    const lost = before - this.layout.floorItems.length;
    this.floodLost += lost;
    if (this.openFid !== null) {
      const f = this.layout.furniture.find((x) => x.fid === this.openFid);
      if (f && this.flooded[idx(f.x, f.y)]) this.openFid = null;
    }
    if (this.searching) {
      const f = this.layout.furniture.find((x) => x.fid === this.searching!.fid);
      if (f && this.flooded[idx(f.x, f.y)]) this.searching = null;
    }
    this.path = this.path.filter((p) => !this.flooded[idx(p.x, p.y)]);
    if (this.flooded[idx(this.px, this.py)]) {
      // 물살에 밀려 가장 가까운 마른 칸으로
      const dry = findPath(
        { x: this.px, y: this.py },
        (x, y) => this.walkable(idx(x, y)),
        (i) => {
          const t = this.layout.tiles[i];
          return t === T.Floor || t === T.Door;
        },
      );
      const dest = dry && dry.length ? dry[dry.length - 1] : this.layout.start;
      this.px = this.fromX = dest.x;
      this.py = this.fromY = dest.y;
      this.stepT = 1;
      this.path = [];
      this.pendingTarget = null;
      this.stun = 0.8;
      this.say('물살에 휩쓸려 밀려났다!');
    } else {
      this.say(lost > 0 ? `아래층이 잠겼다! 물건 ${lost}개가 물에 잠겼다.` : '아래층이 물에 잠겼다!');
    }
    this.onEvent?.('flood');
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
      floodLost: this.floodLost,
    };
    this.bump();
  }

  // ─────────── 이동 ───────────
  private busy(): boolean {
    return !!this.openFid || !!this.pendingSwap || this.confirmBoard;
  }

  setDir(dir: Dir | null) {
    this.heldDir = dir;
    if (dir) {
      this.path = [];
      this.pendingTarget = null;
      if (this.searching) {
        this.searching = null;
        this.bump();
      }
      if (this.openFid !== null) {
        this.openFid = null;
        this.bump();
      }
    }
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
    } else if (this.heldDir) {
      const [dx, dy] = DIRS[this.heldDir];
      this.facing = this.heldDir;
      const nx = this.px + dx;
      const ny = this.py + dy;
      if (nx >= 0 && ny >= 0 && nx < W && ny < H && this.walkable(idx(nx, ny))) next = { x: nx, y: ny };
    } else if (this.pendingTarget) {
      this.resolveTarget();
      return;
    }
    if (!next) return;
    if (next.x > this.px) this.facing = 'right';
    else if (next.x < this.px) this.facing = 'left';
    else if (next.y > this.py) this.facing = 'down';
    else if (next.y < this.py) this.facing = 'up';
    this.fromX = this.px;
    this.fromY = this.py;
    this.px = next.x;
    this.py = next.y;
    this.stepDur = BASE_STEP * (1 + HEAVY_SLOW * this.heavyCount);
    this.stepT = 0;
  }

  private onArrive() {
    const r = this.currentRoom();
    if (r && !this.visited.has(r)) {
      this.visited.add(r);
      this.say(ROOM_NAMES[r], 1.2);
    }
    if (this.path.length === 0 && this.pendingTarget) this.resolveTarget();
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
      if (f && this.isAdjacent(f)) {
        this.faceTo(f);
        this.useFurniture(f);
      }
    }
  }

  /** 화면 탭/클릭 → 길 찾기 */
  tapTile(x: number, y: number) {
    if (this.phase !== 'run' || this.stun > 0) return;
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    if (this.openFid !== null || this.pendingSwap || this.confirmBoard) return;
    this.heldDir = null;
    if (this.searching) {
      this.searching = null;
      this.bump();
    }
    const here = { x: this.px, y: this.py };
    const f = this.furnitureAt(x, y);
    if (f) {
      if (this.isAdjacent(f)) {
        this.path = [];
        this.faceTo(f);
        this.useFurniture(f);
        return;
      }
      const p = findPath(here, (ax, ay) => this.isAdjacentTile(f, ax, ay), this.walkable);
      if (p) {
        this.path = p;
        this.pendingTarget = { type: 'furniture', fid: f.fid };
      } else this.say('갈 수 없다.', 1);
      return;
    }
    const it = this.itemAt(x, y);
    const target = this.walkable(idx(x, y)) ? { x, y } : null;
    if (!target) return;
    if (x === this.px && y === this.py) {
      if (it) this.pickupFloor(it.uid);
      return;
    }
    const p = findPath(here, (ax, ay) => ax === x && ay === y, this.walkable);
    if (p) {
      this.path = p;
      this.pendingTarget = it ? { type: 'item', uid: it.uid } : null;
    }
    this.bump();
  }

  private isAdjacentTile(f: Furniture, x: number, y: number): boolean {
    return neighbors(f.x, f.y, f.w).some((n) => n.x === x && n.y === y);
  }

  private isAdjacent(f: Furniture): boolean {
    return this.isAdjacentTile(f, this.px, this.py);
  }

  private faceTo(f: Furniture) {
    if (f.y < this.py) this.facing = 'up';
    else if (f.y > this.py) this.facing = 'down';
    else if (f.x < this.px) this.facing = 'left';
    else this.facing = 'right';
  }

  // ─────────── 상호작용 ───────────
  contextAction(): ContextAction {
    if (this.phase !== 'run') return { kind: 'none', label: '' };
    const it = this.itemAt(this.px, this.py);
    if (it) return { kind: 'pickup', label: `줍기: ${this.itemLabel(it.id)}` };
    const f = this.adjacentFurniture();
    if (f) {
      if (f.kind === 'boat') return { kind: 'board', label: '구명보트 타기' };
      if (!f.searched) return { kind: 'search', label: `뒤지기: ${CONTAINERS[f.kind].name}` };
      if (f.contents.length) return { kind: 'open', label: `열기: ${CONTAINERS[f.kind].name} (${f.contents.length})` };
      return { kind: 'empty', label: `${CONTAINERS[f.kind].name}: 비었다` };
    }
    return { kind: 'none', label: '' };
  }

  adjacentFurniture(): Furniture | undefined {
    if (this.stepT < 1) return undefined;
    const [dx, dy] = DIRS[this.facing];
    const front = this.furnitureAt(this.px + dx, this.py + dy);
    if (front && !this.flooded[idx(front.x, front.y)]) return front;
    const around = this.layout.furniture.filter((f) => this.isAdjacent(f) && !this.flooded[idx(f.x, f.y)]);
    return around.find((f) => f.kind === 'boat') ?? around.find((f) => !f.searched) ?? around.find((f) => f.contents.length) ?? around[0];
  }

  interact() {
    if (this.phase !== 'run' || this.stun > 0 || this.stepT < 1) return;
    if (this.openFid !== null) {
      this.openFid = null;
      this.bump();
      return;
    }
    if (this.pendingSwap || this.confirmBoard) return;
    const it = this.itemAt(this.px, this.py);
    if (it) {
      this.pickupFloor(it.uid);
      return;
    }
    const f = this.adjacentFurniture();
    if (f) {
      this.faceTo(f);
      this.useFurniture(f);
    }
  }

  private useFurniture(f: Furniture) {
    if (this.flooded[idx(f.x, f.y)]) return;
    if (f.kind === 'boat') {
      this.confirmBoard = true;
      this.bump();
      return;
    }
    if (!f.searched) {
      this.searching = { fid: f.fid, t: 0, dur: CONTAINERS[f.kind].search };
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
    if (it.id === 'cat' && this.catFlees(null, it.uid)) return;
    this.tryAdd(it.id, { type: 'floor', uid });
  }

  /** 고양이는 불러도 오지 않을 확률이 높다 */
  private catFlees(from: Furniture | null, floorUid?: number): boolean {
    if (!this.rng.chance(0.45)) return false;
    const r = from?.room ?? this.currentRoom();
    const others = this.layout.furniture.filter(
      (x) => x.room === r && x.kind !== 'boat' && x !== from && !this.flooded[idx(x.x, x.y)],
    );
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

  private placeOnFloor(id: string) {
    const free = (x: number, y: number) => this.walkable(idx(x, y)) && !this.itemAt(x, y);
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

  cancelBoard() {
    this.confirmBoard = false;
    this.bump();
  }

  itemLabel(id: string): string {
    const d = content.itemMap[id];
    return d ? `${d.emoji} ${d.name}` : id;
  }

  /** 렌더링용: 보간된 플레이어 위치 */
  renderPos(): { x: number; y: number } {
    const t = this.stepT;
    return { x: this.fromX + (this.px - this.fromX) * t, y: this.fromY + (this.py - this.fromY) * t };
  }

  /** 디버그·테스트: 모든 바닥이 연결돼 있는지 */
  reachableCount(): number {
    return bfsAll(this.layout.start, this.walkable).size;
  }
}
