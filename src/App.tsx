import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { advanceDaily, newStamps } from './core/collection';
import { attachAudio, setTheme } from './core/sfx';
import { useBack } from './core/back';
import { attachTouchGuards } from './core/touch';
import SoundButton from './ui/components/SoundButton';
import TouchTip from './ui/components/TouchTip';
import { content } from './content';
import type { Difficulty, JobId } from './content/types';
import { Rng, dailySeed, randomSeed } from './core/rng';
import { type Meta, type RunRecordDiff, loadMeta, loadRun, recordRun, saveMeta, saveRun } from './core/save';
import type { PrepResult } from './prep/prepSim';
import { startParts } from './survival/craft';
import { createRun } from './survival/engine';
import type { RunState } from './survival/state';
import Codex from './ui/screens/Codex';
import Ending from './ui/screens/Ending';
import Island from './ui/screens/Island';
import Setup from './ui/screens/Setup';
import Title from './ui/screens/Title';

const PrepScreen = lazy(() => import('./prep/PrepScreen'));

export type Screen = 'title' | 'setup' | 'prep' | 'island' | 'ending' | 'codex';

export interface SetupChoice {
  seed: string;
  job: JobId;
  difficulty: Difficulty;
  daily: boolean;
  skipPrep: boolean;
  freshIsland?: boolean;
}

function seedFromUrl(): string | null {
  try {
    const s = new URLSearchParams(window.location.search).get('seed');
    return s && /^[A-Za-z0-9-]{3,32}$/.test(s) ? s.toUpperCase() : null;
  } catch {
    return null;
  }
}

/** 테스트용: 준비 단계를 건너뛰고 무작위 가방 */
function randomBag(seed: string): string[] {
  const rng = new Rng(`${seed}:quickbag`);
  const pool = rng.shuffle(content.items.filter((i) => i.tag !== 'pet' && !i.craftOnly).map((i) => i.id));
  const bag = pool.slice(0, 5);
  if (rng.chance(0.35)) bag[4] = rng.chance(0.5) ? 'dog' : 'cat';
  return bag;
}

export default function App() {
  const [meta, setMeta] = useState<Meta>(loadMeta);
  const [run, setRun] = useState<RunState | null>(loadRun);
  const [screen, setScreen] = useState<Screen>('title');
  const [setup, setSetup] = useState<SetupChoice | null>(null);
  const [lastDiff, setLastDiff] = useState<RunRecordDiff | null>(null);
  const challengeSeed = useMemo(seedFromUrl, []);

  useEffect(() => {
    saveRun(run && run.phase !== 'ended' ? run : null);
  }, [run]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [screen]);

  useEffect(attachAudio, []);
  useEffect(attachTouchGuards, []);
  const endingGrade = run?.ending && content.endingMap[run.ending.id].grade;
  useEffect(() => {
    if (screen === 'prep' || screen === 'island') return;
    setTheme(screen === 'ending' && endingGrade ? endingGrade : 'harbor');
    return () => setTheme(null);
  }, [screen, endingGrade]);

  const startSetup = (daily: boolean) => {
    setSetup({
      freshIsland: !daily && !challengeSeed,
      seed: daily ? dailySeed() : challengeSeed ?? randomSeed(),
      job: 'office',
      // 처음 오는 사람에게는 쉬움(둘러보기 20초)을 권한다
      difficulty: meta.runs === 0 ? 'easy' : 'normal',
      daily,
      skipPrep: false,
    });
    setScreen('setup');
  };

  const beginPrep = (choice: SetupChoice) => {
    setSetup(choice);
    if (choice.skipPrep) {
      const r = createRun({
        seed: choice.seed,
        job: choice.job,
        difficulty: choice.difficulty,
        bag: randomBag(choice.seed),
        lostItems: [],
        drifted: false,
        prepTimeLeft: 0,
        recentEndings: choice.freshIsland ? meta.recentEndings : undefined,
        recipeParts: startParts(meta.recipesFound, meta.recipeParts),
      });
      setRun(r);
      setScreen('island');
      return;
    }
    setScreen('prep');
  };

  const finishPrep = (res: PrepResult) => {
    if (!setup) return;
    const r = createRun({
      seed: setup.seed,
      job: setup.job,
      difficulty: setup.difficulty,
      bag: res.bag,
      lostItems: res.lost,
      drifted: !res.boarded,
      prepTimeLeft: res.timeLeft,
      recentEndings: setup.freshIsland ? meta.recentEndings : undefined,
      recipeParts: startParts(meta.recipesFound, meta.recipeParts),
    });
    setRun(r);
    setScreen('island');
  };

  const selectStamp = (stamp: string) => {
    const next = { ...meta, stamp };
    setMeta(next);
    saveMeta(next);
  };

  const onRunChange = (r: RunState) => {
    const progress = run ? advanceDaily(meta, run, r) : meta;
    setRun(r);
    if (r.phase === 'ended' && r.ending) {
      const { meta: m, diff } = recordRun(progress, r);
      diff.newStamps = newStamps(meta, m).map((s) => s.name);
      setMeta(m);
      saveMeta(m);
      setLastDiff(diff);
      setScreen('ending');
    } else if (progress !== meta) {
      setMeta(progress);
      saveMeta(progress);
    }
  };

  const abandonRun = () => {
    setRun(null);
    setScreen('title');
  };

  // 뒤로 가기: 준비·섬 화면은 스스로 받는다 (PrepScreen, Island)
  useBack(screen === 'setup' || screen === 'codex' || screen === 'ending', () => {
    if (screen === 'codex') setScreen(run?.phase === 'ended' ? 'ending' : 'title');
    else {
      if (screen === 'ending') setRun(null);
      setScreen('title');
    }
  });

  return (
    <div className="app">
      {screen === 'title' && (
        <Title
          meta={meta}
          hasRun={!!run && run.phase !== 'ended'}
          challengeSeed={challengeSeed}
          onNew={() => startSetup(false)}
          onDaily={() => startSetup(true)}
          onContinue={() => setScreen('island')}
          onCodex={() => setScreen('codex')}
        />
      )}
      {screen === 'setup' && setup && (
        <Setup
          initial={setup}
          meta={meta}
          existing={run && run.phase !== 'ended' ? { day: run.day, difficulty: run.difficulty, seed: run.seed, voyage: !!run.voyage } : null}
          onBack={() => setScreen('title')}
          onStart={beginPrep}
          onContinue={() => setScreen('island')}
        />
      )}
      {screen === 'prep' && setup && (
        <Suspense fallback={<div className="loading">배가 기울고 있다…</div>}>
          <PrepScreen
            key={setup.seed + setup.difficulty}
            seed={setup.seed}
            difficulty={setup.difficulty}
            knownHidden={meta.hiddenFound}
            onDone={finishPrep}
            onQuit={() => setScreen('title')}
          />
        </Suspense>
      )}
      {screen === 'island' && run && (
        <Island run={run} meta={meta} onChange={onRunChange} onQuit={() => setScreen('title')} onAbandon={abandonRun} />
      )}
      {screen === 'ending' && run?.ending && (
        <Ending
          run={run}
          meta={meta}
          diff={lastDiff}
          onStamp={selectStamp}
          onRetry={() => {
            setRun(null);
            startSetup(false);
          }}
          onSameSeed={() => {
            const seed = run.seed;
            setRun(null);
            setSetup({ seed, job: run.job, difficulty: run.difficulty, daily: false, skipPrep: false });
            setScreen('setup');
          }}
          onTitle={() => {
            setRun(null);
            setScreen('title');
          }}
          onCodex={() => setScreen('codex')}
        />
      )}
      {screen === 'codex' && <Codex onStamp={selectStamp} meta={meta} fresh={run?.phase === 'ended' ? lastDiff : null} onBack={() => setScreen(run?.phase === 'ended' ? 'ending' : 'title')} />}
      <TouchTip />
      {screen !== 'prep' && screen !== 'island' && <footer className="center"><SoundButton /></footer>}
    </div>
  );
}
