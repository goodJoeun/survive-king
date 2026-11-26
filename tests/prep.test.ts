import { describe, expect, it } from 'vitest';
import { PrepSim, PREP_SECONDS } from '../src/prep/prepSim';
import { CONTAINERS, H, T, W, WALK_ROWS, findPath, generateShip, idx, ladderEnds } from '../src/prep/shipGen';
import { content } from '../src/content';

const DIFFS = ['easy', 'normal', 'hard'] as const;

/** 시작점에서 가장 가까운 안 가 본 방을 차례로 들른 뒤 구명보트까지 가는 칸 수 (가로, 세로) */
function tourSteps(sim: PrepSim): { flat: number; climb: number } {
  const { layout } = sim;
  let pos = { ...layout.start };
  const left = new Set(layout.rooms.map((r) => r.key));
  left.delete(layout.roomOf[idx(pos.x, pos.y)]!);
  let flat = 0;
  let climb = 0;
  const walkTo = (goal: (x: number, y: number) => boolean) => {
    const p = findPath(pos, goal, sim.walkable)!;
    let prev = pos;
    for (const s of p) {
      if (s.y !== prev.y) climb++;
      else flat++;
      const k = layout.roomOf[idx(s.x, s.y)];
      if (k) left.delete(k);
      prev = s;
    }
    pos = p.length ? p[p.length - 1] : pos;
  };
  while (left.size) walkTo((x, y) => left.has(layout.roomOf[idx(x, y)] ?? ''));
  const boat = layout.furniture.find((f) => f.kind === 'boat')!;
  walkTo((x, y) => y === boat.y && x >= boat.x && x < boat.x + boat.w);
  return { flat, climb };
}

describe('준비 단계: 배 생성 (옆에서 본 단면)', () => {
  it('시드가 같으면 같은 배, 다르면 다른 배', () => {
    const a = generateShip('SEED-A', 'normal');
    const b = generateShip('SEED-A', 'normal');
    const c = generateShip('SEED-B', 'normal');
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(JSON.stringify(a)).not.toBe(JSON.stringify(c));
  });

  it('200개 시드: 방 16개, 물건 22~30개, 필수품 포함, 모든 칸이 이어져 있다', () => {
    for (let i = 0; i < 200; i++) {
      const diff = DIFFS[i % 3];
      const ship = generateShip(`GEN${i}`, diff);
      expect(W).toBe(48);
      expect(ship.rooms.length).toBe(16);
      expect(new Set(ship.rooms.map((r) => r.key)).size).toBe(16);
      const kinds = new Set(ship.rooms.map((r) => r.kind));
      for (const k of ['my_cabin', 'next_cabin', 'corridor', 'dining', 'kitchen', 'infirmary', 'storage', 'lifeboat', 'lounge', 'engine', 'bridge'] as const) {
        expect(kinds.has(k)).toBe(true);
      }
      expect(ship.rooms.filter((r) => r.kind === 'my_cabin').length).toBe(1);
      // 층마다 걷는 줄은 하나, 방은 바닥 한 줄 위에 두 줄 더
      for (const r of ship.rooms) {
        expect(r.y1).toBe(WALK_ROWS[r.deck]);
        expect(r.y1 - r.y0).toBe(2);
      }
      const [lo, hi] = diff === 'easy' ? [28, 30] : diff === 'hard' ? [22, 25] : [25, 28];
      expect(ship.itemIds.length).toBeGreaterThanOrEqual(lo);
      expect(ship.itemIds.length).toBeLessThanOrEqual(hi);
      const tags = ship.itemIds.map((id) => content.itemMap[id].tag);
      expect(tags.filter((t) => t === 'water').length).toBeGreaterThanOrEqual(2);
      expect(tags.filter((t) => t === 'fire').length).toBeGreaterThanOrEqual(2);
      expect(tags.filter((t) => t === 'food').length).toBeGreaterThanOrEqual(3);
      // 모든 물건이 실제로 배 어딘가에 있다
      const placed = [...ship.floorItems.map((f) => f.id), ...ship.furniture.flatMap((f) => f.contents)].filter((id) => id !== 'dog' && id !== 'cat');
      expect(placed.sort()).toEqual([...ship.itemIds].sort());
      const pets = [...ship.floorItems.map((f) => f.id), ...ship.furniture.flatMap((f) => f.contents)].filter((id) => id === 'dog' || id === 'cat');
      expect(pets).toEqual([ship.pet]);
      // 바닥 물건은 걷는 줄 위, 가구·사다리 끝과 겹치지 않는다
      const ends = new Set(ship.ladders.flatMap((l) => Object.values(ladderEnds(l)).map((p) => idx(p.x, p.y))));
      for (const it of ship.floorItems) {
        expect(ship.tiles[idx(it.x, it.y)]).toBe(T.Floor);
        expect(ends.has(idx(it.x, it.y))).toBe(false);
        expect(ship.furniture.some((f) => f.y === it.y && it.x >= f.x && it.x < f.x + f.w)).toBe(false);
      }
      // 층 사이마다 사다리가 있다
      for (const d of [1, 2, 3]) expect(ship.ladders.some((l) => l.bottom === d && l.top === d - 1)).toBe(true);
      // 구명보트는 맨 위 바깥 갑판에 하나
      const boats = ship.furniture.filter((f) => f.kind === 'boat');
      expect(boats.length).toBe(1);
      expect(boats[0].room).toBe('deck');
      expect(boats[0].y).toBe(WALK_ROWS[0]);
      expect(CONTAINERS[boats[0].kind].label).toBe('구명보트');
      // 시작점에서 모든 걷는 칸에 갈 수 있다 (막히는 곳이 없다)
      const sim = new PrepSim(`GEN${i}`, diff);
      expect(ship.tiles[idx(ship.start.x, ship.start.y)]).toBe(T.Floor);
      let walkable = 0;
      for (let j = 0; j < W * H; j++) if (sim.walkable(j)) walkable++;
      expect(sim.reachableCount()).toBe(walkable);
    }
  });

  it('모든 방을 한 번씩 들르고 구명보트까지 가도 제한 시간 안에 들어온다', () => {
    let worst = 0;
    for (let i = 0; i < 120; i++) {
      const sim = new PrepSim(`TOUR${i}`, DIFFS[i % 3]);
      const { flat, climb } = tourSteps(sim);
      const secs = flat * 0.13 + climb * 0.13 * 1.4;
      worst = Math.max(worst, secs);
    }
    // 뒤질 시간이 남도록, 맨손으로 한 바퀴는 60초의 3/4 안쪽
    expect(worst).toBeLessThan(PREP_SECONDS * 0.75);
  });
});

describe('준비 단계: 시뮬레이션', () => {
  it('난이도별 둘러보기 시간 (쉬움 20 / 보통 10 / 어려움 0)', () => {
    expect(new PrepSim('P', 'easy').peekLeft).toBe(20);
    expect(new PrepSim('P', 'normal').peekLeft).toBe(10);
    const hard = new PrepSim('P', 'hard');
    expect(hard.peekLeft).toBe(0);
    expect(hard.phase).toBe('run');
  });

  it('60초가 지나면 보트를 놓치고, 반려동물 말고 물건 2개를 잃는다', () => {
    const sim = new PrepSim('TIMEOUT', 'hard');
    sim.bag = ['knife', 'rope', 'lighter', 'dog'];
    for (let t = 0; t < PREP_SECONDS + 1; t += 0.1) sim.update(0.1);
    expect(sim.phase).toBe('done');
    expect(sim.result!.boarded).toBe(false);
    expect(sim.result!.lost.length).toBe(2);
    expect(sim.result!.bag).toContain('dog');
    expect(sim.result!.bag.length).toBe(2);
  });

  it('시간이 지나도 잠기는 곳이 없다: 끝까지 모든 칸·물건이 그대로', () => {
    const sim = new PrepSim('NOFLOOD', 'hard');
    const reach0 = sim.reachableCount();
    const items0 = sim.layout.floorItems.length;
    for (let t = 0; t < PREP_SECONDS - 1; t += 0.1) sim.update(0.1);
    expect(sim.phase).toBe('run');
    expect(sim.reachableCount()).toBe(reach0);
    expect(sim.layout.floorItems.length).toBe(items0);
  });

  it('구명보트를 누르면 걸어가서 탈지 묻고, 타면 남은 시간과 가방을 넘긴다', () => {
    for (let i = 0; i < 30; i++) {
      const sim = new PrepSim(`BOARD${i}`, 'hard');
      const boat = sim.layout.furniture.find((f) => f.kind === 'boat')!;
      sim.tapTile(boat.x + 1, boat.y - 1);
      let t = 0;
      while (!sim.confirmBoard && t < PREP_SECONDS) {
        sim.update(0.05);
        t += 0.05;
      }
      expect(sim.confirmBoard).toBe(true);
      expect(t).toBeLessThan(25);
      sim.board();
      expect(sim.result!.boarded).toBe(true);
      expect(sim.result!.timeLeft).toBeGreaterThan(PREP_SECONDS - 25);
      expect(sim.result!.roomsVisited).toBeGreaterThanOrEqual(2);
    }
  });

  it('사다리 발치에서 Ⓐ를 누르면 위층까지 올라간다', () => {
    const sim = new PrepSim('LADDER', 'hard');
    const l = sim.layout.ladders.find((x) => x.bottom === 2)!;
    const { head, foot } = ladderEnds(l);
    sim.px = sim.fromX = foot.x;
    sim.py = sim.fromY = foot.y;
    expect(sim.contextAction().kind).toBe('climb');
    sim.interact();
    for (let t = 0; t < 3; t += 0.05) sim.update(0.05);
    expect({ x: sim.px, y: sim.py }).toEqual(head);
    // 내려가기도 된다
    expect(sim.ladderDir()).toBe('down');
  });

  it('가구는 길을 막지 않는다: 그 앞에 서서 뒤진다', () => {
    const sim = new PrepSim('FURN', 'hard');
    const f = sim.layout.furniture.find((x) => x.kind !== 'boat' && !x.searched)!;
    expect(sim.walkable(idx(f.x, f.y))).toBe(true);
    sim.px = sim.fromX = f.x;
    sim.py = sim.fromY = f.y;
    expect(sim.contextAction().kind).toBe('search');
    sim.interact();
    for (let t = 0; t < 2.5; t += 0.05) sim.update(0.05);
    expect(f.searched).toBe(true);
  });

  it('가방이 가득 차면 하나를 버려야 새로 넣을 수 있다', () => {
    const sim = new PrepSim('BAG', 'hard');
    sim.bag = ['knife', 'rope', 'lighter', 'pot', 'flare'];
    const item = sim.layout.floorItems.find((f) => f.id !== 'dog' && f.id !== 'cat' && !sim.bag.includes(f.id))!;
    sim.px = sim.fromX = item.x;
    sim.py = sim.fromY = item.y;
    sim.interact();
    expect(sim.pendingSwap?.id).toBe(item.id);
    sim.chooseSwap(0);
    expect(sim.bag[0]).toBe(item.id);
    expect(sim.layout.floorItems.some((f) => f.id === 'knife')).toBe(true);
  });
});
