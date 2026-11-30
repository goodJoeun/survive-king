import { useEffect, useMemo, useRef, useState } from 'react';
import { MAP_H, MAP_W, type MapModel, drawIslandMap } from '../../island/mapArt';
import { campShelter } from '../../island/scene';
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
}

/** 도트 섬 지도 + 장소 이름표(누르면 이동). 지형은 캔버스, 글자와 버튼은 HTML로 얹는다 */
export const ROUTE_PREVIEW_EVENT = 'island:route-preview';

/** 다른 화면에서 지도에 길 미리보기를 띄운다 (null 이면 지운다) */
export function previewRoute(to: PlaceId | null): void {
  window.dispatchEvent(new CustomEvent(ROUTE_PREVIEW_EVENT, { detail: to }));
}

export default function IslandMap({ run, onTravel, canTravel }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const tick = useRef(0);
  const [hover, setHover] = useState<PlaceId | null>(null);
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
  const model: MapModel = useMemo(
    () => ({
      flip,
      found: known,
      frontier,
      here,
      route: travel && hover ? (routes[hover]?.path ?? null) : null,
      clock,
      weather: run.weather,
      camp: campShelter(run),
      lamp: !!run.flags.lightOn,
      volcano: !!run.arcs?.volcano,
      facilities: run.facilities,
      tide: tideLevel(run.day, clock),
      walked: run.walkedToday,
    }),
    [flip, known, frontier, here, travel, hover, routes, clock, run.weather, run.facilities, run.day, run.walkedToday, run.flags.lightOn, run.arcs],
  );

  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    drawIslandMap(ctx, model, tick.current);
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const id = window.setInterval(() => drawIslandMap(ctx, model, ++tick.current), 1000 / FPS);
    return () => window.clearInterval(id);
  }, [model]);

  // 이동할 수 없게 되면 길 미리보기를 지운다
  useEffect(() => {
    if (!travel) setHover(null);
  }, [travel]);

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
  return (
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
            <span key={p} className={`${cls} fog`} style={style} title="아직 가 보지 않은 곳. 행동에서 길을 개척한다">
              <ItemIcon id="unknown" size={14} /> 미지
            </span>
          );
        }
        if (p === here) {
          return (
            <span key={p} className={`${cls} here`} style={style} title={PLACE_DESC[p]}>
              <ItemIcon id="ui-pin" size={14} /> {PLACE_NAMES[p]}
            </span>
          );
        }
        const route = routes[p];
        if (!travel || !route) {
          return (
            <span key={p} className={cls} style={style} title={PLACE_DESC[p]}>
              <ItemSymbol symbol={PLACE_EMOJI[p]} size={14} /> {PLACE_NAMES[p]}
            </span>
          );
        }
        const via = route.path.length > 2 ? ` (${route.path.slice(1, -1).map((x) => PLACE_NAMES[x]).join('·')} 경유)` : '';
        return (
          <button
            key={p}
            type="button"
            className={`${cls} go ${route.risky ? 'risky' : ''} ${hover === p ? 'hot' : ''}`}
            style={style}
            title={`${PLACE_DESC[p]}\n걸어서 ${fmtDuration(route.minutes)}${via}${route.risky ? ' · 위험한 길' : ''}`}
            aria-label={`${PLACE_TO[p]} 이동, ${fmtDuration(route.minutes)}${route.risky ? ', 위험' : ''}`}
            onMouseEnter={() => setHover(p)}
            onMouseLeave={() => setHover((h) => (h === p ? null : h))}
            onFocus={() => setHover(p)}
            onBlur={() => setHover((h) => (h === p ? null : h))}
            onClick={() => {
              setHover(null);
              onTravel!(p);
            }}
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
}
