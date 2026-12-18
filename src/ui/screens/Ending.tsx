import { useEffect, useMemo, useState } from 'react';
import { selectedStamp } from '../../core/collection';
import { DailyGoal, StampBook } from '../components/Collection';
import { content } from '../../content';
import type { Meta, RunRecordDiff } from '../../core/save';
import { completed, expeditions } from '../../survival/islandStories';
import { nextRunTips } from '../../survival/advice';
import { luckHighlights } from '../../survival/engine';
import { type EpiloguePage, epilogue } from '../../survival/epilogue';
import { DIFFICULTY_NAME, type RunState } from '../../survival/state';
import { TITLES, titleName } from '../../survival/titles';
import { BRANCH_NAME, GRADE_NAME, itemLabel } from '../format';
import { challengeUrl, drawShareCard } from '../shareCard';
import { play } from '../../core/sfx';
import EndingArt from '../components/EndingArt';
import ItemIcon, { ItemLabel } from '../components/ItemIcon';

interface Props {
  run: RunState;
  meta: Meta;
  diff: RunRecordDiff | null;
  onRetry: () => void;
  onSameSeed: () => void;
  onTitle: () => void;
  onCodex: () => void;
  onStamp: (id: string) => void;
}

/** 이미 읽은 에필로그 (도감에 다녀와도 처음부터 다시 돌지 않는다) */
let readKey = '';

/** 결말을 한 장씩 넘긴다: 마지막 장면 → 엔딩 → 사람들 → 섬 → 나 */
function Epilogue({ run, pages, onDone }: { run: RunState; pages: EpiloguePage[]; onDone: () => void }) {
  const [at, setAt] = useState(0);
  useEffect(() => { window.scrollTo(0, 0); }, [at]);
  const page = pages[at];
  const last = at >= pages.length - 1;
  const next = () => {
    play('page');
    if (last) onDone();
    else setAt(at + 1);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setAt(i => Math.max(0, i - 1));
        return;
      }
      if ((e.key === 'Enter' || e.key === ' ') && (e.target as HTMLElement | null)?.closest('button')) return;
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') {
        e.preventDefault();
        next();
      } else if (e.key === 'Escape') onDone();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  return (
    <div className={`screen epilogue grade-${content.endingMap[run.ending!.id].grade}`}>
      <div>
        <p className="epi-progress">에필로그 {at + 1} / {pages.length}</p>
        <div className="epi-dots" aria-hidden="true">
          {pages.map((p, i) => (
            <span key={p.title} className={i <= at ? 'on' : ''} />
          ))}
        </div>
      </div>
      <article className="epi-page" key={at} aria-live="polite">
        <h2 className="epi-title">{page.title}</h2>
        {page.art && <EndingArt run={run} />}
        {page.lines.map((l, i) => (
          <p key={i} className="epi-line" style={{ animationDelay: `${0.25 + i * 0.55}s` }}>
            {l}
          </p>
        ))}
      </article>
      <div className="epi-btns">
        <button className="btn btn-primary btn-big" onClick={next}>
          {last ? '기록 보기 →' : '다음 장 →'}
        </button>
        {at > 0 && <button className="btn" onClick={() => setAt(at - 1)}>이전 장</button>}
        {!last && (
          <button className="btn btn-ghost" onClick={onDone}>
            건너뛰기
          </button>
        )}
      </div>
    </div>
  );
}

export default function Ending({ run, meta, diff, onRetry, onSameSeed, onTitle, onCodex, onStamp }: Props) {
  const ending = content.endingMap[run.ending!.id];
  const [img, setImg] = useState<string>('');
  const [copied, setCopied] = useState('');
  const luck = useMemo(() => luckHighlights(run), [run]);
  const tips = useMemo(() => nextRunTips(run), [run]);
  const pages = useMemo(() => epilogue(run), [run]);
  const key = `${run.seed}:${run.ending!.id}:${run.ending!.day}`;
  const [reading, setReading] = useState(pages.length > 0 && readKey !== key);

  useEffect(() => {
    // 로컬 픽셀 글꼴로 한 번 더 그린다. 글꼴 지연 중에도 카드가 비지 않는다.
    let alive = true;
    const draw = () => alive && setImg(drawShareCard(run, selectedStamp(meta)).toDataURL('image/png'));
    draw();
    if (document.fonts?.load) void document.fonts.load('16px Galmuri11').then(draw, () => {});
    return () => {
      alive = false;
    };
  }, [run, meta]);

  const share = async () => {
    const url = challengeUrl(run.seed);
    const stamp = selectedStamp(meta);
    const job = content.jobs.find((j) => j.id === run.job)?.name;
    const text = `[무인도에 가져갈 5가지] ${job} · ${DIFFICULTY_NAME[run.difficulty]} · ${ending.name} — ${run.ending!.day}일 생존. 챙긴 것: ${run.bagItems.map((id) => content.itemMap[id]?.name).join(', ') || '없음'}. ${stamp ? '「' + stamp.name + '」 도장 획득! ' : ''}이 배에서 살아남아 봐!`;
    if (import.meta.env.MODE === 'native') {
      try {
        const { shareResult } = await import('../../core/native');
        await shareResult(img, text + (url ? '\n' + url : '\n섬 번호 ' + run.seed));
      } catch {
        setCopied('공유를 마치지 않았다. 섬 번호 ' + run.seed);
      }
      return;
    }
    try {
      const blob = await (await fetch(img)).blob();
      const file = new File([blob], `island-${run.seed}.png`, { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], text, url });
        return;
      }
      if (navigator.share) {
        await navigator.share({ text, url });
        return;
      }
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return;
    }
    try {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      setCopied('공유 문구를 복사했다');
    } catch {
      setCopied(url || run.seed);
    }
  };

  const copyChallenge = async () => {
    const url = challengeUrl(run.seed);
    try {
      await navigator.clipboard.writeText(url || run.seed);
      setCopied(url ? '도전장 링크를 복사했다' : '섬 번호를 복사했다');
    } catch {
      setCopied(url);
    }
  };

  if (reading) {
    return (
      <Epilogue
        run={run}
        pages={pages}
        onDone={() => {
          readKey = key;
          setReading(false);
          window.scrollTo(0, 0);
        }}
      />
    );
  }

  return (
    <div className={`screen ending-screen grade-${ending.grade}`}>
      <div className="ending-stamp">{GRADE_NAME[ending.grade]}</div>
      <h1 className="ending-name">{ending.name}</h1>
      <p className="muted small center">{BRANCH_NAME[ending.branch]} 엔딩 · 난이도 {DIFFICULTY_NAME[run.difficulty]}</p>
      <EndingArt run={run} />
      <p className="ending-text">{ending.text}</p>
      <details className="epi-again">
        <summary>에필로그 다시 읽기</summary>
        {pages
          .filter((p) => !p.art)
          .map((p) => (
            <section key={p.title}>
              <h3 className="section-title">{p.title}</h3>
              {p.lines.map((l, i) => (
                <p key={i}>{l}</p>
              ))}
            </section>
          ))}
      </details>

      <div className="ending-stats">
        <div>
          <b>{run.ending!.day}</b>
          <small>일 생존</small>
        </div>
        <div>
          <b>{run.stats.explored}</b>
          <small>구역 발견</small>
        </div>
        <div>
          <b>{run.facilities.length}</b>
          <small>시설</small>
        </div>
        <div>
          <b>{run.people.length - 1}</b>
          <small>남은 동료</small>
        </div>
        {run.res.gold > 0 && (
          <div>
            <b>{run.res.gold}</b>
            <small>금화</small>
          </div>
        )}
        {(run.stats.walkedMin ?? 0) > 0 && (
          <div>
            <b>{(run.stats.walkedMin ?? 0) < 60 ? run.stats.walkedMin : Math.round((run.stats.walkedMin ?? 0) / 60)}</b>
            <small>{(run.stats.walkedMin ?? 0) < 60 ? '분 걸었다' : '시간 걸었다'}</small>
          </div>
        )}
        {run.day >= expeditions[0].day && (
          <>
            <div>
              <b>{expeditions.filter(e => completed(run, e)).length}/{expeditions.length}</b>
              <small>탐험 깃발</small>
            </div>
            <div>
              <b>{Object.keys(run.seen).filter(id => id.startsWith('BOND_')).length}</b>
              <small>동료 이야기</small>
            </div>
          </>
        )}
      </div>

      {tips.length > 0 && (
        <section className="next-tips" aria-label="다음 판에는">
          <h3 className="section-title">다음 판에는</h3>
          <ul>
            {tips.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </section>
      )}

      {/* 끝난 이유와 버틴 날 바로 아래에서 다음 판을 고른다. 공유와 기록은 그 아래 */}
      {/* 쓰러졌으면 같은 섬에서 다시 해 보는 쪽을, 살아남았으면 새 섬을 앞에 */}
      <div className="ending-buttons ending-again">
        {(ending.grade === 'dead' ? (['same', 'new'] as const) : (['new', 'same'] as const)).map((k, i) =>
          k === 'same' ? (
            <button key={k} className={`btn btn-big ${i === 0 ? 'btn-primary' : ''}`} onClick={onSameSeed}>
              같은 섬 다시 <small className="btn-sub">섬 {run.seed} · 같은 배, 같은 섬</small>
            </button>
          ) : (
            <button key={k} className={`btn btn-big ${i === 0 ? 'btn-primary' : ''}`} onClick={onRetry}>
              새 섬 시작
            </button>
          ),
        )}
      </div>

      <section>
        <h3 className="section-title">{run.drifted ? '챙긴 것 (표류 후)' : '챙긴 다섯 가지'}</h3>
        <div className="ending-bag">
          {Array.from({ length: 5 }).map((_, i) => {
            const id = run.bagItems[i];
            const n = id ? (run.stats.itemHelps?.[id] ?? 0) : 0;
            return (
              <span key={i} className={`bag-slot ${id ? '' : 'empty'}`}>
                <span className="bag-art">{id && <ItemIcon id={id} size={48} />}</span>
                <small>{id ? content.itemMap[id]?.name : '빈 칸'}</small>
                {id && id !== 'dog' && id !== 'cat' && <small className={`slot-help ${n ? '' : 'none'}`}>{n ? `활약 ${n}번` : '활약 없음'}</small>}
              </span>
            );
          })}
        </div>
        {run.lostItems.length > 0 && <p className="muted small center">끝내 못 찾은 물건: {run.lostItems.map(itemLabel).join(', ')}</p>}
      </section>

      {run.ending!.titles.length > 0 && (
        <section>
          <h3 className="section-title">칭호</h3>
          <div className="chips center">
            {run.ending!.titles.map((t, i) => (
              <span key={t} className={`chip ${i === 0 ? 'chip-title' : ''}`} title={TITLES.find((x) => x.id === t)?.desc}>
                「{titleName(t)}」{diff?.newTitles.includes(t) && <b className="new">NEW</b>}
              </span>
            ))}
          </div>
        </section>
      )}

      {luck.length > 0 && (
        <section>
          <h3 className="section-title">이번 판의 행운·불운 순간</h3>
          <p className="muted small">판정 대성공 {run.stats.crits}번 · 대실패 {run.stats.fumbles}번</p>
          <ul className="luck-list">
            {luck.map((m, i) => (
              <li key={i} className={m.good ? 'good' : 'bad'}>
                {m.good ? '행운' : '불운'} · {m.day}일째 — {m.text}
              </li>
            ))}
          </ul>
        </section>
      )}

      <DailyGoal meta={meta} />
      {diff?.newStamps?.map((name) => <p className="stamp-earned" key={name}>
        <ItemIcon id="ui-flag" size={20} /> 새 기념 도장 · {name}
      </p>)}
      {diff && (diff.newEnding || diff.newHidden.length > 0 || diff.newEvents > 0) && (
        <section className="codex-new">
          <h3 className="section-title">도감에 새로 기록</h3>
          {diff.newEnding && <p>새 엔딩: {ending.name}</p>}
          {diff.newHidden.map((id) => (
            <p key={id}>
              <ItemLabel id={id} /> — {content.itemMap[id]?.hidden} <span className="muted small">(다음 판부터 배에서 힌트로 보인다)</span>
            </p>
          ))}
          {diff.newEvents > 0 && <p>처음 본 사건 {diff.newEvents}장</p>}
          <p className="muted small">
            엔딩 {Object.keys(meta.endings).length}/{content.endings.length} · 숨은 용도 {meta.hiddenFound.length}/{content.items.length}
          </p>
          <button className="btn btn-small" onClick={onCodex}>
            <ItemIcon id="ui-book" size={18} /> 도감에서 보기
          </button>
        </section>
      )}

      <section>
        <h3 className="section-title">결과 카드</h3>
        <StampBook meta={meta} onSelect={onStamp} card />
        {img ? <img className="share-img" src={img} alt={`${ending.name} 결과 카드`} /> : <p className="muted">카드를 그리는 중…</p>}
        <div className="row wrap">
          {img && import.meta.env.MODE !== 'native' && (
            <a className="btn" href={img} download={`island-${run.seed}.png`}>
              <ItemIcon id="ui-save" size={20} /> 이미지 저장
            </a>
          )}
          <button className="btn" onClick={share} disabled={!img}>
            <ItemIcon id="ui-share" size={20} /> {import.meta.env.MODE === 'native' ? '카드 저장·공유' : '공유하기'}
          </button>
          <button className="btn" onClick={copyChallenge}>
            <ItemIcon id="ui-challenge" size={20} /> {challengeUrl(run.seed) ? '도전장 링크' : '섬 번호 복사'}
          </button>
        </div>
        {copied && <p className="muted small center selectable">{copied}</p>}
      </section>

      <div className="ending-buttons">
        <div className="row">
          <button className="btn" onClick={onCodex}>
            <ItemIcon id="ui-book" size={20} /> 도감
          </button>
          <button className="btn" onClick={onTitle}>
            <ItemIcon id="ui-back" size={20} /> 타이틀
          </button>
        </div>
      </div>
    </div>
  );
}
