import type { TrailPreview } from './Expeditions';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import ItemIcon, { ItemSymbol, PixelText } from './ItemIcon';
import { FACILITY_ART, WEATHER_ART } from '../../art/uiArt';
import type { FacilityId } from '../../content/types';
import { content } from '../../content';
import { PersonIcon } from './GameArt';
import { WEATHERS } from '../../content/types';
import { survivalGuide } from '../survivalGuide';
import { play, type Sfx } from '../../core/sfx';
import { COMPACT, matches } from '../../core/touch';
import { type ActionOption, FATIGUE_LIMIT, effortName, fatigue, harvestRatio, listActions, performAction } from '../../survival/actions';
import {
  DARK,
  DAWN,
  DAY_PART_NAME,
  PLACE_DESC,
  PLACE_EMOJI,
  PLACE_NAMES,
  PLACE_TO,
  SUNSET,
  dayPart,
  findRoute,
  fmtClock,
  fmtDuration,
  herePlace,
  isDark,
  isKnown,
  lowTides,
  type PlaceId,
  tideName,
  WEATHER_HINT,
} from '../../survival/world';
import {
  MAX_PORTIONS,
  applyAllocation,
  chooseOption,
  continueEvent,
  defaultAllocation,
  endActions,
  eventView,
  expectedDrain,
  fieldEventSpan,
  foodRestore,
  foodSupply,
  nextDay,
  portions,
  rawEating,
  setCompanionJob,
  waterJobHint,
  rainHint,
  usableItems,
} from '../../survival/engine';
import { petPresent } from '../../survival/rules';
import { nightForecast } from '../../survival/climate';
import type { ZoneId } from '../../content/types';
import { nextTrail } from '../../survival/islandStories';
import { type Allocation, type CompanionJob, JOB_INFO, type RunState, SEASON_INFO, WEATHER_INFO, bal, seasonOf } from '../../survival/state';
import { CAT_NAME, deltaList } from '../format';
import EventStage from './EventStage';
import { eventScene } from '../../island/scene';
import { previewRoute } from './IslandMap';

const actionSound: Record<ActionOption['kind'], Sfx> = {
  travel: 'step', explore: 'step', survey: 'search', task: 'gather', fish: 'water',
  build: 'build', signal: 'signal', rest: 'rest', rule: 'page', distill: 'water',
  dig: 'gather', voyage: 'water', consume: 'pickup', night: 'embers', craft: 'build', prep: 'build', people: 'page',
  cook: 'embers', sleep: 'embers',
};

type OnChange = (r: RunState) => void;

export function Deltas({ d }: { d?: Record<string, number> }) {
  const list = deltaList(d);
  if (!list.length) return null;
  return (
    <div className="deltas">
      {list.map((x) => (
        <span key={x.key} className={`delta ${x.value > 0 ? 'up' : 'down'}`}>
          <PixelText text={x.label} /> {x.value > 0 ? '+' : ''}
          {x.value}
        </span>
      ))}
    </div>
  );
}

/** 오늘 밤 캠프가 얼마나 따뜻할지 (누르지 않아도 까닭이 보이게 title 에 풀어 쓴다) */
export function NightChip({ run }: { run: RunState }) {
  const f = nightForecast(run, run.bed ?? 'camp');
  const why = f.parts.map((p) => `${p.why} ${p.add > 0 ? '+' : ''}${p.add}`).join(', ');
  return (
    <span className={`night-chip night-${f.level}`} title={`오늘 밤 ${f.bed.name}의 온기 ${f.warm} = ${why}`}>
      <ItemIcon id="ui-temp" size={14} /> {run.loc === 'camp' ? '밤' : '캠프의 밤'} {f.word} <b>{f.warm}</b>
    </span>
  );
}

// ─────────────── 배분 ───────────────

/** 오늘 발동한 특성·조언 */
function Alerts({ run }: { run: RunState }) {
  if (!run.alerts?.length) return null;
  return (
    <div className="alerts" role="status">
      {run.alerts.map((a, i) => (
        <p key={i}>
          <PixelText text={a} />
        </p>
      ))}
    </div>
  );
}

/** 몫 고르기: 지금 값 → 먹은 뒤 값, 넘쳐서 버리는 양까지 미리 보여 준다 */
function Stepper({
  art,
  label,
  value,
  gauge,
  restore,
  max,
  canAdd,
  onStep,
}: {
  art: string;
  label: string;
  value: number;
  gauge: number;
  restore: number;
  max: number;
  canAdd: boolean;
  onStep: (d: number) => void;
}) {
  const after = gauge + value * restore;
  const waste = Math.max(0, Math.round(after - 100));
  return (
    <div className={`alloc-cell ${value > 0 ? 'on' : ''}`}>
      <span className="alloc-gauge" aria-label={`${label} ${Math.round(gauge)}`}>
        <ItemIcon id={art} size={16} /> {Math.round(gauge)}
        {value > 0 && <b> → {Math.min(100, Math.round(after))}</b>}
      </span>
      {max > 0 && <span className="stepper">
        <button aria-label={`${label} 한 몫 빼기`} disabled={value <= 0} onClick={() => onStep(-1)}>
          −
        </button>
        <b>{value}</b>
        <button aria-label={`${label} 한 몫 더`} disabled={value >= max || !canAdd} onClick={() => onStep(1)}>
          +
        </button>
      </span>}
      {/* 한두 칸 넘치는 것은 기본 배분도 눈감아 준다. 아까울 만큼 넘칠 때만 알린다 */}
      {waste > 2 && <small className="alloc-waste">{waste} 넘쳐서 버림</small>}
    </div>
  );
}

function waterHint(run: RunState) {
  if (isKnown(run, 'falls')) return '폭포에서 ‘단물 긷기’를 해 보자.';
  if (isKnown(run, 'palm') && harvestRatio(run, 'palm') >= 0.5) return '야자숲에서 ‘코코넛 따기’로 물을 구해 보자.';
  if (isKnown(run, 'jungle') && run.flags.spring === 1 && harvestRatio(run, 'jungle') >= 0.5) return '정글에서 ‘샘물 긷기’로 물을 구해 보자.';
  if (isKnown(run, 'cave') && harvestRatio(run, 'cave') >= 0.5) return '동굴에서 ‘물방울 받기’를 해 보자.';
  return '낮에 새 길을 찾아 물을 구할 곳을 발견해 보자.';
}

const JOB_SHORT: Record<CompanionJob, string> = { help: '도움', water: '물', food: '식량', wood: '땔감', rest: '휴식' };

export function AllocationPanel({ run, onChange }: { run: RunState; onChange: OnChange }) {
  const [alloc, setAlloc] = useState<Allocation>(() => defaultAllocation(run));
  useEnterKey(() => onChange(applyAllocation(run, alloc)));
  const supplyFood = foodSupply(run);
  const empty = supplyFood === 0 && run.res.water === 0;
  const sum = (r: Record<string, number>) => Object.values(r).reduce((a, v) => a + portions(v), 0);
  const usedFood = sum(alloc.food);
  const usedWater = sum(alloc.water);
  const fr = foodRestore(run);
  const step = (kind: 'food' | 'water', id: string, d: number) => {
    setAlloc((a) => {
      const next = portions(a[kind][id]) + d;
      if (next < 0 || next > (id === 'pet' ? 1 : MAX_PORTIONS)) return a;
      const cap = kind === 'food' ? supplyFood : run.res.water;
      if (d > 0 && sum(a[kind]) >= cap) return a;
      return { ...a, [kind]: { ...a[kind], [id]: next } };
    });
    play('click');
  };
  const rows = [
    ...run.people.map((p) => ({ person: p, id: p.id, label: p.name, hunger: p.hunger, thirst: p.thirst, pet: false })),
    ...(run.pet && petPresent(run)
      ? [{ person: null, id: 'pet', label: run.pet.name, hunger: run.pet.hunger, thirst: -1, pet: true }]
      : []),
  ];
  // 특성 발동은 바로 아래 알림(Alerts)이 같은 말을 하니 상륙 기록에서는 뺀다
  const landing = run.day === 1 ? run.page.lines.filter((l) => l.kind !== 'weather' && !(l.kind === 'bonus' && l.text.startsWith('야근 체질'))) : [];
  return (
    <div className="panel">
      <h3 className="panel-title">{empty ? '빈 식량 자루' : '물·식량 배분'}</h3>
      <p className="muted small">
        {empty ? '나눌 물과 식량이 없다. ' + waterHint(run) : <>식량 {supplyFood - usedFood}/{supplyFood} 남음 · 물 {run.res.water - usedWater}/{run.res.water} 남음</>}
        {run.res.rice > 0 && !run.facilities.includes('campfire') && ' · 쌀은 모닥불이 있어야 먹을 수 있다'}
        {run.res.food > 0 && rawEating(run) && ' · 불이 없어 날것으로 먹는다 (배탈이 날 수 있다)'}
      </p>
      <div className="alloc-rows">
        <div className="alloc-row alloc-head" aria-hidden>
          <span />
          <span>배부름{supplyFood > 0 && <> (한 몫 +{fr})</>}</span>
          <span>수분{run.res.water > 0 && <> (한 몫 +{bal(run).waterRestore})</>}</span>
        </div>
        {rows.map((r) => (
          <div key={r.id} className="alloc-row">
            <span className="alloc-name">{r.person ? <PersonIcon person={r.person} job={run.job} day={run.day} /> : <ItemIcon id={run.pet?.kind ?? 'dog'} />}<span>{r.label}</span></span>
            <Stepper
              art="resource_food"
              label={`${r.label} 배부름`}
              value={portions(alloc.food[r.id])}
              gauge={r.hunger}
              restore={r.pet ? 50 : fr}
              max={supplyFood === 0 ? 0 : r.pet ? 1 : MAX_PORTIONS}
              canAdd={usedFood < supplyFood}
              onStep={(d) => step('food', r.id, d)}
            />
            {r.pet ? (
              <span className="alloc-cell ghost" />
            ) : (
              <Stepper
                art="resource_water"
                label={`${r.label} 수분`}
                value={portions(alloc.water[r.id])}
                gauge={r.thirst}
                restore={bal(run).waterRestore}
                max={run.res.water === 0 ? 0 : MAX_PORTIONS}
                canAdd={usedWater < run.res.water}
                onStep={(d) => step('water', r.id, d)}
              />
            )}
          </div>
        ))}
      </div>
      <Alerts run={run} />
      {run.people.length > 1 && (
        <div className="jobs">
          <h4 className="jobs-title">동료에게 오늘 일 맡기기</h4>
          {(() => {
            const who = waterJobHint(run);
            if (!who) return null;
            return (
              <p className="water-hint">
                <ItemIcon id="resource_water" size={20} />
                <span>
                  <b>물이 사람 수보다 적다.</b> 물 구하러 가는 사람이 없다.{' '}
                  <button
                    className="btn btn-small"
                    onClick={() => {
                      play('click');
                      onChange(setCompanionJob(run, who.id, 'water'));
                    }}
                  >
                    {who.name}에게 물 구하기 맡기기
                  </button>
                </span>
              </p>
            );
          })()}
          {run.people.slice(1).map((m) => {
            const cur = run.jobs?.[m.id] ?? 'help';
            return (
              <div key={m.id} className="job-row">
                <span className="alloc-name">
                  <PersonIcon person={m} job={run.job} day={run.day} /> {m.name}
                </span>
                <span className="job-btns" role="radiogroup" aria-label={`${m.name}의 오늘 일`}>
                  {(Object.keys(JOB_INFO) as CompanionJob[]).map((j) => (
                    <button
                      key={j}
                      role="radio"
                      aria-label={JOB_INFO[j].name}
                      aria-checked={cur === j}
                      className={`job-btn ${cur === j ? 'on' : ''}`}
                      title={`${JOB_INFO[j].name} — ${JOB_INFO[j].desc}`}
                      onClick={() => {
                        play('click');
                        onChange(setCompanionJob(run, m.id, j));
                      }}
                    >
                      <ItemSymbol symbol={JOB_INFO[j].emoji} size={20} />
                      <span className="job-short">{JOB_SHORT[j]}</span>
                    </button>
                  ))}
                </span>
                <span className="job-name small">{JOB_INFO[cur].name}</span>
                <span className="job-effect" aria-live="polite">{JOB_INFO[cur].desc}</span>
              </div>
            );
          })}
        </div>
      )}
      <button className="btn btn-primary btn-big alloc-go" onClick={() => onChange(applyAllocation(run, alloc))}>
        {empty ? '물과 식량 찾으러 나가기' : '배분하고 하루 시작'}
        {!empty && <small className="btn-sub">
          <ItemIcon id="resource_food" size={16} /> 식량 {usedFood} ·
          <ItemIcon id="resource_water" size={16} /> 물 {usedWater} 사용{run.res.water === 0 && ' · 물부터 확보'}
        </small>}
      </button>
      {!empty && run.res.water === 0 && (
        <p className="water-hint"><ItemIcon id="resource_water" size={20} />
          <span><b>나눌 물이 없다.</b> {waterHint(run)}</span>
        </p>
      )}
      {landing.length > 0 && (
        <div className="landing">
          <b><ItemIcon id="ui-island" size={18} /> 상륙</b>
          {landing.map((l, i) => (
            <p key={i} className={l.kind === 'alert' ? 'bad' : l.kind === 'bonus' ? 'good' : ''}>
              {l.text}
            </p>
          ))}
        </div>
      )}
      <details className="forecast">
        <summary>오늘의 섬 · {WEATHER_INFO[run.weather].name} · 해 짐 {fmtClock(SUNSET)}{run.flags.wxAt !== undefined && " · 날씨 변화"}</summary>
        <div className="fc-head">
          <span className="fc-weather"><ItemIcon id={WEATHER_ART[run.weather]} size={48} /></span>
          <div>
            <p className="small">{WEATHER_HINT[run.weather]}{rainHint(run) ? ` ${rainHint(run)}` : ''}</p>
          </div>
        </div>
        <div className="fc-row">
          <span><ItemIcon id="ui-dawn" size={14} /> 해 뜸 {fmtClock(DAWN)}</span>
          <span><ItemIcon id="ui-dusk" size={14} /> 해 짐 {fmtClock(SUNSET)}</span>
          <span><ItemIcon id="ui-tide" size={14} /> 썰물 {lowTides(run.day).map(fmtClock).join(' · ') || '없음'}</span>
          <span title={SEASON_INFO[seasonOf(run)].desc}><ItemSymbol symbol={SEASON_INFO[seasonOf(run)].emoji} size={14} /> {SEASON_INFO[seasonOf(run)].name}</span>
          <NightChip run={run} />
          {run.flags.wxAt !== undefined && (
            <span className="fc-shift">
              <ItemIcon id="ui-forecast" size={14} /> {DAY_PART_NAME[dayPart(run.flags.wxAt)]}쯤 <ItemIcon id={WEATHER_ART[WEATHERS[run.flags.wxTo ?? 0]]} size={16} label={WEATHER_INFO[WEATHERS[run.flags.wxTo ?? 0]].name} /> 날씨가 바뀔 것 같다
            </span>
          )}
        </div>
      </details>
      <p className="muted small">
        배부름·수분은 높을수록 좋다. 움직인 시간만큼, 그리고 밤사이 줄어든다 (오늘 하루 어림 배부름 -{expectedDrain(run, 'food')}, 수분 -
        {expectedDrain(run, 'water')}). 낮에도 「먹고 마시기」에서 먹고 마실 수 있다. 0이 되면 체력이 깎이고, 수분이 바닥나면 이틀을 못 버틴다. 처음
        값은 알아서 나눠 두었다: 되도록 넘치지 않게, 오늘 밤이 위태로우면 조금 넘쳐도 먹인다.
      </p>
    </div>
  );
}

// ─────────────── 사건 카드 ───────────────

const RESULT_NAME = { crit: '대성공!', ok: '성공', fail: '실패', fumble: '대실패…' } as const;

/** 사건 카드 머리의 장소: 무대와 지도의 '지금 여기'가 같다. 다른 곳으로 가는 사건이면 어디서 어디로인지 적는다 */
function eventWhere(run: RunState, id: string): string {
  const here = herePlace(run);
  const scene = eventScene(run, content.eventMap[id]);
  return scene === here ? `${PLACE_NAMES[here]}에서` : `${PLACE_NAMES[here]}에서 ${PLACE_TO[scene as PlaceId] ?? '바다로'}`;
}

/** 현장 사건에 드는 시간: '30분쯤' 또는 '30분~3시간' (고르기에 따라) */
function spanText([lo, hi]: [number, number]): string {
  return lo === hi ? `${fmtDuration(lo)}쯤` : `${fmtDuration(lo)}~${fmtDuration(hi)}`;
}

export function EventCard({ run, onChange }: { run: RunState; onChange: OnChange }) {
  const v = eventView(run);
  const pick = (index: number) => {
    const next = chooseOption(run, index);
    const res = next.current?.resolved?.check?.result;
    play(res === 'ok' ? 'good' : res === 'fail' ? 'bad' : res ?? 'click');
    onChange(next);
  };
  // 키보드: 숫자로 선택지, Enter 로 계속
  useEnterKey(v?.resolved ? () => onChange(continueEvent(run)) : null);
  useEffect(() => {
    if (!v || v.resolved) return;
    const onKey = (e: KeyboardEvent) => {
      if (!/^[1-9]$/.test(e.key) || e.ctrlKey || e.metaKey || e.altKey || isTyping(e)) return;
      const c = v.choices[Number(e.key) - 1];
      if (c && !c.disabled) {
        e.preventDefault();
        pick(c.index);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  // 좁은 화면: 고른 뒤 결과와 '계속' 버튼이 바로 보이게
  const result = useRef<HTMLDivElement>(null);
  const settled = !!v?.resolved;
  useEffect(() => {
    if (settled && matches(COMPACT)) {
      result.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    }
  }, [settled]);
  if (!v) return null;
  const r = v.resolved;
  return (
    <div className={`panel event-card tone-${v.tone ?? 'neutral'}`}>
      <div className="event-meta">
        <span className="chip">{v.id.startsWith('BOND_') ? '동료 이야기' : CAT_NAME[v.cat] ?? v.cat}</span>
        <span className="muted small">
          {run.phase === 'voyage'
            ? `바다 위 · ${run.day - (run.voyage?.startDay ?? run.day)}일째`
            : run.phase === 'morning'
            ? `아침 · ${fmtClock(DAWN + 15)} · ${eventWhere(run, v.id)}`
            : run.phase === 'field'
              ? `${fmtClock(run.clock)} · ${eventWhere(run, v.id)} · ⏱ ${spanText(fieldEventSpan(run))}`
              : content.eventMap[v.id]?.when?.night
                ? `밤 · ${fmtClock(Math.max(run.clock, DARK))} · ${eventWhere(run, v.id)}`
                : `저녁 · ${fmtClock(Math.max(run.clock, SUNSET))} · ${eventWhere(run, v.id)}`}
        </span>
      </div>
      <EventStage run={run} />
      <h3 className="event-title">{v.title}</h3>
      <p className="event-text">{v.text}</p>
      {v.notes && !r && (
        <ul className="notes">
          {v.notes.map((n, i) => (
            <li key={i}>
              <PixelText text={n} />
            </li>
          ))}
        </ul>
      )}
      {!r && (
        <div className="choices">
          {v.choices.map((c, idx) =>
            c.locked ? (
              <div key={c.index} className="choice locked" aria-disabled>
                <span className="choice-label">{c.label}</span>
                <span className="choice-lock">{c.locked}</span>
              </div>
            ) : (
            <button key={c.index} className="choice" disabled={!!c.disabled} onClick={() => pick(c.index)}>
              <span className="choice-label">
                {idx < 9 && <kbd className="key-hint inline">{idx + 1}</kbd>}
                {c.label}
              </span>
              <span className="choice-tags">
                {c.tags?.map((x) =>
                  x.startsWith('⏳') ? (
                    <span key={x} className="chip chip-small chip-time">
                      {x}
                    </span>
                  ) : (
                    <span key={x} className="chip chip-small chip-loss">
                      <PixelText text={x} />
                    </span>
                  ),
                )}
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
            ),
          )}
        </div>
      )}
      {r && (
        <div className="event-result" ref={result}>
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
                <li key={i}>
                  <PixelText text={n} />
                </li>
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

/** 해 뜰 녘부터 오늘 버틸 수 있는 시각까지, 지금이 어디쯤인지 */
export function ClockBar({ run }: { run: RunState }) {
  const span = run.dayEnd - DAWN;
  const pct = Math.max(0, Math.min(100, ((run.clock - DAWN) / span) * 100));
  const sunsetPct = Math.min(100, ((SUNSET - DAWN) / span) * 100);
  const left = run.dayEnd - run.clock;
  const part = dayPart(run.clock);
  const tide = tideName(run.day, run.clock);
  const fat = fatigue(run);
  return (
    <div className={`clockbar part-${part}`}>
      <div className="clockbar-row">
        <span className="clock-now">
          <span className="clock-icon" aria-hidden>
            <ItemSymbol symbol={part === 'night' ? '🌙' : part === 'dusk' ? '🌇' : part === 'dawn' ? '🌅' : '☀️'} />
          </span>
          <b>{fmtClock(run.clock)}</b>
          <span className="clock-part">{DAY_PART_NAME[part]}</span>
        </span>
        <span className="clock-tide" title="물때: 썰물이면 갯벌이 드러나고 난파선까지 걸어서 간다">
          <ItemIcon id="ui-tide" size={16} /> {tide.name}
        </span>
        <span
          className={`clock-fatigue fat-${fat.ratio < 0.5 ? 0 : fat.ratio < 0.8 ? 1 : fat.ratio < 1 ? 2 : 3}`}
          title={`오늘 몸을 쓴 시간 ${fmtDuration(fat.min)} / ${fmtDuration(FATIGUE_LIMIT)}. 넘으면 한 시간마다 체력이 깎이고 무리할수록 크게 깎인다 (-1, -1, -2, -2, -3…). 쉬면 풀린다`}
        >
          <ItemIcon id="ui-fatigue" size={16} /> {fat.word}
          <span className="fat-bar">
            <span style={{ width: `${Math.min(100, fat.ratio * 100)}%` }} />
          </span>
        </span>
        <NightChip run={run} />
        <span className={`clock-left ${left <= 90 ? 'warn' : ''}`}>
          {left > 0 ? `해 지기까지 ${fmtDuration(left)}` : '해가 졌다'}
        </span>
      </div>
      <div className="clockbar-track" aria-hidden>
        <div className="clockbar-fill" style={{ width: `${pct}%` }} />
        {(run.timeline ?? []).map((b, i) => {
          const l = ((b.from - DAWN) / span) * 100;
          const w = ((b.to - b.from) / span) * 100;
          return (
            <span
              key={i}
              className={`tl-block tl-${b.kind}`}
              style={{ left: `${l}%`, width: `${w}%` }}
              title={`${fmtClock(b.from)}~${fmtClock(b.to)} ${b.title}`}
            >
              {w > 4 && <ItemSymbol symbol={b.emoji} size={12} />}
            </span>
          );
        })}
        {sunsetPct < 100 && <div className="clockbar-sunset" style={{ left: `${sunsetPct}%` }} />}
        <div className="clockbar-sun" style={{ left: `${pct}%` }} />
      </div>
    </div>
  );
}

const EFFORT_CLASS = ['light', 'normal', 'hard'] as const;

/** 낮이 이만큼(분) 넘게 남았는데 하루를 마치려 하면 한 번 더 확인한다 */
const EARLY_END_CONFIRM = 120;

/** 단축키를 무시할 때: 글 입력 중, 꾹 누르고 있음, 모달이 떠 있음 */
function isTyping(e: KeyboardEvent): boolean {
  const el = e.target as HTMLElement | null;
  if (e.repeat || document.querySelector('.modal-back')) return true;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
}

/** Enter·Space 로 '계속' 같은 다음 단계 버튼을 누른다. 모달이 떠 있으면 무시 */
function useEnterKey(action: (() => void) | null): void {
  useEffect(() => {
    if (!action) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.ctrlKey || e.metaKey || e.altKey || isTyping(e)) return;
      if ((e.target as HTMLElement | null)?.tagName === 'BUTTON') return; // 포커스된 버튼은 브라우저가 누른다
      e.preventDefault();
      action();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
}
/** 이미 보여 준 시간 연출 (새로고침해도 다시 돌리지 않도록 세션에 기억) */
let shownFlash = (() => {
  try {
    return sessionStorage.getItem('island-flash') ?? '';
  } catch {
    return '';
  }
})();
function rememberFlash(key: string): void {
  shownFlash = key;
  try {
    sessionStorage.setItem('island-flash', key);
  } catch {
    /* 저장 불가 — 무시 */
  }
}

/** 일지 한 줄: 'HH:MM ' 으로 시작하면 시각 딱지를 붙인다 */
export function JournalLineText({ text }: { text: string }) {
  const m = /^(\d{2}:\d{2}) ([\s\S]*)$/.exec(text);
  if (!m) return <PixelText text={text} />;
  return (
    <>
      <span className="jl-time">{m[1]}</span>
      <PixelText text={m[2]} />
    </>
  );
}

export function ActionsPanel({
  run,
  onChange,
  onOpenBag,
  trailSite, onStopTrail,
  routeRequest,
}: {
  run: RunState;
  onChange: OnChange;
  onOpenBag?: () => void;
  trailSite?: ZoneId;
  onStopTrail?: () => void;
  routeRequest?: TrailPreview;
}) {
  // 만들기는 따로 메뉴가 있다 (CraftMenu)
  const groups = useMemo(
    () => listActions(run).map((g) => ({ ...g, options: g.options.filter((o) => o.kind !== 'craft') })).filter((g, _, all) => g.options.length > 0 || all.length === 1),
    [run],
  );
  const usable = useMemo(() => usableItems(run).filter((u) => !u.reason), [run]);
  // 처음 펴는 탭 (또는 고른 탭이 사라졌을 때): 다 막힌 탭보다 지금 할 수 있는 일이 있는 탭부터
  const firstOpen = groups.find((g) => g.options.some((o) => !o.disabled)) ?? groups[0];
  const [tab, setTab] = useState<string>(() => firstOpen?.kind ?? 'travel');
  const [confirm, setConfirm] = useState<string | null>(null);
  const current = groups.find((g) => g.kind === tab) ?? firstOpen;
  // 해가 지는 순간 고른 탭이 다 막히면 저녁 탭을 한 번 열어 준다 (그 뒤로는 자유롭게 옮겨 다닌다)
  const isLate = run.clock >= run.dayEnd;
  useEffect(() => {
    if (!isLate) return;
    const night = groups.find((g) => g.options.some((o) => o.kind === 'night'));
    if (night && !current?.options.some((o) => !o.disabled)) setTab(night.kind);
  }, [isLate]);
  const report = run.lastReport;
  // 탭을 바꿔 목록이 짧아져도 화면이 딸려 올라가지 않게: 누른 자리의 스크롤을 지킬 만큼만 목록 자리를 남겨 둔다
  const optionsRef = useRef<HTMLDivElement>(null);
  const keepScroll = useRef<number | null>(null);
  const switchTab = (kind: string) => {
    keepScroll.current = window.scrollY;
    setTab(kind);
  };
  useLayoutEffect(() => {
    const el = optionsRef.current;
    const want = keepScroll.current;
    keepScroll.current = null;
    if (!el) return;
    el.style.minHeight = '';
    if (want === null) return;
    const short = () => want - (document.documentElement.scrollHeight - window.innerHeight);
    const need = short();
    if (need <= 0) return;
    const h = el.offsetHeight;
    el.style.minHeight = `${h + need}px`;
    // 옆 단(지도·상태)이 더 길면 그만큼은 늘려도 문서가 길어지지 않는다. 모자란 만큼 한 번 더 채운다
    const still = short();
    if (still > 0) el.style.minHeight = `${h + need + still}px`;
    window.scrollTo(0, want);
  }, [current?.kind, report]);
  const step = trailSite && nextTrail(run, trailSite);
  const trailAction = step && groups.flatMap(g => g.options).find(o =>
    o.kind === step.kind && (o.kind === 'survey' || o.arg === step.to));
  // 안내는 실행 없이 탭이 그려진 뒤 해당 카드로 초점을 옮긴다.
  const [target, setTarget] = useState<{ key: string } | null>(null);
  const reveal = (kind: string, key: string) => {
    setFlash(null);
    keepScroll.current = null;
    setTab(kind);
    setTarget({ key });
  };
  useLayoutEffect(() => {
    if (!routeRequest) return;
    if (routeRequest.kind === 'survey') reveal('local', 'survey-undefined');
    else reveal('travel', (routeRequest.kind ?? 'explore') + '-' + routeRequest.to);
  }, [routeRequest]);
  useLayoutEffect(() => {
    if (!target) return;
    const card = Array.from(optionsRef.current?.querySelectorAll('button') ?? [])
      .find((el) => el.dataset.action === target.key);
    card?.focus({ preventScroll: true });
    card?.scrollIntoView({ block: 'center', behavior: 'instant' });
  }, [target]);
  // 단계·조건 때문에 아직 못 짓는 시설은 접어 둔다 (자원만 모자란 것은 그대로 보인다)
  const shown = current?.options.filter((o) => !o.folded) ?? [];
  const folded = current?.options.filter((o) => o.folded) ?? [];

  const doIt = (o: ActionOption) => {
    const key = `${o.kind}-${o.arg}`;
    if (o.confirm && confirm !== key) {
      setConfirm(key);
      return;
    }
    setConfirm(null);
    const { state, report: rep } = performAction(run, o.kind, o.arg);
    play(state === run ? 'denied' : actionSound[o.kind]);
    const gained = Object.entries(rep.deltas).some(([k, v]) => v > 0 && !['hunger', 'thirst', 'health', 'mental', 'warmth', 'leadership'].includes(k));
    if (gained) play('pickup', 0.24);
    if (state.weather !== run.weather) play('weather', 0.36);
    onChange(state);
  };

  // 시간이 흐르는 연출: 새 행동 결과가 생기면 시계 바늘이 돌아간다 (같은 결과는 다시 돌리지 않는다)
  const [flash, setFlash] = useState<{ from: number; to: number; title: string } | null>(null);
  useEffect(() => {
    if (!report || report.from === undefined || report.to === undefined) return;
    const key = `${run.seed}:${run.day}:${report.from}:${report.to}:${report.title}`;
    if (shownFlash === key) return;
    rememberFlash(key);
    if (report.to !== run.clock || report.to - report.from < 10) return;
    setFlash({ from: report.from, to: report.to, title: report.title });
  }, [report, run.seed, run.day, run.clock]);
  useEffect(() => {
    if (!flash) return;
    const id = window.setTimeout(() => setFlash(null), 1400);
    return () => window.clearTimeout(id);
  }, [flash]);

  // 아래쪽에서 일을 골라도 무슨 일이 있었는지부터 보여 준다
  const reportRef = useRef<HTMLDivElement>(null);
  const firstReport = useRef(report);
  useEffect(() => {
    const el = reportRef.current;
    if (report && report !== firstReport.current && el) {
      if (matches(COMPACT)) el.scrollIntoView({ block: 'start' });
      else {
        // 넓은 화면: 아래로 내려 고른 탓에 결과가 머리띠 뒤나 화면 밖에 있을 때만 데려온다
        const top = el.getBoundingClientRect().top;
        const head = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--head-h')) || 0;
        if (top < head || top > window.innerHeight - 80) el.scrollIntoView({ block: 'start', behavior: 'smooth' });
      }
    }
    firstReport.current = undefined;
  }, [report]);

  // 키보드: 숫자로 고르고, ←/→ 로 탭을 바꾼다
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (done || e.ctrlKey || e.metaKey || e.altKey || isTyping(e)) return;
      if (/^[1-9]$/.test(e.key)) {
        const o = shown[Number(e.key) - 1];
        if (o && !o.disabled) {
          e.preventDefault();
          doIt(o);
        }
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        const i = groups.findIndex((g) => g.kind === current?.kind);
        const next = groups[(i + (e.key === 'ArrowRight' ? 1 : groups.length - 1)) % groups.length];
        if (next) {
          e.preventDefault();
          switchTab(next.kind);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const late = run.clock >= run.dayEnd;
  const tired = fatigue(run);
  // 해가 져도 캠프에서는 모닥불 가 저녁 일이 남아 있다
  const anyOpen = groups.some((g) => g.options.some((o) => !o.disabled && (!late || ['night', 'cook', 'sleep'].includes(o.kind) || (o.kind === 'rest' && o.arg === 'fire'))));
  const done = (late && !anyOpen) || !!run.pendingEnding;
  const showNumbers = run.items.some((i) => i.id === 'encyclopedia');
  const home = run.loc === 'camp' ? null : findRoute(run, run.loc, 'camp');
  // 지금 하루를 접으면 버리게 되는 낮 시간 (돌아가는 길은 뺀다)
  const earlyLeft = done ? 0 : run.dayEnd - run.clock - (home?.minutes ?? 0);
  const guide = useMemo(() => (done ? null : survivalGuide(run, groups)), [run, groups, done]);
  return (
    <div className="panel actions-panel">
      {flash && (
        <div className="time-flash" aria-hidden key={`${flash.from}-${flash.to}`}>
          <div className="tf-clock">
            <span className="tf-hand" style={{ ['--turns' as string]: `${Math.max(1, (flash.to - flash.from) / 60)}` }} />
          </div>
          <b>{flash.title}</b>
          <span className="tf-range">
            {fmtClock(flash.from)} → {fmtClock(flash.to)}
          </span>
          <span className="tf-dur">{fmtDuration(flash.to - flash.from)} 흘렀다</span>
        </div>
      )}
      <ClockBar run={run} />
      <div className="here">
        <div className={`here-stage ${isDark(run.clock) ? 'night' : ''}`} title={`${PLACE_NAMES[run.loc]} — ${PLACE_DESC[run.loc]}`}>
          <EventStage run={run} place />
        </div>
        <div className="here-text">
          <b>
            <ItemSymbol symbol={PLACE_EMOJI[run.loc]} size={20} /> 지금 {PLACE_NAMES[run.loc]}에 있다
          </b>
          <p className="muted small">{PLACE_DESC[run.loc]}</p>
        </div>
      </div>
      <Alerts run={run} />
      {home && !late && run.clock + home.minutes >= SUNSET - 30 && (
        <div className={`sunset-warn ${run.clock + home.minutes > SUNSET ? 'late' : ''}`} role="status">
          <ItemIcon id="ui-dusk" size={18} /> 해가 기운다. 캠프까지 {fmtDuration(home.minutes)} —{' '}
          {run.clock + home.minutes > SUNSET ? '지금 떠나도 어두워진 뒤에 닿는다. 숲길은 위험하다.' : '슬슬 돌아갈 채비를 하자.'}
        </div>
      )}
      {!late && tired.ratio >= 0.8 && guide?.icon !== 'ui-fatigue' && (
        <div className={`sunset-warn ${tired.ratio >= 1 ? 'late' : ''}`} role="status">
          <ItemIcon id="ui-fatigue" size={18} />{' '}
          {tired.ratio >= 1
            ? '지쳤다. 더 일하면 한 시간마다 체력이 깎이고, 무리할수록 크게 깎인다. 쉬거나 하루를 접자.'
            : `지쳐 간다. ${fmtDuration(FATIGUE_LIMIT - tired.min)} 더 일하면 체력이 깎이기 시작한다.`}{' '}
          (낮잠 1시간 반, 푹 쉬기 4시간만큼 피로가 풀린다)
        </div>
      )}
      {report && (
        <div className="report" aria-live="polite" ref={reportRef}>
          <div className="report-head">
            <b>{report.title}</b>
            {report.from !== undefined && report.to !== undefined && (
              <span className="report-time">
                {fmtClock(report.from)} → {fmtClock(report.to)}
                {run.clock > report.to && ` · 이후 ${fmtDuration(run.clock - report.to)} 경과`}
              </span>
            )}
          </div>
          <p>{report.text}</p>
          {report.notes.length > 0 && (
            <ul className="notes">
              {report.notes.map((n, i) => (
                <li key={i}>
                  <PixelText text={n} />
                </li>
              ))}
            </ul>
          )}
          <Deltas d={report.deltas} />
        </div>
      )}
      {onOpenBag && usable.length > 0 && !done && (
        <button className="btn btn-small bag-hint" onClick={onOpenBag}>
          <ItemIcon id="ui-bag" size={16} /> 지금 쓸 수 있는 물건 {usable.length}개 — 시간을 쓰지 않는다
        </button>
      )}
      {!done && (
        <>
          {guide && (
            <div className={guide.icon === 'resource_water' ? 'water-guide' : 'water-guide fuel-guide'} role="note">
              <ItemIcon id={guide.icon} size={20} />
              <span>
                <b>{guide.title}</b> · {guide.text}
              </span>
              <button className="btn btn-small" onClick={() => reveal(guide.tab, guide.key)}>
                {guide.go}
              </button>
            </div>
          )}
          {/* 모닥불은 있는데 땔감이 없다: 오늘 밤 불이 꺼진다 (오후부터 알린다) */}
          {run.facilities.includes('campfire') && run.res.wood < 1 && run.clock >= 13 * 60 && (
            <div className="water-guide fuel-guide" role="note">
              <ItemSymbol symbol="🔥" size={20} />
              <span>
                <b>땔감 0</b> · 이대로면 오늘 밤 모닥불을 못 피운다. 해 지기 전에 땔감을 구해 오자.
              </span>
            </div>
          )}
          {trailSite && step && trailAction && (
            <div className="water-guide">
              <span><b>{PLACE_NAMES[trailSite]} 탐험</b><br />
                {trailAction.disabled || (step.kind === 'survey' ? '둘러보기' : PLACE_NAMES[step.to] + (step.kind === 'explore' ? ' 길 내기' : ' 이동')) + ' · ' + trailAction.minutes + '분'}
              </span>
              {!trailAction.disabled && <button className="btn btn-small" onClick={() => reveal(step.kind === 'survey' ? 'local' : 'travel', trailAction.kind + '-' + trailAction.arg)}>행동 보기</button>}
              <button className="btn btn-small" style={{ minWidth: 44 }} aria-label="탐험 안내 끄기" onClick={onStopTrail}>×</button>
            </div>
          )}
          <div className="tabs" role="tablist">
            {groups.map((g) => {
              const me = run.people[0];
              const alert = g.kind === 'body' && (me.thirst < 30 || me.hunger < 30) && g.options.some((o) => !o.disabled);
              return (
                <button key={g.kind} role="tab" aria-selected={g.kind === current?.kind} className={`tab ${g.kind === 'prep' ? 'tab-prep' : ''} ${g.kind === current?.kind ? 'active' : ''}`} onClick={() => switchTab(g.kind)}>
                  <ItemSymbol symbol={g.emoji} size={18} /> {g.label}
                  {g.kind === 'build' && g.options.some((o) => !o.disabled) && <small className="tab-count">{g.options.filter((o) => !o.disabled).length}</small>}
                  {g.options.some((o) => o.kind === 'cook' && !o.disabled) && <small className="tab-count" title="지금 해 먹을 수 있는 요리">{g.options.filter((o) => o.kind === 'cook' && !o.disabled).length}</small>}
                  {alert && (
                    <span className="tab-alert" aria-label="목마르거나 배고프다">
                      !
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          {current?.note && (
            <p className="tab-note small">
              <PixelText text={current.note} />
            </p>
          )}
          <div className="options" ref={optionsRef}>
            {shown.length === 0 && <p className="muted small">{folded.length ? '지금 지을 수 있는 시설이 없다.' : '할 수 있는 것이 없다.'}</p>}
            {shown.map((o, idx) => {
              const key = `${o.kind}-${o.arg}`;
              return (
                <button
                  key={key}
                  data-action={key}
                  className={`option effort-line-${EFFORT_CLASS[o.effort]} ${confirm === key ? 'confirming' : ''} ${guide?.key === key ? 'guided' : ''}`}
                  disabled={!!o.disabled}
                  onClick={() => {
                    if (o.kind === 'travel') previewRoute(null);
                    doIt(o);
                  }}
                  onMouseEnter={o.kind === 'travel' ? () => previewRoute(o.arg as PlaceId) : undefined}
                  onMouseLeave={o.kind === 'travel' ? () => previewRoute(null) : undefined}
                  onFocus={o.kind === 'travel' ? () => previewRoute(o.arg as PlaceId) : undefined}
                  onBlur={o.kind === 'travel' ? () => previewRoute(null) : undefined}
                >
                  <span className="option-emoji">
                    {o.kind === 'build' && o.arg ? <ItemIcon id={FACILITY_ART[o.arg as FacilityId]} size={32} /> : <ItemSymbol symbol={o.emoji} size={32} />}
                    {idx < 9 && <kbd className="key-hint">{idx + 1}</kbd>}
                  </span>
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
                    {o.strain && !o.disabled && <span className="option-desc warn">과로: 체력 -{o.strain}</span>}
                    {o.warn && !o.disabled && <span className="option-desc warn">{o.warn}</span>}
                    {o.disabled && <span className="option-desc bad">{o.disabled}</span>}
                    {confirm === key && <span className="option-desc warn"><ItemIcon id="ui-warning" size={16} /> {o.confirm} — 한 번 더 누르면 실행</span>}
                  </span>
                  <span className="option-time">
                    <span className="time-dur"><ItemIcon id="ui-clock" size={14} /> {fmtDuration(o.minutes)}</span>
                    <span className="time-end">~{fmtClock(run.clock + o.minutes)}</span>
                    {o.kind !== 'travel' && <span className={`effort effort-${EFFORT_CLASS[o.effort]}`}>{effortName(o.effort)}</span>}
                  </span>
                </button>
              );
            })}
            {folded.length > 0 && (
              <details className="locked-list">
                <summary>
                  아직 못 짓는 시설 {folded.length}개 <span className="muted">(펼쳐 보기)</span>
                </summary>
                <ul>
                  {folded.map((o) => (
                    <li key={o.arg}>
                      <span>
                        <ItemIcon id={FACILITY_ART[o.arg as FacilityId]} size={20} /> {o.label}
                        {o.stage ? <small className="muted"> · {o.stage}단계</small> : null}
                      </span>
                      <small className="bad">{o.disabled}</small>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        </>
      )}
      <button
        className={`btn btn-big end-day ${done ? 'btn-primary' : ''} ${confirm === 'end-day' ? 'confirming' : ''}`}
        onClick={() => {
          // 해가 한참 남았는데 하루를 접는 것은 되돌릴 수 없다. 한 번 더 물어본다
          if (earlyLeft >= EARLY_END_CONFIRM && confirm !== 'end-day') {
            play('click');
            setConfirm('end-day');
            return;
          }
          play('page');
          onChange(endActions(run));
        }}
        onBlur={() => setConfirm((c) => (c === 'end-day' ? null : c))}
      >
        {confirm === 'end-day'
          ? `해가 아직 ${fmtDuration(earlyLeft)} 남았다 — 한 번 더 누르면 오늘을 마친다`
          : run.pendingEnding
          ? '마지막 밤으로 →'
          : home
            ? `${late ? '해가 졌다 — ' : ''}캠프로 돌아가 하루 마무리 (${fmtDuration(home.minutes)})`
            : late
              ? '해가 졌다 — 저녁을 맞는다 →'
              : '일찍 하루를 마무리하고 저녁을 맞는다'}
      </button>
    </div>
  );
}

// ─────────────── 일지 ───────────────

/** 일지 맨 위 요약: 자원 하나는 게이지 몇 칸보다 무겁다 */
const SUM_WEIGHT: Record<string, number> = { water: 6, food: 5, ramen: 5, rice: 5, gold: 3, leadership: 3, wood: 2, materials: 2, hull: 2 };

export function JournalView({ run, onChange }: { run: RunState; onChange: OnChange }) {
  const page = run.page;
  const [brief, setBrief] = useState(() => {
    try { return sessionStorage.getItem('island-journal-brief') === '1'; } catch { return false; }
  });
  // 시각이 붙은 낮 행동만 접는다. 사건, 경고와 저녁에 동료가 가져온 물자는 남긴다.
  const highlights = page.lines.filter(l => l.kind !== 'action' || !/^\d{2}:\d{2} /.test(l.text));
  const count = page.lines.length - highlights.length;
  const compact = brief && count >= 3;
  useEnterKey(() => onChange(nextDay(run)));
  const top = deltaList(page.deltas)
    .map((x) => ({ ...x, score: Math.abs(x.value) * (SUM_WEIGHT[x.key] ?? (x.key.startsWith('mat_') ? 1.5 : 1)) }))
    .filter((x) => x.score >= 5)
    .sort((a, b) => b.score - a.score)
    .slice(0, 2);
  return (
    <div className="panel">
      <article className="journal-page">
        <header className="journal-head">
          <span className="journal-day">{page.day}일째</span>
          <span className="journal-weather">
            <ItemIcon id={WEATHER_ART[page.weather]} size={20} /> {WEATHER_INFO[page.weather].name}
            {page.weatherLater && page.weatherLater !== page.weather && (
              <>
                {' → '}
                <ItemIcon id={WEATHER_ART[page.weatherLater]} size={20} /> {WEATHER_INFO[page.weatherLater].name}
              </>
            )}
          </span>
        </header>
        {top.length > 0 && (
          <p className="journal-sum">
            <b>오늘 큰 변화</b>
            {top.map((x) => (
              <span key={x.key} className={`chip ${x.value > 0 ? 'chip-good' : 'chip-bad'}`}>
                <PixelText text={x.label} /> {x.value > 0 ? '+' : ''}
                {x.value}
              </span>
            ))}
          </p>
        )}
        {(run.timeline?.length ?? 0) > 0 && page.day === run.day && (
          <div className="journal-tl" aria-label="오늘의 시간표">
            <span className="jtl-label">06시</span>
            <div className="clockbar-track jtl-track">
              {run.timeline!.map((b, i) => {
                const span = SUNSET + 120 - DAWN;
                return (
                  <span
                    key={i}
                    className={`tl-block tl-${b.kind}`}
                    style={{ left: `${((b.from - DAWN) / span) * 100}%`, width: `${((b.to - b.from) / span) * 100}%` }}
                    title={`${fmtClock(b.from)}~${fmtClock(b.to)} ${b.title}`}
                  >
                    {(b.to - b.from) / span > 0.05 && <ItemSymbol symbol={b.emoji} size={12} />}
                  </span>
                );
              })}
              <div className="clockbar-sunset" style={{ left: `${((SUNSET - DAWN) / (SUNSET + 120 - DAWN)) * 100}%` }} />
            </div>
            <span className="jtl-label">20시</span>
          </div>
        )}
        {count >= 3 && (
          <button className="btn btn-small journal-toggle" aria-expanded={!compact} aria-controls="journal-lines"
            onClick={() => {
              setBrief(!brief);
              try { sessionStorage.setItem('island-journal-brief', brief ? '0' : '1'); } catch { /* 이번 일지에만 적용 */ }
            }}>
            {compact ? '＋' : '−'} 낮 행동 {count}건 {compact ? '펼치기' : '접기'}
          </button>
        )}
        <div className="journal-body">
          <div className="journal-lines" id="journal-lines">
            {(compact ? highlights : page.lines).map((l, i) => (
              <p key={i} className={`jl jl-${l.kind ?? 'plain'}`}>
                <JournalLineText text={l.text} />
              </p>
            ))}
          </div>
          <aside className="journal-margin">
            {deltaList(page.deltas).map((x) => (
              <div key={x.key} className={x.value > 0 ? 'up' : 'down'}>
                <PixelText text={x.label} /> {x.value > 0 ? '+' : ''}
                {x.value}
              </div>
            ))}
          </aside>
        </div>
      </article>
      <button className="btn btn-primary btn-big" onClick={() => onChange(nextDay(run))}>
        {run.pendingEnding ? '결말 보기 →' : run.day >= bal(run).maxDays ? '마지막 장면으로 →' : '잠든다 · 다음 날 →'}
      </button>
    </div>
  );
}
