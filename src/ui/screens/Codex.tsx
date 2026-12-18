import { useEffect, useState } from 'react';
import { DailyGoal, StampBook } from '../components/Collection';
import ItemIcon from '../components/ItemIcon';
import { content } from '../../content';
import type { Meta, RunRecordDiff } from '../../core/save';
import { TITLES } from '../../survival/titles';
import { BRANCH_NAME, CAT_NAME, GRADE_NAME } from '../format';

type Tab = 'items' | 'endings' | 'events' | 'titles';

/** 결과 화면에서 열었을 때: 이번 판에서 새로 채운 것 */
export default function Codex({ meta, onBack, fresh, onStamp }: { meta: Meta; onStamp: (id: string) => void; onBack: () => void; fresh?: RunRecordDiff | null }) {
  const [tab, setTab] = useState<Tab>('items');
  const [branch, setBranch] = useState('');
  const [unseenOnly, setUnseenOnly] = useState(false);
  const matching = content.endings.filter(e => !branch || branch === e.branch);
  const missing = matching.filter(e => !meta.endings[e.id]);
  const [sel, setSel] = useState<string | null>(null);
  const [jump, setJump] = useState<string | null>(null);
  const seen = new Set(meta.itemsSeen);
  const hidden = new Set(meta.hiddenFound);
  const events = new Set(meta.eventsSeen);
  const selected = sel ? content.itemMap[sel] : null;
  const isNew = {
    items: new Set(fresh?.newHidden ?? []),
    endings: new Set(fresh?.newEnding && fresh.endingId ? [fresh.endingId] : []),
    events: new Set(fresh?.newEventIds ?? []),
    titles: new Set(fresh?.newTitles ?? []),
  };
  const newCount = isNew.items.size + isNew.endings.size + isNew.events.size + isNew.titles.size;
  const go = (t: Tab, id: string) => {
    if (t === 'endings') {
      setBranch('');
      setUnseenOnly(false);
    }
    setTab(t);
    if (t === 'items') setSel(id);
    setJump(`${t}:${id}`);
  };
  // 누른 항목으로 내려가 잠깐 반짝인다
  useEffect(() => {
    if (!jump) return;
    const el = document.querySelector(`[data-codex="${jump}"]`);
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el?.classList.add('codex-flash');
    const t = setTimeout(() => el?.classList.remove('codex-flash'), 1400);
    return () => clearTimeout(t);
  }, [jump, tab]);

  return (
    <div className="screen codex-screen">
      <header className="screen-head">
        <button className="btn btn-ghost" onClick={onBack}>
          <ItemIcon id="ui-back" size={20} /> 뒤로
        </button>
        <h2><ItemIcon id="ui-book" size={28} /> 도감</h2>
      </header>
      <p className="muted small center">실패한 판도 도감을 채운다. 헛판은 없다.</p>
      <DailyGoal meta={meta} />
      <StampBook meta={meta} onSelect={onStamp} />
      {newCount > 0 && (
        <section className="codex-new codex-fresh" aria-label="이번 판에서 새로 기록">
          <h3 className="section-title">이번 판에서 새로 기록 {newCount}</h3>
          <div className="chips">
            {[...isNew.endings].map((id) => (
              <button key={id} className="chip chip-btn" onClick={() => go('endings', id)}>
                엔딩 · {content.endingMap[id]?.name}
              </button>
            ))}
            {[...isNew.items].map((id) => (
              <button key={id} className="chip chip-btn" onClick={() => go('items', id)}>
                <ItemIcon id={id} size={18} /> 숨은 용도 · {content.itemMap[id]?.name}
              </button>
            ))}
            {[...isNew.titles].map((id) => (
              <button key={id} className="chip chip-btn" onClick={() => go('titles', id)}>
                칭호 · 「{TITLES.find((t) => t.id === id)?.name}」
              </button>
            ))}
            {[...isNew.events].map((id) => (
              <button key={id} className="chip chip-btn" onClick={() => go('events', id)}>
                사건 · {content.events.find((e) => e.id === id)?.title}
              </button>
            ))}
          </div>
        </section>
      )}
      <div className="tabs">
        {(
          [
            ['items', `물건 ${hidden.size}/${content.items.length}`],
            ['endings', `엔딩 ${Object.keys(meta.endings).length}/${content.endings.length}`],
            ['events', `사건 ${content.events.filter((e) => events.has(e.id)).length}/${content.events.length}`],
            ['titles', `칭호 ${meta.titles.length}/${TITLES.length}`],
          ] as [Tab, string][]
        ).map(([id, label]) => (
          <button key={id} className={`tab ${tab === id ? 'active' : ''}`} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'items' && (
        <>
          <div className="codex-grid">
            {content.items.map((it) => (
              <button key={it.id} data-codex={`items:${it.id}`} className={`codex-cell ${seen.has(it.id) ? 'seen' : ''} ${hidden.has(it.id) ? 'found' : ''} ${sel === it.id ? 'sel' : ''} ${isNew.items.has(it.id) ? 'fresh' : ''}`} aria-label={seen.has(it.id) || hidden.has(it.id) ? it.name : '미발견 물건'} aria-pressed={sel === it.id} onClick={() => setSel(it.id)}>
                <span className="codex-art"><ItemIcon id={seen.has(it.id) || hidden.has(it.id) ? it.id : 'unknown'} size={48} /></span>
                <small>{seen.has(it.id) || hidden.has(it.id) ? it.name : '???'}</small>
              </button>
            ))}
          </div>
          {selected && (
            <div className="codex-detail">
              <b>
                <ItemIcon id={selected.id} /> {selected.name}
              </b>{' '}
              {selected.heavy && <span className="chip chip-warn">무거움</span>}
              <p className="small">주 용도: {selected.use}</p>
              <p className={`small ${hidden.has(selected.id) ? 'hint' : 'muted'}`}>숨은 용도: {hidden.has(selected.id) ? selected.hidden : '??? (섬에서 써 보면 알게 된다)'}</p>
              {content.events.filter((ev) => ev.cat === 'I' && ev.when?.has === selected.id).map((ev) => (
                <p key={ev.id} className="small">전용 사건 · {events.has(ev.id) ? ev.title : '아직 만나지 못했다'}</p>
              ))}
              <p className="small muted">운 요소: {selected.luck}</p>
            </div>
          )}
        </>
      )}

      {tab === 'endings' && (
        <section aria-label="엔딩 도감">
          <div className="ending-filters">
            <select aria-label="엔딩 갈래" value={branch} onChange={e => setBranch(e.target.value)}>
              <option value="">모든 갈래</option>
              {Object.entries(BRANCH_NAME).map(([key, name]) => (
                <option key={key} value={key}>{name}</option>
              ))}
            </select>
            <button type="button" className="btn btn-small" aria-pressed={unseenOnly} onClick={() => setUnseenOnly(!unseenOnly)}>
              {unseenOnly ? '✓ ' : ''}미발견만 · {missing.length}
            </button>
          </div>
          {unseenOnly && !missing.length && <p role="status">여기 있는 결말은 모두 기록했다.</p>}
          <ul className="codex-list">
            {(unseenOnly ? missing : matching).map((e) => {
              const rec = meta.endings[e.id];
              return (
                <li key={e.id} data-codex={`endings:${e.id}`} className={`${rec ? 'got' : 'locked'} ${isNew.endings.has(e.id) ? 'fresh' : ''}`}>
                  <div>
                    <b>{rec ? e.name : '???'}</b> <span className="chip chip-small">{BRANCH_NAME[e.branch]}</span>
                    {rec && <span className="chip chip-small">{GRADE_NAME[e.grade]}</span>}
                  </div>
                  <div className="small muted">{rec ? `${rec.count}번 · 최장 ${rec.bestDay}일` : e.hint}</div>
                  {!rec && (
                    <details className="ending-clue">
                      <summary aria-label={'자세한 단서 · ' + BRANCH_NAME[e.branch] + ' · ' + e.hint}>자세한 단서</summary>
                      <p>{e.clue}</p>
                    </details>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {tab === 'events' && (
        <div className="codex-events">
          {Object.entries(CAT_NAME).map(([cat, name]) => {
            const list = content.events.filter((e) => e.cat === cat);
            if (list.length === 0) return null;
            const got = list.filter((e) => events.has(e.id));
            return (
              <div key={cat} className="codex-cat">
                <div>
                  <b>{name}</b>{' '}
                  <span className="muted small">
                    {got.length}/{list.length}
                  </span>
                </div>
                <div className="chips">
                  {list.map((e) => (
                    <span key={e.id} data-codex={`events:${e.id}`} className={`chip chip-small ${events.has(e.id) ? '' : 'chip-locked'} ${isNew.events.has(e.id) ? 'fresh' : ''}`}>
                      {events.has(e.id) ? e.title : '???'}
                    </span>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {tab === 'titles' && (
        <ul className="codex-list">
          {TITLES.map((t) => (
            <li key={t.id} data-codex={`titles:${t.id}`} className={`${meta.titles.includes(t.id) ? 'got' : 'locked'} ${isNew.titles.has(t.id) ? 'fresh' : ''}`}>
              <b>「{meta.titles.includes(t.id) ? t.name : '???'}」</b>
              <div className="small muted">{t.desc}</div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
