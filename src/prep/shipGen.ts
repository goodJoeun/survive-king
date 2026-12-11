/**
 * 준비 단계 맵 생성 (순수 함수, 시드 난수).
 * 옆에서 자른 크루즈선 단면: 맨 위 바깥 갑판 + 객실 3개 층, 방 16개.
 * 층마다 방 순서·폭, 사다리 위치, 구명보트 위치, 가구·물건 위치가 판마다 바뀐다.
 *
 *   y 0~1    하늘 (조타실 지붕·굴뚝)
 *   y 2~4    갑판 (바깥) | 조타실          걷는 줄 y 4
 *   y 5      바닥판
 *   y 6~8    A데크                         걷는 줄 y 8
 *   y 9      바닥판
 *   y 10~12  B데크                         걷는 줄 y 12
 *   y 13     바닥판 (이 높이부터 바깥은 바다)
 *   y 14~16  C데크                         걷는 줄 y 16
 *   y 17~19  선체 밑바닥
 *
 * 층마다 바닥 바로 위 한 줄(걷는 줄)만 걸을 수 있고, 층 사이는 사다리로 오르내린다.
 * 가구는 뒤쪽 벽에 붙어 있어 길을 막지 않는다. 그 앞에 서서 뒤진다.
 * 물에 잠기는 곳은 없다. 모든 방이 끝까지 열려 있고, 시간 안에 구명보트에 타기만 하면 된다.
 */
import { content } from '../content';
import type { Difficulty, ItemDef, RoomId } from '../content/types';
import { Rng } from '../core/rng';

export const W = 48;
export const H = 20;
/** 층별 걷는 줄 y (0 = 맨 위 갑판) */
export const WALK_ROWS = [4, 8, 12, 16] as const;
export const DECK_NAMES = ['갑판', 'A데크', 'B데크', 'C데크'] as const;
/** 바깥 바다 수면 높이 (칸 단위) */
export const WATERLINE = 13.4;

export const enum T {
  /** 배 바깥 (하늘·바다) */
  Out = 0,
  /** 선체·바닥판 */
  Hull = 1,
  /** 방 사이 칸막이 */
  Wall = 2,
  /** 방 안 허공 (그림만, 못 걷는다) */
  Room = 3,
  /** 걷는 줄 */
  Floor = 4,
  /** 칸막이의 문 (걷는 줄) */
  Door = 5,
  /** 문 위쪽 (그림만) */
  DoorTop = 6,
  /** 사다리 (위아래로만 움직인다) */
  Ladder = 7,
}

/** 방 종류별 기본 이름 */
export const ROOM_NAMES: Record<RoomId, string> = {
  my_cabin: '내 선실',
  next_cabin: '옆 선실',
  corridor: '계단 복도',
  dining: '식당',
  kitchen: '주방',
  infirmary: '의무실',
  storage: '창고',
  lifeboat: '구명보트 갑판',
  lounge: '라운지',
  engine: '기관실',
  bridge: '조타실',
};

/** 같은 종류 방이 여러 개일 때 차례로 붙는 이름 */
const NAME_VARIANTS: Partial<Record<RoomId, string[]>> = {
  next_cabin: ['옆 선실', '건너편 선실', '끝 선실'],
  storage: ['창고', '화물칸'],
};

export type ContainerKind =
  | 'bed'
  | 'drawer'
  | 'wardrobe'
  | 'suitcase'
  | 'table'
  | 'bookshelf'
  | 'counter'
  | 'fridge'
  | 'cupboard'
  | 'shelf'
  | 'medcab'
  | 'cot'
  | 'crate'
  | 'ebox'
  | 'locker'
  | 'sofa'
  | 'toolbox'
  | 'chart'
  | 'boat';

/** 물건이 가구 안에 숨어 있을 확률 (나머지는 바닥에 보인다). 가구 40개 가운데 절반쯤에 뭔가 들어 있다 */
export const HIDDEN_CHANCE = 0.75;

/** 빈 가구는 척 보면 안다: 뒤지는 시간이 이만큼으로 준다 */
export const EMPTY_SEARCH = 0.5;

/** search: 뒤지는 데 걸리는 초 (1~2초) · w: 바닥 칸 수 · h: 그림 높이(칸) */
export const CONTAINERS: Record<ContainerKind, { name: string; label: string; search: number; w: number; h: number }> = {
  bed: { name: '침대 밑', label: '침대', search: 1.5, w: 2, h: 1 },
  drawer: { name: '서랍', label: '서랍', search: 1.0, w: 1, h: 1 },
  wardrobe: { name: '옷장', label: '옷장', search: 1.4, w: 1, h: 2 },
  suitcase: { name: '여행가방', label: '가방', search: 1.2, w: 1, h: 1 },
  table: { name: '테이블 밑', label: '탁자', search: 1.0, w: 2, h: 1 },
  bookshelf: { name: '책장', label: '책장', search: 1.6, w: 1, h: 2 },
  counter: { name: '바 카운터', label: '바', search: 1.2, w: 2, h: 1 },
  fridge: { name: '냉장고', label: '냉장', search: 1.2, w: 1, h: 2 },
  cupboard: { name: '찬장', label: '찬장', search: 1.3, w: 1, h: 2 },
  shelf: { name: '쓰러진 선반 아래', label: '선반', search: 2.0, w: 1, h: 1 },
  medcab: { name: '약장', label: '약장', search: 1.0, w: 1, h: 2 },
  cot: { name: '침상', label: '침상', search: 1.2, w: 2, h: 1 },
  crate: { name: '나무 상자', label: '상자', search: 1.5, w: 1, h: 1 },
  ebox: { name: '비상함', label: '비상', search: 1.0, w: 1, h: 1 },
  locker: { name: '사물함', label: '사물', search: 1.2, w: 1, h: 2 },
  sofa: { name: '소파 틈', label: '소파', search: 1.3, w: 2, h: 1 },
  toolbox: { name: '공구함', label: '공구', search: 1.2, w: 1, h: 1 },
  chart: { name: '해도 책상', label: '해도', search: 1.2, w: 1, h: 1 },
  boat: { name: '구명보트', label: '구명보트', search: 0, w: 4, h: 3 },
};

const ROOM_FURNITURE: Record<RoomId, ContainerKind[]> = {
  my_cabin: ['bed', 'drawer', 'wardrobe'],
  next_cabin: ['bed', 'suitcase', 'drawer'],
  dining: ['table', 'bookshelf'],
  kitchen: ['fridge', 'cupboard', 'shelf'],
  infirmary: ['medcab', 'cot', 'drawer'],
  // 창고는 상자 하나와 선반 하나: 상자 셋을 연달아 뒤져 허탕 치지 않게
  storage: ['crate', 'shelf'],
  corridor: ['ebox'],
  lifeboat: ['locker', 'locker'],
  lounge: ['sofa', 'counter', 'bookshelf'],
  engine: ['toolbox', 'locker', 'crate'],
  bridge: ['chart', 'locker'],
};

/** 방 최소 폭: 가구 + 사이 틈 + 사다리 자리 2칸 */
function minWidth(kind: RoomId): number {
  if (kind === 'corridor') return 5;
  const ks = ROOM_FURNITURE[kind];
  return ks.reduce((s, k) => s + CONTAINERS[k].w, 0) + ks.length - 1 + 2;
}

export interface Room {
  /** 판 안에서 고유한 키 */
  key: string;
  kind: RoomId;
  name: string;
  /** 0 = 맨 위 갑판 */
  deck: number;
  x0: number;
  x1: number;
  y0: number;
  /** 걷는 줄 */
  y1: number;
  /** 지붕 없는 바깥 */
  open?: boolean;
}

export interface Ladder {
  x: number;
  /** 위층 (머리가 이 층 걷는 줄에 닿는다) */
  top: number;
  /** 아래층 (발이 이 층 걷는 줄에 있다) */
  bottom: number;
}

export interface Furniture {
  fid: number;
  kind: ContainerKind;
  room: string;
  /** 바닥 칸 왼쪽 x */
  x: number;
  /** 걷는 줄 */
  y: number;
  w: number;
  h: number;
  contents: string[];
  searched: boolean;
}

export interface FloorItem {
  uid: number;
  id: string;
  x: number;
  y: number;
}

export interface ShipLayout {
  seed: string;
  tiles: T[];
  /** 칸마다 방 키 (벽·바닥판·문은 null) */
  roomOf: (string | null)[];
  rooms: Room[];
  ladders: Ladder[];
  furniture: Furniture[];
  floorItems: FloorItem[];
  start: { x: number; y: number };
  pet: 'dog' | 'cat';
  itemIds: string[];
  /** 굴뚝 왼쪽 x (그림만) */
  funnelX: number;
}

export const idx = (x: number, y: number) => y * W + x;

/** 줄별 선체 바깥 가장자리 (좌·우 x). 뱃머리(오른쪽)는 아래로 갈수록 좁아진다 */
const HULL_SPAN: Record<number, [number, number]> = {
  5: [1, 46],
  6: [1, 46],
  7: [1, 46],
  8: [1, 46],
  9: [1, 46],
  10: [1, 45],
  11: [1, 45],
  12: [1, 45],
  13: [1, 45],
  14: [2, 44],
  15: [2, 44],
  16: [2, 44],
  17: [3, 43],
  18: [5, 41],
  19: [8, 37],
};

/** 층별 방 안쪽 x 범위 (A~C데크) */
const DECK_SPAN: Record<number, [number, number]> = {
  1: [2, 45],
  2: [2, 44],
  3: [4, 41],
};

/** 갑판: 바깥 갑판 x 2~35, 칸막이 36, 조타실 37~44, 앞벽 45 */
const BRIDGE = { x0: 37, x1: 44 };

export function ladderEnds(l: Ladder): { head: { x: number; y: number }; foot: { x: number; y: number } } {
  return { head: { x: l.x, y: WALK_ROWS[l.top] }, foot: { x: l.x, y: WALK_ROWS[l.bottom] } };
}

export function generateShip(seed: string, difficulty: Difficulty): ShipLayout {
  for (let attempt = 0; attempt < 40; attempt++) {
    const layout = tryGenerate(seed, attempt, difficulty);
    if (layout) return layout;
  }
  throw new Error('ship generation failed');
}

function tryGenerate(seed: string, attempt: number, difficulty: Difficulty): ShipLayout | null {
  const rng = new Rng(`${seed}:ship:${attempt}`);
  const tiles: T[] = new Array(W * H).fill(T.Out);
  const roomOf: (string | null)[] = new Array(W * H).fill(null);
  const set = (x: number, y: number, t: T, room: string | null = null) => {
    tiles[idx(x, y)] = t;
    roomOf[idx(x, y)] = room;
  };

  // 선체
  for (const [ys, [a, b]] of Object.entries(HULL_SPAN)) {
    for (let x = a; x <= b; x++) set(x, Number(ys), T.Hull);
  }
  // 조타실 지붕과 앞벽
  for (let x = BRIDGE.x0 - 1; x <= BRIDGE.x1 + 1; x++) set(x, 1, T.Hull);
  for (let y = 2; y <= 4; y++) set(BRIDGE.x1 + 1, y, T.Hull);

  const rooms: Room[] = [];
  const nameCount: Partial<Record<RoomId, number>> = {};
  const nameFor = (kind: RoomId) => {
    const n = nameCount[kind] ?? 0;
    nameCount[kind] = n + 1;
    const list = NAME_VARIANTS[kind];
    return list ? list[Math.min(n, list.length - 1)] : ROOM_NAMES[kind];
  };
  const fillRoom = (r: Room) => {
    rooms.push(r);
    for (let y = r.y0; y <= r.y1; y++) {
      for (let x = r.x0; x <= r.x1; x++) set(x, y, y === r.y1 ? T.Floor : T.Room, r.key);
    }
  };
  const partition = (x: number, y0: number, y1: number) => {
    for (let y = y0; y <= y1; y++) set(x, y, y === y1 ? T.Door : y === y1 - 1 ? T.DoorTop : T.Wall);
  };

  // 갑판: 바깥 갑판 + 조타실
  fillRoom({ key: 'deck', kind: 'lifeboat', name: ROOM_NAMES.lifeboat, deck: 0, x0: 2, x1: BRIDGE.x0 - 2, y0: 2, y1: 4, open: true });
  partition(BRIDGE.x0 - 1, 2, 4);
  fillRoom({ key: 'bridge', kind: 'bridge', name: ROOM_NAMES.bridge, deck: 0, x0: BRIDGE.x0, x1: BRIDGE.x1, y0: 2, y1: 4 });

  // A~C데크 방 배치. C데크(맨 아래)는 기관실·창고가 고정이고 나머지는 무작위.
  const cap: Record<number, number> = { 1: 4, 2: 4, 3: 3 };
  const deckKinds: Record<number, RoomId[]> = { 1: [], 2: [], 3: ['engine', 'storage'] };
  const free = (d: number) => cap[d] - deckKinds[d].length;
  deckKinds[rng.chance(0.5) ? 2 : 3].push('my_cabin');
  deckKinds[rng.pick([1, 2, 3].filter((d) => free(d) >= 2))].push('dining', 'kitchen');
  deckKinds[rng.chance(0.7) ? 1 : rng.pick([1, 2].filter((d) => free(d) >= 1))].push('lounge');
  const slots: number[] = [];
  for (const d of [1, 2, 3]) for (let i = 0; i < free(d); i++) slots.push(d);
  rng.shuffle(slots);
  const rest: RoomId[] = rng.shuffle(['next_cabin', 'next_cabin', 'next_cabin', 'infirmary', 'storage']);
  slots.forEach((d, i) => deckKinds[d].push(rest[i]));

  for (const d of [1, 2, 3]) {
    const order = rng.shuffle([...deckKinds[d]]);
    order.splice(rng.int(1, order.length - 1), 0, 'corridor');
    const [sx0, sx1] = DECK_SPAN[d];
    const total = sx1 - sx0 + 1 - (order.length - 1);
    const widths = order.map(minWidth);
    let extra = total - widths.reduce((a, b) => a + b, 0);
    if (extra < 0) return null;
    while (extra > 0) {
      const i = rng.int(0, widths.length - 1);
      if (order[i] === 'corridor' && widths[i] >= 7) continue;
      widths[i]++;
      extra--;
    }
    const y1 = WALK_ROWS[d];
    let x = sx0;
    order.forEach((kind, i) => {
      const key = `d${d}r${i}`;
      fillRoom({ key, kind, name: nameFor(kind), deck: d, x0: x, x1: x + widths[i] - 1, y0: y1 - 2, y1 });
      x += widths[i];
      if (i < order.length - 1) partition(x, y1 - 2, y1);
      x++;
    });
  }

  const roomBy = (key: string) => rooms.find((r) => r.key === key)!;

  // 사다리: 층 사이마다 두 개 (하나는 아래층 계단 복도, 하나는 멀리 떨어진 곳)
  const ladders: Ladder[] = [];
  const ends = new Set<number>(); // 사다리 머리·발 칸
  const endOk = (x: number, y: number) => {
    for (let dx = -1; dx <= 1; dx++) if (ends.has(idx(x + dx, y))) return false;
    return true;
  };
  const addLadder = (x: number, d: number) => {
    ladders.push({ x, top: d - 1, bottom: d });
    const lo = WALK_ROWS[d];
    for (let y = lo - 3; y < lo; y++) set(x, y, T.Ladder, y === lo - 3 ? null : roomOf[idx(x, y)]);
    ends.add(idx(x, lo));
    ends.add(idx(x, WALK_ROWS[d - 1]));
  };
  for (const d of [1, 2, 3]) {
    const up = WALK_ROWS[d - 1];
    const lo = WALK_ROWS[d];
    const ok = (x: number) =>
      tiles[idx(x, up)] === T.Floor && tiles[idx(x, lo)] === T.Floor && endOk(x, up) && endOk(x, lo) && x > 2 && x < W - 3;
    const hall = rooms.find((r) => r.deck === d && r.kind === 'corridor')!;
    const mainC: number[] = [];
    for (let x = hall.x0 + 1; x <= hall.x1 - 1; x++) if (ok(x)) mainC.push(x);
    if (!mainC.length) return null;
    const main = rng.pick(mainC);
    addLadder(main, d);
    const otherC: number[] = [];
    for (let x = 3; x < W - 3; x++) if (ok(x) && Math.abs(x - main) >= 10) otherC.push(x);
    if (otherC.length) addLadder(rng.pick(otherC), d);
  }

  // 가구
  const furniture: Furniture[] = [];
  const furnTiles = new Set<number>();
  let fid = 1;
  const placeFurn = (r: Room, kind: ContainerKind): boolean => {
    const { w, h } = CONTAINERS[kind];
    const y = r.y1;
    const cands: number[] = [];
    for (let x = r.x0; x + w - 1 <= r.x1; x++) {
      let ok = true;
      for (let dx = -1; dx <= w && ok; dx++) {
        const i = idx(x + dx, y);
        if (furnTiles.has(i)) ok = false;
        if (dx >= 0 && dx < w && (ends.has(i) || tiles[i] !== T.Floor)) ok = false;
      }
      if (ok) cands.push(x);
    }
    if (!cands.length) return false;
    const x = rng.pick(cands);
    furniture.push({ fid: fid++, kind, room: r.key, x, y, w, h, contents: [], searched: kind === 'boat' });
    for (let dx = 0; dx < w; dx++) furnTiles.add(idx(x + dx, y));
    return true;
  };
  // 구명보트: 바깥 갑판 어딘가 (판마다 위치가 바뀐다)
  if (!placeFurn(roomBy('deck'), 'boat')) return null;
  for (const r of rooms) {
    for (const k of ROOM_FURNITURE[r.kind]) if (!placeFurn(r, k)) return null;
  }
  // 굴뚝: 바깥 갑판에서 구명보트와 겹치지 않는 곳
  const boat = furniture.find((f) => f.kind === 'boat')!;
  const funnelC: number[] = [];
  for (let x = 4; x <= BRIDGE.x0 - 6; x++) {
    const clear = [0, 1, 2].every((dx) => !ends.has(idx(x + dx, WALK_ROWS[0])));
    if (clear && (x + 2 < boat.x - 1 || x > boat.x + boat.w)) funnelC.push(x);
  }
  const funnelX = funnelC.length ? rng.pick(funnelC) : 4;

  // 시작 위치: 내 선실 가운데에 가장 가까운 빈 칸
  const cab = rooms.find((r) => r.kind === 'my_cabin')!;
  const mid = (cab.x0 + cab.x1) / 2;
  const startC: number[] = [];
  for (let x = cab.x0; x <= cab.x1; x++) {
    const i = idx(x, cab.y1);
    if (!furnTiles.has(i) && !ends.has(i)) startC.push(x);
  }
  if (!startC.length) return null;
  startC.sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid));
  const start = { x: startC[0], y: cab.y1 };

  // 연결성 검사: 시작점에서 모든 걷는 칸에 갈 수 있어야 한다
  const walk = (i: number) => tiles[i] === T.Floor || tiles[i] === T.Door || tiles[i] === T.Ladder;
  const reach = bfsAll(start, walk);
  for (let i = 0; i < W * H; i++) if (walk(i) && !reach.has(i)) return null;

  // 물건 배치
  const count = difficulty === 'easy' ? rng.int(28, 30) : difficulty === 'hard' ? rng.int(22, 25) : difficulty === 'survivalist' ? rng.int(19, 21) : rng.int(25, 28);
  const itemIds = chooseItems(rng, count);
  const floorItems: FloorItem[] = [];
  let uid = 1;
  const occupied = new Set<number>([idx(start.x, start.y)]);
  const containersIn = (key: string) => furniture.filter((f) => f.room === key && f.kind !== 'boat');
  const freeFloor = (r: Room) => {
    const out: { x: number; y: number }[] = [];
    for (let x = r.x0; x <= r.x1; x++) {
      const i = idx(x, r.y1);
      if (tiles[i] !== T.Floor || furnTiles.has(i) || ends.has(i) || occupied.has(i)) continue;
      out.push({ x, y: r.y1 });
    }
    return out;
  };
  const placeItem = (id: string, prefer: RoomId[], hiddenChance: number, depth = 0): string => {
    const pref = rooms.filter((r) => prefer.includes(r.kind));
    const r = rng.chance(0.7) && pref.length ? rng.pick(pref) : rng.pick(rooms);
    const conts = containersIn(r.key).filter((f) => f.contents.length < 2);
    if (conts.length && (rng.chance(hiddenChance) || depth > 6)) {
      // 빈 가구부터 채운다: 한 상자에 둘이 몰리고 옆 상자 셋이 허탕인 배보다, 뒤질수록 뭔가 나오는 배가 낫다
      const empty = conts.filter((f) => f.contents.length === 0);
      rng.pick(empty.length ? empty : conts).contents.push(id);
      return r.key;
    }
    const fl = freeFloor(r);
    if (fl.length === 0) return placeItem(id, [], hiddenChance, depth + 1);
    const spot = rng.pick(fl);
    occupied.add(idx(spot.x, spot.y));
    floorItems.push({ uid: uid++, id, x: spot.x, y: spot.y });
    return r.key;
  };
  const placedRoom: Record<string, string> = {};
  for (const id of itemIds) placedRoom[id] = placeItem(id, content.itemMap[id].rooms, HIDDEN_CHANCE);
  // 필수품(물·불·식량)이 한 방에 몰리지 않게
  for (const tag of ['water', 'fire', 'food'] as const) {
    const ids = itemIds.filter((id) => content.itemMap[id].tag === tag);
    const used = new Set(ids.map((id) => placedRoom[id]));
    if (ids.length >= 2 && used.size === 1) {
      const moveId = ids[0];
      removePlaced(moveId, furniture, floorItems, occupied);
      const otherKinds = [...new Set(rooms.filter((r) => !used.has(r.key)).map((r) => r.kind))];
      placedRoom[moveId] = placeItem(moveId, otherKinds, HIDDEN_CHANCE);
    }
  }

  // 반려동물 (판마다 둘 중 하나)
  const pet: 'dog' | 'cat' = rng.chance(0.5) ? 'dog' : 'cat';
  if (pet === 'dog') {
    const hall = rooms.find((r) => r.deck === cab.deck && r.kind === 'corridor')!;
    const r = rng.chance(0.6) ? cab : hall;
    const conts = containersIn(r.key);
    const fl = freeFloor(r);
    if ((r === cab && rng.chance(0.3)) || fl.length === 0) {
      // 겁먹고 침대 밑에 숨었다
      (conts.find((f) => f.kind === 'bed') ?? conts[0]).contents.push('dog');
    } else {
      const spot = rng.pick(fl);
      occupied.add(idx(spot.x, spot.y));
      floorItems.push({ uid: uid++, id: 'dog', x: spot.x, y: spot.y });
    }
  } else {
    const catRooms = rooms.filter((r) => (['my_cabin', 'next_cabin', 'dining', 'kitchen', 'infirmary', 'storage', 'lounge'] as RoomId[]).includes(r.kind));
    rng.pick(containersIn(rng.pick(catRooms).key)).contents.push('cat');
  }

  return { seed, tiles, roomOf, rooms, ladders, furniture, floorItems, start, pet, itemIds, funnelX };
}

function removePlaced(id: string, furniture: Furniture[], floor: FloorItem[], occupied: Set<number>) {
  for (const f of furniture) {
    const i = f.contents.indexOf(id);
    if (i >= 0) {
      f.contents.splice(i, 1);
      return;
    }
  }
  const fi = floor.findIndex((f) => f.id === id);
  if (fi >= 0) {
    occupied.delete(idx(floor[fi].x, floor[fi].y));
    floor.splice(fi, 1);
  }
}

function chooseItems(rng: Rng, count: number): string[] {
  const pool = content.items.filter((i) => i.tag !== 'pet' && !i.craftOnly);
  const byTag = (tag: ItemDef['tag']) => rng.shuffle(pool.filter((i) => i.tag === tag).map((i) => i.id));
  const chosen = new Set<string>();
  const take = (ids: string[], n: number) => ids.slice(0, n).forEach((id) => chosen.add(id));
  take(byTag('water'), 2);
  take(byTag('fire'), 2);
  take(byTag('food'), 3);
  take(byTag('signal'), 1);
  take(byTag('medical'), 1);
  take(byTag('shelter'), 1);
  const rest = rng.shuffle(pool.map((i) => i.id).filter((id) => !chosen.has(id)));
  for (const id of rest) {
    if (chosen.size >= count) break;
    chosen.add(id);
  }
  return [...chosen];
}

export function neighbors(x: number, y: number): { x: number; y: number }[] {
  const out = [
    { x, y: y - 1 },
    { x, y: y + 1 },
    { x: x - 1, y },
    { x: x + 1, y },
  ];
  return out.filter((p) => p.x >= 0 && p.y >= 0 && p.x < W && p.y < H);
}

export function bfsAll(start: { x: number; y: number }, walk: (i: number) => boolean): Set<number> {
  const seen = new Set<number>([idx(start.x, start.y)]);
  const q = [start];
  while (q.length) {
    const c = q.shift()!;
    for (const n of neighbors(c.x, c.y)) {
      const i = idx(n.x, n.y);
      if (seen.has(i) || !walk(i)) continue;
      seen.add(i);
      q.push(n);
    }
  }
  return seen;
}

export function findPath(
  from: { x: number; y: number },
  goal: (x: number, y: number) => boolean,
  walk: (i: number) => boolean,
): { x: number; y: number }[] | null {
  const startI = idx(from.x, from.y);
  const prev = new Map<number, number>([[startI, -1]]);
  const q = [from];
  while (q.length) {
    const c = q.shift()!;
    const ci = idx(c.x, c.y);
    if (goal(c.x, c.y)) {
      const path: { x: number; y: number }[] = [];
      let i = ci;
      while (i !== startI) {
        path.unshift({ x: i % W, y: Math.floor(i / W) });
        i = prev.get(i)!;
      }
      return path;
    }
    for (const n of neighbors(c.x, c.y)) {
      const i = idx(n.x, n.y);
      if (prev.has(i) || !walk(i)) continue;
      prev.set(i, ci);
      q.push(n);
    }
  }
  return null;
}
