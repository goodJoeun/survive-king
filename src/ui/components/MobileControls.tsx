import { canVibrate, hands, setControls, useControls } from '../../core/mobile';
import { useMedia } from '../../core/touch';

export default function MobileControls() {
  const { hand, vibration } = useControls();
  const touch = useMedia('(pointer: coarse), (max-width: 760px)');
  if (!touch) return null;
  return (
    <section className="mobile-controls">
      <h3 className="section-title">배 조작</h3>
      <div className="seg" role="group" aria-label="조작할 손">
        {(Object.keys(hands) as (keyof typeof hands)[]).map((id) => (
          <button key={id} className={'seg-btn' + (hand === id ? ' selected' : '')}
            aria-pressed={hand === id} onClick={() => setControls({ hand: id })}>
            {hands[id]}
          </button>
        ))}
      </div>
      <p className="diff-note">한 손을 고르면 방향키와 A·B 버튼이 그쪽에 모인다. 가구를 직접 눌러도 된다.</p>
      {canVibrate() && (
        <label className="check">
          <input type="checkbox" checked={vibration} onChange={(e) => setControls({ vibration: e.target.checked })} />
          물건 획득·위험·사건 결과에 진동
        </label>
      )}
    </section>
  );
}
