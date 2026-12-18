import type { ZoneId } from '../../content/types';
import { completed, expeditions } from '../../survival/islandStories';
import Expeditions, { type TrailPreview } from '../components/Expeditions';
import { DailyGoal } from '../components/Collection';
import { newStamps } from '../../core/collection';
import MobileControls from '../components/MobileControls';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { content } from '../../content';
import type { Meta } from '../../core/save';
import SoundButton from '../components/SoundButton';
import ItemIcon, { PixelText } from '../components/ItemIcon';
import { FACILITY_ART, WEATHER_ART } from '../../art/uiArt';
import { play, setTheme } from '../../core/sfx';
import { useBack } from '../../core/back';
import { COMPACT, useMedia } from '../../core/touch';
import { performAction } from '../../survival/actions';
import { useItemNow, usableItems } from '../../survival/engine';
import { MAT_PLACES } from '../../survival/craft';
import { activeArcs } from '../../survival/arcs';

/** 손수 만든 물건의 한계: 횟수가 적거나, 쓰다 보면 망가진다 */
function craftNote(itemId: string): string | undefined {
  const r = content.recipes.find((x) => x.item === itemId);
  if (!r) return undefined;
  return r.quality ?? (r.wear ? '손으로 만든 것이라 언젠가 망가진다. 재료가 있으면 다시 만들 수 있다' : undefined);
}
import { BALANCE, DIFFICULTY_NAME, type RunState, WEATHER_INFO, ZONE_NAMES, baseStage } from '../../survival/state';
import { type DayPart, ITEM_USE_AT, PLACE_NAMES, WEATHER_HINT, dayPart, fmtClock } from '../../survival/world';
import ArcPanel, { VoyagePanel } from '../components/ArcPanel';
import IslandMap from '../components/IslandMap';
import MobileNav, { MobileHud, type View } from '../components/MobileNav';
import Arrival, { justArrived } from '../components/Arrival';
import CraftMenu, { matCount, readyCount } from '../components/CraftMenu';
import { ActionsPanel, AllocationPanel, EventCard, JournalLineText, JournalView } from '../components/Panels';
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

/** 화면 전체가 섬의 하루를 따라 물든다: 배분·아침 사건은 새벽, 낮에는 시계, 저녁 사건·일지는 밤 */
function ambientPart(run: RunState): DayPart {
  if (run.phase === 'voyage') return run.current && ['V2', 'V9', 'V12', 'V14'].includes(run.current.id) ? 'night' : 'noon';
  if (run.phase === 'allocate' || run.phase === 'morning') return 'dawn';
  if (run.phase === 'evening') return dayPart(run.clock) === 'night' ? 'night' : 'dusk';
  if (run.phase === 'journal' || run.phase === 'ended') return 'night';
  return dayPart(run.clock);
}

export default function Island({ run, meta, onChange, onQuit, onAbandon }: Props) {
  const [modal, setModal] = useState<'bag' | 'craft' | 'journal' | 'menu' | 'arrival' | null>(() => (justArrived(run) ? 'arrival' : null));
  const known = meta.recipesFound ?? [];
  const close = () => {
    if (modal === 'arrival') onChange({ ...run, arrivalSeen: true });
    setModal(null);
  };
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    if (!modal || !dialog.current) return;
    const el = dialog.current;
    el.showModal();
    el.querySelector<HTMLElement>('[data-autofocus]')?.focus({ preventScroll: true });
    el.querySelector('.modal')?.scrollTo(0, 0);
    return () => el.close();
  }, [modal]);
  const part = ambientPart(run);
  const music = run.weather === 'storm' || run.flags.inStorm ? 'storm' : part === 'dusk' || part === 'night' ? 'fire' : 'shore';
  useEffect(() => {
    setTheme(music);
    return () => setTheme(null);
  }, [music]);
  // 새 날이 밝으면 아침 화면 맨 위에 'DAY N' 띠가 떠오른다 (화면을 덮지 않아 배분 버튼은 바로 눌린다).
  // 화면 읽기 도구에는 날짜가 바뀐 것을 한 번만 알린다.
  const lastDay = useRef(run.day);
  const [dawnSay, setDawnSay] = useState('');
  useEffect(() => {
    if (run.day !== lastDay.current) {
      lastDay.current = run.day;
      play('dawn');
      setDawnSay(`${run.day}일째 아침. ${WEATHER_INFO[run.weather].name}. ${run.voyage ? '바다에서 맞는 아침' : dawnNote(run, run.day)}`);
    }
  }, [run.day]);
  useEffect(() => {
    const b = document.body.dataset;
    b.part = part;
    b.weather = run.weather;
    return () => {
      delete b.part;
      delete b.weather;
    };
  }, [part, run.weather]);
  // ── 좁은 화면: 할 일·지도·일행·목표를 탭 하나씩 본다 ──
  const compact = useMedia(COMPACT);
  const previous = useRef({ meta, run });
  const [notice, setNotice] = useState('');
  useEffect(() => {
    const prev = previous.current;
    previous.current = { meta, run };
    const messages: string[] = [];
    if (prev.meta.daily?.completed.length !== meta.daily?.completed.length && meta.daily?.completed.length) {
      const reward = newStamps(prev.meta, meta)[0];
      messages.push(reward ? '오늘 목표 달성 · ' + reward.name + ' 도장 획득!' : '오늘 목표 달성! 누적 ' + meta.daily.completed.length + '일');
    }
    // 둘러본 직후 현장 사건이 열리면 행동 보고가 가려진다.
    if (run.phase === 'field') {
      for (const e of expeditions) {
        if (!e.sites.some(z => run.flags['survey_' + z] && !prev.run.flags['survey_' + z])) continue;
        messages.push(e.title + (completed(run, e) ? ' · 깃발 획득! ' + e.prize + ' +2' : ' · 첫 단서 발견 (1/2)'));
      }
    }
    if (messages.length) setNotice(messages.join(' / '));
  }, [meta, run]);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 3200);
    return () => window.clearTimeout(timer);
  }, [notice]);
  const [view, setView] = useState<View>('do');
  const [trailSite, setTrailSite] = useState<ZoneId>();
  const surveyed = trailSite && run.flags['survey_' + trailSite];
  useLayoutEffect(() => { if (surveyed) setTrailSite(undefined); }, [surveyed]);
  const [routeRequest, setRouteRequest] = useState<TrailPreview>();
  const shown: View = (view === 'map' && run.voyage) || (view === 'goal' && run.voyage) ? 'do' : view;
  const go = (v: View) => {
    play('click');
    if (v === shown) window.scrollTo({ top: 0, behavior: 'smooth' });
    else {
      setView(v);
      window.scrollTo(0, 0);
    }
  };
  // 하루·국면·사건·장소가 바뀌면 할 일 화면의 맨 위에서 읽기 시작한다
  const beat = `${run.day}:${run.phase}:${run.current?.id ?? ''}:${run.loc}`;
  const beatWas = useRef(beat);
  useLayoutEffect(() => {
    // 만들다가 사건이 생기거나 하루가 넘어가면 만들기를 덮고 그 일을 보여 준다
    const changed = beatWas.current !== beat;
    if (changed) setRouteRequest(undefined);
    if (changed) setModal((m) => (m === 'craft' ? null : m));
    beatWas.current = beat;
    if (compact) setView('do');
    // 넓은 화면에서도 새 국면은 맨 위에서 읽는다 (아래로 내려 누른 자리 그대로 두면 머리가 잘린다)
    if (compact || changed) window.scrollTo(0, 0);
  }, [beat, compact]);
  // 위에 붙어 있는 머리의 높이: 스크롤해 보여 줄 때 가려지지 않게
  const head = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = head.current;
    if (!el) return;
    const set = () => document.documentElement.style.setProperty('--head-h', `${el.offsetHeight}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    document.body.classList.toggle('modal-open', !!modal);
    return () => document.body.classList.remove('modal-open');
  }, [modal]);
  useBack(true, () => {
    if (modal) close();
    else if (compact && shown !== 'do') setView('do');
    else setModal('menu');
  });
  const stage = baseStage(run);
  const pathText = run.path === 'escape' ? ' · 떠나는 길' : run.path === 'settle' ? ' · 남는 길' : '';
  return (
    <div className="screen island-screen" data-view={shown}>
      <header className="topbar" ref={head}>
        <div className="topbar-day" title={run.voyage ? '바다 위' : `${BALANCE.maxDays}일 가운데 ${run.day}일째`}>
          <span className="cal-top">DAY</span>
          <b>{run.day}</b>
          <span className="cal-max">{run.voyage ? '바다 위' : `/ ${BALANCE.maxDays}일`}</span>
        </div>
        <div className="topbar-weather" title={`${WEATHER_INFO[run.weather].name} — ${WEATHER_HINT[run.weather]}`}>
          <ItemIcon id={WEATHER_ART[run.weather]} size={20} /> <span>{WEATHER_INFO[run.weather].name}</span>
        </div>
        {(run.phase === 'actions' || run.phase === 'field') && (
          <div className="topbar-clock" aria-label="지금 시각" key={run.clock}>
            <ItemIcon id="ui-clock" size={20} /> {fmtClock(run.clock)}
          </div>
        )}
        <div className="topbar-stage muted small">
          {run.voyage ? '항해 중' : `거점 ${stage}단계 ${STAGE_NAME[stage]}${pathText}`}
        </div>
        <div className="topbar-btns">
          {!run.voyage && (
            <button className="btn topbar-craft" onClick={() => setModal('craft')}>
              <ItemIcon id="ui-hammer" size={20} /> 만들기
              {readyCount(run, known) > 0 && <i className="m-badge">{readyCount(run, known)}</i>}
            </button>
          )}
          <button className="icon-btn topbar-bag" aria-label="가방과 캠프 창고" onClick={() => setModal('bag')}>
            <ItemIcon id="ui-bag" />
          </button>
          <button className="icon-btn" aria-label="지난 일지" onClick={() => { play('page'); setModal('journal'); }}>
            <ItemIcon id="ui-journal" />
          </button>
          <button className="icon-btn" aria-label="메뉴" onClick={() => setModal('menu')}>
            <ItemIcon id="ui-menu" />
          </button>
        </div>
        {compact && <MobileHud run={run} onOpen={() => go('people')} />}
      </header>

      <div className="island-grid">
        <aside className="island-side">
          {run.voyage ? (
            <VoyagePanel run={run} />
          ) : (
            <IslandMap
              run={run}
              canTravel={run.phase === 'actions' && run.clock < run.dayEnd && !run.pendingEnding}
              onExplore={(to) => {
                go('do');
                setTrailSite(undefined);
                setRouteRequest({ to });
              }}
              onTravel={(to) => {
                play('step');
                onChange(performAction(run, 'travel', to).state);
              }}
            />
          )}
          <ResourceBar run={run} />
          <StatusPanel run={run} />
          {!run.voyage && (run.facilities.length > 0 || run.rules.length > 0) && (
            <div className="facilities">
              {run.facilities.map((f) => (
                <span key={f} className="chip" title={content.facilityMap[f].desc}>
                  <ItemIcon id={FACILITY_ART[f]} size={16} /> {content.facilityMap[f].name}
                  {f === 'garden' && run.gardenDay !== undefined && <GardenCountdown run={run} />}
                </span>
              ))}
              {run.rules.map((r) => (
                <span key={r} className="chip chip-rule" title={content.ruleMap[r].desc}>
                  <ItemIcon id="ui-book" size={16} /> {content.ruleMap[r].name}
                </span>
              ))}
            </div>
          )}
        </aside>

        <main className="phase">
          {run.day > 1 && (run.phase === 'morning' || run.phase === 'allocate') && (
            <div className="dawn-banner" key={run.day}>
              <div className="dawn-sun" aria-hidden />
              <div className="dawn-text">
                <span className="dawn-day">DAY {run.day}</span>
                <span className="dawn-weather">
                  <ItemIcon id={WEATHER_ART[run.weather]} size={20} /> {WEATHER_INFO[run.weather].name}
                  {!run.voyage && ' · 06:00 해가 뜬다'}
                </span>
                <span className="dawn-left">{run.voyage ? '바다에서 맞는 아침' : dawnNote(run, run.day)}</span>
              </div>
            </div>
          )}
          {!run.voyage && (!compact || shown === 'goal') && (
            <div className="arcs">
              <DailyGoal meta={meta} />
              <Expeditions run={run} onPreview={(step, site) => { setTrailSite(site); go('do'); setRouteRequest(step); }} />
            </div>
          )}
          <ArcPanel run={run} always={compact} />
          {run.phase === 'allocate' && <AllocationPanel key={`a${run.day}`} run={run} onChange={onChange} />}
          {(run.phase === 'morning' || run.phase === 'evening' || run.phase === 'field' || run.phase === 'voyage') && <EventCard run={run} onChange={onChange} />}
          {run.phase === 'actions' && <ActionsPanel trailSite={trailSite} onStopTrail={() => setTrailSite(undefined)} routeRequest={routeRequest} key={`act${run.day}-${run.loc}`} run={run} onChange={onChange} onOpenBag={() => setModal('bag')} />}
          {run.phase === 'journal' && <JournalView run={run} onChange={onChange} />}
        </main>
      </div>

      {notice && <div role="status" className="daily-toast">{notice}</div>}
      {compact && <MobileNav run={run} view={shown} knownRecipes={known} onView={go} onBag={() => setModal('bag')} onCraft={() => { play('click'); setModal('craft'); }} />}

      <p className="sr-only" aria-live="polite">
        {dawnSay}
      </p>
      {modal && (
        <dialog
          ref={dialog}
          className="modal-back"
          aria-label={{ arrival: '섬에 들고 온 것', craft: '만들기', bag: '가방과 캠프 창고', journal: '지난 일지', menu: '메뉴' }[modal]}
          onCancel={(event) => { event.preventDefault(); close(); }}
          onClick={(event) => { if (event.target === event.currentTarget) close(); }}
        >
          <div className={`modal modal-${modal}`}>
            <button className="modal-close" aria-label="닫기" onClick={close}>
              <ItemIcon id="ui-close" />
            </button>
            {modal === 'arrival' && <Arrival run={run} onStart={close} />}
            {modal === 'craft' && <CraftMenu run={run} knownRecipes={known} onChange={onChange} />}
            {modal === 'bag' && <BagView run={run} meta={meta} onChange={onChange} onCraft={run.voyage ? undefined : () => setModal('craft')} />}
            {modal === 'journal' && <JournalHistory run={run} />}
            {modal === 'menu' && (
              <div className="menu">
                <h3>메뉴</h3>
                <SoundButton />
                <DailyGoal meta={meta} />
                <MobileControls />
                <p className="muted small">
                  섬 번호 <b className="selectable">{run.seed}</b> · 난이도 <b>{DIFFICULTY_NAME[run.difficulty]}</b> · 하루가 시작될 때마다 자동 저장된다.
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
        </dialog>
      )}
    </div>
  );
}

/** 새벽 카드의 한 줄: 결말이 가까우면 그 이야기를 한다 */
function dawnNote(run: RunState, day: number): string {
  const next = activeArcs(run).find((a) => a.left !== null);
  if (next?.left === 0) return `${next.def.name} — 오늘이다`;
  if (next?.left === 1) return `${next.def.name} — 내일이다`;
  if (next?.left) return `${next.def.name} — ${next.left}일 남았다`;
  return `섬에서 맞는 ${day}번째 아침`;
}

/** 텃밭 칩 옆: 첫 수확까지 남은 날 (수확은 심은 날부터 gardenDays 째 밤에 시작) */
function GardenCountdown({ run }: { run: RunState }) {
  const left = run.gardenDay! + BALANCE.gardenDays - run.day;
  const text = left > 0 ? `수확까지 ${left}일` : left === 0 ? '오늘 밤 첫 수확' : '매일 밤 수확 중';
  return <span className={`garden-count ${left <= 0 ? 'ripe' : ''}`}>· {text}</span>;
}

function BagView({ run, meta, onChange, onCraft }: { run: RunState; meta: Meta; onChange: (r: RunState) => void; onCraft?: () => void }) {
  const [msg, setMsg] = useState('');
  const known = new Set([...meta.hiddenFound, ...run.discoveries]);
  const usable = usableItems(run);
  const canAct = run.phase !== 'ended' && run.phase !== 'journal';
  const helps = run.stats.itemHelps ?? {};
  const use = (key: string) => {
    const r = useItemNow(run, key);
    play(r.state === run ? 'denied' : 'pickup');
    setMsg(r.text);
    onChange(r.state);
  };
  return (
    <div>
      <h3><ItemIcon id="ui-bag" /> 가방과 캠프 창고</h3>
      <p className="muted small">
        가방 속 다섯 가지는 시작점이지 전부가 아니다. 섬에서 주운 물건도 여기 쌓인다. <b>사용</b> 버튼은 시간을 쓰지 않는다.
      </p>
      {msg && <p className="small use-msg" role="status">{msg}</p>}
      <div className="bag-list">
        {run.items.length === 0 && <p className="muted">아무것도 없다.</p>}
        {run.items.map((it) => {
          const d = content.itemMap[it.id];
          if (!d) return null;
          const useAt = ITEM_USE_AT[it.id];
          const here = useAt && useAt[0].includes(run.loc);
          return (
            <div key={it.uid} className={`bag-item ${it.charges === 0 ? 'spent' : ''} ${here ? 'useful-here' : ''}`}>
              <span className="item-art"><ItemIcon id={it.id} size={48} /></span>
              <div>
                <b>{d.name}</b>
                {it.fromBag && <span className="chip chip-small">챙겨 온 것</span>}
                {it.crafted && <span className="chip chip-small">손수 만든 것</span>}
                {it.charges !== undefined && <span className="chip chip-small">{it.charges === 0 ? '다 씀' : `남은 ${it.charges}회`}</span>}
                {(helps[it.id] ?? 0) > 0 && <span className="chip chip-small chip-help">활약 {helps[it.id]}번</span>}
                <div className="small">{d.use}</div>
                {it.crafted && craftNote(it.id) && <div className="small muted">🔧 {craftNote(it.id)}</div>}
                {useAt && (
                  <div className={`small item-where ${here ? 'here' : ''}`}>
                    <PixelText text={here ? `📍 여기(${PLACE_NAMES[run.loc]})서 쓸모: ` : `🗺️ ${useAt[0].map((p) => PLACE_NAMES[p]).join('·')}: `} />
                    {useAt[1]}
                  </div>
                )}
                <div className={`small ${known.has(it.id) ? 'hint' : 'muted'}`}><PixelText text={known.has(it.id) ? `💡 ${d.hidden}` : '💡 숨은 용도: ???'} /></div>
                {canAct && usable.some((u) => u.id === it.id) && (
                  <div className="item-uses">
                    {usable
                      .filter((u) => u.id === it.id)
                      .map((u) => (
                        <button key={u.key} className="btn btn-small btn-use" disabled={!!u.reason} onClick={() => use(u.key)}>
                          사용: {u.label}
                          <small> — {u.reason ?? u.effect}</small>
                        </button>
                      ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <h4 className="mats-title">섬 재료</h4>
      <p className="muted small">일거리를 하다 보면 덤으로 챙긴다. 캠프 작업대에서 맞춰 보면 도구가 될지도 모른다.</p>
      {onCraft && matCount(run) > 0 && (
        <button className="btn btn-small" onClick={onCraft}>
          <ItemIcon id="ui-hammer" size={16} /> 이 재료로 만들기
        </button>
      )}
      <div className="mats-list">
        {content.mats.map((m) => {
          const n = run.mats?.[m.id] ?? 0;
          return (
            <div key={m.id} className={`mat-item ${n ? '' : 'none'}`} title={m.desc}>
              <ItemIcon id={`mat_${m.id}`} size={32} />
              <div>
                <b>{m.name}</b> <span className="chip chip-small">{n}</span>
                <div className="small muted">{MAT_PLACES[m.id].map((z) => ZONE_NAMES[z]).join('·')}에서 난다</div>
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
      <h3><ItemIcon id="ui-journal" /> 지난 일지</h3>
      {pages.length === 0 && <p className="muted">아직 쓴 일지가 없다.</p>}
      {pages.map((p) => (
        <article key={p.day} className="journal-page small-page">
          <header className="journal-head">
            <span className="journal-day">{p.day}일째</span>
            <span className="journal-weather"><ItemIcon id={WEATHER_ART[p.weather]} size={20} label={WEATHER_INFO[p.weather].name} /></span>
          </header>
          {p.lines.map((l, i) => (
            <p key={i} className={`jl jl-${l.kind ?? 'plain'}`}>
              <JournalLineText text={l.text} />
            </p>
          ))}
          <div className="journal-margin inline">
            {deltaList(p.deltas).map((x) => (
              <span key={x.key} className={x.value > 0 ? 'up' : 'down'}>
                <PixelText text={x.label} /> {x.value > 0 ? '+' : ''}
                {x.value}
              </span>
            ))}
          </div>
        </article>
      ))}
    </div>
  );
}
