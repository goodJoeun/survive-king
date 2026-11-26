/**
 * 준비 단계 맵 생성 (순수 함수, 시드 난수).
 * 기울어지는 크루즈선 한 층 = 방 8개. 방 배치·문 위치·물건 위치가 판마다 바뀐다.
 *
 *   y 0      ── 선체 ──
 *   y 1~4    구명보트 승강장 (갑판, 맨 위 = 가장 높은 곳, 끝까지 잠기지 않는다)
 *   y 5      벽 (가운데 복도 입구)
 *   y 6~10   L2: 왼쪽 방 | 복도 | 오른쪽 방
 *   y 11     벽
 *   y 12~16  L1
 *   y 17     벽
 *   y 18~22  L0 (가장 낮은 곳, 먼저 잠긴다)
 *   y 23     ── 선체 ──
 */
import { content } from '../content';
import type { Difficulty, ItemDef, RoomId } from '../content/types';
import { Rng } from '../core/rng';

export const W = 17;
export const H = 24;

export const enum T {
  Sea = 0,
  Wall = 1,
  Floor = 2,
  Door = 3,
}

export const ROOM_NAMES: Record<RoomId, string> = {
  my_cabin: '내 선실',
  next_cabin: '옆 선실',
  corridor: '복도',
  dining: '식당',
  kitchen: '주방',
  infirmary: '의무실',
  storage: '갑판 창고',
  lifeboat: '구명보트 승강장',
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
  | 'boat';

/** search: 뒤지는 데 걸리는 초 (1~2초) */
export const CONTAINERS: Record<ContainerKind, { name: string; label: string; search: number }> = {
  bed: { name: '침대 밑', label: '침대', search: 1.5 },
  drawer: { name: '서랍', label: '서랍', search: 1.0 },
  wardrobe: { name: '옷장', label: '옷장', search: 1.4 },
  suitcase: { name: '여행가방', label: '가방', search: 1.2 },
  table: { name: '테이블 밑', label: '탁자', search: 1.0 },
  bookshelf: { name: '책장', label: '책장', search: 1.6 },
  counter: { name: '바 카운터', label: '바', search: 1.2 },
  fridge: { name: '냉장고', label: '냉장', search: 1.2 },
  cupboard: { name: '찬장', label: '찬장', search: 1.3 },
  shelf: { name: '쓰러진 선반 아래', label: '선반', search: 2.0 },
  medcab: { name: '약장', label: '약장', search: 1.0 },
  cot: { name: '침상', label: '침상', search: 1.2 },
  crate: { name: '나무 상자', label: '상자', search: 1.5 },
  ebox: { name: '복도 비상함', label: '비상', search: 1.0 },
  locker: { name: '사물함', label: '사물', search: 1.2 },
  boat: { name: '구명보트', label: '구명보트', search: 0 },
};

const ROOM_FURNITURE: Record<RoomId, ContainerKind[]> = {
  my_cabin: ['bed', 'drawer', 'wardrobe'],
  next_cabin: ['bed', 'drawer', 'suitcase'],
  dining: ['table', 'table', 'bookshelf', 'counter'],
  kitchen: ['fridge', 'cupboard', 'shelf'],
  infirmary: ['medcab', 'cot', 'drawer'],
  storage: ['crate', 'crate', 'crate', 'shelf'],
  corridor: ['ebox', 'ebox'],
  lifeboat: ['locker', 'locker'],
};

export interface RoomRect {
  id: RoomId;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** 0 = 가장 낮음 (먼저 잠김), 3 = 갑판 */
  level: number;
}

export interface Furniture {
  fid: number;
  kind: ContainerKind;
  room: RoomId;
  x: number;
  y: number;
  w: number;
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
  roomOf: (RoomId | null)[];
  rooms: RoomRect[];
  furniture: Furniture[];
  floorItems: FloorItem[];
  start: { x: number; y: number };
  pet: 'dog' | 'cat';
  itemIds: string[];
}

export const idx = (x: number, y: number) => y * W + x;

/** 침수 단계별로 잠기는 줄 (y 이상) */
export const FLOOD_ROWS = [99, 21, 17, 11];

export function generateShip(seed: string, difficulty: Difficulty): ShipLayout {
  for (let attempt = 0; attempt < 30; attempt++) {
    const layout = tryGenerate(seed, attempt, difficulty);
    if (layout) return layout;
  }
  throw new Error('ship generation failed');
}

function tryGenerate(seed: string, attempt: number, difficulty: Difficulty): ShipLayout | null {
  const rng = new Rng(`${seed}:ship:${attempt}`);
  const tiles: T[] = new Array(W * H).fill(T.Sea);
  const roomOf: (RoomId | null)[] = new Array(W * H).fill(null);
  const set = (x: number, y: number, t: T, room: RoomId | null = null) => {
    tiles[idx(x, y)] = t;
    roomOf[idx(x, y)] = room;
  };

  // 선체 외벽
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) set(x, y, T.Wall);

  const rooms: RoomRect[] = [];
  // 갑판
  rooms.push({ id: 'lifeboat', x0: 1, y0: 1, x1: 15, y1: 4, level: 3 });
  // 복도
  rooms.push({ id: 'corridor', x0: 7, y0: 6, x1: 9, y1: 22, level: 0 });

  // 방 배치: 선실 두 개는 같은 층(L0 또는 L1), 나머지는 무작위
  const slots = [
    { level: 2, side: 'L' },
    { level: 2, side: 'R' },
    { level: 1, side: 'L' },
    { level: 1, side: 'R' },
    { level: 0, side: 'L' },
    { level: 0, side: 'R' },
  ] as const;
  const cabinLevel = rng.chance(0.6) ? 0 : 1;
  const cabinSides = rng.chance(0.5) ? (['L', 'R'] as const) : (['R', 'L'] as const);
  const others: RoomId[] = rng.shuffle(['dining', 'kitchen', 'infirmary', 'storage']);
  const levelY: Record<number, number> = { 2: 6, 1: 12, 0: 18 };
  for (const slot of slots) {
    let id: RoomId;
    if (slot.level === cabinLevel) id = slot.side === cabinSides[0] ? 'my_cabin' : 'next_cabin';
    else id = others.shift()!;
    const x0 = slot.side === 'L' ? 1 : 11;
    const y0 = levelY[slot.level];
    rooms.push({ id, x0, y0, x1: x0 + 4, y1: y0 + 4, level: slot.level });
  }

  for (const r of rooms) {
    for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) set(x, y, T.Floor, r.id);
  }
  // 복도 입구 (갑판 ↔ 복도)
  for (let x = 7; x <= 9; x++) set(x, 5, T.Door, 'corridor');

  const room = (id: RoomId) => rooms.find((r) => r.id === id)!;
  const doors: { x: number; y: number }[] = [];
  const door = (x: number, y: number, r: RoomId) => {
    set(x, y, T.Door, r);
    doors.push({ x, y });
  };
  // 방 ↔ 복도 문
  for (const r of rooms) {
    if (r.id === 'lifeboat' || r.id === 'corridor') continue;
    const dx = r.x0 === 1 ? 6 : 10;
    door(dx, rng.int(r.y0 + 1, r.y1 - 1), r.id);
  }
  // 위아래 방 연결 문 (가끔)
  for (const side of [1, 11]) {
    for (const wallY of [11, 17]) {
      if (rng.chance(0.4)) {
        const upper = rooms.find((r) => r.x0 === side && r.y1 === wallY - 1)!;
        door(rng.int(side + 1, side + 3), wallY, upper.id);
      }
    }
    // L2 방 ↔ 갑판
    if (rng.chance(0.35)) {
      const top = rooms.find((r) => r.x0 === side && r.y0 === 6)!;
      door(rng.int(side + 1, side + 3), 5, top.id);
    }
  }

  // 가구 배치
  const furniture: Furniture[] = [];
  const blocked = new Set<number>();
  let fid = 1;
  // 구명보트 (갑판 맨 위 가운데, 5칸)
  furniture.push({ fid: fid++, kind: 'boat', room: 'lifeboat', x: 6, y: 1, w: 5, contents: [], searched: true });
  for (let x = 6; x <= 10; x++) blocked.add(idx(x, 1));

  const nearDoor = (x: number, y: number) => doors.some((d) => Math.abs(d.x - x) + Math.abs(d.y - y) <= 1) || (y === 6 && x >= 7 && x <= 9);
  for (const r of rooms) {
    const kinds = ROOM_FURNITURE[r.id];
    // 벽에 붙은 칸 후보
    const cands: { x: number; y: number }[] = [];
    for (let y = r.y0; y <= r.y1; y++) {
      for (let x = r.x0; x <= r.x1; x++) {
        let edge: boolean;
        if (r.id === 'corridor') edge = x === 7 || x === 9;
        else if (r.id === 'lifeboat') edge = y === 1 && (x <= 4 || x >= 12);
        else edge = x === r.x0 || x === r.x1 || y === r.y0 || y === r.y1;
        if (!edge || nearDoor(x, y) || blocked.has(idx(x, y))) continue;
        cands.push({ x, y });
      }
    }
    rng.shuffle(cands);
    let placed = 0;
    for (const c of cands) {
      if (placed >= kinds.length) break;
      // 가구끼리 붙지 않게 (통로 확보)
      if (furniture.some((f) => Math.abs(f.x - c.x) + Math.abs(f.y - c.y) < 2 && f.kind !== 'boat')) continue;
      furniture.push({ fid: fid++, kind: kinds[placed], room: r.id, x: c.x, y: c.y, w: 1, contents: [], searched: false });
      blocked.add(idx(c.x, c.y));
      placed++;
    }
  }

  // 시작 위치: 내 선실 가운데
  const cab = room('my_cabin');
  const start = { x: cab.x0 + 2, y: cab.y0 + 2 };
  if (blocked.has(idx(start.x, start.y))) return null;

  // 연결성 검사: 시작점에서 모든 바닥 칸과 구명보트 앞까지 갈 수 있어야 한다
  const walk = (i: number) => (tiles[i] === T.Floor || tiles[i] === T.Door) && !blocked.has(i);
  const reach = bfsAll(start, walk);
  for (let i = 0; i < W * H; i++) {
    if (walk(i) && !reach.has(i)) return null;
  }
  for (const f of furniture) {
    const adj = neighbors(f.x, f.y, f.w).some((n) => reach.has(idx(n.x, n.y)));
    if (!adj) return null;
  }

  // 물건 배치
  const count = difficulty === 'easy' ? rng.int(23, 25) : difficulty === 'hard' ? rng.int(20, 22) : rng.int(21, 24);
  const itemIds = chooseItems(rng, count);
  const floorItems: FloorItem[] = [];
  let uid = 1;
  const occupied = new Set<number>([idx(start.x, start.y)]);
  const containersIn = (rid: RoomId) => furniture.filter((f) => f.room === rid && f.kind !== 'boat');
  const freeFloor = (rid: RoomId) => {
    const r = room(rid);
    const out: { x: number; y: number }[] = [];
    for (let y = r.y0; y <= r.y1; y++) {
      for (let x = r.x0; x <= r.x1; x++) {
        const i = idx(x, y);
        if (tiles[i] !== T.Floor || blocked.has(i) || occupied.has(i)) continue;
        if (rid === 'lifeboat' && y <= 2 && x >= 5 && x <= 11) continue; // 보트 앞은 비워 둔다
        out.push({ x, y });
      }
    }
    return out;
  };
  const allRooms: RoomId[] = ['my_cabin', 'next_cabin', 'corridor', 'dining', 'kitchen', 'infirmary', 'storage', 'lifeboat'];
  const placeItem = (id: string, preferRooms: RoomId[], hiddenChance: number): RoomId => {
    const rid = rng.chance(0.7) && preferRooms.length ? rng.pick(preferRooms) : rng.pick(allRooms);
    const conts = containersIn(rid).filter((f) => f.contents.length < 2);
    if (conts.length && rng.chance(hiddenChance)) {
      rng.pick(conts).contents.push(id);
      return rid;
    }
    const free = freeFloor(rid);
    if (free.length === 0) {
      if (conts.length) {
        rng.pick(conts).contents.push(id);
        return rid;
      }
      return placeItem(id, [], hiddenChance);
    }
    const spot = rng.pick(free);
    occupied.add(idx(spot.x, spot.y));
    floorItems.push({ uid: uid++, id, x: spot.x, y: spot.y });
    return rid;
  };
  const placedRoom: Record<string, RoomId> = {};
  for (const id of itemIds) {
    placedRoom[id] = placeItem(id, content.itemMap[id].rooms, 0.55);
  }
  // 필수품(물·불·식량)이 한 방에 몰리지 않게
  for (const tag of ['water', 'fire', 'food'] as const) {
    const ids = itemIds.filter((id) => content.itemMap[id].tag === tag);
    const roomsUsed = new Set(ids.map((id) => placedRoom[id]));
    if (ids.length >= 2 && roomsUsed.size === 1) {
      const moveId = ids[0];
      removePlaced(moveId, furniture, floorItems, occupied);
      const other = allRooms.filter((r) => !roomsUsed.has(r));
      placedRoom[moveId] = placeItem(moveId, other, 0.55);
    }
  }

  // 반려동물 (판마다 둘 중 하나)
  const pet: 'dog' | 'cat' = rng.chance(0.5) ? 'dog' : 'cat';
  if (pet === 'dog') {
    const rid: RoomId = rng.chance(0.6) ? 'my_cabin' : 'corridor';
    const conts = containersIn(rid);
    if (rid === 'my_cabin' && conts.length && rng.chance(0.3)) {
      // 겁먹고 침대 밑에 숨었다
      (conts.find((f) => f.kind === 'bed') ?? conts[0]).contents.push('dog');
    } else {
      const free = freeFloor(rid);
      const spot = rng.pick(free);
      occupied.add(idx(spot.x, spot.y));
      floorItems.push({ uid: uid++, id: 'dog', x: spot.x, y: spot.y });
    }
  } else {
    const rid = rng.pick<RoomId>(['my_cabin', 'next_cabin', 'dining', 'kitchen', 'infirmary', 'storage']);
    const conts = containersIn(rid);
    rng.pick(conts).contents.push('cat');
  }

  return { seed, tiles, roomOf, rooms, furniture, floorItems, start, pet, itemIds };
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
  const pool = content.items.filter((i) => i.tag !== 'pet');
  const byTag = (tag: ItemDef['tag']) => rng.shuffle(pool.filter((i) => i.tag === tag).map((i) => i.id));
  const chosen = new Set<string>();
  const take = (ids: string[], n: number) => ids.slice(0, n).forEach((id) => chosen.add(id));
  take(byTag('water'), 2);
  take(byTag('fire'), 2);
  take(byTag('food'), 3);
  take(byTag('signal'), 1);
  take(byTag('medical'), 1);
  const rest = rng.shuffle(pool.map((i) => i.id).filter((id) => !chosen.has(id)));
  for (const id of rest) {
    if (chosen.size >= count) break;
    chosen.add(id);
  }
  return [...chosen];
}

export function neighbors(x: number, y: number, w = 1): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (let dx = 0; dx < w; dx++) {
    out.push({ x: x + dx, y: y - 1 }, { x: x + dx, y: y + 1 });
  }
  out.push({ x: x - 1, y }, { x: x + w, y });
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
