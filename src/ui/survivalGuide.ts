import { fatigue, listActions, workOf } from '../survival/actions';
import { nightForecast } from '../survival/climate';
import type { RunState } from '../survival/state';
import { fmtDuration } from '../survival/world';
import { waterGuide } from './waterGuide';

type Groups = ReturnType<typeof listActions>;

/** 한 번에 한 가지 행동만 짚는다. 실행과 시간 경과는 플레이어가 선택한다. */
export function survivalGuide(run: RunState, groups: Groups) {
  const late = run.clock >= run.dayEnd;
  const water = late ? null : waterGuide(run, groups);
  const fallback = water && { ...water, title: '물 0', icon: 'resource_water' };
  if (run.difficulty !== 'easy' && run.difficulty !== 'normal') return fallback;

  function suggest(key: string, title: string, icon: string, text: string, go: string) {
    for (const group of groups) {
      const o = group.options.find(o => o.kind + '-' + o.arg === key);
      if (!o || o.disabled || o.folded || o.strain || o.warn || o.confirm) continue;
      if (!late && run.clock + o.minutes > run.dayEnd) continue;
      return { key, title, icon, text: text + ' · ' + fmtDuration(o.minutes), go, tab: group.kind };
    }
    return null;
  }

  if (fallback) return fallback;
  const tired = fatigue(run);
  if (!late && tired.ratio >= 0.8) {
    const rest = (tired.ratio >= 1 && suggest('rest-long', '탈진', 'ui-fatigue', '더 일하면 체력이 깎인다. 푹 쉬자.', '휴식 보기'))
      || suggest('rest-nap', tired.word, 'ui-fatigue', '무리하기 전에 낮잠으로 피로를 풀자.', '낮잠 보기')
      || suggest('rest-shade', tired.word, 'ui-fatigue', '그늘에서 잠깐 숨을 돌리자.', '휴식 보기');
    if (rest) return rest;
  }

  const night = nightForecast(run);
  if (night.level === 'fine' || night.level === 'cozy') return null;
  const warm = (key: string, text: string, go: string) => suggest(key, '밤 추위', 'ui-temp', text, go);
  if (run.loc !== 'camp') {
    if (nightForecast(run, run.loc).warm > night.warm) {
      const bed = warm('sleep-' + run.loc, '여기서 자면 캠프보다 따뜻하다.', '잠자리 보기');
      if (bed) return bed;
    }
    if (!late && !run.facilities.some(id => ['shelter', 'hut', 'lean_to'].includes(id)) && run.res.materials < 4) {
      return warm('task-driftwood', '쉼터에 쓸 자재를 해변에서 찾자.', '수색 보기')
        ?? warm('task-vines', '쉼터에 쓸 덩굴을 모으자.', '채집 보기');
    }
    return null;
  }
  if (night.fire) {
    const fire = warm('night-stoke', '땔감 2개를 더 넣으면 밤 온기가 8 오른다.', '장작 보기');
    if (fire) return fire;
  }
  if (late || run.facilities.includes('hut')) return null;
  const build = warm('build-shelter', '임시 쉼터로 비와 바람을 막자.', '쉼터 보기')
    ?? (!run.facilities.includes('shelter') ? warm('build-lean_to', '맨바닥에서 자면 춥다. 바람을 막자.', '건설 보기') : null);
  if (build || run.facilities.some(id => ['shelter', 'lean_to'].includes(id)) || run.res.materials >= 4) return build;

  // 해변까지 갔는데 수색할 시간이 없거나 과로할 상황은 피한다.
  const beach = groups.flatMap(g => g.options).find(o => o.kind === 'travel' && o.arg === 'beach');
  if (!beach || beach.disabled) return null;
  const clock = run.clock + beach.minutes;
  const flags = { ...run.flags, workMin: tired.min + workOf(beach.minutes, beach.effort) };
  const search = listActions({ ...run, flags, loc: 'beach', clock })
    .flatMap(g => g.options).find(o => o.kind === 'task' && o.arg === 'driftwood');
  if (!search || search.disabled || search.strain || clock + search.minutes > run.dayEnd) return null;
  return warm('travel-beach', '쉼터 자재를 찾으러 해변으로 가자.', '이동 보기');
}
