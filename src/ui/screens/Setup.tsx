import MobileControls from '../components/MobileControls';
import { useEffect, useRef, useState } from 'react';
import type { SetupChoice } from '../../App';
import { content } from '../../content';
import type { Difficulty, JobId } from '../../content/types';
import { randomSeed } from '../../core/rng';
import { useMedia } from '../../core/touch';
import { type GraphicsMode, canUse3D, fast3D, recommendedMode, setGraphicsMode, useGraphicsMode } from '../../core/graphics';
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

interface DiffInfo {
  id: Difficulty;
  name: string;
  /** 한 줄로 말하는 섬의 성격 */
  tagline: string;
  /** 배(60초 준비)에서 달라지는 것 */
  ship: string[];
  /** 섬에서 달라지는 것 */
  island: string[];
  /** 누구에게 맞는가 */
  note: string;
  peek: number;
}

const DIFFS: DiffInfo[] = [
  {
    id: 'easy',
    name: '쉬움',
    tagline: '너그러운 섬',
    ship: ['둘러보기 20초', '물건 많음'],
    island: ['물·식량이 천천히 준다', '날이 가도 사건 피해가 늘지 않는다'],
    note: '처음이라면 여기서 섬을 익히자',
    peek: 20,
  },
  {
    id: 'normal',
    name: '보통',
    tagline: '날이 갈수록 거칠어지는 섬',
    ship: ['둘러보기 10초', '물건 보통'],
    island: ['물이 조금 귀하다', '날이 갈수록 다치면 더 아프다'],
    note: '섬이 익숙해졌다면',
    peek: 10,
  },
  {
    id: 'hard',
    name: '어려움',
    tagline: '물이 귀하고 매서운 섬',
    ship: ['둘러보기 없음', '물건 적음'],
    island: ['처음부터 물이 귀하다', '회복이 더디다', '배가 드물게 지나간다'],
    note: '숙련자도 절반만 돌아온다',
    peek: 0,
  },
  {
    id: 'survivalist',
    name: '생존 전문가',
    tagline: '모든 것이 모자란 섬',
    ship: ['둘러보기 없음', '물건 아주 적음', '더 빨리 잠긴다'],
    island: ['첫날부터 다치면 더 아프다', '고비가 일찍, 자주 온다', '구조가 더 드물다'],
    note: '전문가도 운이 따라야 돌아온다',
    peek: 0,
  },
];

const GFX: { id: GraphicsMode; name: string }[] = [
  { id: '2d', name: '2D 도트' },
  { id: '3d', name: '3D 입체' },
];

/** 테스트용 도구는 플레이어에게 보이지 않는다: 개발 서버이거나 주소에 ?debug 를 붙였을 때만 */
const TEST_TOOLS = import.meta.env.DEV || (typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('debug'));

export default function Setup({ initial, meta, existing, onBack, onStart, onContinue }: Props) {
  const [job, setJob] = useState<JobId>(initial.job);
  const [difficulty, setDifficulty] = useState<Difficulty>(initial.difficulty);
  const [seed, setSeed] = useState(initial.seed);
  const [skipPrep, setSkipPrep] = useState(false);
  const touch = useMedia('(pointer: coarse)');
  const gfx = useGraphicsMode();
  const gfxRec = recommendedMode();
  const can3d = canUse3D();
  // 3D 입체는 앞뒤로도 걷고, 사다리는 그쪽으로 밀어 탄다: 조작 안내가 다르다
  const free3d = gfx === '3d' && can3d;
  const fast = fast3D();
  // 진행 중인 판이 있으면 시작 버튼을 한 번 더 묻는다: 무엇이 지워지는지 보여 주고 이어 하기도 고를 수 있게
  const [replacing, setReplacing] = useState(false);
  const askRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (replacing) askRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
  }, [replacing]);
  const first = meta.runs === 0;
  const level = Math.max(0, DIFFS.findIndex((d) => d.id === difficulty));
  const info = DIFFS[level];
  const peek = info.peek;
  const showChoice = (id: string) => {
    const choice = document.querySelector<HTMLButtonElement>(id + ' .selected');
    choice?.focus({ preventScroll: true });
    choice?.scrollIntoView({ block: 'center' });
  };
  const start = () => onStart({ seed, job, difficulty, daily: initial.daily, skipPrep, freshIsland: initial.freshIsland && seed === initial.seed });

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
            <div className="job-list" id="crew-choice">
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
            <div className="seg" id="difficulty-choice">
              {DIFFS.map((d) => (
                <button key={d.id} className={`seg-btn ${difficulty === d.id ? 'selected' : ''}`} aria-pressed={difficulty === d.id} onClick={() => setDifficulty(d.id)}>
                  {d.name}
                  {first && d.id === 'easy' && <small className="seg-rec">첫 판 추천</small>}
                </button>
              ))}
            </div>
            {/* 고른 난이도가 무엇을 바꾸는지: 배와 섬으로 나눠 짧게 */}
            <div className={`diff-card diff-${info.id}`} aria-live="polite">
              <div className="diff-head">
                <span className="diff-meter" role="img" aria-label={`위험도 ${level + 1} / ${DIFFS.length}`}>
                  {DIFFS.map((d, i) => (
                    <i key={d.id} className={i <= level ? 'on' : ''} />
                  ))}
                </span>
                <b className="diff-tagline">{info.tagline}</b>
              </div>
              <dl className="diff-facts">
                <dt>
                  <ItemIcon id="ui-ship" size={18} /> 배
                </dt>
                <dd className="chips">
                  {info.ship.map((t) => (
                    <span key={t} className="chip">
                      {t}
                    </span>
                  ))}
                </dd>
                <dt>
                  <ItemIcon id="ui-island" size={18} /> 섬
                </dt>
                <dd className="chips">
                  {info.island.map((t) => (
                    <span key={t} className="chip">
                      {t}
                    </span>
                  ))}
                </dd>
              </dl>
              <p className="diff-note">{info.note}</p>
            </div>
          </section>

          {/* 배에서 물건 챙기는 60초만 2D/3D가 갈린다. 규칙이 같아 어느 쪽으로 해도 판은 같다 */}
          <MobileControls />
          <section className="gfx-row">
            <h3 className="section-title">배 그래픽</h3>
            <div className="seg">
              {GFX.map((g) => (
                <button
                  key={g.id}
                  className={`seg-btn ${gfx === g.id ? 'selected' : ''}`}
                  aria-pressed={gfx === g.id}
                  disabled={g.id !== '2d' && !can3d}
                  onClick={() => setGraphicsMode(g.id)}
                >
                  {g.name}
                  {gfxRec === g.id && <small className="seg-rec">이 기기 추천</small>}
                </button>
              ))}
            </div>
            <p className="diff-note">
              {!can3d
                ? '이 브라우저는 3D를 그릴 수 없어 2D로 한다.'
                : !fast
                  ? '배에서 물건 챙기는 60초만 바뀐다. 이 브라우저는 그래픽 가속이 꺼져 있어 3D가 끊긴다 — 2D를 추천.'
                  : gfxRec === '3d'
                  ? '배에서 물건 챙기는 60초만 바뀐다. 마우스·키보드면 방 안을 걸어 다니는 3D 입체를 추천.'
                  : '배에서 물건 챙기는 60초만 바뀐다. 터치 화면에서는 2D가 더 잘 보인다.'}{' '}
              규칙과 결과는 같다.
            </p>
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

          {/* 배에서 할 일: 목표 → 조작 → 요령 순으로, 한 줄에 하나씩 */}
          <section className="howto" aria-label="배에서 할 일">
            <p className="howto-goal">
              <ItemIcon id="ui-lifebuoy" size={22} />
              <span>
                <b>60초 안에</b> 맨 위 갑판의 구명보트에 타면 된다
              </span>
            </p>
            <ul className="howto-keys">
              {touch ? (
                <>
                  <li>
                    <span className="keys">조이스틱</span>누른 채 밀면 걷는다 (떼지 않고 방향을 바꿔도 된다)
                  </li>
                  <li>
                    {free3d ? (
                      <>
                        <span className="keys">사다리 쪽으로</span>밀면 오르내린다
                      </>
                    ) : (
                      <>
                        <span className="keys">비스듬히</span>걷다가 사다리를 탄다
                      </>
                    )}
                  </li>
                  <li>
                    <span className="keys">
                      <kbd>A</kbd>
                    </span>
                    뒤지기·줍기
                  </li>
                  <li>
                    <span className="keys">화면 누르기</span>그곳으로 걸어간다
                  </li>
                </>
              ) : (
                <>
                  {free3d ? (
                    <>
                      <li>
                        <span className="keys">
                          <kbd>←</kbd>
                          <kbd>↑</kbd>
                          <kbd>↓</kbd>
                          <kbd>→</kbd>
                          <span className="or">/</span>
                          <kbd>WASD</kbd>
                        </span>
                        걷기 (화면을 눌러도 걸어간다)
                      </li>
                      <li>
                        <span className="keys">
                          <kbd>↑</kbd>
                          <span className="or">/</span>
                          <kbd>W</kbd>
                        </span>
                        사다리 쪽으로 밀면 오르내린다
                      </li>
                    </>
                  ) : (
                    <>
                      <li>
                        <span className="keys">
                          <kbd>←</kbd>
                          <kbd>→</kbd>
                          <span className="or">/</span>
                          <kbd>A</kbd>
                          <kbd>D</kbd>
                        </span>
                        걷기 (화면을 눌러도 걸어간다)
                      </li>
                      <li>
                        <span className="keys">
                          <kbd>↑</kbd>
                          <kbd>↓</kbd>
                          <span className="or">/</span>
                          <kbd>W</kbd>
                          <kbd>S</kbd>
                        </span>
                        사다리 오르내리기
                      </li>
                    </>
                  )}
                  <li>
                    <span className="keys">
                      <kbd>Space</kbd>
                      <span className="or">/</span>
                      <kbd>Z</kbd>
                    </span>
                    뒤지기·줍기
                  </li>
                </>
              )}
            </ul>
            <ul className="howto-tips">
              <li>
                <ItemIcon id="ui-tide" size={16} /> 배는 아래층부터 잠긴다 — 아래층을 먼저 들르자
              </li>
              <li>
                <ItemIcon id="ui-clock" size={16} /> 일찍 탈수록 비상 보관함(물·식량)을 더 챙긴다
              </li>
            </ul>
          </section>

          <div className="setup-cta">
            {!replacing && (
              <div className="setup-summary">
                <button onClick={() => showChoice('#crew-choice')}>
                  {content.jobs.find((j) => j.id === job)?.name} ▴
                </button>
                <button onClick={() => showChoice('#difficulty-choice')}>
                  {DIFFICULTY_NAME[difficulty]} ▴
                </button>
                <span>{free3d ? '3D' : '2D'}</span>
              </div>
            )}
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
                {skipPrep ? '섬에서 바로 시작' : `배에 오르기 · ${peek ? `준비 ${peek}초 + ` : ''}60초`}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
