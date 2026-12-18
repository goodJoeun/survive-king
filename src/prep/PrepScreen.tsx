import { hands, setControls, useControls } from '../core/mobile';
import { shipThemeFor } from '../core/shipScore';
import ItemIcon, { ItemLabel, PixelText } from '../ui/components/ItemIcon';
import { type ReactNode, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { drawBoat, drawFurniture, drawPlayerFrames } from './pixelArt';
import { content } from '../content';
import type { Difficulty } from '../content/types';
import SoundButton from '../ui/components/SoundButton';
import { play, setTheme } from '../core/sfx';
import { fixJosa } from '../survival/journal';
import { BOARD_BONUS_STEP, boardingBonus } from '../survival/state';
import type { MenuKey, PrepRenderer, PrepUi } from './prepUi';
import { graphicsMode } from '../core/graphics';
import Stick from './Stick';
import type { StickDir } from './stickDir';
import { useBack } from '../core/back';
import { matches, press, tap, useMedia } from '../core/touch';
import { BAG_SIZE, PREP_SECONDS, PrepSim, type PrepResult } from './prepSim';
import { CONTAINERS, DECK_NAMES } from './shipGen';

interface Props {
  seed: string;
  difficulty: Difficulty;
  knownHidden: string[];
  onDone: (r: PrepResult) => void;
  onQuit: () => void;
}


interface MenuItem {
  key: string;
  label: ReactNode;
  /** 커서가 올라갔을 때 대화창에 보일 설명 */
  desc?: string;
  danger?: boolean;
  onPick: () => void;
}

interface Menu {
  id: string;
  title: string;
  prompt: string;
  /** 매 프레임 바뀌는 값(남은 시간 등). 타자기 효과 없이 따로 보인다 */
  live?: string;
  items: MenuItem[];
  onCancel?: () => void;
  /** 결과 화면처럼 메뉴 상자를 따로 그리는 경우 */
  hideBox?: boolean;
  /** 화면 탭·좌우 이동으로 닫히지 않는 메뉴 (일시정지·결과) */
  modal?: boolean;
}

/** 결과 화면이 뜬 뒤 이만큼은 키·Ⓐ 로 넘기지 못한다 */
const RESULT_HOLD_MS = 900;

function bonusText(b: { water: number; food: number }): string {
  if (b.water + b.food === 0) return '없음';
  return [b.water ? `💧물 ${b.water}` : '', b.food ? `🍖식량 ${b.food}` : ''].filter(Boolean).join(' ');
}

function itemDesc(id: string, known: boolean): string {
  const d = content.itemMap[id];
  if (!d) return '';
  let s = `${d.name}${d.heavy ? ' [무거움]' : ''} — ${d.use}`;
  if (known) s += `\n💡 ${d.hidden}`;
  return s;
}

/** 한 글자씩 찍히는 글. instant면 바로 전부 보인다 (시간이 흐르는 중에 읽기 속도가 손해가 되지 않게) */
function useTypewriter(text: string, cps = 60, instant = false): string {
  const [st, setSt] = useState({ text, n: 0 });
  // 글이 바뀌면 렌더 중에 바로 처음부터 (이전 글 길이만큼 새 글이 번쩍이지 않게)
  if (!instant && st.text !== text) setSt({ text, n: 0 });
  useEffect(() => {
    if (!text || instant) return;
    let n = 0;
    const id = window.setInterval(() => {
      n += 1;
      setSt({ text, n });
      if (n >= text.length) window.clearInterval(id);
    }, 1000 / cps);
    return () => window.clearInterval(id);
  }, [text, cps, instant]);
  if (instant) return text;
  return st.text === text ? text.slice(0, st.n) : '';
}

interface Dialog {
  /** 대화창 정체성. 이것이 바뀔 때만 새 대화창으로 다시 그린다 */
  id: string;
  title?: string;
  /** 본문. 자주 바뀌는 숫자는 넣지 말 것 */
  text: string;
  /** 타자기 효과 없이 바로 보이는 줄 (남은 시간처럼 계속 바뀌는 값) */
  live?: string;
  progress?: number;
  more?: boolean;
  /** 타자기 효과 없이 바로 표시 (메뉴처럼 시간이 흐르는 동안 읽어야 하는 글) */
  instant?: boolean;
}

function DialogBox({ title, text, live, progress, more, instant }: Omit<Dialog, 'id'>) {
  const shown = useTypewriter(text, 60, instant);
  const done = shown.length >= text.length;
  return (
    <div className="px-dialog" aria-live="polite">
      {title && <div className="px-dialog-title"><PixelText text={title} /></div>}
      <p className="px-dialog-text"><PixelText text={shown} /></p>
      {live && <p className="px-dialog-live">{live}</p>}
      {progress !== undefined && (
        <div className="px-progress">
          <div style={{ width: `${Math.round(progress * 100)}%` }} />
        </div>
      )}
      {done && more && <span className="px-more">▼</span>}
    </div>
  );
}

function MenuBox({ menu, cursor, setCursor }: { menu: Menu; cursor: number; setCursor: (i: number) => void }) {
  // 낮은 화면에서는 목록이 넘칠 수 있다. 조이스틱으로 고른 줄이 보이게 따라간다
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.children[cursor]?.scrollIntoView({ block: 'nearest' });
  }, [cursor]);
  return (
    <div className="px-menu" role="menu" ref={box}>
      {menu.items.map((it, i) => (
        <button
          key={it.key}
          role="menuitem"
          className={`px-menu-item ${i === cursor ? 'on' : ''} ${it.danger ? 'danger' : ''}`}
          onPointerEnter={(e) => e.pointerType === 'mouse' && setCursor(i)}
          {...tap(() => {
            setCursor(i);
            it.onPick();
          })}
        >
          <span className="px-cursor">{i === cursor ? '▶' : ''}</span>
          <span className="px-menu-label">{typeof it.label === 'string' ? <PixelText text={it.label} /> : it.label}</span>
        </button>
      ))}
    </div>
  );
}

const PRACTICE_KEY = 'isl-boarding-practice';

export default function PrepScreen(props: Props) {
  const [practice, setPractice] = useState(() => {
    if (!matches('(pointer: coarse), (max-width: 760px)')) return false;
    try { return !localStorage.getItem(PRACTICE_KEY); } catch { return true; }
  });
  useBack(practice, props.onQuit);
  if (!practice) return <ShipRun {...props} />;
  return <BoardingPractice onFinish={() => {
    try { localStorage.setItem(PRACTICE_KEY, '1'); } catch { /* 저장이 막혀도 출항한다 */ }
    setPractice(false);
  }} />;
}

function BoardingPractice({ onFinish }: { onFinish: () => void }) {
  const [step, setStep] = useState(0);
  const art = useMemo(() => ({
    player: drawPlayerFrames().side[0].toDataURL(),
    drawer: drawFurniture('drawer', 1, 1).toDataURL(),
    boat: drawBoat().toDataURL(),
  }), []);
  const instructions = [
    '내 선실이다. 서랍을 누르면 그곳까지 걸어가서 뒤진다.',
    '다용도 칼을 찾았다! 칼을 눌러 가방에 넣어 보자.',
    graphicsMode() === '3d'
      ? '가구 이름을 누르면 수색한다. 노란 화살표를 따라 올라가 빨간 구명보트 표시를 누르자.'
      : '노란 화살표를 누르면 사다리로 한 층씩 올라간다. 맨 위 구명보트는 일찍 탈수록 좋다.',
  ];
  return (
    <main className="boarding-practice">
      <section className="panel">
        <div className="practice-head">
          <b>승선 연습 · {step + 1}/3</b>
          <button className="btn btn-small" onClick={onFinish}>건너뛰기</button>
        </div>
        <div className={'practice-scene step-' + step}>
          <img className="practice-player" src={art.player} alt="나" />
          <button className="practice-object" onClick={() => {
            if (step === 2) return onFinish();
            play('click');
            setStep(step + 1);
          }}>
            {step === 1 ? <ItemIcon id="knife" size={48} /> : <img src={step ? art.boat : art.drawer} width={step ? 96 : 48} alt="" />}
            <b>{['서랍 뒤지기', '칼 담기', '연습 끝 · 배에 오르기'][step]}</b>
          </button>
        </div>
        <div className="practice-bag">
          {Array.from({ length: BAG_SIZE }, (_, i) => (
            <span key={i}>{step === 2 && !i ? <ItemIcon id="knife" size={30} /> : i + 1}</span>
          ))}
        </div>
        <p aria-live="polite">{instructions[step]}</p>
        <small>실전은 60초. 연습이 끝나면 빈 가방으로 시작한다.</small>
      </section>
    </main>
  );
}

function ShipRun({ seed, difficulty, knownHidden, onDone, onQuit }: Props) {
  const { hand } = useControls();
  const [sim] = useState(() => new PrepSim(seed, difficulty, knownHidden));
  const host = useRef<HTMLDivElement>(null);
  const [inspect, setInspect] = useState<number | null>(null);
  const [cursor, setCursor] = useState(0);
  const [ready, setReady] = useState(false);
  const cramped = useMedia('(max-width: 760px), (max-height: 560px)');
  // 화면에 조이스틱·Ⓐ 버튼이 나오는 조건과 같다 (styles.css 의 .pad). 안내 글도 그 버튼을 가리킨다
  const touch = useMedia('(hover: none), (pointer: coarse), (max-width: 760px)');
  useSyncExternalStore(sim.subscribe, sim.getVersion);

  const known = new Set(knownHidden);
  const resultAt = useRef(0);
  if (sim.result && !resultAt.current) resultAt.current = performance.now();
  const timeLeft = sim.timeLeft;
  const openF = sim.openFurniture();

  // 둘러보기부터 선내 음악이 흐르고, 출발해도 끊기지 않고 이어진다
  const music = sim.paused || sim.result ? null : shipThemeFor(timeLeft);
  useEffect(() => {
    setTheme(music, () => sim.phase === 'run' && !sim.paused ? sim.timeLeft : 0);
    return () => setTheme(null);
  }, [music, sim]);

  // ── 지금 열려 있는 메뉴 ──
  let menu: Menu | null = null;
  const bonus = sim.boardingBonus();
  if (sim.result) {
    menu = {
      id: 'result',
      title: '',
      prompt: '',
      hideBox: true,
      modal: true,
      // 시간이 다 되는 순간까지 Space 를 두드리던 손에 결과 화면이 그대로 넘어가지 않게 잠깐 기다린다
      items: [{ key: 'go', label: '섬으로 →', onPick: () => performance.now() - resultAt.current > RESULT_HOLD_MS && onDone(sim.result!) }],
    };
  } else if (sim.paused) {
    menu = {
      id: 'pause',
      title: '일시정지',
      prompt: '잠깐 숨을 고른다. 계속하기를 누를 때까지 시간은 멈춰 있다.',
      modal: true,
      items: [
        { key: 'resume', label: '계속하기', onPick: () => sim.togglePause() },
        ...(touch ? [{
          key: 'hand', label: '조작 · ' + hands[hand] + ' ↻',
          onPick: () => setControls({ hand: hand === 'both' ? 'right' : hand === 'right' ? 'left' : 'both' }),
        }] : []),
        { key: 'quit', label: '타이틀로', danger: true, onPick: onQuit },
      ],
      onCancel: () => sim.togglePause(),
    };
  } else if (sim.confirmBoard) {
    menu = {
      id: 'board',
      title: '🛟 구명보트',
      prompt: '구명보트에 탈까? 일찍 탈수록 비상 보관함을 더 챙긴다.',
      live: `남은 ${timeLeft.toFixed(1)}초 · 가방 ${sim.bag.length}/${BAG_SIZE} · 지금 타면 비상 보관함 ${bonusText(bonus)}`,
      items: [
        { key: 'yes', label: '탄다!', onPick: () => sim.board() },
        { key: 'no', label: '더 챙긴다', onPick: () => sim.cancelBoard() },
      ],
      onCancel: () => sim.cancelBoard(),
    };
  } else if (sim.pendingSwap) {
    const nid = sim.pendingSwap.id;
    menu = {
      id: `swap:${nid}`,
      // 커서가 가방 물건에 있으면 본문이 그 물건 설명으로 바뀌므로, 새로 챙길 물건은 제목에 항상 보여 준다
      title: `가방이 가득! 챙길 것: ${sim.itemLabel(nid)}${content.itemMap[nid]?.heavy ? ' [무거움]' : ''}`,
      prompt: fixJosa(`${content.itemMap[nid]?.name}을(를) 챙기려면 무엇을 버릴까?\n${itemDesc(nid, known.has(nid))}`),
      items: [
        ...sim.bag.map((id, i) => ({
          key: `b${i}-${id}`,
          label: <ItemLabel id={id} />,
          desc: `버릴까? ${itemDesc(id, known.has(id))}`,
          onPick: () => sim.chooseSwap(i),
        })),
        { key: 'cancel', label: '안 챙긴다', onPick: () => sim.cancelSwap() },
      ],
      onCancel: () => sim.cancelSwap(),
    };
  } else if (openF && sim.phase === 'run') {
    const name = CONTAINERS[openF.kind].name;
    menu = {
      id: `open:${openF.fid}`,
      title: name,
      prompt: fixJosa(`${name}을(를) 열었다! 무엇을 챙길까?`),
      items: [
        ...openF.contents.map((id, i) => ({
          key: `c${i}-${id}`,
          label: <ItemLabel id={id} />,
          desc: itemDesc(id, known.has(id)),
          onPick: () => sim.takeFromContainer(i),
        })),
        { key: 'close', label: '닫기', onPick: () => sim.closeContainer() },
      ],
      onCancel: () => sim.closeContainer(),
    };
  } else if (inspect !== null && sim.bag[inspect] && sim.phase === 'run') {
    const id = sim.bag[inspect];
    menu = {
      id: `inspect:${inspect}:${id}`,
      title: '가방',
      prompt: itemDesc(id, known.has(id)),
      items: [
        {
          key: 'drop',
          label: '버린다',
          danger: true,
          onPick: () => {
            sim.dropBagItem(inspect);
            setInspect(null);
          },
        },
        { key: 'keep', label: '그대로 둔다', onPick: () => setInspect(null) },
      ],
      onCancel: () => setInspect(null),
    };
  }

  const menuId = menu?.id ?? '';
  const itemCount = menu?.items.length ?? 0;
  // 가방이 가득 찼을 때는 '안 챙긴다'에서 시작한다: 줍던 손으로 Space 를 한 번 더 눌러도 첫 물건을 버리지 않는다
  useEffect(() => setCursor(menuId.startsWith('swap:') ? itemCount - 1 : 0), [menuId]);
  // 하나 꺼내 목록이 줄어도 커서는 '닫기'가 아니라 남은 물건에 둔다 (연달아 꺼낼 수 있게)
  const stock = openF?.contents.length ?? 0;
  useEffect(() => {
    if (stock > 0) setCursor((c) => Math.min(c, stock - 1));
  }, [stock]);
  const cur = Math.min(cursor, Math.max(0, itemCount - 1));

  // Phaser 키 입력이 최신 메뉴를 보도록 ref로 넘긴다
  const menuRef = useRef<Menu | null>(menu);
  const cursorRef = useRef(cur);
  menuRef.current = menu;
  cursorRef.current = cur;
  const bottomRef = useRef<HTMLDivElement>(null);
  const uiRef = useRef<PrepUi>({
    menuOpen: () => !!menuRef.current,
    dismissMenu: () => {
      const m = menuRef.current;
      if (!m) return true;
      if (m.modal) return false;
      m.onCancel?.();
      sim.dismissMenus();
      return true;
    },
    bottomInset: () => (bottomRef.current ? bottomRef.current.offsetHeight + 16 : 0),
    menuRect: () => {
      const box = bottomRef.current?.querySelector('.px-menu');
      const canvas = host.current;
      if (!box || !canvas) return null;
      const a = box.getBoundingClientRect();
      const b = canvas.getBoundingClientRect();
      return { left: a.left - b.left, right: a.right - b.left, top: a.top - b.top, bottom: a.bottom - b.top };
    },
    menuKey: (k: MenuKey) => {
      const m = menuRef.current;
      if (!m) return;
      const n = m.items.length;
      if (k === 'up') {
        setCursor((c) => (Math.min(c, n - 1) - 1 + n) % n);
        play('click');
      } else if (k === 'down') {
        setCursor((c) => (Math.min(c, n - 1) + 1) % n);
        play('click');
      } else if (k === 'a') m.items[Math.min(cursorRef.current, n - 1)]?.onPick();
      else if (k === 'b') m.onCancel?.();
    },
  });

  useEffect(() => {
    sim.onEvent = (e) => play(e === 'flood' ? 'warn' : e);
    let game: PrepRenderer | null = null;
    let alive = true;
    // 도트 글꼴이 준비된 뒤 캔버스 글자를 만든다
    const fonts = document.fonts
      ? Promise.all([document.fonts.load('11px Galmuri11'), document.fonts.load('9px Galmuri9')]).catch(() => undefined)
      : Promise.resolve();
    // 고른 그래픽의 렌더러만 내려받는다 (2D = Phaser, 3D 입체 = Three.js). 3D가 뜨지 않으면 2D로
    const make2D = () => import('./PrepScene').then((m) => m.createPrepGame(host.current!, sim, uiRef.current));
    const fallback = (e: unknown) => {
      console.warn('3D 화면을 열지 못해 2D로 엽니다', e);
      sim.free = false;
      host.current?.replaceChildren();
      return make2D();
    };
    const make = (): Promise<PrepRenderer> => {
      const mode = graphicsMode();
      if (mode === '3d') return import('./PrepWorld3D').then((m) => m.createPrepWorld3D(host.current!, sim, uiRef.current)).catch(fallback);
      return make2D();
    };
    void Promise.race([fonts, new Promise((r) => setTimeout(r, 1500))])
      .then(() => (alive ? make() : null))
      .then((g) => {
        if (!g) return;
        if (!alive) return g.destroy(true);
        game = g;
        setReady(true);
      });
    // 개발 모드 디버그 훅: 콘솔에서 __prepSim 으로 상태를 보고 조작할 수 있다
    if (import.meta.env.DEV) Object.assign(window, { __prepSim: sim, __prepUi: uiRef.current });
    const interrupt = () => {
      onStick(null);
      if (!sim.paused && sim.phase !== 'done') sim.togglePause();
    };
    const onVis = () => { if (document.hidden) interrupt(); };
    window.addEventListener('pagehide', interrupt);
    window.addEventListener('blur', interrupt);
    window.addEventListener('island-pause', interrupt);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      alive = false;
      window.removeEventListener('pagehide', interrupt);
      window.removeEventListener('blur', interrupt);
      window.removeEventListener('island-pause', interrupt);
      document.removeEventListener('visibilitychange', onVis);
      game?.destroy(true);
    };
  }, [sim]);

  // ── 대화창 내용 ──
  const ctxAction = sim.contextAction();
  // 3D(자유 이동)의 사다리는 ↑로 걸어 들어가기만 해도 탄다: 결정 키보다 먼저 알려 준다
  const freeClimb = sim.free && ctxAction.kind === 'climb';
  const ctxPrompt = `${ctxAction.label}${ctxAction.kind === 'empty' ? '' : freeClimb ? (touch ? '  —  ↑ 또는 Ⓐ' : '  —  ↑ 또는 Space') : touch ? '  —  Ⓐ' : '  —  Space'}`;
  let dialog: Dialog | null = null;
  if (menu && !menu.hideBox) {
    const hl = menu.items[cur]?.desc;
    dialog = { id: `menu:${menu.id}`, title: menu.title, text: hl ?? menu.prompt, live: hl ? undefined : menu.live, instant: true };
  } else if (sim.phase === 'peek' && cramped) {
    // 좁은 화면에서는 배가 보이도록 짧게
    const f0 = sim.floods[0];
    dialog = {
      id: 'peek',
      title: `선내 둘러보기 · ${Math.ceil(sim.peekLeft)}초`,
      text: `가구 탭 → 수색 · ${f0 ? `${DECK_NAMES[f0.deck]} ${f0.full}초 뒤 침수` : ''}\n맨 위 🛟 일찍 타면 보급 추가 · Ⓐ 시작`,
      more: true,
    };
  } else if (sim.phase === 'peek') {
    const f0 = sim.floods[0];
    dialog = {
      id: 'peek',
      title: `선내 둘러보기 · ${Math.ceil(sim.peekLeft)}초`,
      text: `방 위치와 물건을 기억해 두자. 서랍·침대 밑에는 숨은 물건이 있다.\n배는 아래층부터 잠긴다 — ${f0 ? `${DECK_NAMES[f0.deck]}는 ${f0.full}초 뒤` : ''} 물에 잠겨 들어갈 수 없다.\n60초 안에 맨 위 갑판의 🛟구명보트로! 일찍 탈수록 비상 보관함(물·식량)을 더 챙긴다. ${touch ? 'Ⓐ 버튼을' : 'Space를'} 누르면 바로 시작!`,
      more: true,
    };
  } else if (sim.searching) {
    const f = sim.layout.furniture.find((x) => x.fid === sim.searching!.fid);
    dialog = {
      id: 'search',
      text: fixJosa(`${f ? CONTAINERS[f.kind].name : ''}을(를) 뒤지는 중…`),
      progress: sim.searchProgress(),
    };
  } else if (sim.toast) {
    // 알림이 떠 있는 동안에도 지금 할 수 있는 일은 가리지 않고 아랫줄에 보여 준다
    dialog = { id: 'toast', text: sim.toast.text, live: ctxAction.kind === 'none' || ctxAction.kind === 'empty' ? undefined : ctxPrompt };
  } else if (ctxAction.kind !== 'none') {
    dialog = { id: 'ctx', text: ctxPrompt, instant: true };
  }

  const room = sim.currentRoom() ?? sim.lastRoom;
  const pressA = () => {
    if (menuRef.current) uiRef.current.menuKey('a');
    else if (sim.phase === 'peek') sim.startRun();
    else sim.interact();
  };
  const pressB = () => {
    if (menuRef.current) uiRef.current.menuKey('b');
  };
  // ── 조이스틱 ──
  // 걷던 손가락 그대로 메뉴가 열렸으면(stale) 그 손가락은 메뉴를 건드리지 않는다
  const grip = useRef<{ now: StickDir | null; stale: boolean; repeat: number }>({ now: null, stale: false, repeat: 0 });
  const stopRepeat = () => {
    window.clearTimeout(grip.current.repeat);
    grip.current.repeat = 0;
  };
  const menuStep = (d: 'up' | 'down', wait: number) => {
    stopRepeat();
    uiRef.current.menuKey(d);
    // 위아래로 밀고 있으면 커서가 계속 움직인다
    grip.current.repeat = window.setTimeout(() => menuRef.current && grip.current.now?.dir === d && menuStep(d, 140), wait);
  };
  const onStick = (d: StickDir | null) => {
    const g = grip.current;
    const fresh = !g.now;
    g.now = d;
    stopRepeat();
    if (!d) {
      g.stale = false;
      sim.setDir(null);
      return;
    }
    if (menuRef.current) {
      if (g.stale) return;
      if (d.dir === 'up' || d.dir === 'down') menuStep(d.dir, 380);
      // 좌우로 새로 밀면 메뉴를 닫고 바로 걷는다 (위아래로 고르다 미끄러진 것은 무시)
      else if (fresh && uiRef.current.dismissMenu()) sim.setDir(d.dir);
      return;
    }
    sim.setDir(d.dir, d.alt);
  };
  useEffect(() => {
    const g = grip.current;
    if (!g.now) return;
    if (menuId) g.stale = true;
    else if (g.stale) {
      // 메뉴가 닫혔는데 아직 밀고 있으면 이어서 걷는다
      g.stale = false;
      sim.setDir(g.now.dir, g.now.alt);
    }
  }, [menuId, sim]);
  useEffect(() => stopRepeat, []);

  // 뒤로 가기(안드로이드)는 판을 날리지 않고, 열린 메뉴를 닫거나 잠깐 멈춘다
  useBack(!sim.result, () => {
    const m = menuRef.current;
    if (m) m.onCancel?.();
    else sim.togglePause();
  });

  const danger = timeLeft < 10 && sim.phase === 'run';
  const secs = sim.phase === 'peek' ? Math.ceil(sim.peekLeft) : timeLeft;
  const flood = sim.nextFlood();
  const myWater = sim.phase === 'run' ? sim.waterLevel(sim.deck) : 0;

  return (
    <div data-hand={hand} className={`prep-screen ${danger ? 'danger' : ''}`}>
      <header className="prep-top">
        <div className={`clock ${danger ? 'danger' : ''} ${sim.phase === 'peek' ? 'peek' : ''}`}>
          <span className="clock-bell l" aria-hidden />
          <span className="clock-bell r" aria-hidden />
          <span className="clock-face">
            <span className="clock-label">{sim.phase === 'peek' ? 'LOOK' : 'TIME'}</span>
            <span className="clock-num">{sim.phase === 'peek' ? `${secs}` : timeLeft.toFixed(1)}</span>
          </span>
        </div>
        <div className="prep-top-mid">
          <div className="timer-bar">
            <div className="timer-fill" style={{ width: `${sim.phase === 'peek' ? 100 : (timeLeft / PREP_SECONDS) * 100}%` }} />
          </div>
          <div className="prep-announce">
            <span className="announce-tag">선내 방송</span>
            <span className="announce-text">{sim.phase === 'peek' ? '“출항 전 안내 방송… 이었으면 좋았을 텐데.”' : sim.announce}</span>
          </div>
          {sim.phase === 'run' && !sim.result && (
            <div className="prep-status">
              {flood && (
                <span className={`chip chip-flood ${flood.rising ? 'rising' : ''}`}>
                  <ItemIcon id="ui-tide" size={14} /> {flood.name} <span className="wide-only">잠기기까지</span> {Math.ceil(flood.secs)}초
                </span>
              )}
              <span className="chip chip-bonus" title={`남은 ${BOARD_BONUS_STEP}초마다 비상 보관함 하나`}>
                <ItemIcon id="ui-lifebuoy" size={14} /> <span className="wide-only">지금 타면</span>{' '}
                <PixelText text={bonus.water + bonus.food ? `💧${bonus.water}${bonus.food ? ` 🍖${bonus.food}` : ''}` : '없음'} />
              </span>
            </div>
          )}
        </div>
        <div className="prep-top-btns">
          <SoundButton compact />
          <button className="icon-btn" aria-label={sim.paused ? '계속하기' : '일시정지'} onClick={() => !sim.result && sim.togglePause()}>
            <ItemIcon id={sim.paused ? 'ui-play' : 'ui-pause'} />
          </button>
        </div>
      </header>

      <div className="prep-stage">
        <div className="prep-canvas" ref={host} />
        {!ready && <div className="prep-loading">배가 기울고 있다…</div>}
        {room && sim.phase === 'run' && (
          <div className={`px-sign ${myWater > 0 ? 'wet' : ''}`}>
            {room.deck === 0 ? room.name : `${DECK_NAMES[room.deck]} · ${room.name}`}
            {myWater >= 1 ? ' · 🌊 잠겼다! 위로!' : myWater > 0 ? ' · 🌊 물이 차오른다' : ''}
          </div>
        )}

        <div className="px-bottom" ref={bottomRef}>
          {dialog && <DialogBox key={dialog.id} {...dialog} />}
          {menu && !menu.hideBox && <MenuBox menu={menu} cursor={cur} setCursor={setCursor} />}
        </div>

        {sim.paused && <div className="prep-dim" />}

        {sim.result && (
          <div className="overlay overlay-center overlay-dim">
            <div className={`result-card ${sim.result.boarded ? 'ok' : 'bad'}`}>
              <div className="result-stamp">{sim.result.boarded ? '탈출 성공!' : '표류…'}</div>
              {sim.result.boarded ? (
                <>
                  <h3>
                    <ItemIcon id="ui-lifebuoy" /> 구명보트 탑승! <small>남은 시간 {sim.result.timeLeft.toFixed(1)}초</small>
                  </h3>
                  <p className="small">
                    비상 보관함: <b>{bonusText(boardingBonus(sim.result.timeLeft))}</b>
                    {bonusText(boardingBonus(sim.result.timeLeft)) === '없음' && ' — 너무 늦게 탔다'}
                  </p>
                </>
              ) : (
                <>
                  <h3><ItemIcon id="ui-tide" /> 구명보트를 놓쳤다…</h3>
                  <p className="small">바다로 뛰어들었다. 부상을 입고 섬 반대편 해변에 떠밀려 간다.</p>
                  {sim.result.lost.length > 0 && (
                    <p className="small bad">잃어버린 물건: {sim.result.lost.map((id) => content.itemMap[id]?.name ?? id).join(', ')}</p>
                  )}
                </>
              )}
              <div className="result-bag">
                {Array.from({ length: BAG_SIZE }).map((_, i) => {
                  const id = sim.result!.bag[i];
                  return (
                    <div key={i} className={`bag-slot ${id ? '' : 'empty'}`}>
                      <span className="bag-art">{id && <ItemIcon id={id} />}</span>
                      <small>{id ? content.itemMap[id]?.name : '빈 칸'}</small>
                    </div>
                  );
                })}
              </div>
              <p className="muted small">
                뒤진 곳 {sim.result.searchedCount}군데 · 들어가 본 방 {sim.result.roomsVisited}/{sim.result.roomsTotal}
              </p>
              <button className="btn btn-primary btn-big" onClick={() => onDone(sim.result!)}>
                섬으로 → <span className="key-hint">{touch ? 'Ⓐ' : 'Space'}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      <footer className="prep-bottom">
        <div className="bag-wrap">
          <div className="bag-head">
            <b><ItemIcon id="ui-bag" size={18} /> 가방</b>
            <span>
              {sim.bag.length}/{BAG_SIZE}
            </span>
            {sim.heavyCount > 0 && <span className="chip chip-warn">무거움 ×{sim.heavyCount} · 느려짐</span>}
          </div>
          <div className="bag">
            {Array.from({ length: BAG_SIZE }).map((_, i) => {
              const id = sim.bag[i];
              return (
                <button
                  key={i}
                  className={`bag-slot ${id ? '' : 'empty'} ${inspect === i ? 'inspect' : ''}`}
                  {...tap(() => id && !sim.result && setInspect(inspect === i ? null : i))}
                  aria-label={id ? content.itemMap[id]?.name : '빈 칸'}
                >
                  <span className="bag-art">{id && <ItemIcon id={id} />}</span>
                  <small>{id ? content.itemMap[id]?.name : `${i + 1}`}</small>
                </button>
              );
            })}
          </div>
        </div>

        <div className="pad">
          <Stick onDir={onStick} />
          <div className="ab">
            <button className="ab-btn b" aria-label="B 취소" {...press(pressB)}>
              B
            </button>
            <button className={`ab-btn a ${menu || (ctxAction.kind !== 'none' && ctxAction.kind !== 'empty') ? 'ready' : ''}`} aria-label={ctxAction.label || 'A 행동'} {...press(pressA)}>
              A
            </button>
          </div>
        </div>
        <div className="keys-help">
          {sim.free ? (
            <>
              <span>
                <kbd>←↑↓→</kbd> 이동
              </span>
              <span>
                <kbd>↑</kbd> 사다리 타기
              </span>
            </>
          ) : (
            <>
              <span>
                <kbd>←→</kbd> 이동
              </span>
              <span>
                <kbd>↑↓</kbd> 사다리
              </span>
            </>
          )}
          <span>
            <kbd>Space</kbd>
            <kbd>Z</kbd> 결정·뒤지기
          </span>
          <span>
            <kbd>Esc</kbd>
            <kbd>X</kbd> 취소
          </span>
          <span>
            <kbd>P</kbd> 일시정지
          </span>
        </div>
      </footer>
    </div>
  );
}
