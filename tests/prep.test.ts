import { describe, expect, it } from 'vitest';
import { BASE_STEP, CLIMB_SLOW, FLOODS, PrepSim, PREP_SECONDS, deckOfY } from '../src/prep/prepSim';
import { CONTAINERS, H, T, W, WALK_ROWS, findPath, generateShip, idx, ladderEnds } from '../src/prep/shipGen';
import { content } from '../src/content';
import { createRun } from '../src/survival/engine';
import { boardingBonus } from '../src/survival/state';

const DIFFS = ['easy', 'normal', 'hard', 'survivalist'] as const;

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

  it('200개 시드: 방 16개, 물건 19~30개, 필수품 포함, 모든 칸이 이어져 있다', () => {
    for (let i = 0; i < 200; i++) {
      const diff = DIFFS[i % 4];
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
      const [lo, hi] = diff === 'easy' ? [28, 30] : diff === 'hard' ? [22, 25] : diff === 'survivalist' ? [19, 21] : [25, 28];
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

  it('모든 방을 맨손으로 한 바퀴 돌면 60초를 거의 다 쓴다 (다 뒤질 수는 없다)', () => {
    let worst = 0;
    let best = Infinity;
    for (let i = 0; i < 120; i++) {
      const sim = new PrepSim(`TOUR${i}`, DIFFS[i % 4]);
      const { flat, climb } = tourSteps(sim);
      const secs = flat * BASE_STEP + climb * BASE_STEP * (1 + CLIMB_SLOW);
      worst = Math.max(worst, secs);
      best = Math.min(best, secs);
    }
    // 걷기만 해도 가능은 하지만, 뒤지기(1~2초 × 40여 곳)까지 하면 시간이 모자라야 한다
    expect(worst).toBeLessThan(PREP_SECONDS);
    expect(best).toBeGreaterThan(PREP_SECONDS * 0.4);
  });
});

describe('준비 단계: 시뮬레이션', () => {
  it('난이도별 둘러보기 시간 (쉬움 20 / 보통 10 / 어려움·생존 전문가 0)', () => {
    expect(new PrepSim('P', 'easy').peekLeft).toBe(20);
    expect(new PrepSim('P', 'normal').peekLeft).toBe(10);
    for (const d of ['hard', 'survivalist'] as const) {
      const sim = new PrepSim('P', d);
      expect(sim.peekLeft).toBe(0);
      expect(sim.phase).toBe('run');
    }
  });

  it('생존 전문가는 어려움보다 물건이 적고 배가 더 빨리 잠긴다', () => {
    for (const [i, [hard, survivalist]] of FLOODS.hard.map((f, k) => [f, FLOODS.survivalist[k]] as const).entries()) {
      expect(survivalist.start, `${i}`).toBeLessThan(hard.start);
      expect(survivalist.full, `${i}`).toBeLessThan(hard.full);
    }
    const avg = (d: 'hard' | 'survivalist') => Array.from({ length: 30 }, (_, i) => generateShip(`FEW${i}`, d).itemIds.length).reduce((a, b) => a + b) / 30;
    expect(avg('survivalist')).toBeLessThan(avg('hard'));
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

  it('배는 아래층부터 잠긴다: 잠긴 층 물건은 못 꺼내고 내려갈 수 없지만, 갇히지는 않는다', () => {
    for (const diff of DIFFS) {
      const sim = new PrepSim(`FLOOD-${diff}`, diff);
      if (sim.phase === 'peek') sim.startRun();
      const [c, b] = FLOODS[diff];
      expect(c.deck).toBe(3);
      expect(b.deck).toBe(2);
      expect(c.full).toBeLessThan(b.start); // C데크가 먼저
      const reach0 = sim.reachableCount();
      // 차오르기 전에는 마른 땅
      for (let t = 0; t < c.start - 1; t += 0.1) sim.update(0.1);
      expect(sim.waterLevel(3)).toBe(0);
      // 완전히 잠긴 뒤
      for (let t = 0; t < c.full - c.start + 1.5; t += 0.1) sim.update(0.1);
      expect(sim.isFlooded(3)).toBe(true);
      expect(sim.isFlooded(2)).toBe(false);
      expect(sim.nextFlood()?.deck).toBe(2);
      // 걷는 칸은 그대로 (잠긴 층에 있던 사람도 사다리로 빠져나올 수 있다)
      expect(sim.reachableCount()).toBe(reach0);
      // C데크 바닥 물건은 집을 수 없다
      const wet = sim.layout.floorItems.find((f) => f.y === WALK_ROWS[3] && f.id !== 'cat' && f.id !== 'dog');
      if (wet) {
        sim.px = sim.fromX = wet.x;
        sim.py = sim.fromY = wet.y;
        sim.bag = [];
        sim.interact();
        expect(sim.bag).toEqual([]);
      }
      // B데크에서 C데크로 내려가는 사다리는 막힌다
      const l = sim.layout.ladders.find((x) => x.bottom === 3)!;
      const { head } = ladderEnds(l);
      sim.px = sim.fromX = head.x;
      sim.py = sim.fromY = head.y;
      sim.path = [];
      sim.setDir('down');
      for (let t = 0; t < 1; t += 0.05) sim.update(0.05);
      expect(sim.py).toBe(head.y);
      // 잠긴 C데크 안에서는 위로 올라갈 수 있다
      const foot = ladderEnds(l).foot;
      sim.setDir(null);
      sim.px = sim.fromX = foot.x;
      sim.py = sim.fromY = foot.y;
      sim.interact();
      for (let t = 0; t < 5; t += 0.05) sim.update(0.05);
      expect(sim.py).toBe(head.y);
    }
  });

  it('일찍 탈수록 구명보트 비상 보관함을 더 챙긴다', () => {
    expect(boardingBonus(0)).toEqual({ water: 0, food: 0 });
    expect(boardingBonus(5.9)).toEqual({ water: 0, food: 0 });
    expect(boardingBonus(6)).toEqual({ water: 1, food: 0 });
    expect(boardingBonus(33)).toEqual({ water: 3, food: 2 });
    expect(boardingBonus(59)).toEqual({ water: 3, food: 3 }); // 최대 6개
    const early = createRun({ seed: 'BB', job: 'office', difficulty: 'normal', bag: [], lostItems: [], drifted: false, prepTimeLeft: 30 });
    const late = createRun({ seed: 'BB', job: 'office', difficulty: 'normal', bag: [], lostItems: [], drifted: false, prepTimeLeft: 1 });
    expect(early.res.water - late.res.water).toBe(3);
    expect(early.res.food - late.res.food).toBe(2);
    // 표류하면 보관함은 없다
    const drift = createRun({ seed: 'BB', job: 'office', difficulty: 'normal', bag: [], lostItems: [], drifted: true, prepTimeLeft: 30 });
    expect(drift.res.water).toBe(late.res.water);
  });

  it('메뉴가 열려 있어도 화면을 탭하면 메뉴를 닫고 그쪽으로 간다', () => {
    const sim = new PrepSim('TAPMENU', 'hard');
    const f = sim.layout.furniture.find((x) => x.kind !== 'boat' && x.contents.length > 0)!;
    sim.px = sim.fromX = f.x;
    sim.py = sim.fromY = f.y;
    sim.interact();
    for (let t = 0; t < 2.5; t += 0.05) sim.update(0.05);
    expect(sim.openFid).toBe(f.fid);
    // 화면 쪽(PrepScreen)이 탭을 받으면 dismissMenus 후 tapTile 을 부른다
    sim.dismissMenus();
    const room = sim.layout.rooms.find((r) => r.deck === deckOfY(f.y) && (f.x < r.x0 || f.x > r.x1))!;
    sim.tapTile(room.x0, room.y1);
    expect(sim.openFid).toBeNull();
    expect(sim.path.length).toBeGreaterThan(0);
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

describe('구명보트 길잡이', () => {
  it('화살표를 한 번 누를 때마다 사다리를 끝까지 타고 보트에서는 확인을 기다린다', () => {
    for (const d of DIFFS) {
      for (const seed of ['GUIDE1', 'GUIDE2', 'UX-1209', 'JNCX5A']) {
        const sim = new PrepSim(seed, d);
        sim.startRun();
        for (let hop = 0; hop < 6 && !sim.confirmBoard; hop++) {
          const deck = sim.deck;
          const target = sim.guideTarget();
          sim.tapGuide();
          for (let i = 0; i < 400 && (sim.stepT < 1 || sim.path.length || sim.pendingTarget); i++) sim.update(0.05);
          expect(sim.onLadder()).toBe(false);
          if (target?.kind === 'ladder') expect(sim.deck).not.toBe(deck);
        }
        expect(sim.confirmBoard, seed).toBe(true);
        expect(sim.phase).toBe('run');
      }
    }
  });

  /** 길잡이가 가리키는 사다리만 따라 오른다 */
  function follow(sim: PrepSim): { reached: boolean; deck: number } {
    sim.startRun();
    const tick = (n: number) => {
      for (let i = 0; i < n && sim.phase === 'run'; i++) sim.update(0.05);
    };
    for (let hop = 0; hop < 12 && sim.phase === 'run'; hop++) {
      const g = sim.guideTarget();
      if (!g) return { reached: false, deck: sim.deck };
      if (g.kind === 'boat') return { reached: true, deck: sim.deck };
      sim.tapTile(g.x, g.y);
      for (let i = 0; i < 400 && (sim.px !== g.x || sim.py !== g.y || sim.stepT < 1); i++) tick(1);
      sim.interact();
      for (let i = 0; i < 400 && (sim.stepT < 1 || sim.onLadder() || sim.path.length); i++) tick(1);
    }
    return { reached: false, deck: sim.deck };
  }

  it('시작 선실에서 길잡이만 따라가면 구명보트가 있는 갑판에 닿는다', () => {
    for (const d of DIFFS) {
      for (const seed of ['GUIDE1', 'GUIDE2', 'UX-1209', 'JNCX5A']) {
        const r = follow(new PrepSim(seed, d));
        expect(r, `${seed} ${d}`).toEqual({ reached: true, deck: 0 });
      }
    }
  });

  it('둘러보기 중에는 아무것도 가리키지 않는다', () => {
    expect(new PrepSim('GUIDE1', 'normal').guideTarget()).toBeNull();
  });
});

describe('3D 입체 화면 (자유 이동)', () => {
  const freeSim = (seed: string) => {
    const sim = new PrepSim(seed, 'hard');
    sim.free = true;
    return sim;
  };

  it('걷기는 렌더러 몫: 방향키를 눌러도 칸이 바뀌지 않고, freeStep으로 옮긴 칸에서 방을 기록한다', () => {
    const sim = freeSim('FREE-WALK');
    const x0 = sim.px;
    sim.setDir('right');
    for (let t = 0; t < 1; t += 0.05) sim.update(0.05);
    expect(sim.px).toBe(x0);
    // 같은 층 옆 방 첫 칸까지 한 칸씩 옮긴다
    const here = sim.currentRoom()!;
    const next = sim.layout.rooms.find((r) => r.deck === here.deck && r.x0 === here.x1 + 2);
    const other = next ?? sim.layout.rooms.find((r) => r.deck === here.deck && r.x1 === here.x0 - 2)!;
    const goal = other === next ? other.x0 : other.x1;
    const step = goal > sim.px ? 1 : -1;
    for (let x = sim.px + step; x !== goal + step; x += step) sim.freeStep(x);
    expect(sim.px).toBe(goal);
    expect(sim.currentRoom()?.key).toBe(other.key);
    expect(sim.visited.has(other.key)).toBe(true);
    // 벽 너머(걸을 수 없는 칸)로는 옮겨지지 않는다
    sim.freeStep(0);
    expect(sim.px).toBe(goal);
  });

  it('손 닿는 것은 렌더러가 정하고, 줍기·뒤지기는 2D와 같은 규칙을 탄다', () => {
    const sim = freeSim('FREE-ACT');
    expect(sim.contextAction().kind).toBe('none');
    const f = sim.layout.furniture.find((x) => x.kind !== 'boat' && !x.searched && x.y === sim.py)!;
    sim.focus = { type: 'furniture', fid: f.fid };
    expect(sim.contextAction()).toMatchObject({ kind: 'search' });
    sim.interact();
    for (let t = 0; t < 2.5; t += 0.05) sim.update(0.05);
    expect(f.searched).toBe(true);
    sim.dismissMenus();
    const it = sim.layout.floorItems[0];
    sim.focus = { type: 'item', uid: it.uid };
    expect(sim.contextAction().kind).toBe('pickup');
    sim.interact();
    expect(sim.bag).toContain(it.id);
  });

  it('사다리는 그 칸에 서서 끝까지 오르고, 방향키를 눌러도 사다리 가운데 멈추지 않는다', () => {
    const sim = freeSim('FREE-LADDER');
    const l = sim.layout.ladders.find((x) => x.bottom === sim.deck)!;
    const { head } = ladderEnds(l);
    sim.focus = { type: 'ladder', x: l.x };
    expect(sim.contextAction()).toMatchObject({ kind: 'climb', label: '사다리 오르기' });
    sim.interact();
    expect(sim.freeCanWalk()).toBe(false);
    sim.update(0.1);
    sim.setDir('left');
    for (let t = 0; t < 3; t += 0.05) sim.update(0.05);
    expect({ x: sim.px, y: sim.py }).toEqual(head);
    expect(sim.freeCanWalk()).toBe(true);
  });

  it('걷기 빠르기는 2D 한 칸 시간과 같고, 무거운 짐을 들면 느려진다', () => {
    const sim = freeSim('FREE-SPEED');
    expect(sim.freeSpeed()).toBeCloseTo(1 / BASE_STEP, 5);
    const heavy = content.items.find((i) => i.heavy)!;
    sim.bag.push(heavy.id);
    expect(sim.freeSpeed()).toBeLessThan(1 / BASE_STEP);
  });
});
