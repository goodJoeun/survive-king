import { useState } from 'react';
import { content } from '../../content';
import type { Meta } from '../../core/save';
import { useItemNow, usableItems } from '../../survival/engine';
import { BALANCE, type RunState, WEATHER_INFO, baseStage } from '../../survival/state';
import IslandMap from '../components/IslandMap';
import { ActionsPanel, AllocationPanel, EventCard, JournalView } from '../components/Panels';
import StatusPanel, { ResourceBar } from '../components/StatusPanel';
import { deltaList } from '../format';

interface Props {
  run: RunState;
  meta: Meta;
  onChange: (r: RunState) => void;
  onQuit: () => void;
  onAbandon: () => void;
}

const STAGE_NAME = ['', '버티기', '자리잡기', '갈림길'];

export default function Island({ run, meta, onChange, onQuit, onAbandon }: Props) {
  const [modal, setModal] = useState<'bag' | 'journal' | 'menu' | null>(null);
  const stage = baseStage(run);
  const pathText = run.path === 'escape' ? ' · 떠나는 길' : run.path === 'settle' ? ' · 남는 길' : '';
  return (
    <div className="screen island-screen">
      <header className="topbar">
        <div className="topbar-day">
          <span className="cal-top">DAY</span>
          <b>{run.day}</b>
          <span className="cal-max">/ {BALANCE.maxDays}일</span>
        </div>
        <div className="topbar-weather">
          {WEATHER_INFO[run.weather].emoji} {WEATHER_INFO[run.weather].name}
        </div>
        <div className="topbar-stage muted small">
          거점 {stage}단계 {STAGE_NAME[stage]}
          {pathText}
        </div>
        <div className="topbar-btns">
          <button className="icon-btn" aria-label="가방과 캠프 창고" onClick={() => setModal('bag')}>
            🎒
          </button>
          <button className="icon-btn" aria-label="지난 일지" onClick={() => setModal('journal')}>
            📔
          </button>
          <button className="icon-btn" aria-label="메뉴" onClick={() => setModal('menu')}>
            ☰
          </button>
        </div>
      </header>

      <div className="island-grid">
        <aside className="island-side">
          <IslandMap run={run} />
          <ResourceBar run={run} />
          <StatusPanel run={run} />
          {run.facilities.length > 0 && (
            <div className="facilities">
              {run.facilities.map((f) => (
                <span key={f} className="chip" title={content.facilityMap[f].desc}>
                  {content.facilityMap[f].emoji} {content.facilityMap[f].name}
                </span>
              ))}
              {run.rules.map((r) => (
                <span key={r} className="chip chip-rule" title={content.ruleMap[r].desc}>
                  📜 {content.ruleMap[r].name}
                </span>
              ))}
            </div>
          )}
        </aside>

        <main className="phase">
          {run.phase === 'allocate' && <AllocationPanel key={`a${run.day}`} run={run} onChange={onChange} />}
          {(run.phase === 'morning' || run.phase === 'evening') && <EventCard run={run} onChange={onChange} />}
          {run.phase === 'actions' && <ActionsPanel key={`act${run.day}`} run={run} onChange={onChange} />}
          {run.phase === 'journal' && <JournalView run={run} onChange={onChange} />}
        </main>
      </div>

      {modal && (
        <div className="modal-back" onClick={() => setModal(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <button className="modal-close" aria-label="닫기" onClick={() => setModal(null)}>
              ✕
            </button>
            {modal === 'bag' && <BagView run={run} meta={meta} onChange={onChange} />}
            {modal === 'journal' && <JournalHistory run={run} />}
            {modal === 'menu' && (
              <div className="menu">
                <h3>메뉴</h3>
                <p className="muted small">
                  섬 번호 <b>{run.seed}</b> · 하루가 시작될 때마다 자동 저장된다.
                </p>
                <button className="btn btn-big" onClick={onQuit}>
                  타이틀로 (이어하기 가능)
                </button>
                <button
                  className="btn btn-big btn-danger"
                  onClick={() => {
                    if (window.confirm('이번 판을 포기할까? 기록은 남지 않는다.')) onAbandon();
                  }}
                >
                  이번 판 포기
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function BagView({ run, meta, onChange }: { run: RunState; meta: Meta; onChange: (r: RunState) => void }) {
  const [msg, setMsg] = useState('');
  const known = new Set([...meta.hiddenFound, ...run.discoveries]);
  const usable = usableItems(run);
  return (
    <div>
      <h3>🎒 가방과 캠프 창고</h3>
      <p className="muted small">가방 속 다섯 가지는 시작점이지 전부가 아니다. 섬에서 주운 물건도 여기 쌓인다.</p>
      {usable.length > 0 && (
        <div className="usable">
          {usable.map((u) => (
            <button
              key={u.id}
              className="btn btn-small"
              disabled={!!u.reason}
              onClick={() => {
                const r = useItemNow(run, u.id);
                setMsg(r.text);
                onChange(r.state);
              }}
            >
              {u.label}
              {u.reason && <span className="muted"> ({u.reason})</span>}
            </button>
          ))}
          {msg && <p className="small">{msg}</p>}
        </div>
      )}
      <div className="bag-list">
        {run.items.length === 0 && <p className="muted">아무것도 없다.</p>}
        {run.items.map((it) => {
          const d = content.itemMap[it.id];
          if (!d) return null;
          return (
            <div key={it.uid} className={`bag-item ${it.charges === 0 ? 'spent' : ''}`}>
              <span className="item-emoji">{d.emoji}</span>
              <div>
                <b>{d.name}</b>
                {it.fromBag && <span className="chip chip-small">챙겨 온 것</span>}
                {it.charges !== undefined && <span className="chip chip-small">{it.charges === 0 ? '다 씀' : `남은 ${it.charges}회`}</span>}
                <div className="small">{d.use}</div>
                <div className={`small ${known.has(it.id) ? 'hint' : 'muted'}`}>{known.has(it.id) ? `💡 ${d.hidden}` : '💡 숨은 용도: ???'}</div>
              </div>
            </div>
          );
        })}
      </div>
      {run.lostItems.length > 0 && (
        <p className="small muted">표류 때 잃은 물건: {run.lostItems.map((id) => content.itemMap[id]?.name).join(', ')} — 어딘가로 떠밀려 왔을지도.</p>
      )}
    </div>
  );
}

function JournalHistory({ run }: { run: RunState }) {
  const pages = [...run.journal].reverse();
  return (
    <div>
      <h3>📔 지난 일지</h3>
      {pages.length === 0 && <p className="muted">아직 쓴 일지가 없다.</p>}
      {pages.map((p) => (
        <article key={p.day} className="journal-page small-page">
          <header className="journal-head">
            <span className="journal-day">{p.day}일째</span>
            <span className="journal-weather">{WEATHER_INFO[p.weather].emoji}</span>
          </header>
          {p.lines.map((l, i) => (
            <p key={i} className={`jl jl-${l.kind ?? 'plain'}`}>
              {l.text}
            </p>
          ))}
          <div className="journal-margin inline">
            {deltaList(p.deltas).map((x) => (
              <span key={x.key} className={x.value > 0 ? 'up' : 'down'}>
                {x.label} {x.value > 0 ? '+' : ''}
                {x.value}
              </span>
            ))}
          </div>
        </article>
      ))}
    </div>
  );
}
