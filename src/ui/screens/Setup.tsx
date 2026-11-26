import { useState } from 'react';
import type { SetupChoice } from '../../App';
import { content } from '../../content';
import type { Difficulty, JobId } from '../../content/types';
import { randomSeed } from '../../core/rng';
import type { Meta } from '../../core/save';

interface Props {
  initial: SetupChoice;
  meta: Meta;
  onBack: () => void;
  onStart: (c: SetupChoice) => void;
}

const DIFFS: { id: Difficulty; name: string; desc: string }[] = [
  { id: 'easy', name: '쉬움', desc: '시작 전 20초 둘러보기 · 물건 많음' },
  { id: 'normal', name: '보통', desc: '시작 전 10초 둘러보기' },
  { id: 'hard', name: '어려움', desc: '둘러보기 없이 바로 시작 · 물건 적음' },
];

export default function Setup({ initial, meta, onBack, onStart }: Props) {
  const [job, setJob] = useState<JobId>(initial.job);
  const [difficulty, setDifficulty] = useState<Difficulty>(initial.difficulty);
  const [seed, setSeed] = useState(initial.seed);
  const [skipPrep, setSkipPrep] = useState(false);

  return (
    <div className="screen setup-screen">
      <header className="screen-head">
        <button className="btn btn-ghost" onClick={onBack}>
          ← 뒤로
        </button>
        <h2>{initial.daily ? '🌅 오늘의 섬' : '출항 준비'}</h2>
      </header>

      <div className="setup-grid">
        <div className="setup-col">
          <section>
            <h3 className="section-title">섬에 오게 된 사연</h3>
            <div className="card-grid">
              {content.scenarios.map((sc) => (
                <div key={sc.id} className={`pick-card ${sc.locked ? 'locked' : 'selected'}`}>
                  <div className="pick-emoji">{sc.locked ? '🔒' : sc.emoji}</div>
                  <div className="pick-name">{sc.name}</div>
                  <div className="pick-desc">{sc.locked ? sc.unlock : sc.desc}</div>
                </div>
              ))}
            </div>
          </section>

          <section>
            <h3 className="section-title">나는 누구인가</h3>
            <div className="job-list">
              {content.jobs.map((j) => (
                <button key={j.id} className={`job-card ${job === j.id ? 'selected' : ''}`} onClick={() => setJob(j.id)}>
                  <span className="job-emoji">{j.emoji}</span>
                  <span className="job-body">
                    <b>{j.name}</b> <span className="chip">{j.trait}</span>
                    <span className="job-desc">{j.traitDesc}</span>
                    <span className="job-goal">
                      🎯 {j.goal}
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
                <button key={d.id} className={`seg-btn ${difficulty === d.id ? 'selected' : ''}`} onClick={() => setDifficulty(d.id)}>
                  {d.name}
                </button>
              ))}
            </div>
            <p className="muted small center">{DIFFS.find((d) => d.id === difficulty)!.desc}</p>
          </section>

          <section className="seed-row">
            <label className="muted small" htmlFor="seed">
              섬 번호 (같은 번호 = 같은 배·같은 섬·같은 운)
            </label>
            <div className="seed-input">
              <input
                id="seed"
                value={seed}
                disabled={initial.daily}
                maxLength={24}
                onChange={(e) => setSeed(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''))}
              />
              {!initial.daily && (
                <button className="btn btn-small" onClick={() => setSeed(randomSeed())}>
                  🎲
                </button>
              )}
            </div>
            <label className="check muted small">
              <input type="checkbox" checked={skipPrep} onChange={(e) => setSkipPrep(e.target.checked)} /> 준비 단계 건너뛰기 (테스트용: 무작위 가방으로 바로
              섬에서 시작)
            </label>
          </section>

          <div className="howto">
            <b>조작</b> ←→/AD 또는 화면 탭으로 이동 · ↑↓/WS로 사다리 오르내리기 · Space/E 또는 Ⓐ 버튼으로 뒤지기·줍기 · 60초 안에 맨 위 갑판의
            🛟구명보트에 타면 된다. 잠기는 방은 없으니 어느 방이든 들어갈 수 있다.
          </div>

          <button
            className="btn btn-primary btn-big sticky-cta"
            disabled={seed.length < 3}
            onClick={() => onStart({ seed, job, difficulty, daily: initial.daily, skipPrep })}
          >
            {skipPrep ? '섬에서 바로 시작' : '배에 오르기 — 60초'}
          </button>
        </div>
      </div>
    </div>
  );
}
