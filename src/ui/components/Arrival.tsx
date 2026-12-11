import { content } from '../../content';
import { foodSupply } from '../../survival/engine';
import { type RunState, STATUS_INFO, boardingBonus, player } from '../../survival/state';
import ItemIcon from './ItemIcon';

/** 섬에 막 닿았고, 들고 온 것을 아직 펼쳐 보지 않았다 */
export function justArrived(run: RunState): boolean {
  return run.day === 1 && run.phase === 'allocate' && !run.arrivalSeen;
}

/** 가방에서 꺼내 캠프의 물·식량이 된 것 */
const POURED: Record<string, string> = {
  ramen: '컵라면으로 옮겨 담았다',
  canned: '식량으로 옮겨 담았다',
  rice: '쌀로 옮겨 담았다',
  chocolate: '식량으로 옮겨 담았다',
  bottled_water: '물로 옮겨 담았다',
};

/** 섬 도착: 배에서 무엇을 들고 왔는지 한눈에 되짚어 준다 */
export default function Arrival({ run, onStart }: { run: RunState; onStart: () => void }) {
  const bonus = run.drifted ? { water: 0, food: 0 } : boardingBonus(run.prepTimeLeft);
  const count = run.bagItems.length;
  const water = run.res.water;
  const food = foodSupply(run);
  const me = player(run);
  const hurt = me.statuses.filter((st) => st.id === 'injury' || st.id === 'infection');
  return (
    <div className="arrival">
      <h3>
        <ItemIcon id="ui-island" /> 섬에 닿았다
      </h3>
      <p className="arrival-lead">
        {run.drifted ? '구명보트를 놓치고 파도에 떠밀려 왔다. ' : '구명보트가 모래에 닿았다. '}
        {count ? <>가방을 열어 보니 들고 온 것은 <b>{count}가지</b>.</> : '가방은 텅 비어 있다. 이제 섬이 주는 것으로 살아야 한다.'}
      </p>
      {/* 첫눈에: 가방 몇 칸, 물·식량 얼마 (가방이 비어도 비상 보관함에서 챙긴 것이 여기 보인다) */}
      <div className="arrival-sum">
        <span className="chip">
          <ItemIcon id="ui-bag" size={16} /> 가방 {count}/5칸
        </span>
        <span className={`chip ${water ? '' : 'chip-bad'}`}>
          <ItemIcon id="resource_water" size={16} /> 물 {water}
        </span>
        <span className={`chip ${food ? '' : 'chip-warn'}`}>
          <ItemIcon id="resource_food" size={16} /> 식량 {food}
        </span>
        {bonus.water + bonus.food > 0 && (
          <span className="arrival-bonus small">
            <ItemIcon id="ui-lifebuoy" size={16} /> 일찍 탄 덕에 비상 보관함도 챙겼다 ({[bonus.water && `물 ${bonus.water}`, bonus.food && `식량 ${bonus.food}`].filter(Boolean).join(', ')})
          </span>
        )}
      </div>
      {(run.drifted || water === 0) && (
        <p className="arrival-first small">
          {run.drifted && (
            <>
              <ItemIcon id="ui-warning" size={16} /> 떠밀려 오며 다쳤다 — 체력 {Math.round(me.health)}
              {hurt.length > 0 && ` · ${hurt.map((st) => STATUS_INFO[st.id].name).join(' · ')}`}.{' '}
            </>
          )}
          <b>오늘 먼저:</b>{' '}
          {water === 0
            ? `물부터 구하자. 낮에 ‘이동’ 탭의 길 내기로 물 나는 곳을 찾는다.${hurt.length ? ' 물이 생기면 캠프에서 상처를 씻고 동여맨다.' : ''}`
            : hurt.length
              ? '캠프에서 ‘상처 씻고 동여매기’ (물 1). 매일 돌보면 덧나지 않는다.'
              : '몸을 말리고 쉬어 가며 움직이자.'}
        </p>
      )}
      <ul className="arrival-list">
        {run.bagItems.map((id, i) => {
          const d = content.itemMap[id];
          if (!d) return null;
          const it = run.items.find((x) => x.id === id);
          const pet = id === 'dog' || id === 'cat';
          return (
            <li key={`${id}${i}`} style={{ ['--i' as string]: i }}>
              <span className="item-art">
                <ItemIcon id={id} size={48} />
              </span>
              <div>
                <b>{d.name}</b>
                {pet && run.pet && <span className="chip chip-small">이름은 {run.pet.name}</span>}
                {it?.charges !== undefined &&
                  (d.charges && it.charges < d.charges[0] ? (
                    <span className="chip chip-small chip-loss">{it.charges}회 · 열어 보니 절반</span>
                  ) : (
                    <span className="chip chip-small">{it.charges}회</span>
                  ))}
                {POURED[id] && <span className="chip chip-small">{POURED[id]}</span>}
                <div className="small">{d.use}</div>
              </div>
            </li>
          );
        })}
        {count > 0 && count < 5 && <li className="empty small">빈 칸 {5 - count}개</li>}
      </ul>
      {run.lostItems.length > 0 && (
        <p className="small arrival-lost">
          <ItemIcon id="ui-tide" size={18} /> 떠밀려 오며 잃은 것: {run.lostItems.map((id) => content.itemMap[id]?.name ?? id).join(', ')}. 어딘가 해변에 닿았을지도 모른다.
        </p>
      )}
      <p className="small muted">들고 온 것은 언제든 가방에서 다시 볼 수 있다. 섬에서 주운 재료는 만들기에서 도구가 된다.</p>
      <button className="btn btn-primary btn-big" data-autofocus onClick={onStart}>
        섬에서의 첫날 →
      </button>
    </div>
  );
}
