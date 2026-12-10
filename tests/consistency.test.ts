/**
 * 화면과 일지가 실제 상태와 어긋나지 않는다 (2026-12-10 점검):
 * 저녁 사건의 장소는 지도의 '지금 여기'와 같고, 일지의 고정 문구는 그날의 상태와 맞고, 독사에 물린 결과는 어디서나 같다.
 */
import { describe, expect, it } from 'vitest';
import { content } from '../src/content';
import type { Effect, Outcome } from '../src/content/types';
import { eventScene } from '../src/island/scene';
import { nightForecast } from '../src/survival/climate';
import { applyAllocation, chooseOption, continueEvent, cozyKey, createRun, endActions, eventView, startOnSite } from '../src/survival/engine';
import { applyEffects, makeCtx } from '../src/survival/rules';
import { BALANCE, player, type RunState } from '../src/survival/state';
import { happensAt, herePlace } from '../src/survival/world';

function run(seed = 'CONSIST', bag: string[] = []): RunState {
  const s = createRun({ seed, job: 'office', difficulty: 'normal', bag, lostItems: [], drifted: false, prepTimeLeft: 0 });
  s.current = null;
  s.morningQueue = [];
  s.eveningQueue = [];
  return s;
}

/** 해 질 녘까지 일한 하루: 오늘 한 일과 지금 선 곳을 정해 둔다 */
function dusk(seed: string, today: string[], patch: (s: RunState) => void = () => {}): RunState {
  const s = run(seed);
  s.day = 6;
  s.phase = 'actions';
  s.clock = s.dayEnd;
  s.weather = 'cloudy';
  s.today = today;
  for (const z of ['jungle', 'cave', 'palm', 'beach'] as const) s.zones[z] = { ...s.zones[z], found: true };
  patch(s);
  return s;
}

/** 저녁에 줄 선 사건 전부 (지금 보이는 것 포함) */
const eveningIds = (x: RunState) => [x.current?.id, ...x.eveningQueue].filter((id): id is string => !!id);

describe('저녁 사건은 내가 있는 곳에서 벌어진다', () => {
  const JUNGLE_DAY = ['explore:jungle', 'at:jungle', 'gather:jungle'];

  it('정글에서 일하고 캠프로 돌아온 저녁: 정글에 묶인 사건이 오지 않고, 무대는 캠프다', () => {
    let seen = 0;
    for (let i = 0; i < 80; i++) {
      const x = endActions(dusk(`JUNGLE${i}`, JUNGLE_DAY));
      expect(herePlace(x)).toBe('camp');
      for (const id of eveningIds(x)) {
        const def = content.eventMap[id];
        seen++;
        expect(happensAt(def.when, x.today, 'camp'), `${id}: 정글에서 벌어질 일이 캠프의 저녁에 왔다`).toBe(true);
        // scene 에 구역을 적은 사건(그곳으로 가는 사건)이 아니면 무대는 캠프
        if (!def.scene || def.scene === 'camp') expect(eventScene(x, def), id).toBe('camp');
      }
    }
    expect(seen).toBeGreaterThan(20);
  });

  it('그 자리에서 밤을 보내면 그곳에 묶인 사건도 저녁에 온다', () => {
    const caveBound = new Set<string>();
    for (let i = 0; i < 80; i++) {
      const x = endActions(dusk(`CAVE${i}`, ['explore:cave', 'at:cave', 'gather:cave'], (s) => {
        s.loc = 'cave';
        s.bed = 'cave';
      }));
      expect(herePlace(x)).toBe('cave');
      for (const id of eveningIds(x)) {
        const def = content.eventMap[id];
        if (!happensAt(def.when, x.today, 'camp')) caveBound.add(id);
        if (!def.scene || def.scene === 'camp') expect(eventScene(x, def), id).toBe('cave');
      }
    }
    expect(caveBound.size).toBeGreaterThan(0);
  });

  it('꼭 벌어져야 하는 발견(처음 들어선 등대)은 저녁까지 미루지 않고 그 자리에서 겪는다', () => {
    const s = dusk('LIGHT', ['explore:lighthouse', 'at:lighthouse'], (x) => {
      x.loc = 'lighthouse';
      x.clock = 11 * 60;
    });
    expect(startOnSite(makeCtx(s), ['explore:lighthouse', 'at:lighthouse'])).toBe(true);
    expect(s.current?.id).toBe('Z12');
    expect(s.phase).toBe('field');
    expect(eventScene(s, content.eventMap.Z12)).toBe('lighthouse');
  });

  it('현장 사건이 곧바로 이어 부른 사건도 그 자리에서 이어진다 (동굴 소리 → 녹슨 상자)', () => {
    let s = run('CHAIN', ['flashlight']);
    s.day = 6;
    s.phase = 'field';
    s.loc = 'cave';
    s.clock = 10 * 60;
    s.current = { id: 'B4' };
    const torch = eventView(s)!.choices.find((c) => c.label.includes('손전등'))!;
    s = chooseOption(s, torch.index);
    expect(s.eveningQueue).not.toContain('B5');
    s = continueEvent(s);
    expect(s.phase).toBe('field');
    expect(s.current?.id).toBe('B5');
    expect(eventScene(s, content.eventMap.B5)).toBe('cave');
  });
});

describe('일지의 고정 문구가 그날의 상태와 맞는다', () => {
  const morningLine = (x: RunState) => x.page.lines.map((l) => l.text).find((t) => /나눴|나눠|마셨|때웠|먹지도/.test(t)) ?? '';

  it('물만 나눈 아침에는 배가 부르다고 쓰지 않는다 (먹을 것이 없을 때도, 아껴 둘 때도)', () => {
    for (const food of [0, 5]) {
      const s = run(`WATER${food}`);
      s.res.food = food;
      s.res.ramen = 0;
      s.res.rice = 0;
      s.res.water = 5;
      const line = morningLine(applyAllocation(s, { food: food ? {} : { [player(s).id]: 1 }, water: { [player(s).id]: 1 } }));
      expect(line).not.toContain('배가 부르다');
      expect(line).toContain('물');
    }
  });

  it('덜 찬 배를 부르다고 하지 않고, 마지막 식량을 먹은 날은 그렇다고 쓴다', () => {
    const hungry = run('HUNGRY');
    Object.assign(hungry.res, { food: 5, ramen: 0, rice: 0, water: 5 });
    player(hungry).hunger = 5;
    const id = player(hungry).id;
    expect(morningLine(applyAllocation(hungry, { food: { [id]: 1 }, water: { [id]: 1 } }))).not.toContain('배가 부르다');

    const last = run('LAST');
    Object.assign(last.res, { food: 1, ramen: 0, rice: 0, water: 5 });
    player(last).hunger = 70;
    const x = applyAllocation(last, { food: { [id]: 1 }, water: { [id]: 1 } });
    expect(x.res.food).toBe(0);
    const line = morningLine(x);
    expect(line).toContain('마지막 식량');
    expect(line).not.toContain('먹을 것이 바닥났다');
  });

  it('불이 꺼진 포근한 밤: 불이 꺼졌다고 쓰고, 덮을 것이 없으면 이불을 말하지 않는다', () => {
    let checked = 0;
    for (const [i, bag] of [[], ['blanket'], [], ['blanket'], ['blanket']].entries()) {
      const s = dusk(`COZY${i}`, ['rest'], (x) => {
        x.weather = 'hot';
        x.facilities = ['campfire', 'hut', 'bed'];
        x.res.wood = 0;
      });
      s.items = bag.map((id, k) => ({ id, uid: 900 + k, fromBag: true }));
      expect(nightForecast(s, 'camp').level).toBe('cozy');
      expect(nightForecast(s, 'camp').fire).toBe(false);
      let x = endActions(s);
      for (let i = 0; i < 20 && x.phase === 'evening'; i++) {
        x = x.current!.resolved ? continueEvent(x) : chooseOption(x, eventView(x)!.choices.find((c) => !c.disabled)!.index);
      }
      const text = x.page.lines.map((l) => l.text).join('\n');
      // 저녁 사건에서 담요를 잃은 밤은 건너뛴다
      if (text.includes('담요를 잃었다')) continue;
      checked++;
      // 불이 없는 밤에는 '불이 낮게 타는' 포근한 밤 사건도 오지 않는다
      expect(text).not.toContain('불은 낮게 타고');
      expect(text).toContain('모닥불이 꺼졌다');
      expect(text).not.toContain('이불 속');
      expect(text).toContain('불은 꺼졌지만');
      if (bag.length) expect(text).toContain('담요 속은 따뜻했다');
    }
    expect(checked).toBeGreaterThanOrEqual(3);
  });

  it('포근한 밤의 문장은 따뜻하게 한 것을 따른다', () => {
    const s = run('COZYKEY');
    expect(cozyKey(s, { fire: true }, false).key).toBe('night.cozy_fire');
    expect(cozyKey(s, { fire: false }, false).key).toBe('night.cozy');
    s.items = [{ id: 'sleeping_bag', uid: 901, fromBag: true }, { id: 'blanket', uid: 902, fromBag: true }];
    expect(cozyKey(s, { fire: false }, true)).toEqual({ key: 'night.cozy_cover_dark', item: '침낭' });
    // 불도 덮을 것도 말하지 않는 문장
    for (const t of (content.lines.night as Record<string, string[]>).cozy) expect(t).not.toMatch(/불|이불|담요/);
  });

  it('비 오는 날 밤에는 노을을 말하지 않는다', () => {
    for (let i = 0; i < 40; i++) {
      const s = dusk(`RAIN${i}`, ['rest'], (x) => {
        x.weather = 'rain';
        Object.assign(player(x), { health: 90, mental: 90, hunger: 90, thirst: 90 });
      });
      let x = endActions(s);
      for (let k = 0; k < 20 && x.phase === 'evening'; k++) {
        x = x.current!.resolved ? continueEvent(x) : chooseOption(x, eventView(x)!.choices.find((c) => !c.disabled)!.index);
      }
      expect(x.page.lines.map((l) => l.text).join('\n')).not.toContain('노을');
    }
  });
});

describe('독사에 물린 결과는 어느 사건에서나 같다', () => {
  const outcomes = (o: Outcome | undefined): Outcome[] => (o ? [o, ...(o.pick ?? []).flatMap(outcomes), ...(o.cases ?? []).flatMap(outcomes)] : []);
  const SNAKES = content.events.filter((e) => e.prop === 'snake');

  it('뱀 사건의 물리는 결과는 모두 { bite: snake } 하나만 쓴다', () => {
    expect(SNAKES.map((e) => e.id).sort()).toEqual(['E8', 'U6', 'Z9']);
    for (const ev of SNAKES) {
      let bites = 0;
      for (const ch of ev.choices) {
        for (const o of [ch.ok, ch.fail, ch.crit, ch.fumble, ch.out].flatMap(outcomes)) {
          const fx: Effect[] = o.fx ?? [];
          if (fx.some((e) => 'bite' in e)) {
            bites++;
            expect(fx, `${ev.id} ${ch.label}`).toEqual([{ bite: 'snake' }]);
          }
          // 물리는 결과를 따로 적지 않는다: 체력을 깎거나 상태이상을 거는 결과가 없다
          expect(fx.some((e) => ('hp' in e && (e.hp as number) < 0) || 'status' in e), `${ev.id} ${ch.label}`).toBe(false);
        }
      }
      expect(bites, ev.id).toBeGreaterThan(0);
    }
  });

  it('물리면 체력이 깎이고 부상이 되며, 짐승에게 다친 것으로 센다. 위기 사건이어도 같다', () => {
    const bitten = (extra: Parameters<typeof makeCtx>[1]) => {
      const s = run('BITE');
      s.day = 8;
      player(s).health = 80;
      applyEffects(makeCtx(s, extra), [{ bite: 'snake' }]);
      return { hp: player(s).health, statuses: player(s).statuses.map((x) => x.id), hurt: s.hurt };
    };
    const plain = bitten({});
    expect(plain.statuses).toEqual(['injury']);
    expect(plain.hp).toBeLessThanOrEqual(80 + BALANCE.snakeBite);
    expect(Object.keys(plain.hurt ?? {})).toEqual(['beast']);
    expect(bitten({ crisis: true, hurtKind: 'accident' })).toEqual(plain);
  });
});
