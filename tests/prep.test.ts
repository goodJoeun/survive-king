import { describe, expect, it } from 'vitest';
import { PrepSim, PREP_SECONDS } from '../src/prep/prepSim';
import { CONTAINERS, T, W, generateShip, idx } from '../src/prep/shipGen';
import { content } from '../src/content';

describe('준비 단계: 배 생성', () => {
  it('시드가 같으면 같은 배, 다르면 다른 배', () => {
    const a = generateShip('SEED-A', 'normal');
    const b = generateShip('SEED-A', 'normal');
    const c = generateShip('SEED-B', 'normal');
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(JSON.stringify(a)).not.toBe(JSON.stringify(c));
  });

  it('200개 시드: 방 8개, 물건 20~25개, 필수품 포함, 구명보트까지 연결', () => {
    for (let i = 0; i < 200; i++) {
      const diff = (['easy', 'normal', 'hard'] as const)[i % 3];
      const ship = generateShip(`GEN${i}`, diff);
      expect(new Set(ship.rooms.map((r) => r.id)).size).toBe(8);
      expect(ship.itemIds.length).toBeGreaterThanOrEqual(20);
      expect(ship.itemIds.length).toBeLessThanOrEqual(25);
      const tags = ship.itemIds.map((id) => content.itemMap[id].tag);
      expect(tags.filter((t) => t === 'water').length).toBeGreaterThanOrEqual(2);
      expect(tags.filter((t) => t === 'fire').length).toBeGreaterThanOrEqual(2);
      expect(tags.filter((t) => t === 'food').length).toBeGreaterThanOrEqual(3);
      // 모든 물건이 실제로 배 어딘가에 있다
      const placed = [
        ...ship.floorItems.map((f) => f.id),
        ...ship.furniture.flatMap((f) => f.contents),
      ].filter((id) => id !== 'dog' && id !== 'cat');
      expect(placed.sort()).toEqual([...ship.itemIds].sort());
      // 반려동물은 하나
      const pets = [...ship.floorItems.map((f) => f.id), ...ship.furniture.flatMap((f) => f.contents)].filter((id) => id === 'dog' || id === 'cat');
      expect(pets).toEqual([ship.pet]);
      // 구명보트가 있고, 시작점에서 보트 옆 칸까지 갈 수 있다
      const sim = new PrepSim(`GEN${i}`, diff);
      const boat = ship.furniture.find((f) => f.kind === 'boat')!;
      expect(boat).toBeDefined();
      expect(ship.tiles[idx(ship.start.x, ship.start.y)]).toBe(T.Floor);
      expect(sim.reachableCount()).toBeGreaterThan(100);
      expect(CONTAINERS[boat.kind].label).toBe('구명보트');
      expect(W).toBe(17);
    }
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

  it('15초마다 침수 단계가 올라가고 아래층 바닥이 잠긴다', () => {
    const sim = new PrepSim('FLOOD', 'hard');
    for (let t = 0; t < 31; t += 0.1) sim.update(0.1);
    expect(sim.stage).toBe(2);
    expect(sim.flooded[idx(8, 20)]).toBe(true);
    expect(sim.flooded[idx(8, 8)]).toBe(false);
    // 플레이어는 잠긴 칸에 있지 않다
    expect(sim.flooded[idx(sim.px, sim.py)]).toBe(false);
  });

  it('가방이 가득 차면 하나를 버려야 새로 넣을 수 있다', () => {
    const sim = new PrepSim('BAG', 'hard');
    sim.bag = ['knife', 'rope', 'lighter', 'pot', 'flare'];
    const item = sim.layout.floorItems.find((f) => f.id !== 'dog' && f.id !== 'cat')!;
    sim.px = sim.fromX = item.x;
    sim.py = sim.fromY = item.y;
    sim.interact();
    expect(sim.pendingSwap?.id).toBe(item.id);
    sim.chooseSwap(0);
    expect(sim.bag[0]).toBe(item.id);
    expect(sim.layout.floorItems.some((f) => f.id === 'knife')).toBe(true);
  });
});
