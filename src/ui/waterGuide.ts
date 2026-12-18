import { type ActionOption, exploreLoss, listActions, workOf } from '../survival/actions';
import type { RunState } from '../survival/state';
import { PLACE_NAMES, type PlaceId, fmtClock, fmtDuration } from '../survival/world';

/** 물을 바로 얻는 낮 일 (장소 일의 id) */
const WATER_TASKS: Record<string, string> = { coconut: '코코넛 따기', spring: '샘물 긷기', drip: '물방울 받기', fallwater: '단물 긷기' };

interface WaterGuide {
  text: string;
  tab: string;
  /** 짚어 줄 일 (kind-arg) */
  key: string;
  go: string;
}

/**
 * 물이 0일 때 다음에 할 일을 하나 짚어 준다: 여기서 물을 얻는 일 → 물 나는 아는 곳으로 가기 → 새 길 내기.
 * 지금 못 하는 일이나 아직 모르는 곳은 짚지 않는다.
 */
export function waterGuide(run: RunState, groups: { kind: string; options: ActionOption[] }[]): WaterGuide | null {
  if (run.res.water > 0) return null;
  const isWater = (o: ActionOption) => !o.disabled && (o.strain ?? 0) < run.people[0].health && !o.warn && ((o.kind === 'task' && !!o.arg && o.arg in WATER_TASKS) || o.kind === 'distill');
  for (const g of groups) {
    const o = g.options.find(isWater);
    if (o) return { text: o.strain ? `${o.label} · 과로로 체력 −${o.strain}` : `여기서 ‘${o.label}’로 물을 구할 수 있다.`, tab: g.kind, key: `${o.kind}-${o.arg}`, go: '그 일 보기' };
  }
  const travel = groups.find((g) => g.kind === 'travel');
  for (const o of travel?.options ?? []) {
    if (o.disabled || o.strain || !o.arg || o.kind !== 'travel') continue;
    // 가 보면 실제로 할 수 있는 물 일이 있는 곳만
    const flags = { ...run.flags, workMin: (run.flags.workMin ?? 0) + workOf(o.minutes, o.effort) };
    const there = listActions({ ...run, flags, loc: o.arg as PlaceId, clock: run.clock + o.minutes })
      .flatMap(g => g.options).find(x => x.kind === 'task' && !x.strain && isWater(x));
    if (there) {
      const total = o.minutes + there.minutes;
      return {
        text: `${PLACE_NAMES[o.arg as PlaceId]}까지 ${fmtDuration(o.minutes)} + ${there.label} ${fmtDuration(there.minutes)}. 총 ${fmtDuration(total)} · ${fmtClock(run.clock + total)} 완료 예상.`,
        tab: 'travel', key: 'travel-' + o.arg, go: '이동 보기',
      };
    }
  }
  for (const g of groups) {
    const route = g.options.find((o) => o.kind === 'explore' && !o.disabled && !o.strain && !o.confirm);
    if (route) return { text: route.label + ' · 실패하면 체력 −' + exploreLoss(run), tab: g.kind, key: 'explore-' + route.arg, go: '길 내기 보기' };
  }
  return null;
}
