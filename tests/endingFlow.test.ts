/**
 * 엔딩이 갑자기 끝나지 않는지: 쫓겨나도 다시 시작할 기회가 있고, 정착은 직접 고른다.
 */
import { describe, expect, it } from 'vitest';
import { content } from '../src/content';
import { endingStage } from '../src/island/endingScene';
import { checkDeath, createRun, endActions, nextDay } from '../src/survival/engine';
import { applyEffects, evalCond, makeCtx } from '../src/survival/rules';
import { BALANCE, player, type RunState } from '../src/survival/state';

function run(): RunState {
  const r = createRun({ seed: 'FLOW', job: 'office', difficulty: 'normal', bag: ['knife', 'rope', 'flare', 'lighter'], lostItems: [], drifted: false, prepTimeLeft: 0 });
  r.day = 10;
  return r;
}

describe('거점을 빼앗김', () => {
  it('쫓겨나는 선택지는 바로 엔딩이 아니라 맨손으로 다시 시작하게 한다', () => {
    for (const id of ['D3', 'F7']) expect(JSON.stringify(content.eventMap[id])).not.toContain('"ending":"base_lost"');
    const s = run();
    s.facilities = ['campfire', 'shelter', 'garden'];
    s.res.food = 8;
    s.res.gold = 5;
    const before = s.items.length;
    const ctx = makeCtx(s);
    applyEffects(ctx, [{ exile: 'rebellion' }]);
    expect(s.pendingEnding).toBeUndefined();
    expect(s.facilities).toEqual([]);
    expect(s.res.food).toBe(0);
    expect(s.res.gold).toBe(5);
    expect(s.people.length).toBe(1);
    expect(s.items.length).toBe(before - Math.floor(before / 2));
    expect(s.flags.exiledUntil).toBe(s.day + BALANCE.exileDays);
  });

  it('쫓겨난 뒤 다시 일어서기 전에 쓰러지면 거점을 빼앗김, 버텨 내면 평범한 죽음', () => {
    const s = run();
    s.flags.lastStand = 1; // 고비(R9)는 이미 한 번 넘겼다
    applyEffects(makeCtx(s), [{ exile: 'pirates' }]);
    player(s).health = 0;
    player(s).hunger = 0;
    checkDeath(makeCtx(s));
    expect(s.pendingEnding?.id).toBe('base_lost');

    const t = run();
    t.flags.lastStand = 1;
    applyEffects(makeCtx(t), [{ exile: 'pirates' }]);
    t.day += BALANCE.exileDays + 1;
    player(t).health = 0;
    player(t).hunger = 0;
    checkDeath(makeCtx(t));
    expect(t.pendingEnding?.id).toBe('starve');
  });
});

describe('정착 엔딩은 직접 고른다', () => {
  it('마을 조건이 갖춰지면 선포를 준비하고, 구조선 앞 투표에서 결정한다', () => {
    const s = run();
    const start = content.eventMap['X11'];
    const vote = content.eventMap['X8'];
    expect(evalCond(makeCtx(s), start.when)).toBe(false);
    s.facilities = ['garden', 'town_hall'];
    s.rules = ['ration', 'work', 'vote', 'leader', 'lottery'] as RunState['rules'];
    s.people.push({ ...player(s), id: 'a', isPlayer: false }, { ...player(s), id: 'b', isPlayer: false });
    expect(evalCond(makeCtx(s), start.when)).toBe(true);
    expect(JSON.stringify(start.choices)).not.toContain('"ending"');
    expect(content.arcMap.village.final).toBe('X8');
    const json = JSON.stringify(vote.choices);
    expect(json).toContain('"ending":"village"');
    expect(json).toContain('"ending":"rescue"');
  });

  it('혼자만의 낙원은 21~27일에 결심해야 사흘 뒤 배를 만난다', () => {
    const s = run();
    s.facilities = ['garden', 'hut'];
    const morning = content.eventMap['X9'];
    expect(evalCond(makeCtx(s), morning.when)).toBe(false);
    for (const day of [20, 21, 27, 28, 30]) {
      s.day = day;
      expect(evalCond(makeCtx(s), morning.when)).toBe(day >= 21 && day <= 27);
    }
    expect(JSON.stringify(morning.choices)).not.toContain('"ending"');
    expect(content.arcMap.home.final).toBe('X13');
    expect(JSON.stringify(content.eventMap['X13'].choices)).toContain('"ending":"paradise"');
  });
});

describe('원숭이 왕', () => {
  it('왕관을 쓰면 사흘 통치한 뒤 왕으로 남을지 다시 묻는다', () => {
    const crown = content.eventMap['E1K'].choices.find((c) => c.label === '왕관을 쓴다')!;
    const json = JSON.stringify(crown);
    expect(json).not.toContain('"ending"');
    expect(json).toContain('"chain":"E1Q"');
    const ask = content.eventMap['E1Q'];
    expect(ask.trigger).toBe(true);
    expect(JSON.stringify(ask.choices)).toContain('"ending":"monkey_king"');
    expect(ask.choices.some((c) => !JSON.stringify(c).includes('ending'))).toBe(true);
  });

  it('왕관을 쓰면 통치가 시작되고 사흘 뒤 질문이 예약된다', () => {
    const s = run();
    applyEffects(makeCtx(s), crownFx());
    expect(s.flags.monkeyKing).toBe(1);
    expect(s.chains.some((c) => c.id === 'E1Q' && c.day === s.day + 3)).toBe(true);
  });
});

function crownFx() {
  return content.eventMap['E1K'].choices.find((c) => c.label === '왕관을 쓴다')!.out!.fx!;
}

describe('결말이 정해진 날의 일지', () => {
  it('섬을 떠난 날에는 밤의 일상(쥐, 그물, 잠자리)이 뒤따르지 않는다', () => {
    const s = run();
    s.phase = 'actions';
    s.facilities = ['campfire', 'shelter'];
    s.res.food = 9;
    s.res.wood = 3;
    s.pendingEnding = { id: 'pirate' };
    const before = { food: s.res.food, wood: s.res.wood, hunger: player(s).hunger };
    const n = s.page.lines.length;
    const after = endActions(s);
    expect(after.phase).toBe('journal');
    expect(after.page.lines.length).toBe(n);
    expect({ food: after.res.food, wood: after.res.wood, hunger: player(after).hunger }).toEqual(before);
    const done = nextDay(after);
    expect(done.phase).toBe('ended');
    expect(done.ending?.id).toBe('pirate');
  });

  it('낮에 쓰러진 날에도 평온한 밤의 한 줄이 붙지 않는다', () => {
    const s = run();
    s.phase = 'actions';
    s.flags.lastStand = 1;
    player(s).health = 0;
    checkDeath(makeCtx(s));
    expect(s.pendingEnding).toBeDefined();
    const n = s.page.lines.length;
    const after = endActions(s);
    expect(after.page.lines.length).toBe(n);
    expect(after.phase).toBe('journal');
  });
});

describe('정신 붕괴는 배구공이 없어도 말이 된다', () => {
  it('배구공을 챙기지 않은 판에서는 글도 그림도 배구공을 내세우지 않는다', () => {
    expect(content.endingMap['madness'].text).not.toMatch(/^배구공이/);
    expect(content.eventMap['X15'].text).not.toContain('배구공');
    const s = run();
    s.ending = { id: 'madness', day: s.day, titles: [] };
    expect(endingStage(s).prop).toBeNull();
    s.items.push({ ...s.items[0], id: 'volleyball', uid: 9999 });
    expect(endingStage(s).prop).toBe('volleyball');
    const listen = content.eventMap['X15'].choices.find((c) => c.label === '그 말을 듣는다')!;
    expect(listen.out!.cases![0].when).toEqual({ has: 'volleyball' });
    expect(listen.out!.cases![1].text).not.toContain('배구공');
  });
});
