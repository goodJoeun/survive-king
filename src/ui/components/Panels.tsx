import { useMemo, useState } from 'react';
import { play } from '../../core/sfx';
import { type ActionOption, type ActionReport, listActions, performAction } from '../../survival/actions';
import {
  applyAllocation,
  chooseOption,
  continueEvent,
  defaultAllocation,
  endActions,
  eventView,
  foodSupply,
  nextDay,
} from '../../survival/engine';
import { petPresent } from '../../survival/rules';
import { type Allocation, type RunState, WEATHER_INFO } from '../../survival/state';
import { CAT_NAME, deltaList } from '../format';
import EventStage from './EventStage';

type OnChange = (r: RunState) => void;

function Deltas({ d }: { d?: Record<string, number> }) {
  const list = deltaList(d);
  if (!list.length) return null;
  return (
    <div className="deltas">
      {list.map((x) => (
        <span key={x.key} className={`delta ${x.value > 0 ? 'up' : 'down'}`}>
          {x.label} {x.value > 0 ? '+' : ''}
          {x.value}
        </span>
      ))}
    </div>
  );
}

// ─────────────── 배분 ───────────────

export function AllocationPanel({ run, onChange }: { run: RunState; onChange: OnChange }) {
  const [alloc, setAlloc] = useState<Allocation>(() => defaultAllocation(run));
  const supplyFood = foodSupply(run);
  const usedFood = Object.values(alloc.food).filter(Boolean).length;
  const usedWater = Object.entries(alloc.water).filter(([, v]) => v).length;
  const toggle = (kind: 'food' | 'water', id: string) => {
    setAlloc((a) => {
      const next = { food: { ...a.food }, water: { ...a.water } };
      const on = !next[kind][id];
      const used = Object.values(next[kind]).filter(Boolean).length;
      const cap = kind === 'food' ? supplyFood : run.res.water;
      if (on && used >= cap) return a;
      next[kind][id] = on;
      return next;
    });
    play('click');
  };
  const rows = [
    ...run.people.map((p) => ({ id: p.id, label: `${p.emoji} ${p.name}`, hunger: p.hunger, thirst: p.thirst, pet: false })),
    ...(run.pet && petPresent(run)
      ? [{ id: 'pet', label: `${run.pet.kind === 'dog' ? '🐕' : '🐈'} ${run.pet.name}`, hunger: run.pet.hunger, thirst: -1, pet: true }]
      : []),
  ];
  const landing = run.day === 1 ? run.page.lines.filter((l) => l.kind !== 'weather') : [];
  return (
    <div className="panel">
      {landing.length > 0 && (
        <div className="landing">
          <b>🏝️ 상륙</b>
          {landing.map((l, i) => (
            <p key={i} className={l.kind === 'alert' ? 'bad' : ''}>
              {l.text}
            </p>
          ))}
        </div>
      )}
      <h3 className="panel-title">물·식량 배분</h3>
      <p className="muted small">
        식량 {supplyFood - usedFood}/{supplyFood} 남음 · 물 {run.res.water - usedWater}/{run.res.water} 남음
        {run.res.rice > 0 && !run.facilities.includes('campfire') && ' · 쌀은 모닥불이 있어야 먹을 수 있다'}
      </p>
      <div className="alloc-rows">
        {rows.map((r) => (
          <div key={r.id} className="alloc-row">
            <span className="alloc-name">{r.label}</span>
            <button className={`alloc-toggle ${alloc.food[r.id] ? 'on' : ''}`} onClick={() => toggle('food', r.id)}>
              🍖 <small>{Math.round(r.hunger)}</small>
            </button>
            {r.pet ? (
              <span className="alloc-toggle ghost" />
            ) : (
              <button className={`alloc-toggle ${alloc.water[r.id] ? 'on' : ''}`} onClick={() => toggle('water', r.id)}>
                💧 <small>{Math.round(r.thirst)}</small>
              </button>
            )}
          </div>
        ))}
      </div>
      <p className="muted small">
        배부름·수분은 밤마다 줄어든다 (허기 -18, 갈증 -22, 더운 날 더). 0이 되면 체력이 깎인다 — 갈증은 이틀이면 치명적이다.
      </p>
      <button className="btn btn-primary btn-big" onClick={() => onChange(applyAllocation(run, alloc))}>
        배분하고 하루 시작
      </button>
    </div>
  );
}

// ─────────────── 사건 카드 ───────────────

const RESULT_NAME = { crit: '대성공!', ok: '성공', fail: '실패', fumble: '대실패…' } as const;

export function EventCard({ run, onChange }: { run: RunState; onChange: OnChange }) {
  const v = eventView(run);
  if (!v) return null;
  const r = v.resolved;
  return (
    <div className={`panel event-card tone-${v.tone ?? 'neutral'}`}>
      <div className="event-meta">
        <span className="chip">{CAT_NAME[v.cat] ?? v.cat}</span>
        <span className="muted small">{run.phase === 'morning' ? '아침' : '저녁'}</span>
      </div>
      <EventStage run={run} />
      <h3 className="event-title">{v.title}</h3>
      <p className="event-text">{v.text}</p>
      {!r && (
        <div className="choices">
          {v.choices.map((c) => (
            <button
              key={c.index}
              className="choice"
              disabled={!!c.disabled}
              onClick={() => {
                play('click');
                const next = chooseOption(run, c.index);
                const res = next.current?.resolved?.check?.result;
                if (res === 'crit' || res === 'ok') play('good');
                else if (res === 'fail' || res === 'fumble') play('bad');
                onChange(next);
              }}
            >
              <span className="choice-label">{c.label}</span>
              <span className="choice-tags">
                {c.cost && <span className="chip chip-small">{c.cost}</span>}
                {c.usesItem && <span className="chip chip-small">{c.usesItem} 사용</span>}
                {c.odds && (
                  <span className={`chip chip-odds odds-${oddsClass(c.odds.chance)}`}>
                    {c.odds.verbal}
                    {v.showNumbers && ` ${c.odds.chance}%`}
                  </span>
                )}
                {c.disabled && <span className="chip chip-bad chip-small">{c.disabled}</span>}
              </span>
              {c.hint && <span className="choice-hint">📚 {c.hint}</span>}
            </button>
          ))}
        </div>
      )}
      {r && (
        <div className="event-result">
          {r.check && (
            <div className={`result-badge res-${r.check.result}`}>
              {RESULT_NAME[r.check.result]}
              {v.showNumbers && <span className="small"> (확률 {r.check.chance}%)</span>}
            </div>
          )}
          <p>{r.text}</p>
          {r.notes && r.notes.length > 0 && (
            <ul className="notes">
              {r.notes.map((n, i) => (
                <li key={i}>{n}</li>
              ))}
            </ul>
          )}
          <Deltas d={r.deltas} />
          <button className="btn btn-primary btn-big" onClick={() => onChange(continueEvent(run))}>
            계속 →
          </button>
        </div>
      )}
    </div>
  );
}

function oddsClass(c: number): string {
  if (c >= 80) return 'sure';
  if (c >= 60) return 'good';
  if (c >= 40) return 'even';
  if (c >= 15) return 'risky';
  return 'miracle';
}

// ─────────────── 행동 ───────────────

export function ActionsPanel({ run, onChange }: { run: RunState; onChange: OnChange }) {
  const groups = useMemo(() => listActions(run), [run]);
  const [tab, setTab] = useState<string>(() => groups[0]?.kind ?? 'explore');
  const [report, setReport] = useState<ActionReport | null>(null);
  const [confirm, setConfirm] = useState<ActionOption | null>(null);
  const current = groups.find((g) => g.kind === tab) ?? groups[0];

  const doIt = (o: ActionOption) => {
    if (o.confirm && confirm !== o) {
      setConfirm(o);
      return;
    }
    setConfirm(null);
    play('click');
    // 행동을 다 써도 결과를 먼저 보여 주고, 아래 버튼으로 저녁으로 넘어간다
    const { state, report: rep } = performAction(run, o.kind, o.arg);
    setReport(rep);
    onChange(state);
  };

  const done = run.actionsLeft <= 0 || !!run.pendingEnding;
  const showNumbers = run.items.some((i) => i.id === 'encyclopedia');
  return (
    <div className="panel">
      <div className="panel-title-row">
        <h3 className="panel-title">오늘의 행동</h3>
        <span className="action-pips" aria-label={`남은 행동 ${run.actionsLeft}`}>
          {Array.from({ length: run.actionsLeft + run.actionsUsed }).map((_, i) => (
            <span key={i} className={`pip ${i < run.actionsUsed ? 'used' : ''}`} />
          ))}
        </span>
      </div>
      {report && (
        <div className="report">
          <b>{report.title}</b>
          <p>{report.text}</p>
          {report.notes.length > 0 && (
            <ul className="notes">
              {report.notes.map((n, i) => (
                <li key={i}>{n}</li>
              ))}
            </ul>
          )}
          <Deltas d={report.deltas} />
        </div>
      )}
      {!done && (
        <>
          <div className="tabs" role="tablist">
            {groups.map((g) => (
              <button key={g.kind} role="tab" aria-selected={g.kind === current?.kind} className={`tab ${g.kind === current?.kind ? 'active' : ''}`} onClick={() => setTab(g.kind)}>
                {g.emoji} {g.label}
              </button>
            ))}
          </div>
          <div className="options">
            {current?.options.length === 0 && <p className="muted small">할 수 있는 것이 없다.</p>}
            {current?.options.map((o) => (
              <button key={`${o.kind}-${o.arg}`} className={`option ${confirm === o ? 'confirming' : ''}`} disabled={!!o.disabled} onClick={() => doIt(o)}>
                <span className="option-emoji">{o.emoji}</span>
                <span className="option-body">
                  <span className="option-label">
                    {o.label}
                    {o.odds && (
                      <span className={`chip chip-odds odds-${oddsClass(o.odds.chance)}`}>
                        {o.odds.verbal}
                        {showNumbers ? ` ${o.odds.chance}%` : ''}
                      </span>
                    )}
                  </span>
                  {o.desc && <span className="option-desc">{o.desc}</span>}
                  {o.disabled && <span className="option-desc bad">{o.disabled}</span>}
                  {confirm === o && <span className="option-desc warn">⚠️ {o.confirm} — 한 번 더 누르면 실행</span>}
                </span>
              </button>
            ))}
          </div>
        </>
      )}
      <button
        className={`btn btn-big ${done ? 'btn-primary' : ''}`}
        onClick={() => {
          setReport(null);
          onChange(endActions(run));
        }}
      >
        {done ? '저녁이 된다 →' : `남은 행동 ${run.actionsLeft}회 포기하고 하루 마무리`}
      </button>
    </div>
  );
}

// ─────────────── 일지 ───────────────

export function JournalView({ run, onChange }: { run: RunState; onChange: OnChange }) {
  const page = run.page;
  return (
    <div className="panel">
      <article className="journal-page">
        <header className="journal-head">
          <span className="journal-day">{page.day}일째</span>
          <span className="journal-weather">
            {WEATHER_INFO[page.weather].emoji} {WEATHER_INFO[page.weather].name}
          </span>
        </header>
        <div className="journal-body">
          <div className="journal-lines">
            {page.lines.map((l, i) => (
              <p key={i} className={`jl jl-${l.kind ?? 'plain'}`}>
                {l.text}
              </p>
            ))}
          </div>
          <aside className="journal-margin">
            {deltaList(page.deltas).map((x) => (
              <div key={x.key} className={x.value > 0 ? 'up' : 'down'}>
                {x.label} {x.value > 0 ? '+' : ''}
                {x.value}
              </div>
            ))}
          </aside>
        </div>
      </article>
      <button className="btn btn-primary btn-big" onClick={() => onChange(nextDay(run))}>
        {run.pendingEnding ? '결말 보기 →' : '잠든다 · 다음 날 →'}
      </button>
    </div>
  );
}
