import { useState } from 'react';
import { content } from '../../content';
import { prepDone } from '../../survival/arcs';
import { activeArcs, type ActiveArc } from '../../survival/arcs';
import { evalCond, makeCtx } from '../../survival/rules';
import type { RunState } from '../../survival/state';
import { BALANCE, companions } from '../../survival/state';
import { BOAT_NAME } from '../../survival/voyage';
import { PLACE_NAMES, isKnown } from '../../survival/world';
import { ItemSymbol } from './ItemIcon';

function dday(left: number | null, id: string): string {
  if (left === null) return id === 'voyage' ? '준비되면 출항' : id === 'light' ? '다 고치면 점등' : '';
  return left === 0 ? '오늘' : `D-${left}`;
}

function ArcCard({ run, arc, open, onToggle }: { run: RunState; arc: ActiveArc; open: boolean; onToggle?: () => void }) {
  const { def, left } = arc;
  const ctx = makeCtx(run);
  const list = def.prep.filter((p) => arc.run.done.includes(p.id) || !p.need || evalCond(ctx, p.need));
  const done = list.filter((p) => prepDone(run, `${def.id}.${p.id}`)).length;
  const urgent = left !== null && left <= 1;
  return (
    <section className={`arc arc-${def.tone} ${urgent ? 'arc-urgent' : ''}`} aria-label={`국면: ${def.name}`}>
      <button className="arc-head" aria-expanded={open} disabled={!onToggle} onClick={onToggle}>
        <span className="arc-icon" aria-hidden="true">
          <ItemSymbol symbol={def.emoji} size={28} />
        </span>
        <span className="arc-title">
          <b>{def.name}</b>
          <span className="arc-bar" aria-hidden="true">
            {list.map((p, i) => (
              <span key={p.id} className={i < done ? 'on' : ''} />
            ))}
          </span>
        </span>
        <span className="arc-count">
          준비 {done}/{list.length}
        </span>
        <span className="arc-dday">{def.meter ? `${def.meter.label} ${Math.round(run.flags[def.meter.flag] ?? 0)}%` : dday(left, def.id)}</span>
      </button>
      {open && (
        <div className="arc-body">
          <p className="small">{def.desc}</p>
          {def.meter && (
            <div className="arc-meter" role="meter" aria-label={def.meter.label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(run.flags[def.meter.flag] ?? 0)}>
              <span style={{ width: `${Math.min(100, run.flags[def.meter.flag] ?? 0)}%` }} />
            </div>
          )}
          <ul className="arc-list">
            {list.map((p) => {
              const ok = prepDone(run, `${def.id}.${p.id}`);
              const known = isKnown(run, p.place);
              return (
                <li key={p.id} className={ok ? 'done' : ''}>
                  <span className="arc-check" aria-hidden="true">
                    {ok ? '■' : '□'}
                  </span>
                  <span>{p.label}</span>
                  {!ok && <span className={`arc-place ${known ? (run.loc === p.place ? 'here' : '') : 'unknown'}`}>{known ? PLACE_NAMES[p.place] : '아직 모르는 곳'}</span>}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}

/** 국면이 없어도 늘 있는 목표: 30일 버티기와 직업마다 다른 개인 목표 */
function GoalCard({ run }: { run: RunState }) {
  const max = BALANCE.maxDays;
  const left = Math.max(0, max - run.day);
  const job = content.jobs.find((j) => j.id === run.job);
  const progress =
    run.job === 'chef'
      ? ` · 지금 동료 ${companions(run).length}명, ${Math.min(run.day, 30)}/30일째, 잃은 사람 ${run.stats.companionsLost}명`
      : '';
  return (
    <section className="arc arc-good arc-base" aria-label="기본 목표">
      <div className="arc-head">
        <span className="arc-icon" aria-hidden="true">
          <ItemSymbol symbol="🗓️" size={28} />
        </span>
        <span className="arc-title">
          <b>{max}일 버티기</b>
          <span className="arc-meter" role="meter" aria-label="지난 날" aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.min(run.day, max)}>
            <span style={{ width: `${Math.min(100, (run.day / max) * 100)}%` }} />
          </span>
        </span>
        <span className="arc-count">
          {run.day}/{max}일
        </span>
        <span className="arc-dday">{left ? `D-${left}` : '오늘'}</span>
      </div>
      <div className="arc-body">
        <p className="small">{max}일째까지 살아 있으면 결말을 맞는다. 그 전에 구조되거나 섬을 떠나도 된다.</p>
        {job && (
          <p className="small">
            <b>
              {job.emoji} 개인 목표 · {job.goalTitle}
            </b>
            <br />
            {job.goal}
            {progress}
          </p>
        )}
      </div>
    </section>
  );
}

/** 결말로 가는 국면: 무엇을 앞두고 있고, 며칠 남았고, 무엇을 준비했는가 */
/** always: 좁은 화면의 목표 탭처럼 언제든 펼쳐 볼 수 있을 때 (30일 버티기·개인 목표도 함께) */
export default function ArcPanel({ run, always }: { run: RunState; always?: boolean }) {
  const arcs = activeArcs(run);
  const planning = always || run.phase === 'allocate' || run.phase === 'actions';
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  if (run.voyage || (!arcs.length && !always)) return null;
  return (
    <div className="arcs">
      {arcs.map((a, i) => (
        <ArcCard
          key={a.def.id}
          run={run}
          arc={a}
          open={planning && !(closed[a.def.id] ?? i > 0)}
          onToggle={planning ? () => setClosed((c) => ({ ...c, [a.def.id]: !(c[a.def.id] ?? i > 0) })) : undefined}
        />
      ))}
      {always && <GoalCard run={run} />}
    </div>
  );
}

/** 항해 중: 섬 지도 자리에 바다 위의 길을 보여 준다 */
export function VoyagePanel({ run }: { run: RunState }) {
  const v = run.voyage;
  if (!v) return null;
  const left = Math.max(0, BALANCE.seaLegs - v.leg);
  const hullWord = v.hull >= 60 ? '튼튼하다' : v.hull >= 35 ? '삐걱댄다' : v.hull >= 15 ? '물이 샌다' : '풀리기 직전';
  return (
    <section className="voyage-panel" aria-label="항해">
      <header className="voyage-head">
        <b>
          <ItemSymbol symbol="⛵" size={20} /> {BOAT_NAME[v.boat]} · 바다 위 {run.day - v.startDay}일째
        </b>
        <span className="small">{left > 0 ? `육지까지 ${left}일쯤` : '마지막 힘을 쓸 때'}</span>
      </header>
      <div className="voyage-sea" role="meter" aria-label="나아간 거리" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v.dist)}>
        <span className="voyage-isle">
          <ItemSymbol symbol="🏝️" size={24} />
        </span>
        <span className="voyage-track">
          <span className="voyage-wake" style={{ width: `${v.dist}%` }} />
          <span className="voyage-boat" style={{ left: `${v.dist}%` }}>
            <ItemSymbol symbol="⛵" size={28} />
          </span>
          {v.chased && (run.flags.seaChased ?? 0) > 0 && (
            <span className="voyage-chaser" style={{ left: `${Math.max(0, v.dist - 18)}%` }} title="해적이 뒤쫓는다">
              <ItemSymbol symbol="🏴‍☠️" size={22} />
            </span>
          )}
        </span>
        <span className="voyage-isle">
          <ItemSymbol symbol="🏠" size={24} />
        </span>
      </div>
      <div className="voyage-hull">
        <span className="small">선체</span>
        <span className="voyage-hull-track">
          <span className={v.hull < 35 ? 'low' : ''} style={{ width: `${v.hull}%` }} />
        </span>
        <span className="small">{hullWord}</span>
      </div>
    </section>
  );
}
