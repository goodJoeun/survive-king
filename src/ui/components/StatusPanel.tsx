import { content } from '../../content';
import { GAUGE_INFO, type Person, RES_INFO, type RunState, STATUS_INFO, TRAIT_INFO, companions, player } from '../../survival/state';

export function Gauge({ label, value, compact }: { label: string; value: number; compact?: boolean }) {
  const level = value <= 20 ? 'crit' : value <= 45 ? 'low' : 'ok';
  return (
    <div className={`gauge ${compact ? 'compact' : ''}`}>
      <span className="gauge-label">{label}</span>
      <div className="gauge-track">
        <div className={`gauge-fill ${level}`} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
      </div>
      {!compact && <span className="gauge-num">{Math.round(value)}</span>}
    </div>
  );
}

function PersonGauges({ p }: { p: Person }) {
  return (
    <>
      <Gauge label={`${GAUGE_INFO.hunger.emoji} ${GAUGE_INFO.hunger.name}`} value={p.hunger} />
      <Gauge label={`${GAUGE_INFO.thirst.emoji} ${GAUGE_INFO.thirst.name}`} value={p.thirst} />
      <Gauge label={`${GAUGE_INFO.health.emoji} ${GAUGE_INFO.health.name}`} value={p.health} />
      <Gauge label={`${GAUGE_INFO.mental.emoji} ${GAUGE_INFO.mental.name}`} value={p.mental} />
    </>
  );
}

export default function StatusPanel({ run }: { run: RunState }) {
  const p = player(run);
  const comps = companions(run);
  return (
    <section className="status-panel">
      <div className="status-me">
        <div className="status-who">
          <span className="who-emoji">{p.emoji}</span>
          <span className="who-name">나 · {content.jobs.find((j) => j.id === run.job)?.name}</span>
        </div>
        <div className="gauges">
          <PersonGauges p={p} />
        </div>
        {p.statuses.length > 0 && (
          <div className="chips">
            {p.statuses.map((st) => (
              <span key={st.id} className="chip chip-bad" title={STATUS_INFO[st.id].desc}>
                {STATUS_INFO[st.id].emoji} {STATUS_INFO[st.id].name}
              </span>
            ))}
          </div>
        )}
      </div>
      {(comps.length > 0 || run.pet) && (
        <div className="status-others">
          {comps.map((m) => (
            <div key={m.id} className="mate">
              <span className="mate-name">
                {m.emoji} {m.name}
                {m.traitRevealed && m.trait && (
                  <span className="chip chip-small">
                    {TRAIT_INFO[m.trait].emoji}
                    {TRAIT_INFO[m.trait].name}
                  </span>
                )}
              </span>
              <div className="mate-gauges">
                <Gauge compact label="🍖" value={m.hunger} />
                <Gauge compact label="💧" value={m.thirst} />
                <Gauge compact label="❤️" value={m.health} />
                <Gauge compact label="🧠" value={m.mental} />
                <Gauge compact label="🤝" value={m.trust} />
              </div>
            </div>
          ))}
          {run.pet && (
            <div className="mate">
              <span className="mate-name">
                {run.pet.kind === 'dog' ? '🐕' : '🐈'} {run.pet.name}
                {!run.pet.alive && <span className="chip chip-small">떠났다</span>}
                {run.pet.alive && run.pet.missing && <span className="chip chip-small">실종</span>}
              </span>
              {run.pet.alive && !run.pet.missing && (
                <div className="mate-gauges">
                  <Gauge compact label="🍖" value={run.pet.hunger} />
                  <Gauge compact label="❤️" value={run.pet.health} />
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export function ResourceBar({ run }: { run: RunState }) {
  const keys = (['water', 'food', 'ramen', 'rice', 'wood', 'materials', 'gold'] as const).filter(
    (k) => k === 'water' || k === 'food' || k === 'wood' || k === 'materials' || run.res[k] > 0,
  );
  return (
    <div className="res-bar">
      {keys.map((k) => (
        <span key={k} className={`res ${run.res[k] === 0 && (k === 'water' || k === 'food') ? 'res-empty' : ''}`} title={RES_INFO[k].name}>
          {RES_INFO[k].emoji}
          <b>{run.res[k]}</b>
          <small>{RES_INFO[k].name}</small>
        </span>
      ))}
    </div>
  );
}
