import { expect, it } from 'vitest';
import { listActions } from '../src/survival/actions';
import { createRun } from '../src/survival/engine';
import { survivalGuide } from '../src/ui/survivalGuide';

function camp() {
  const s = createRun({ seed: 'GUIDE', job: 'office', difficulty: 'normal', bag: [], lostItems: [], drifted: false, prepTimeLeft: 0 });
  s.phase = 'actions';
  s.current = null;
  s.weather = 'rain';
  s.clock = 650;
  Object.assign(s.res, { water: 3, wood: 3, materials: 4 });
  return s;
}
const hint = (s: ReturnType<typeof camp>) => survivalGuide(s, listActions(s))?.key;

it('추운 밤에는 가진 재료에 맞춰 쉼터, 바람막이, 자재 수색 순으로 안내한다', () => {
  const s = camp();
  const before = structuredClone(s);
  expect(hint(s)).toBe('build-shelter');
  expect(s).toEqual(before);
  s.res.materials = 1;
  expect(hint(s)).toBe('build-lean_to');
  s.res.materials = 0;
  expect(hint(s)).toBe('travel-beach');
  s.loc = 'beach';
  expect(hint(s)).toBe('task-driftwood');
});

it('시간이 부족한 수색과 과로를 부르는 건설을 권하지 않는다', () => {
  const s = camp();
  s.res.materials = 0;
  s.clock = s.dayEnd - 90;
  expect(hint(s)).toBeUndefined();
  s.clock = 650;
  s.flags.workMin = 360;
  s.res.materials = 4;
  expect(hint(s)).not.toBe('build-shelter');
});

it('피로도와 현재 위치에 맞춰 쉬고, 물이 떨어지면 물 안내가 먼저다', () => {
  const s = camp();
  s.flags.workMin = 390;
  expect(hint(s)).toBe('rest-nap');
  s.flags.workMin = 490;
  expect(hint(s)).toBe('rest-long');
  s.loc = 'palm';
  expect(hint(s)).toBe('rest-shade');
  s.res.water = 0;
  expect(hint(s)).toBe('task-coconut');
});

it('따뜻한 밤과 상위 난이도에는 추가 안내를 생략한다', () => {
  const s = camp();
  s.weather = 'hot';
  expect(hint(s)).toBeUndefined();
  s.weather = 'rain';
  s.difficulty = 'hard';
  expect(hint(s)).toBeUndefined();
  s.difficulty = 'easy';
  expect(hint(s)).toBe('build-shelter');
});
