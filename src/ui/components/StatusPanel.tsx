import { useEffect, useRef, useState } from 'react';
import { content } from '../../content';
import { RESOURCE_ART } from '../../art/itemArt';
import ItemIcon, { PixelText, ItemSymbol } from './ItemIcon';
import { STATUS_ART } from '../../art/uiArt';
import { PersonIcon } from './GameArt';
import type { ResId } from '../../content/types';
import { leaderIsMe, leaderOf, leadershipOf, leadershipWord } from '../../survival/party';
import { GAUGE_INFO, type Person, RES_INFO, type RunState, STATUS_INFO, TRAIT_INFO, companions, player, warmthOf, wetOf } from '../../survival/state';
import { WET_WORD } from '../../survival/climate';

/** 숫자 대신 몸이 느끼는 말 (높은 쪽부터: 70 / 40 / 20 / 그 아래) */
const FEEL: Record<'hunger' | 'thirst' | 'health' | 'mental' | 'warmth', [string, string, string, string]> = {
  hunger: ['든든함', '출출함', '배고픔', '굶주림'],
  thirst: ['촉촉함', '목마름', '바싹 마름', '탈수 직전'],
  health: ['멀쩡함', '지침', '비틀거림', '위독'],
  mental: ['의욕', '그럭저럭', '울적함', '무너짐'],
  warmth: ['따뜻함', '괜찮음', '으슬으슬', '덜덜 떨림'],
};

function feel(kind: keyof typeof FEEL, v: number): string {
  const w = FEEL[kind];
  return v >= 70 ? w[0] : v >= 40 ? w[1] : v >= 20 ? w[2] : w[3];
}

export function Gauge({ label, name, value, compact, word, plain }: { label: string; name?: string; value: number; compact?: boolean; word?: string; plain?: boolean }) {
  // plain: 낮아도 위험하지 않은 값 (리더십)
  const level = plain ? 'lead' : value <= 20 ? 'crit' : value <= 45 ? 'low' : 'ok';
  // 작은 막대(위쪽 띠)도 위험할 때는 숫자를 띄운다: 막대 길이만으로는 11인지 30인지 모른다
  const alarm = compact && (level === 'crit' || level === 'low');
  return (
    <div className={`gauge ${compact ? 'compact' : ''} ${alarm ? `gauge-${level}` : ''}`}>
      <span className="gauge-label"><PixelText text={label} /></span>
      <div className="gauge-track" role="meter" aria-label={name ?? label.replace(/[^\p{L}\p{N}\s]/gu, '').trim()} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Math.max(0, Math.min(100, value)))}>
        <div className={`gauge-fill ${level}`} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
        {word && <span className={`gauge-word ${level}`}>{word}</span>}
      </div>
      {!compact && <span className="gauge-num">{Math.round(value)}</span>}
      {alarm && <span className={`gauge-num gauge-badge ${level}`}>{Math.round(value)}</span>}
    </div>
  );
}

function PersonGauges({ p, wet }: { p: Person; wet: number }) {
  const damp = WET_WORD(wet);
  return (
    <>
      <Gauge label={`${GAUGE_INFO.hunger.emoji} ${GAUGE_INFO.hunger.name}`} value={p.hunger} word={feel('hunger', p.hunger)} />
      <Gauge label={`${GAUGE_INFO.thirst.emoji} ${GAUGE_INFO.thirst.name}`} value={p.thirst} word={feel('thirst', p.thirst)} />
      <Gauge label={`${GAUGE_INFO.health.emoji} ${GAUGE_INFO.health.name}`} value={p.health} word={feel('health', p.health)} />
      <Gauge label={`${GAUGE_INFO.mental.emoji} ${GAUGE_INFO.mental.name}`} value={p.mental} word={feel('mental', p.mental)} />
      <Gauge label={`${GAUGE_INFO.warmth.emoji} ${GAUGE_INFO.warmth.name}`} value={warmthOf(p)} word={feel('warmth', warmthOf(p))} />
      {damp && (
        <div className={`wet-chip ${wet >= 70 ? 'soaked' : ''}`} title="젖은 옷은 체온을 빼앗는다. 불을 쬐거나, 지붕 밑에 있거나, 해가 나면 마른다">
          <ItemIcon id="ui-wet" size={16} /> 옷이 {damp.replace(/음$/, '었다').replace('축축함', '축축하다')} <b>{Math.round(wet)}</b>
        </div>
      )}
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
          <span className="who-portrait"><PersonIcon person={p} job={run.job} day={run.day} /></span>
          <span className="who-name">나 · {content.jobs.find((j) => j.id === run.job)?.name}</span>
        </div>
        <div className="gauges">
          <PersonGauges p={p} wet={wetOf(run)} />
        </div>
        {comps.length > 0 && (
          <div className="leadership" title="공평하게 나누고, 앞장서고, 사람을 지키면 오른다. 높을수록 설득과 투표가 쉬워지고, 추방 회의를 열 수 있다">
            <Gauge label="🚩 리더십" name="리더십" value={leadershipOf(run)} word={leadershipWord(leadershipOf(run))} plain />
            <span className="chip chip-small">
              <ItemSymbol symbol="🚩" size={14} /> {leaderIsMe(run) ? '내가 무리를 이끈다' : `리더: ${leaderOf(run).name}`}
            </span>
          </div>
        )}
        {p.statuses.length > 0 && (
          <div className="status-list">
            {p.statuses.map((st) => (
              <div key={st.id} className="status-row">
                <span className="chip chip-bad">
                  <ItemIcon id={STATUS_ART[st.id]} size={16} /> {STATUS_INFO[st.id].name}
                  <small> · {st.days + 1}일째</small>
                </span>
                <small className="status-desc">{STATUS_INFO[st.id].desc}</small>
                <small className="status-cure">치료: {STATUS_INFO[st.id].cure}</small>
              </div>
            ))}
          </div>
        )}
      </div>
      {(comps.length > 0 || run.pet) && (
        <div className="status-others">
          {comps.map((m) => (
            <div key={m.id} className="mate">
              <span className="mate-name">
                <PersonIcon person={m} job={run.job} day={run.day} /> {m.name}
                {m.traitRevealed && m.trait && (
                  <span className="chip chip-small">
                    <ItemSymbol symbol={TRAIT_INFO[m.trait].emoji} size={16} />
                    {TRAIT_INFO[m.trait].name}
                  </span>
                )}
                {run.leader === m.id && (
                  <span className="chip chip-small">
                    <ItemSymbol symbol="🚩" size={14} /> 리더
                  </span>
                )}
                {(m.spy === 'known' || m.spy === 'exposed') && (
                  <span className="chip chip-small chip-bad" title={m.spy === 'known' ? '나만 알고 있다' : '모두가 알고 있다'}>
                    <ItemSymbol symbol="🏴‍☠️" size={14} /> 해적의 끄나풀
                  </span>
                )}
                {m.spy === 'turned' && (
                  <span className="chip chip-small chip-good">
                    <ItemSymbol symbol="🤝" size={14} /> 이중첩자
                  </span>
                )}
                {(!m.spy || m.spy === 'hidden') && (m.suspect ?? 0) > 0 && (
                  <span className="chip chip-small chip-warn">
                    <ItemSymbol symbol="👀" size={14} /> 수상하다
                  </span>
                )}
                {m.cleared && <span className="chip chip-small">결백</span>}
              </span>
              {m.memory && (
                <details className="mate-memory">
                  <summary>{m.memory.day}일째 · {m.memory.title}</summary>
                  <p>{m.memory.text}</p>
                </details>
              )}
              <div className="mate-gauges">
                <Gauge compact label="🍖" name="배부름" value={m.hunger} />
                <Gauge compact label="💧" name="수분" value={m.thirst} />
                <Gauge compact label="❤️" name="체력" value={m.health} />
                <Gauge compact label="🧠" name="멘탈" value={m.mental} />
                <Gauge compact label="🌡️" name="체온" value={warmthOf(m)} />
                <Gauge compact label="🤝" name="신뢰" value={m.trust} />
              </div>
            </div>
          ))}
          {run.pet && (
            <div className="mate">
              <span className="mate-name">
                <ItemIcon id={run.pet.kind} label={run.pet.kind === 'dog' ? '강아지' : '고양이'} /> {run.pet.name}
                {!run.pet.alive && <span className="chip chip-small">떠났다</span>}
                {run.pet.alive && run.pet.missing && <span className="chip chip-small">실종</span>}
              </span>
              {run.pet.alive && !run.pet.missing && (
                <div className="mate-gauges">
                  <Gauge compact label="🍖" name="배부름" value={run.pet.hunger} />
                  <Gauge compact label="❤️" name="체력" value={run.pet.health} />
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/** 자원이 바뀌면 숫자 위로 +2 / -1 이 떠올랐다 사라진다 */
function useResourceDeltas(res: RunState['res']): { delta: Partial<Record<ResId, number>>; tick: number } {
  const prev = useRef(res);
  const [state, setState] = useState<{ delta: Partial<Record<ResId, number>>; tick: number }>({ delta: {}, tick: 0 });
  useEffect(() => {
    const d: Partial<Record<ResId, number>> = {};
    for (const k of Object.keys(res) as ResId[]) {
      const diff = res[k] - (prev.current[k] ?? 0);
      if (diff) d[k] = diff;
    }
    prev.current = res;
    if (Object.keys(d).length) setState((s) => ({ delta: d, tick: s.tick + 1 }));
  }, [res]);
  return state;
}

export function ResourceBar({ run }: { run: RunState }) {
  const keys = (['water', 'food', 'ramen', 'rice', 'wood', 'materials', 'gold'] as const).filter(
    (k) => k === 'water' || k === 'food' || k === 'wood' || k === 'materials' || run.res[k] > 0,
  );
  const { delta, tick } = useResourceDeltas(run.res);
  const p = player(run);
  // 오늘 밤을 넘기려면 물·식량이 얼마나 필요한가 (사람 수만큼)
  const need = run.people.length;
  return (
    <div className="res-bar">
      {keys.map((k) => {
        const low = (k === 'water' || k === 'food') && run.res[k] < need;
        const urgent = (k === 'water' && p.thirst < 30) || (k === 'food' && p.hunger < 30);
        return (
          <span
            key={k}
            className={`res ${run.res[k] === 0 && (k === 'water' || k === 'food') ? 'res-empty' : ''} ${low ? 'res-low' : ''} ${urgent ? 'res-urgent' : ''}`}
            title={`${RES_INFO[k].name}${low ? ` — 일행 ${need}명이 하루 버티기엔 모자라다` : ''}`}
          >
            <ItemIcon id={RESOURCE_ART[k]} />
            <b>{run.res[k]}</b>
            <small>{RES_INFO[k].name}</small>
            {delta[k] !== undefined && (
              <span key={tick} className={`res-delta ${delta[k]! > 0 ? 'up' : 'down'}`}>
                {delta[k]! > 0 ? '+' : ''}
                {delta[k]}
              </span>
            )}
          </span>
        );
      })}
    </div>
  );
}
