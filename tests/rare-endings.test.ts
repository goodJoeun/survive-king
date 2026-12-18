import { describe, expect, it } from 'vitest';
import { content } from '../src/content';
import { emptyMeta, recordRun } from '../src/core/save';
import { performAction } from '../src/survival/actions';
import { startArc } from '../src/survival/arcs';
import { evalCond, makeCtx } from '../src/survival/rules';
import { applyAllocation, chooseOption, continueEvent, createRun, defaultAllocation, endActions, eventView, nextDay, tideTableChance } from '../src/survival/engine';
import { player, type RunState } from '../src/survival/state';

// 중간 저장에 해당하는 준비 상태만 구성한다. 당첨 판정, 사건 큐, 결말은 엔진에 맡긴다.
function camp(seed: string, day: number, bag: string[] = []) {
  const s = createRun({ seed, job: 'office', difficulty: 'easy', bag, lostItems: [], drifted: false, prepTimeLeft: 20 });
  s.day = s.page.day = day;
  s.phase = 'actions';
  s.clock = 1080;
  s.dayEnd = 1140;
  s.facilities = ['campfire', 'shelter'];
  Object.assign(s.res, { water: 25, food: 25, wood: 15, materials: 15, ramen: 5 });
  Object.assign(player(s), { health: 95, hunger: 90, thirst: 90, mental: 90 });
  return s;
}

function party(s: RunState) {
  for (const id of ['가람', '하늘']) s.people.push({
    id, name: id, emoji: '🧑', hunger: 90, thirst: 90, health: 90, mental: 90, statuses: [],
    trust: 85, trait: 'diligent', zeroMentalDays: 0, template: 'generic',
  });
}

type Route = { start: (s: RunState) => RunState; choices: Record<string, number>; via: string[]; day?: number; bag?: string[] };

function runRoute(s: RunState, route: Route) {
  s = route.start(s);
  const seen: string[] = [];
  for (let i = 0; i < 180 && s.phase !== 'ended'; i++) {
    if (s.phase === 'allocate') s = applyAllocation(s, defaultAllocation(s));
    else if (s.phase === 'actions') s = endActions(s);
    else if (s.phase === 'journal') {
      if (!s.pendingEnding && s.day >= (route.day ?? 16) + 6) break;
      s = nextDay(s);
    } else if (s.current?.resolved) s = continueEvent(s);
    else {
      const v = eventView(s)!;
      seen.push(v.id);
      const open = v.choices.filter(c => !c.disabled);
      const index = route.choices[v.id];
      const choice = index === undefined ? open[0] : open.find(c => c.index === index);
      if (!choice) break;
      s = chooseOption(s, choice.index);
    }
  }
  return { s, seen };
}

function ship(kind: number, board: number, bag: string[] = []): Route {
  return {
    bag, start: s => {
      s.flags.sos = 1;
      if (board === 2) party(s);
      if (kind === 2) s.flags.survey_jungle = s.flags.survey_falls = 14;
      return s;
    },
    choices: { D9: kind, R5: 0, D8: board, D8B: 0, W8: 0 },
    via: ['D9', 'R5', 'D8', ...(board === 2 ? ['D8B'] : board === 5 ? ['W8'] : [])],
  };
}

function settlement(name: number): Route {
  return {
    day: 19, start: s => { party(s); s.flags.lastBond = 12; s.facilities.push('garden'); return s; },
    choices: { X19: name, X8: 0 }, via: ['X19', 'X8'],
  };
}

const routes: Record<string, Route> = {
  rescue_fisher: ship(0, 4),
  rescue_cargo: ship(1, 4),
  memoir: ship(0, 4, ['diary']),
  last_seat: ship(1, 2),
  research: ship(2, 5),
  rescue_cruise: ship(3, 4),
  rescue_lighthouse: {
    ...ship(0, 4),
    start: s => {
      s.zones.lighthouse.found = true;
      startArc(s, 'light', 0);
      s.arcs!.light!.done = ['stairs', 'lens', 'gears', 'oil'];
      return s;
    },
    via: ['W4', 'D9', 'R5', 'D8'],
  },
  village: settlement(0),
  republic: settlement(1),
  paradise: {
    day: 20, start: s => { s.facilities.push('garden', 'hut'); return s; },
    choices: { X9: 0, X13: 0 }, via: ['X9', 'X13'],
  },
  diner: {
    day: 18, start: s => {
      s.facilities.push('stove', 'hut');
      s.dishes = content.dishes.slice(0, 6).map(d => d.id);
      return s;
    },
    choices: { M20: 0, M21: 1 }, via: ['M20', 'M21'],
  },
  star: {
    day: 17, bag: ['smartphone', 'solar_charger'],
    start: s => { s.flags.uploads = 2; s.seen.I1 = 11; return s; },
    choices: { I1: 0, I1S: 0 }, via: ['I1', 'I1S'],
  },
  raft_lane: {
    start: s => {
      s.phase = 'voyage';
      s.flags.course = 1;
      s.voyage = { boat: 'raft', hull: 86, dist: 98, leg: 5, chased: false, startDay: 11 };
      s.current = { id: 'V2', resolved: { choiceIndex: 0, text: '', deltas: {} } };
      return s;
    },
    choices: { V9: 0 }, via: ['V9'],
  },
  poisoned: {
    start: s => {
      s.flags.lastStand = 1;
      // 든든한 식사나 지붕의 회복으로 독을 이겨 내는 판은 제외한다.
      s.facilities = ['campfire'];
      player(s).hunger = 35;
      player(s).health = 3;
      player(s).statuses.push({ id: 'poisoning', days: 0 });
      return s;
    },
    choices: {}, via: [],
  },
  lost: {
    start: s => {
      s.clock = 540;
      s.loc = 'palm';
      s.zones.palm.found = true;
      player(s).health = 24;
      return performAction(s, 'explore', 'jungle').state;
    },
    choices: { X14: 0 }, via: ['X14'],
  },
};

describe('미등장 엔딩 14종의 준비 이후 경로', () => {
  it('잠긴 결말 44개에 이름을 공개하지 않는 두 번째 단서가 있다', () => {
    expect(content.endings).toHaveLength(44);
    for (const e of content.endings) {
      expect(e.clue?.trim().length, e.id).toBeGreaterThan(10);
      expect(e.clue).not.toBe(e.hint);
    }
  });

  it('모닥불만으로 마을이 되지 않고, 정착 의사와 신뢰가 있어야 함께 제안한다', () => {
    const s = camp('VOTE', 19);
    party(s);
    s.flags.lastBond = 14;
    const eligible = () => evalCond(makeCtx(s), content.eventMap.X19.when);
    expect(eligible()).toBe(false);
    s.path = 'settle';
    expect(eligible()).toBe(true);
    s.people[1].trust = 10;
    expect(eligible()).toBe(false);
    s.people[1].trust = 85;
    const declined = runRoute(s, { ...settlement(0), start: x => x, choices: { X19: 2 } });
    expect(declined.seen).toContain('X19');
    expect(declined.seen).not.toContain('X8');
  });

  it('새 섬에서 직전 기록이 있어도 직접 고른 배가 그대로 온다', () => {
    const s = camp('ROUTE1', 16);
    s.recentEndings = ['lost', 'rescue_fisher', 'rescue_ship'];
    const result = runRoute(s, routes.rescue_fisher);
    expect(result.s.ending?.id).toBe('rescue_fisher');
    const meta = recordRun({ ...emptyMeta(), recentEndings: s.recentEndings }, result.s).meta;
    expect(meta.recentEndings).toEqual(['rescue_fisher', 'lost', 'rescue_fisher']);
  });

  it.each(Object.entries(routes))('%s', (target, route) => {
    // 실제로 분기를 통과한 시드를 고정해 확률 변화나 경로 단절을 잡는다.
    const seeds: Record<string, number> = {
      rescue_fisher: 1, rescue_cargo: 1, rescue_cruise: 1, memoir: 7, last_seat: 1, research: 1, poisoned: 1, lost: 96,
    };
    const i = seeds[target] ?? 0;
    const { s, seen } = runRoute(camp('ROUTE' + i, route.day ?? 16, route.bag), route);
    expect(s.ending?.id, seen.join(' → ')).toBe(target);
    expect(seen).toEqual(expect.arrayContaining(route.via));
    expect(s.ending!.day).toBeLessThanOrEqual(30);
    const meta = recordRun(emptyMeta(), s).meta;
    expect(meta.endings[target].count).toBe(1);
    expect(meta.recentEndings).toEqual([target]);
  });

  it('최근 결말에 따라 조수표의 기회만 조정한다', () => {
    expect(tideTableChance(['new_land'], 0.1)).toBe(0.2);
    expect(tideTableChance(['rescue_cargo'], 0.1)).toBe(0.05);
    expect(tideTableChance(['lost'], 0.1)).toBe(0.1);
  });
});
