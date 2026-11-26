import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { content } from '../content';
import type { Difficulty } from '../content/types';
import { isMuted, play, setMuted } from '../core/sfx';
import { createPrepGame } from './PrepScene';
import { BAG_SIZE, PREP_SECONDS, PrepSim, type PrepResult } from './prepSim';
import { CONTAINERS } from './shipGen';

interface Props {
  seed: string;
  difficulty: Difficulty;
  knownHidden: string[];
  onDone: (r: PrepResult) => void;
  onQuit: () => void;
}

const EMOJI: Record<string, string> = Object.fromEntries(content.items.map((i) => [i.id, i.emoji]));

function ItemInfo({ id, known }: { id: string; known: boolean }) {
  const d = content.itemMap[id];
  if (!d) return null;
  return (
    <div className="item-info">
      <div className="item-info-head">
        <span className="item-emoji">{d.emoji}</span>
        <b>{d.name}</b>
        {d.heavy && <span className="chip chip-warn">무거움</span>}
      </div>
      <div className="small">{d.use}</div>
      {known && <div className="small hint">💡 {d.hidden}</div>}
    </div>
  );
}

export default function PrepScreen({ seed, difficulty, knownHidden, onDone, onQuit }: Props) {
  const [sim] = useState(() => new PrepSim(seed, difficulty, knownHidden));
  const host = useRef<HTMLDivElement>(null);
  const [muted, setMutedState] = useState(isMuted());
  const [inspect, setInspect] = useState<number | null>(null);
  useSyncExternalStore(sim.subscribe, sim.getVersion);

  useEffect(() => {
    sim.onEvent = (e) => play(e);
    const game = createPrepGame(host.current!, sim, EMOJI);
    // 개발 모드 디버그 훅: 콘솔에서 __prepSim 으로 상태를 보고 조작할 수 있다
    if (import.meta.env.DEV) (window as unknown as { __prepSim?: PrepSim }).__prepSim = sim;
    const onVis = () => {
      if (document.hidden && !sim.paused && sim.phase !== 'done') sim.togglePause();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      game.destroy(true);
    };
  }, [sim]);

  const timeLeft = sim.timeLeft;
  const pct = (timeLeft / PREP_SECONDS) * 100;
  const ctxAction = sim.contextAction();
  const openF = sim.openFurniture();
  const known = new Set(knownHidden);
  const room = sim.currentRoom();

  return (
    <div className={`prep-screen stage-${sim.stage}`}>
      <header className="prep-top">
        <div className="prep-timer">
          <span className={`prep-time ${timeLeft < 10 && sim.phase === 'run' ? 'danger' : ''}`}>
            {sim.phase === 'peek' ? '둘러보기' : timeLeft.toFixed(1)}
          </span>
          <div className="timer-bar">
            <div className="timer-fill" style={{ width: `${sim.phase === 'peek' ? 100 : pct}%` }} />
            {[15, 30, 45].map((t) => (
              <div key={t} className={`timer-mark ${sim.stage >= [15, 30, 45].indexOf(t) + 1 ? 'passed' : ''}`} style={{ left: `${100 - (t / PREP_SECONDS) * 100}%` }} />
            ))}
          </div>
          <button
            className="icon-btn"
            aria-label={muted ? '소리 켜기' : '소리 끄기'}
            onClick={() => {
              setMuted(!muted);
              setMutedState(!muted);
            }}
          >
            {muted ? '🔇' : '🔊'}
          </button>
          <button className="icon-btn" aria-label="일시정지" onClick={() => sim.togglePause()}>
            ⏸
          </button>
        </div>
        <div className="prep-announce">
          {sim.phase === 'peek' ? '📢 “출항 전 안내 방송… 이었으면 좋았을 텐데.”' : `📢 ${sim.announce}`}
        </div>
      </header>

      <div className="prep-stage">
        <div className="prep-canvas" ref={host} />

        {sim.toast && sim.phase === 'run' && <div className="prep-toast">{sim.toast.text}</div>}
        {room && sim.phase === 'run' && <div className="prep-room">{roomName(room)}</div>}

        {openF && sim.phase === 'run' && (
          <div className="overlay overlay-bottom">
            <div className="overlay-card">
              <div className="overlay-head">
                <b>{CONTAINERS[openF.kind].name}</b>
                <button className="btn btn-small btn-ghost" onClick={() => sim.closeContainer()}>
                  닫기
                </button>
              </div>
              <div className="loot-list">
                {openF.contents.map((id, i) => (
                  <button key={`${id}-${i}`} className="loot" onClick={() => sim.takeFromContainer(i)}>
                    <ItemInfo id={id} known={known.has(id)} />
                    <span className="loot-take">챙기기</span>
                  </button>
                ))}
              </div>
              <p className="muted small">시간은 계속 흐른다!</p>
            </div>
          </div>
        )}

        {sim.pendingSwap && (
          <div className="overlay overlay-bottom">
            <div className="overlay-card">
              <div className="overlay-head">
                <b>가방이 가득 찼다! 무엇을 버릴까?</b>
                <button className="btn btn-small btn-ghost" onClick={() => sim.cancelSwap()}>
                  안 챙김
                </button>
              </div>
              <ItemInfo id={sim.pendingSwap.id} known={known.has(sim.pendingSwap.id)} />
              <div className="swap-grid">
                {sim.bag.map((id, i) => (
                  <button key={`${id}-${i}`} className="bag-slot swap" onClick={() => sim.chooseSwap(i)}>
                    <span>{EMOJI[id]}</span>
                    <small>{content.itemMap[id]?.name}</small>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {sim.confirmBoard && (
          <div className="overlay overlay-center">
            <div className="overlay-card">
              <h3>🛟 구명보트에 탈까?</h3>
              <p>
                남은 시간 <b>{timeLeft.toFixed(1)}초</b> · 가방 {sim.bag.length}/{BAG_SIZE}
              </p>
              <p className="muted small">타면 준비가 끝난다. 더 챙길 게 있다면 서둘러!</p>
              <div className="row">
                <button className="btn" onClick={() => sim.cancelBoard()}>
                  더 챙긴다
                </button>
                <button className="btn btn-primary" onClick={() => sim.board()}>
                  탄다!
                </button>
              </div>
            </div>
          </div>
        )}

        {sim.paused && (
          <div className="overlay overlay-center overlay-dim">
            <div className="overlay-card">
              <h3>일시정지</h3>
              <div className="row">
                <button className="btn" onClick={onQuit}>
                  타이틀로
                </button>
                <button className="btn btn-primary" onClick={() => sim.togglePause()}>
                  계속
                </button>
              </div>
            </div>
          </div>
        )}

        {sim.result && (
          <div className="overlay overlay-center overlay-dim">
            <div className="overlay-card result-card">
              {sim.result.boarded ? (
                <>
                  <h3>🛟 구명보트 탑승!</h3>
                  <p>
                    남은 시간 <b>{sim.result.timeLeft.toFixed(1)}초</b>
                  </p>
                </>
              ) : (
                <>
                  <h3>🌊 구명보트를 놓쳤다…</h3>
                  <p className="small">바다로 뛰어들었다. 부상을 입고 섬 반대편 해변에 떠밀려 간다.</p>
                  {sim.result.lost.length > 0 && (
                    <p className="small bad">잃어버린 물건: {sim.result.lost.map((id) => `${EMOJI[id]} ${content.itemMap[id]?.name}`).join(', ')}</p>
                  )}
                </>
              )}
              <div className="result-bag">
                {Array.from({ length: BAG_SIZE }).map((_, i) => {
                  const id = sim.result!.bag[i];
                  return (
                    <div key={i} className={`bag-slot ${id ? '' : 'empty'}`}>
                      <span>{id ? EMOJI[id] : ''}</span>
                      <small>{id ? content.itemMap[id]?.name : '빈 칸'}</small>
                    </div>
                  );
                })}
              </div>
              <p className="muted small">
                뒤진 곳 {sim.result.searchedCount}군데 · 물에 잠긴 물건 {sim.result.floodLost}개
              </p>
              <button className="btn btn-primary btn-big" onClick={() => onDone(sim.result!)}>
                섬으로 →
              </button>
            </div>
          </div>
        )}
      </div>

      <footer className="prep-bottom">
        {sim.phase === 'peek' && (
          <div className="peek-bar">
            <div>
              <b>선내 둘러보기 {Math.ceil(sim.peekLeft)}초</b>
              <div className="muted small">방 위치와 물건을 기억하자. 시작하면 가 보지 않은 방은 어둡다. 서랍·침대 밑엔 숨은 물건 (1~2초).</div>
            </div>
            <button className="btn btn-primary" onClick={() => sim.startRun()}>
              바로 시작
            </button>
          </div>
        )}
        <div className="bag">
          {Array.from({ length: BAG_SIZE }).map((_, i) => {
            const id = sim.bag[i];
            return (
              <button
                key={i}
                className={`bag-slot ${id ? '' : 'empty'} ${inspect === i ? 'inspect' : ''}`}
                onClick={() => id && setInspect(inspect === i ? null : i)}
                aria-label={id ? content.itemMap[id]?.name : '빈 칸'}
              >
                <span>{id ? EMOJI[id] : ''}</span>
                <small>{id ? content.itemMap[id]?.name : `${i + 1}`}</small>
              </button>
            );
          })}
        </div>
        {inspect !== null && sim.bag[inspect] && (
          <div className="bag-inspect">
            <ItemInfo id={sim.bag[inspect]} known={known.has(sim.bag[inspect])} />
            <button
              className="btn btn-small"
              onClick={() => {
                sim.dropBagItem(inspect);
                setInspect(null);
              }}
            >
              버리기
            </button>
          </div>
        )}
        <div className="prep-actions">
          <span className="muted small">
            {sim.heavyCount > 0 ? `무거운 짐 ${sim.heavyCount}개 — 느려짐 · ` : ''}
            {sim.stage > 0 ? `침수 ${sim.stage}단계` : '방향키·탭 이동'}
          </span>
          <button
            className={`btn btn-action ${ctxAction.kind === 'none' || ctxAction.kind === 'empty' ? '' : 'btn-primary'}`}
            disabled={sim.phase !== 'run' || ctxAction.kind === 'none'}
            onClick={() => sim.interact()}
          >
            {sim.searching ? '뒤지는 중…' : ctxAction.label || '행동'}
          </button>
        </div>
      </footer>
    </div>
  );
}

function roomName(id: string): string {
  return (
    {
      my_cabin: '내 선실',
      next_cabin: '옆 선실',
      corridor: '복도',
      dining: '식당',
      kitchen: '주방',
      infirmary: '의무실',
      storage: '갑판 창고',
      lifeboat: '구명보트 승강장',
    } as Record<string, string>
  )[id] ?? id;
}
