import { useRef, useState } from 'react';
import { content } from '../../content';
import { play } from '../../core/sfx';
import { findOption, performAction, type ActionReport } from '../../survival/actions';
import { INGREDIENT_IDS, ingredientCount, recipeViews } from '../../survival/craft';
import type { RunState } from '../../survival/state';
import { fmtClock } from '../../survival/world';
import EventStage from './EventStage';
import ItemIcon, { PixelText } from './ItemIcon';
import { Deltas } from './Panels';
import Workbench from './Workbench';

/** 지금 작업대에 앉을 수 없는 까닭. 설계도와 재료는 언제든 볼 수 있다 */
export function craftGate(run: RunState): string | undefined {
  if (run.voyage) return '바다 위에는 작업대가 없다.';
  if (run.phase === 'allocate' || run.phase === 'morning') return '아침 일을 마치고 낮이 되면 만들 수 있다.';
  if (run.phase === 'field') return '눈앞의 일부터 마쳐야 한다.';
  if (run.phase !== 'actions' || run.pendingEnding) return '오늘은 손을 놓았다. 내일 낮에 다시 만들 수 있다.';
  if (run.loc !== 'camp') return '작업대는 캠프에 있다. 캠프로 돌아가면 만들 수 있다.';
  const o = findOption(run, 'craft');
  return o ? o.disabled && `${o.disabled}.` : '지금은 만들 수 없다.';
}

/** 만드는 법을 알고 재료도 다 있는 것의 수 (메뉴의 숫자) */
export function readyCount(run: RunState, known: readonly string[]): number {
  return recipeViews(run, known).filter((v) => v.known && v.ready && !v.owned).length;
}

/** 가진 섬 재료의 수 (땔감은 빼고) */
export function matCount(run: RunState): number {
  return INGREDIENT_IDS.reduce((n, g) => n + (g === 'wood' ? 0 : ingredientCount(run, g)), 0);
}

/** 만들기 메뉴: 작업대와 설계도, 방금 만든 결과 */
export default function CraftMenu({ run, knownRecipes, onChange }: { run: RunState; knownRecipes: readonly string[]; onChange: (r: RunState) => void }) {
  const [last, setLast] = useState<{ n: number; report: ActionReport; made?: string } | null>(null);
  const top = useRef<HTMLDivElement>(null);
  const gate = craftGate(run);
  const onCraft = (mix: string[], goal?: string) => {
    const { state, report } = performAction(run, 'craft', mix.join('+') + (goal ? `>${goal}` : ''));
    play(state === run ? 'denied' : 'build');
    const t = state === run ? undefined : state.craftTries?.[0];
    const recipe = t?.result === 'made' ? content.recipes.find((r) => [...r.mix].sort().join() === [...t.mix].sort().join()) : undefined;
    // 이미 있는 물건이면 재료를 쓰지 않고 손을 멈춘다
    const made = recipe?.mix.some((g) => ingredientCount(state, g) < ingredientCount(run, g)) ? recipe.item : undefined;
    if (made) play('good', 0.4);
    setLast({ n: (last?.n ?? 0) + 1, report, made });
    onChange(state);
    top.current?.scrollIntoView({ block: 'start' });
  };
  return (
    <div className="craft-menu" ref={top}>
      <h3>
        <ItemIcon id="ui-hammer" /> 만들기
      </h3>
      {gate && (
        <p className="craft-gate small" role="status">
          <ItemIcon id="ui-lock" size={18} /> {gate}
        </p>
      )}
      {last && (
        <div className={`report craft-result ${last.made ? 'made' : ''}`} aria-live="polite" key={last.n}>
          <div className="report-head">
            <b>
              {last.made && <ItemIcon id={last.made} size={32} />}
              {last.made ? `${content.itemMap[last.made].name} 완성` : last.report.title}
            </b>
            {last.report.from !== undefined && last.report.to !== undefined && (
              <span className="report-time">
                {fmtClock(last.report.from)} → {fmtClock(last.report.to)}
              </span>
            )}
          </div>
          <p>{last.report.text}</p>
          {last.made && run.loc === 'camp' && <EventStage run={run} place fresh={[last.made]} />}
          {last.report.notes.length > 0 && (
            <ul className="notes">
              {last.report.notes.map((n, i) => (
                <li key={i}>
                  <PixelText text={n} />
                </li>
              ))}
            </ul>
          )}
          <Deltas d={last.report.deltas} />
        </div>
      )}
      <Workbench run={run} knownRecipes={knownRecipes} blocked={gate} onCraft={onCraft} />
    </div>
  );
}
