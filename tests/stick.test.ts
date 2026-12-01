import { describe, expect, it } from 'vitest';
import { PrepSim } from '../src/prep/prepSim';
import { idx, ladderEnds } from '../src/prep/shipGen';
import { type StickDir, leash, stickDir } from '../src/prep/stickDir';

const R = 66;
const at = (deg: number, prev: StickDir | null = null, dist = 50) =>
  stickDir(Math.cos((deg * Math.PI) / 180) * dist, -Math.sin((deg * Math.PI) / 180) * dist, R, prev);
const right: StickDir = { dir: 'right', alt: null };

describe('터치 조이스틱', () => {
  it('누른 채 한 바퀴 돌리면 네 방향과 비스듬한 방향을 차례로 지난다', () => {
    let prev: StickDir | null = null;
    const seen: string[] = [];
    for (let deg = 0; deg < 360; deg += 2) {
      prev = at(deg, prev);
      const k = `${prev!.dir}${prev!.alt ? `+${prev!.alt}` : ''}`;
      if (seen[seen.length - 1] !== k) seen.push(k);
    }
    expect(seen).toEqual(['right', 'up+right', 'up', 'up+left', 'left', 'down+left', 'down', 'down+right', 'right']);
  });

  it('가운데 근처는 놓은 것으로 치고, 한번 밀면 조금 돌아와도 유지된다', () => {
    expect(at(0, null, 10)).toBeNull();
    expect(at(0, null, 20)).toEqual(right);
    expect(at(0, right, 12)).toEqual(right);
    expect(at(0, right, 8)).toBeNull();
  });

  it('엄지가 조금 기울어도 옆으로 걷고, 경계에서 떨리지 않는다', () => {
    expect(at(30)).toEqual(right);
    expect(at(40, right)).toEqual(right);
    const diag = at(46, right)!;
    expect(diag).toEqual({ dir: 'up', alt: 'right' });
    expect(at(34, diag)).toEqual(diag);
    expect(at(26, diag)).toEqual(right);
  });

  it('반대로 확 꺾으면 바로 바뀐다', () => {
    expect(at(180, right)).toEqual({ dir: 'left', alt: null });
    expect(at(-90, { dir: 'up', alt: null })).toEqual({ dir: 'down', alt: null });
  });

  it('손가락이 멀리 나가면 기준점이 따라와서, 조금만 되돌려도 꺾인다', () => {
    const [cx, cy] = leash(0, 0, 300, 0, 79);
    expect([Math.round(cx), cy]).toEqual([221, 0]);
    expect(leash(0, 0, 60, 0, 79)).toEqual([0, 0]);
    expect(stickDir(190 - cx, 0, R, right)).toEqual({ dir: 'left', alt: null });
  });
});

describe('조이스틱으로 걷기', () => {
  const started = (seed: string) => {
    const sim = new PrepSim(seed, 'hard');
    sim.startRun();
    return sim;
  };
  const put = (sim: PrepSim, x: number, y: number) => {
    sim.px = sim.fromX = x;
    sim.py = sim.fromY = y;
  };
  const run = (sim: PrepSim, secs: number) => {
    for (let t = 0; t < secs; t += 0.05) sim.update(0.05);
  };

  it('누른 채 방향을 바꾸면 멈추지 않고 그쪽으로 걷는다', () => {
    const sim = started('STICK');
    const x0 = sim.px;
    sim.setDir('left');
    run(sim, 0.3);
    const x1 = sim.px;
    sim.setDir('right');
    run(sim, 0.8);
    expect(x1).toBeLessThan(x0);
    expect(sim.px).toBeGreaterThan(x1);
  });

  it('비스듬히 밀고 걸으면 사다리에서 저절로 올라가고, 위층에 닿으면 계속 걷는다', () => {
    let tried = 0;
    for (const seed of ['LADDER', 'AAA', 'BBB', 'CCC', 'DDD']) {
      for (const side of ['right', 'left'] as const) {
        const sim = started(seed);
        const { foot, head } = ladderEnds(sim.layout.ladders.find((l) => l.bottom === 2)!);
        const step = side === 'right' ? 1 : -1;
        if (!sim.walkable(idx(foot.x - step, foot.y)) || !sim.walkable(idx(head.x + step, head.y))) continue;
        tried++;
        put(sim, foot.x - step, foot.y);
        sim.setDir('up', side);
        run(sim, 2.5);
        expect(sim.py).toBeLessThanOrEqual(head.y);
        expect((sim.px - head.x) * step).toBeGreaterThanOrEqual(0);
      }
    }
    expect(tried).toBeGreaterThan(3);
  });

  it('사다리가 없는 곳에서 똑바로 위로 밀면 제자리, 비스듬히 밀면 옆으로 걷는다', () => {
    const sim = started('LADDER');
    const x = sim.px;
    const y = sim.py;
    sim.setDir('up');
    run(sim, 0.6);
    expect([sim.px, sim.py]).toEqual([x, y]);
    sim.setDir('up', 'left');
    run(sim, 0.3);
    expect(sim.px).toBeLessThan(x);
  });

  it('뒤지는 동안 엄지가 흔들려도 계속 뒤지고, 다른 쪽으로 밀면 그만둔다', () => {
    const sim = started('FURN');
    const f = sim.layout.furniture.find((x) => x.kind !== 'boat' && !x.searched)!;
    sim.setDir('right');
    put(sim, f.x, f.y);
    sim.interact();
    expect(sim.searching).not.toBeNull();
    sim.setDir('up', 'right');
    expect(sim.searching).not.toBeNull();
    sim.setDir('right');
    expect(sim.searching).not.toBeNull();
    sim.setDir('left');
    expect(sim.searching).toBeNull();
  });

  it('새로 밀면(뗐다가 다시) 같은 쪽이라도 뒤지기를 그만둔다', () => {
    const sim = started('FURN');
    const f = sim.layout.furniture.find((x) => x.kind !== 'boat' && !x.searched)!;
    put(sim, f.x, f.y);
    sim.interact();
    sim.setDir('right');
    expect(sim.searching).toBeNull();
  });

  it('손을 떼면 비스듬한 방향까지 함께 풀린다', () => {
    const sim = started('LADDER');
    sim.setDir('up', 'right');
    sim.setDir(null);
    expect([sim.heldDir, sim.heldAlt]).toEqual([null, null]);
    const x = sim.px;
    run(sim, 1);
    expect(sim.px).toBe(x);
  });
});
