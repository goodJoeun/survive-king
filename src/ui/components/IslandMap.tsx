import { animateVisible } from '../../core/mobile';
import { useEffect, useMemo, useRef, useState } from 'react';
import { COMPACT, useMedia } from '../../core/touch';
import { listActions } from '../../survival/actions';
import { MAP_H, MAP_W, type MapModel, drawIslandMap } from '../../island/mapArt';
import { campShelter, madeItems } from '../../island/scene';
import { JOB_INFO, type RunState, WEATHER_INFO } from '../../survival/state';
import {
  DAY_PART_NAME,
  PLACE_DESC,
  PLACE_EMOJI,
  PLACE_IDS,
  PLACE_NAMES,
  PLACE_TO,
  type PlaceId,
  dayPart,
  findRoute,
  fmtClock,
  fmtDuration,
  isKnown,
  jobPlace,
  neighbors,
  placePos,
  tideLevel,
  tideName,
} from '../../survival/world';
import './islandMap.css';
import ItemIcon, { ItemSymbol } from './ItemIcon';
import { WEATHER_ART } from '../../art/uiArt';
import { PersonIcon } from './GameArt';

const FPS = 6;

/** 이름표를 점의 어느 쪽에 붙일지 (layout 0 기준. 뒤집히면 좌우도 바뀐다) — 캠프·해변·야자숲이 붙어 있어 겹치지 않게 */
const ANCHOR: Record<PlaceId, 'below' | 'right' | 'left'> = {
  camp: 'right',
  beach: 'below',
  palm: 'left',
  jungle: 'below',
  cave: 'below',
  peak: 'below',
  wreck: 'below',
  mangrove: 'below',
  falls: 'left',
  bamboo: 'below',
  lighthouse: 'left',
};

interface Props {
  run: RunState;
  onTravel?: (to: PlaceId) => void;
  canTravel?: boolean;
  onExplore?: (to: PlaceId) => void;
}

/** 도트 섬 지도 + 장소 이름표(누르면 이동). 지형은 캔버스, 글자와 버튼은 HTML로 얹는다 */
export const ROUTE_PREVIEW_EVENT = 'island:route-preview';

/** 다른 화면에서 지도에 길 미리보기를 띄운다 (null 이면 지운다) */
export function previewRoute(to: PlaceId | null): void {
  window.dispatchEvent(new CustomEvent(ROUTE_PREVIEW_EVENT, { detail: to }));
}

export default function IslandMap({ run, onTravel, canTravel, onExplore }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const tick = useRef(0);
  const [hover, setHover] = useState<PlaceId | null>(null);
  // 좁은 화면: 마우스를 올려 볼 수 없으니 한 번 눌러 고르고, 아래 카드나 다시 누르기로 떠난다
  const compact = useMedia(COMPACT);
  const [sel, setSel] = useState<PlaceId | null>(null);
  const flip = run.layout === 1;
  const here: PlaceId = run.loc ?? 'camp';
  const clock = run.clock ?? 390;

  const known = useMemo(() => Object.fromEntries(PLACE_IDS.map((p) => [p, isKnown(run, p)])) as Record<PlaceId, boolean>, [run]);
  const frontier = useMemo(
    () => PLACE_IDS.filter((p) => !known[p] && neighbors(p).some((n) => known[n.to])),
    [known],
  );
  const routes = useMemo(() => {
    const out = {} as Record<PlaceId, ReturnType<typeof findRoute>>;
    for (const p of PLACE_IDS) out[p] = p !== here && known[p] ? findRoute(run, here, p) : null;
    return out;
  }, [run, here, known]);

  const travel = !!(canTravel && onTravel);
  const picked = compact ? sel : null;
  const focus = hover ?? picked;
  const model: MapModel = useMemo(
    () => ({
      flip,
      found: known,
      frontier,
      here,
      route: travel && focus ? (routes[focus]?.path ?? null) : null,
      clock,
      weather: run.weather,
      camp: campShelter(run),
      lamp: !!run.flags.lightOn,
      volcano: !!run.arcs?.volcano,
      facilities: run.facilities,
      rack: madeItems(run).length > 0,
      tide: tideLevel(run.day, clock),
      walked: run.walkedToday,
    }),
    [flip, known, frontier, here, travel, focus, routes, clock, run.weather, run.facilities, run.items, run.recipes, run.day, run.walkedToday, run.flags.lightOn, run.arcs],
  );

  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    drawIslandMap(ctx, model, tick.current);
    return animateVisible(ctx.canvas, FPS, () => drawIslandMap(ctx, model, ++tick.current));
  }, [model]);

  // 이동할 수 없게 되면 길 미리보기를 지운다
  useEffect(() => {
    if (!travel) setHover(null);
  }, [travel]);
  useEffect(() => setSel(null), [here]);

  // 행동 화면의 이동 버튼에 마우스를 올려도 지도에 길이 그려진다
  useEffect(() => {
    const on = (e: Event) => setHover((e as CustomEvent<PlaceId | null>).detail);
    window.addEventListener(ROUTE_PREVIEW_EVENT, on);
    return () => window.removeEventListener(ROUTE_PREVIEW_EVENT, on);
  }, []);

  const tide = tideName(run.day, clock);
  const w = WEATHER_INFO[run.weather];

  const workers: Partial<Record<PlaceId, { name: string; person: RunState['people'][number]; job: string }[]>> = {};
  for (const m of run.people.slice(1)) {
    const job = run.jobs?.[m.id];
    const at = job ? jobPlace(run, job) : null;
    if (at) (workers[at] ??= []).push({ name: m.name, person: m, job: JOB_INFO[job!].name });
  }
  const look = (p: PlaceId) => (compact ? { onClick: () => setSel(p) } : {});
  const on = (p: PlaceId) => (picked === p ? 'hot' : '');
  const goTo = (p: PlaceId) => {
    setHover(null);
    setSel(null);
    onTravel!(p);
  };
  const viaText = (path: PlaceId[]) => (path.length > 2 ? ` (${path.slice(1, -1).map((x) => PLACE_NAMES[x]).join('·')} 경유)` : '');
  const map = (
    <div className="island-map imap">
      <canvas
        ref={ref}
        width={MAP_W}
        height={MAP_H}
        role="img"
        aria-label={`섬 지도. 지금 ${PLACE_NAMES[here]}, ${fmtClock(clock)} ${DAY_PART_NAME[dayPart(clock)]}, ${w.name}`}
      />
      <span className="imap-chip imap-time">
        <ItemIcon id="ui-clock" size={14} /> {fmtClock(clock)} <small>{DAY_PART_NAME[dayPart(clock)]}</small>
      </span>
      <span className="imap-chip imap-weather" title={`${w.name} · ${tide.name}`}>
        <ItemIcon id={WEATHER_ART[run.weather]} size={14} /> <small>{tide.name}</small>
      </span>
      {PLACE_IDS.map((p) => {
        const [nx, ny] = placePos(p, run.layout);
        let anchor = ANCHOR[p];
        if (flip && anchor !== 'below') anchor = anchor === 'right' ? 'left' : 'right';
        const edge = nx > 0.82 ? 'edge-r' : nx < 0.16 ? 'edge-l' : '';
        const style = { left: `${nx * 100}%`, top: `${ny * 100}%` };
        const cls = `imap-label at-${anchor} ${anchor === 'below' ? edge : ''}`;
        if (!known[p]) {
          if (!frontier.includes(p)) return null;
          return (
            <span key={p} className={`${cls} fog ${on(p)}`} style={style} title={compact ? undefined : FOG_DESC} {...look(p)}>
              <ItemIcon id="unknown" size={14} /> 미지
            </span>
          );
        }
        if (p === here) {
          return (
            <span key={p} className={`${cls} here`} style={style} title={compact ? undefined : PLACE_DESC[p]} {...look(p)}>
              <ItemIcon id="ui-pin" size={14} /> {PLACE_NAMES[p]}
            </span>
          );
        }
        const route = routes[p];
        if (!travel || !route) {
          return (
            <span key={p} className={`${cls} ${on(p)}`} style={style} title={compact ? undefined : PLACE_DESC[p]} {...look(p)}>
              <ItemSymbol symbol={PLACE_EMOJI[p]} size={14} /> {PLACE_NAMES[p]}
            </span>
          );
        }
        const via = viaText(route.path);
        return (
          <button
            key={p}
            type="button"
            className={`${cls} go ${route.risky ? 'risky' : ''} ${focus === p ? 'hot' : ''}`}
            style={style}
            title={compact ? undefined : `${PLACE_DESC[p]}\n걸어서 ${fmtDuration(route.minutes)}${via}${route.risky ? ' · 위험한 길' : ''}`}
            aria-label={`${PLACE_TO[p]} 이동, ${fmtDuration(route.minutes)}${route.risky ? ', 위험' : ''}`}
            onMouseEnter={compact ? undefined : () => setHover(p)}
            onMouseLeave={compact ? undefined : () => setHover((h) => (h === p ? null : h))}
            onFocus={compact ? undefined : () => setHover(p)}
            onBlur={compact ? undefined : () => setHover((h) => (h === p ? null : h))}
            onClick={() => (compact && sel !== p ? setSel(p) : goTo(p))}
          >
            <ItemSymbol symbol={PLACE_EMOJI[p]} size={14} /> {PLACE_NAMES[p]} <b>{fmtDuration(route.minutes)}</b>
            {route.risky && <ItemIcon id="ui-warning" size={14} />}
          </button>
        );
      })}
      {/* 일을 맡긴 동료들이 낮 동안 가 있는 곳 */}
      {(run.phase === 'actions' || run.phase === 'field') &&
        Object.entries(workers).map(([p, names]) => {
          const [nx, ny] = placePos(p as PlaceId, run.layout);
          return (
            <span
              key={`w-${p}`}
              className="imap-worker"
              style={{ left: `${nx * 100}%`, top: `${ny * 100}%` }}
              title={names.map((n) => `${n.name}: ${n.job}`).join('\n')}
            >
              {names.map((n) => <PersonIcon key={n.person.id} person={n.person} job={run.job} day={run.day} />)}
            </span>
          );
        })}
    </div>
  );
  if (!compact) return map;

  // 좁은 화면: 고른 곳의 설명과 길
  const at = picked ?? here;
  const trail = !known[at] && travel && onExplore
    ? listActions(run).find((g) => g.kind === 'travel')?.options.find((o) => o.kind === 'explore' && o.arg === at)
    : undefined;
  const route = known[at] ? routes[at] : null;
  return (
    <>
      {map}
      <div className="imap-card" aria-live="polite">
        <div className="imap-card-head">
          <b>
            {known[at] ? <ItemSymbol symbol={PLACE_EMOJI[at]} size={20} /> : <ItemIcon id="unknown" size={20} />} {known[at] ? PLACE_NAMES[at] : '미지의 땅'}
          </b>
          {at === here && <span className="chip chip-small">지금 여기</span>}
          {route && (
            <span className="small">
              걸어서 <b>{fmtDuration(route.minutes)}</b>
              {viaText(route.path)}
              {route.risky && <span className="bad"> · 위험한 길</span>}
            </span>
          )}
        </div>
        <p className="small">{known[at] ? PLACE_DESC[at] : FOG_DESC}</p>
        {trail && (trail.disabled ? <p className="small bad">{trail.disabled}</p> : (
          <button className="btn btn-primary" onClick={() => onExplore?.(at)}>
            길 내기 보기 · {fmtDuration(trail.minutes)}
          </button>
        ))}
        {at !== here && known[at] && (
          <button className="btn btn-primary" disabled={!travel || !route} onClick={() => goTo(at)}>
            {!travel ? '지금은 움직일 때가 아니다' : route ? `${PLACE_TO[at]} 간다 · ${fmtDuration(route.minutes)}` : '갈 수 있는 길이 없다'}
          </button>
        )}
        {at === here && <p className="muted small">지도의 장소를 누르면 길과 걸리는 시간을 볼 수 있다.</p>}
      </div>
    </>
  );
}

const FOG_DESC = '아직 가 보지 않은 곳. 낮에 이웃한 곳에서 길을 낼 수 있다.';
