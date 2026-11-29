import { useState } from 'react';
import ItemIcon from '../components/ItemIcon';
import { content } from '../../content';
import type { Meta } from '../../core/save';
import { TITLES } from '../../survival/titles';
import { BRANCH_NAME, CAT_NAME, GRADE_NAME } from '../format';

type Tab = 'items' | 'endings' | 'events' | 'titles';

export default function Codex({ meta, onBack }: { meta: Meta; onBack: () => void }) {
  const [tab, setTab] = useState<Tab>('items');
  const [sel, setSel] = useState<string | null>(null);
  const seen = new Set(meta.itemsSeen);
  const hidden = new Set(meta.hiddenFound);
  const events = new Set(meta.eventsSeen);
  const selected = sel ? content.itemMap[sel] : null;

  return (
    <div className="screen codex-screen">
      <header className="screen-head">
        <button className="btn btn-ghost" onClick={onBack}>
          <ItemIcon id="ui-back" size={20} /> 뒤로
        </button>
        <h2><ItemIcon id="ui-book" size={28} /> 도감</h2>
      </header>
      <p className="muted small center">실패한 판도 도감을 채운다. 헛판은 없다.</p>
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
              <button key={it.id} className={`codex-cell ${seen.has(it.id) ? 'seen' : ''} ${hidden.has(it.id) ? 'found' : ''} ${sel === it.id ? 'sel' : ''}`} aria-label={seen.has(it.id) || hidden.has(it.id) ? it.name : '미발견 물건'} aria-pressed={sel === it.id} onClick={() => setSel(it.id)}>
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
              <p className="small muted">운 요소: {selected.luck}</p>
            </div>
          )}
        </>
      )}

      {tab === 'endings' && (
        <ul className="codex-list">
          {content.endings.map((e) => {
            const rec = meta.endings[e.id];
            return (
              <li key={e.id} className={rec ? 'got' : 'locked'}>
                <div>
                  <b>{rec ? e.name : '???'}</b> <span className="chip chip-small">{BRANCH_NAME[e.branch]}</span>
                  {rec && <span className="chip chip-small">{GRADE_NAME[e.grade]}</span>}
                </div>
                <div className="small muted">{rec ? `${rec.count}번 · 최장 ${rec.bestDay}일` : `힌트: ${e.hint}`}</div>
              </li>
            );
          })}
        </ul>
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
                    <span key={e.id} className={`chip chip-small ${events.has(e.id) ? '' : 'chip-locked'}`}>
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
            <li key={t.id} className={meta.titles.includes(t.id) ? 'got' : 'locked'}>
              <b>「{meta.titles.includes(t.id) ? t.name : '???'}」</b>
              <div className="small muted">{t.desc}</div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
