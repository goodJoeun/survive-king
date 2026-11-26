import type { ZoneId } from '../../content/types';
import { type RunState, ZONE_EMOJI, ZONE_LINKS, ZONE_NAMES } from '../../survival/state';

/** 안개가 걷히는 섬 지도. 판마다 좌우 배치가 바뀐다 (layout). */
const POS: Record<ZoneId, [number, number]> = {
  beach: [92, 150],
  wreck: [30, 118],
  palm: [150, 122],
  jungle: [205, 88],
  cave: [282, 104],
  peak: [232, 40],
};

export default function IslandMap({ run }: { run: RunState }) {
  const flip = run.layout === 1;
  const p = (z: ZoneId): [number, number] => {
    const [x, y] = POS[z];
    return [flip ? 320 - x : x, y];
  };
  const today = new Set(run.today.filter((t) => t.startsWith('at:')).map((t) => t.slice(3)));
  const camp = run.facilities.includes('hut') ? '🛖' : run.facilities.includes('shelter') ? '🏕️' : '🎒';
  return (
    <svg className="island-map" viewBox="0 0 320 180" role="img" aria-label="섬 지도">
      <defs>
        <radialGradient id="sea" cx="50%" cy="50%" r="70%">
          <stop offset="0%" stopColor="#2f7ea3" />
          <stop offset="100%" stopColor="#123b52" />
        </radialGradient>
      </defs>
      <rect width="320" height="180" fill="url(#sea)" rx="12" />
      <path
        d={
          flip
            ? 'M262 160 Q300 140 300 100 Q305 50 260 25 Q210 5 160 30 Q110 40 75 70 Q30 95 50 130 Q70 168 140 170 Q210 175 262 160 Z'
            : 'M58 160 Q20 140 20 100 Q15 50 60 25 Q110 5 160 30 Q210 40 245 70 Q290 95 270 130 Q250 168 180 170 Q110 175 58 160 Z'
        }
        fill="#d9c58f"
        stroke="#f2e3b3"
        strokeWidth="3"
      />
      <path
        d={flip ? 'M240 120 Q220 60 150 55 Q100 60 90 100 Q120 130 180 125 Z' : 'M80 120 Q100 60 170 55 Q220 60 230 100 Q200 130 140 125 Z'}
        fill="#7da35e"
        opacity="0.85"
      />
      {ZONE_LINKS.map(([a, b]) => {
        const [x1, y1] = p(a);
        const [x2, y2] = p(b);
        const known = run.zones[a].found && run.zones[b].found;
        return (
          <line
            key={a + b}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke={known ? '#fff6dc' : '#ffffff55'}
            strokeWidth={known ? 2 : 1.5}
            strokeDasharray={known ? '' : '3 4'}
          />
        );
      })}
      {(Object.keys(POS) as ZoneId[]).map((z) => {
        const [x, y] = p(z);
        const found = run.zones[z].found;
        return (
          <g key={z} className={`zone ${found ? 'found' : 'fog'} ${today.has(z) ? 'today' : ''}`}>
            <circle cx={x} cy={y} r={found ? 17 : 15} fill={found ? '#fffaf0' : '#5b6b74'} stroke={today.has(z) ? '#ffb547' : '#00000033'} strokeWidth={today.has(z) ? 3 : 1.5} />
            <text x={x} y={y + 5} textAnchor="middle" fontSize="15">
              {found ? ZONE_EMOJI[z] : '?'}
            </text>
            <text x={x} y={y + 29} textAnchor="middle" fontSize="10" fill="#fff" stroke="#000" strokeWidth="2.5" paintOrder="stroke">
              {found ? ZONE_NAMES[z] : '안개'}
            </text>
          </g>
        );
      })}
      {(() => {
        const [x, y] = p('beach');
        return (
          <text x={x + (flip ? -24 : 24)} y={y - 6} fontSize="16" textAnchor="middle">
            {camp}
          </text>
        );
      })()}
    </svg>
  );
}
