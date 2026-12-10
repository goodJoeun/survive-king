import { useEffect, useRef, useState } from 'react';
import type { SetupChoice } from '../../App';
import { content } from '../../content';
import type { Difficulty, JobId } from '../../content/types';
import { randomSeed } from '../../core/rng';
import { useMedia } from '../../core/touch';
import type { Meta } from '../../core/save';
import { DIFFICULTY_NAME } from '../../survival/state';
import { JobPortrait } from '../components/GameArt';
import ItemIcon, { ItemSymbol } from '../components/ItemIcon';

/** 이어 할 수 있는 판 (새 판이 섬에 닿으면 지워진다) */
export interface SavedRunInfo {
  day: number;
  difficulty: Difficulty;
  seed: string;
  voyage: boolean;
}

interface Props {
  initial: SetupChoice;
  meta: Meta;
  existing: SavedRunInfo | null;
  onBack: () => void;
  onStart: (c: SetupChoice) => void;
  onContinue: () => void;
}

const DIFFS: { id: Difficulty; name: string; desc: string; peek: number }[] = [
  { id: 'easy', name: '쉬움', desc: '둘러보기 20초 · 물건 많음 · 너그러운 섬', peek: 20 },
  { id: 'normal', name: '보통', desc: '둘러보기 10초 · 날이 갈수록 거칠어지는 섬', peek: 10 },
  { id: 'hard', name: '어려움', desc: '둘러보기 없음 · 물건 적음 · 물이 귀하고 매서운 섬 (숙련자도 절반만 돌아온다)', peek: 0 },
  { id: 'survivalist', name: '생존 전문가', desc: '둘러보기 없음 · 물건 아주 적음 · 배가 더 빨리 잠기는 메마른 섬 (전문가도 운이 따라야 돌아온다)', peek: 0 },
];

/** 테스트용 도구는 플레이어에게 보이지 않는다: 개발 서버이거나 주소에 ?debug 를 붙였을 때만 */
const TEST_TOOLS = import.meta.env.DEV || (typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('debug'));

export default function Setup({ initial, meta, existing, onBack, onStart, onContinue }: Props) {
  const [job, setJob] = useState<JobId>(initial.job);
  const [difficulty, setDifficulty] = useState<Difficulty>(initial.difficulty);
  const [seed, setSeed] = useState(initial.seed);
  const [skipPrep, setSkipPrep] = useState(false);
  const touch = useMedia('(pointer: coarse)');
  // 진행 중인 판이 있으면 시작 버튼을 한 번 더 묻는다: 무엇이 지워지는지 보여 주고 이어 하기도 고를 수 있게
  const [replacing, setReplacing] = useState(false);
  const askRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (replacing) askRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
  }, [replacing]);
  const first = meta.runs === 0;
  const peek = DIFFS.find((d) => d.id === difficulty)!.peek;
  const start = () => onStart({ seed, job, difficulty, daily: initial.daily, skipPrep });

  return (
    <div className="screen setup-screen">
      <header className="screen-head">
        <button className="btn btn-ghost" onClick={onBack}>
          <ItemIcon id="ui-back" size={20} /> 뒤로
        </button>
        <h2>{initial.daily ? <><ItemIcon id="ui-dawn" /> 오늘의 섬</> : '출항 준비'}</h2>
      </header>

      <div className="setup-grid">
        <div className="setup-col">
          <section>
            <h3 className="section-title">섬에 오게 된 사연</h3>
            <div className="story-card">
              <ItemSymbol symbol={content.story.emoji} size={32} />
              <div>
                <b>{content.story.name}</b>
                <p className="story-desc">{content.story.desc}</p>
              </div>
            </div>
          </section>

          <section>
            <h3 className="section-title">나는 누구인가</h3>
            <div className="job-list">
              {content.jobs.map((j) => (
                <button key={j.id} className={`job-card ${job === j.id ? 'selected' : ''}`} aria-pressed={job === j.id} onClick={() => setJob(j.id)}>
                  <span className="job-art"><JobPortrait job={j.id} /></span>
                  <span className="job-body">
                    <b>{j.name}</b> <span className="chip">{j.trait}</span>
                    <span className="job-desc">{j.traitDesc}</span>
                    <span className="job-goal">
                      <ItemIcon id="ui-target" size={16} /> {j.goal}
                      {meta.titles.length > 0 && <span className="muted"> → 칭호 「{j.goalTitle}」</span>}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </section>
        </div>

        <div className="setup-col">
          <section>
            <h3 className="section-title">난이도</h3>
            <div className="seg">
              {DIFFS.map((d) => (
                <button key={d.id} className={`seg-btn ${difficulty === d.id ? 'selected' : ''}`} aria-pressed={difficulty === d.id} onClick={() => setDifficulty(d.id)}>
                  {d.name}
                  {first && d.id === 'easy' && <small className="seg-rec">첫 판 추천</small>}
                </button>
              ))}
            </div>
            <p className="muted small center">{DIFFS.find((d) => d.id === difficulty)!.desc}</p>
          </section>

          {/* 섬 번호는 대부분 그대로 쓴다: 접어 두고 번호만 보여 준다 (오늘의 섬·도전장도 여기서 확인) */}
          <details className="seed-row">
            <summary className="muted small">
              섬 번호 <b className="selectable">{seed || '—'}</b> <span className="seed-more">바꾸기</span>
            </summary>
            <label className="muted small" htmlFor="seed">
              같은 번호 = 같은 배·같은 섬·같은 운
            </label>
            <div className="seed-input">
              <input
                id="seed"
                value={seed}
                autoCapitalize="characters"
                autoCorrect="off"
                autoComplete="off"
                spellCheck={false}
                enterKeyHint="done"
                onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                disabled={initial.daily}
                maxLength={24}
                onChange={(e) => setSeed(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''))}
              />
              {!initial.daily && (
                <button className="btn btn-small" aria-label="새 섬 번호 뽑기" onClick={() => setSeed(randomSeed())}>
                  <ItemIcon id="ui-dice" size={20} />
                </button>
              )}
            </div>
            {TEST_TOOLS && (
              <label className="check muted small">
                <input type="checkbox" checked={skipPrep} onChange={(e) => setSkipPrep(e.target.checked)} /> 준비 단계 건너뛰기 (테스트용: 무작위 가방으로 바로
                섬에서 시작)
              </label>
            )}
          </details>

          <div className="howto">
            <b>조작</b>{' '}
            {touch ? (
              <>조이스틱을 누른 채 밀면 그쪽으로 걷는다 (떼지 않고 방향을 바꿔도 된다) · 비스듬히 밀면 걷다가 사다리를 탄다 · Ⓐ로 뒤지기·줍기 · 화면을 눌러도 걸어간다 · </>
            ) : (
              <>←→/AD 또는 화면 탭으로 이동 · ↑↓/WS로 사다리 오르내리기 · Space/Z로 뒤지기·줍기 · </>
            )}
            60초 안에 맨 위 갑판의{' '}
            <ItemIcon id="ui-lifebuoy" size={16} /> 구명보트에 타면 된다. 배는 아래층부터 물에 잠기니 아래층은 먼저 들르자. 일찍 탈수록 비상 보관함(물·식량)을 더
            챙긴다.
          </div>

          <div className="setup-cta">
            {replacing && existing ? (
              <div className="replace-run" ref={askRef} role="group" aria-label="진행 중인 판 바꾸기">
                <p>
                  <b>진행 중인 판이 있다</b> — {existing.voyage ? '바다 위' : `${existing.day}일째`} · {DIFFICULTY_NAME[existing.difficulty]} · 섬{' '}
                  <b className="selectable">{existing.seed}</b>
                </p>
                <p className="small">새 판이 섬에 닿는 순간 이 판은 지워진다. 배에서 그만두고 나오면 그대로 남는다.</p>
                <div className="replace-btns">
                  <button className="btn btn-big" onClick={onContinue}>
                    기존 판 이어하기
                  </button>
                  <button className="btn btn-primary btn-big" onClick={start}>
                    새 판 시작
                  </button>
                </div>
              </div>
            ) : (
              <button className="btn btn-primary btn-big" disabled={seed.length < 3} onClick={() => (existing ? setReplacing(true) : start())}>
                {skipPrep ? '섬에서 바로 시작' : `배에 오르기 — ${peek ? `둘러보기 ${peek}초 + ` : ''}60초`}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
