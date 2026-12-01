import type { ReactNode } from 'react';
import { activeArcs } from '../../survival/arcs';
import { usableItems } from '../../survival/engine';
import { GAUGE_INFO, type RunState, player, warmthOf } from '../../survival/state';
import ItemIcon, { ItemSymbol } from './ItemIcon';
import { Gauge, ResourceBar } from './StatusPanel';
import { readyCount } from './CraftMenu';

/** 좁은 화면에서는 한 번에 하나씩 본다 */
export type View = 'do' | 'map' | 'people' | 'goal';

const DO: Partial<Record<RunState['phase'], [label: string, icon: string]>> = {
  allocate: ['아침', 'ui-dawn'],
  actions: ['할 일', 'ui-tools'],
  journal: ['일지', 'ui-journal'],
};

/** 화면 위에 늘 보이는 내 몸과 자원 (좁은 화면) */
export function MobileHud({ run, onOpen }: { run: RunState; onOpen: () => void }) {
  const p = player(run);
  const gauges = [
    [GAUGE_INFO.hunger, p.hunger],
    [GAUGE_INFO.thirst, p.thirst],
    [GAUGE_INFO.health, p.health],
    [GAUGE_INFO.mental, p.mental],
    [GAUGE_INFO.warmth, warmthOf(p)],
  ] as const;
  return (
    <div className="m-hud">
      <button className="m-gauges" aria-label="내 상태 자세히 보기" onClick={onOpen}>
        {gauges.map(([g, v]) => (
          <Gauge key={g.name} compact label={g.emoji} name={g.name} value={v} />
        ))}
      </button>
      <ResourceBar run={run} />
    </div>
  );
}

/** 아래 탭: 할 일 · 만들기 · 지도 · 일행 · 목표 · 가방 (좁은 화면) */
export default function MobileNav({ run, view, knownRecipes, onView, onBag, onCraft }: { run: RunState; view: View; knownRecipes: readonly string[]; onView: (v: View) => void; onBag: () => void; onCraft: () => void }) {
  const arcs = run.voyage ? [] : activeArcs(run);
  const soon = arcs.map((a) => a.left).filter((x): x is number => x !== null);
  const left = soon.length ? Math.min(...soon) : null;
  const me = player(run);
  const hurt = me.statuses.length > 0 || [me.hunger, me.thirst, me.health, me.mental, warmthOf(me)].some((v) => v <= 20);
  const usable = run.phase === 'journal' || run.phase === 'ended' ? 0 : usableItems(run).filter((u) => !u.reason).length;
  const [doLabel, doIcon] = DO[run.phase] ?? ['사건', 'ui-book'];
  const items: { id: View | 'bag' | 'craft'; label: string; icon: ReactNode; badge?: string; hot?: boolean }[] = [
    { id: 'do', label: doLabel, icon: <ItemIcon id={doIcon} size={24} /> },
  ];
  if (!run.voyage) {
    const ready = readyCount(run, knownRecipes);
    items.push({ id: 'craft', label: '만들기', icon: <ItemIcon id="ui-hammer" size={24} />, badge: ready ? `${ready}` : undefined });
  }
  if (!run.voyage) items.push({ id: 'map', label: '지도', icon: <ItemIcon id="ui-island" size={24} /> });
  items.push({ id: 'people', label: run.people.length > 1 ? '일행' : '몸', icon: <ItemSymbol symbol="❤️" size={24} />, badge: hurt ? '!' : undefined, hot: true });
  if (arcs.length) {
    items.push({
      id: 'goal',
      label: '목표',
      icon: <ItemIcon id="ui-target" size={24} />,
      badge: left === null ? `${arcs.length}` : left <= 0 ? '오늘' : `D-${left}`,
      hot: left !== null && left <= 1,
    });
  }
  items.push({ id: 'bag', label: '가방', icon: <ItemIcon id="ui-bag" size={24} />, badge: usable ? `${usable}` : undefined });
  return (
    <nav className="m-nav" aria-label="화면 바꾸기">
      {items.map((it) => (
        <button
          key={it.id}
          className={it.id === view ? 'on' : ''}
          aria-current={it.id === view ? 'page' : undefined}
          onClick={() => (it.id === 'bag' ? onBag() : it.id === 'craft' ? onCraft() : onView(it.id))}
        >
          <span className="m-nav-icon">
            {it.icon}
            {it.badge && <i className={`m-badge ${it.hot ? 'hot' : ''}`}>{it.badge}</i>}
          </span>
          {it.label}
        </button>
      ))}
    </nav>
  );
}
