import type { ZoneId } from '../../content/types';
import { useMemo } from 'react';
import { activeArcs } from '../../survival/arcs';
import { listActions } from '../../survival/actions';
import { campNames, campRank, completed, expeditions, nextTrail, type TrailStep } from '../../survival/islandStories';
import { type RunState, ZONE_NAMES } from '../../survival/state';
import { PLACE_NAMES, type PlaceId } from '../../survival/world';
import { ItemSymbol } from './ItemIcon';

export type TrailPreview = TrailStep | { to: PlaceId; kind?: 'explore' };

export default function Expeditions({ run, onPreview }: { run: RunState; onPreview: (step: TrailPreview, site: ZoneId) => void }) {
  const active = expeditions.filter(e => run.day >= e.day);
  const planning = run.phase === 'actions' && run.clock < run.dayEnd && !run.pendingEnding;
  const options = useMemo(() => planning && run.day >= expeditions[0].day
    ? listActions(run).flatMap(g => g.options) : [], [run, planning]);
  if (!active.length) return null;
  const next = expeditions[active.length];
  const urgent = activeArcs(run).some(a => a.left !== null && a.left <= 2);
  const current = !urgent && active.find(e => !completed(run, e));
  return (
    <section className="arc expeditions" aria-label="섬 탐험">
      <h3><ItemSymbol symbol="🧭" size={22} /> 섬 탐험 <span>{campNames[campRank(run)]} · 깃발 {active.filter(e => completed(run, e)).length}/{expeditions.length}</span></h3>
      <p>두 곳에서 ‘둘러보기’를 하면 캠프에 깃발이 걸린다. 순서는 자유다.</p>
      {active.map(e => {
        const done = completed(run, e);
        return (
          <details className="expedition" key={e.day} open={current === e}>
            <summary>
              <strong><i style={{ background: e.color }} />{e.title}</strong>
              <span>{done ? '완료' : e.sites.filter(z => run.flags['survey_' + z]).length + '/2'} · {e.prize} +2</span>
            </summary>
            {e.sites.map((z, index) => {
              const day = run.flags['survey_' + z];
              const step = nextTrail(run, z);
              const action = options.find(o => o.kind === step?.kind && (o.kind === 'survey' || o.arg === step?.to));
              const label = step?.kind === 'survey' ? '둘러보기' : step?.kind === 'explore' ? PLACE_NAMES[step.to] + ' 길 내기' : step ? PLACE_NAMES[step.to] + ' 이동' : '';
              return day ? (
                <p key={z}><b>✓ {ZONE_NAMES[z]} · {day}일째</b><br />{e.clues[index]}</p>
              ) : (
                <div key={z} className="trail-step">
                  <b>{ZONE_NAMES[z]}</b>
                  {planning && step && action && !action.disabled
                    ? <button className="btn btn-small" aria-label={ZONE_NAMES[z] + ' 탐험 · ' + label + ' 보기'} onClick={() => onPreview(step, z)}>{label} · {action.minutes}분</button>
                    : <small>{action?.disabled ?? (planning ? label : '낮에 둘러보기')}</small>}
                </div>
              );
            })}
          </details>
        );
      })}
      {next && <small>다음 탐험은 {next.day}일째 열린다.</small>}
    </section>
  );
}
