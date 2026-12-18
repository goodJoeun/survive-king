import { describe, expect, it } from 'vitest';
import { campModel } from '../src/island/scene';
import { chooseOption, createRun, endActions, eventView } from '../src/survival/engine';
import { performAction } from '../src/survival/actions';
import { campRank, completed, eveningStory, expeditions, nextTrail } from '../src/survival/islandStories';
import { makeCompanion, makeCtx } from '../src/survival/rules';

function start(day = 9) {
  const s = createRun({ seed: 'CAMP', job: 'office', difficulty: 'normal', bag: [], lostItems: [], drifted: false, prepTimeLeft: 0 });
  s.people.push(makeCompanion(makeCtx(s), 'cook'));
  s.day = s.page.day = day;
  s.phase = 'actions';
  s.current = null;
  s.clock = 550;
  s.weather = 'sunny';
  s.morningQueue = [];
  s.eveningQueue = [];
  s.crisis = undefined;
  return s;
}

describe('모닥불 곁의 동료', () => {
  it.each(['cook', 'crew', 'expert', 'hermit', 'generic'] as const)('%s의 두 선택 모두 이름과 결말을 보존한다', template => {
    const s = start();
    s.people[1].template = template;
    s.clock = 1110;
    const evening = endActions(s);
    expect(eventView(evening)?.text).toContain(s.people[1].name);
    const [a, b] = [0, 1].map(i => chooseOption(evening, i).people[1]);
    expect(a.memory?.text).toBeTruthy();
    expect(b.memory?.text).toBeTruthy();
    expect(a.memory?.text).not.toBe(b.memory?.text);
    expect(a.trust).toBeGreaterThan(b.trust);
  });

  it('실제 저녁 선택은 당사자에게만 남고 다시 열리지 않는다', () => {
    const s = start();
    s.clock = 1110;
    s.people.push(makeCompanion(makeCtx(s), 'crew'));
    expect(endActions(s).current?.id).toBe('G2'); // 세 사람이 되면 첫 회의가 먼저다.
    s.seen.G2 = 8;
    const evening = endActions(s);
    expect(evening.current?.id).toBe('BOND_COOK');
    expect(eventView(evening)?.text).toContain(s.people[1].name);
    const next = chooseOption(evening, 0);
    expect(next.people[1].memory?.title).toBe('마지막 주문서');
    expect(next.people[1].trust).toBe(evening.people[1].trust + 8);
    expect(next.people[2].memory).toBeUndefined();
    expect(eveningStory(next)).toBeUndefined();
    next.day += 3;
    expect(eveningStory(JSON.parse(JSON.stringify(next)))?.id).toBe('BOND_CREW');
  });
  it('합류 직후와 위기에는 쉬고 같은 직업도 다른 이야기를 쓴다', () => {
    const s = start(7);
    expect(eveningStory(s)).toBeUndefined();
    s.day = 8;
    s.people[1].joinedDay = 7;
    expect(eveningStory(s)).toBeUndefined();
    s.day = 10;
    s.crisis = 'U1';
    expect(eveningStory(s)).toBeUndefined();
    s.crisis = undefined;
    s.seen.BOND_COOK = 8;
    expect(eveningStory(s)?.id).toBe('BOND_HOME');
  });
});

describe('섬 탐험과 캠프', () => {
  it.each(expeditions)('$title 개방일과 역순 조사, 중복 보상 방지', e => {
    const s = start(e.day - 1);
    const [a, b] = e.sites;
    s.loc = b;
    s.zones[b].found = true;
    expect(performAction(s, 'survey').state.flags['survey_' + b]).toBeUndefined();
    s.day = e.day;
    const first = performAction(s, 'survey').state;
    expect(first.flags['survey_' + b]).toBe(e.day);
    expect(completed(first, e)).toBe(false);
    first.phase = 'actions';
    first.current = null;
    first.loc = a;
    first.zones[a].found = true;
    const { state, report } = performAction(first, 'survey');
    expect(completed(state, e)).toBe(true);
    expect(report.deltas[e.reward]).toBeGreaterThanOrEqual(2);
    expect(campModel(state, false).pennants).toEqual([e.color]);
    state.phase = 'actions';
    state.current = null;
    expect(performAction(state, 'survey').report.notes.join()).not.toContain(e.title);
  });
  it('처음에는 해변을 경유하고 도착한 곳에서는 둘러보기를 안내한다', () => {
    const s = start();
    expect(nextTrail(s, 'wreck')).toEqual({ kind: 'travel', to: 'beach' });
    s.loc = 'beach';
    expect(nextTrail(s, 'wreck')).toEqual({ kind: 'explore', to: 'wreck' });
    expect(nextTrail(s, 'beach')?.kind).toBe('survey');
    expect(campRank(s)).toBe(0);
    s.facilities = ['campfire'];
    expect(campRank(s)).toBe(1);
    s.facilities.push('shelter', 'rain_catcher');
    expect(campRank(s)).toBe(2);
    s.facilities.push('signal_tower');
    expect(campRank(s)).toBe(3);
  });
});
