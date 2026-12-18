import { useEffect, useState } from 'react';
import { dailyGoal, stamps } from '../../core/collection';
import { dailySeed } from '../../core/rng';
import type { Meta } from '../../core/save';
import ItemIcon from './ItemIcon';

export function useToday() {
  const [date, setDate] = useState(() => dailySeed());
  useEffect(() => {
    let timer: number;
    const update = () => {
      const now = new Date();
      setDate(dailySeed(now));
      window.clearTimeout(timer);
      timer = window.setTimeout(update, new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() - now.getTime() + 50);
    };
    update();
    document.addEventListener('visibilitychange', update);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);
  return date;
}

export function DailyGoal({ meta, compact = false }: { meta: Meta; compact?: boolean }) {
  const goal = dailyGoal(meta, useToday());
  return (
    <section className={'daily-note' + (compact ? ' brief' : '')}>
      <b><ItemIcon id={goal.done ? 'ui-flag' : 'ui-target'} size={18} /> {goal.done ? '오늘 목표 달성' : '오늘의 목표'}</b>
      <span>{goal.label} {goal.progress}/{goal.target}{goal.unit}</span>
      {!compact && <>
        <progress value={goal.progress} max={goal.target} aria-label={goal.label} />
        <small>어느 섬에서든 합산 · 기기 시간 자정에 새 목표</small>
        <small>누적 {meta.daily?.completed.length ?? 0}일 달성 · 1·3·7일에 기념 도장</small>
      </>}
    </section>
  );
}

export function StampBook({ meta, onSelect, card = false }: {
  meta: Meta; onSelect: (id: string) => void; card?: boolean;
}) {
  const all = stamps(meta);
  const unlocked = all.filter((s) => s.unlocked);
  if (card && !unlocked.length) return null;
  return (
    <details className="stamp-book">
      <summary><ItemIcon id="ui-flag" size={20} /> {card ? '카드 도장 바꾸기' : '기념 도장'} · {unlocked.length}/{all.length}</summary>
      <p>도장을 누르면 결과 카드에 찍힌다. 다시 누르면 뗄 수 있다.</p>
      <div className="stamp-grid">
        {(card ? unlocked : all).map((s) => (
          <button key={s.id} className="stamp" disabled={!s.unlocked} aria-pressed={meta.stamp === s.id}
            onClick={() => onSelect(meta.stamp === s.id ? '' : s.id)}>
            <ItemIcon id={s.icon} size={28} />
            <b>{s.name}</b>
            <small>{meta.stamp === s.id ? '카드에 사용 중' : s.unlocked ? '수집 완료' : s.label + ' ' + s.count + '/' + s.target}</small>
          </button>
        ))}
      </div>
    </details>
  );
}
