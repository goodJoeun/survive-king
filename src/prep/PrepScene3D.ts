/**
 * 준비 단계 3D 렌더러 (Three.js). 앞벽을 떼어 낸 배 단면 디오라마 + 주인공을 따라가는 카메라.
 * 2D PrepScene과 같은 자리에 갈아 끼운다: 규칙은 PrepSim, 메뉴·대화창은 React HUD(PrepUi) 그대로다.
 * 걷는 줄·사다리·칸 좌표가 2D와 똑같아서 어느 쪽으로 해도 판의 결과(시간·침수·가방)가 같다.
 *
 * 좌표: 칸 (x, y) → 월드 X = x, Y = -y (칸 y는 아래로 커진다). 잘라 낸 앞면이 z = 0, 뒷벽이 z = -DEPTH.
 * 그림은 2D와 같은 도트 원본을 쓴다: 뒷벽·선체 단면은 2D 배 그림 그대로, 가구·주인공·물건은 도트를 두께 있게 뽑아낸다.
 */
import * as THREE from 'three';
import { ITEM_ART_IDS, ITEM_ICON_SIZE, itemSprite } from '../art/itemArt';
import type { Dir, PrepSim } from './prepSim';
import type { PrepRenderer, PrepUi } from './prepUi';
import { ART, PLAYER_H, PLAYER_W, drawBoat, drawBubble, drawFurniture, drawPlayerFrames, drawShipBase } from './pixelArt';
import { CONTAINERS, type ContainerKind, DECK_NAMES, type Furniture, H, T, W, WALK_ROWS, WATERLINE } from './shipGen';

/** 배 안쪽 깊이 (칸) */
const DEPTH = 3;
/** 주인공이 걷고 사다리를 타는 줄의 z */
const LANE_Z = -1.15;
/** 뒷벽에 붙은 가구의 두께 */
const FURN_DEPTH = 0.9;
/** 따라가기 중 아래 대화창이 가릴 수 있는 높이 어림값(px). 2D와 같다 */
const DIALOG_ESTIMATE = 150;
const FOV = 30;
/** 도트 한 점의 크기 (칸) */
const PX = 1 / ART;

/** 노을 하늘 (위 → 수평선) — 2D와 같은 색 */
const SKY = ['#2b2a5a', '#3a3874', '#51428a', '#6e4a98', '#9a5294', '#c25a86', '#e0706e', '#f28f5e', '#fab463', '#ffd88a'];
/** 바다 (수면 → 깊은 곳) */
const SEA = ['#2a6496', '#225886', '#1b4b75', '#153e63', '#103251'];

/** 레이어: 0 = 두 카메라 모두, 1 = 미니맵만, 2 = 큰 화면만 */
const L_MINI = 1;
const L_MAIN = 2;

type V3 = [number, number, number];
/** [왼쪽 u, 아래 v, 오른쪽 u, 위 v] */
type UV = [number, number, number, number];
type Face = 'front' | 'back' | 'top' | 'bottom' | 'left' | 'right';

/** 네모 면을 모아 한 덩어리 도형으로 만든다 */
class Quads {
  private pos: number[] = [];
  private nor: number[] = [];
  private uv: number[] = [];
  private col: number[] = [];
  private idx: number[] = [];

  /** a·b·c·d: 바깥에서 봤을 때 왼아래·오른아래·오른위·왼위 */
  add(a: V3, b: V3, c: V3, d: V3, n: V3, uv?: UV, color?: THREE.Color) {
    const i = this.pos.length / 3;
    this.pos.push(...a, ...b, ...c, ...d);
    for (let k = 0; k < 4; k++) this.nor.push(...n);
    if (uv) {
      const [u0, v0, u1, v1] = uv;
      this.uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
    }
    if (color) for (let k = 0; k < 4; k++) this.col.push(color.r, color.g, color.b);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }

  /** 상자. paint가 null을 돌려주는 면은 만들지 않는다 */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, paint: (f: Face) => { uv?: UV; color?: THREE.Color } | null) {
    const faces: [Face, V3, V3, V3, V3, V3][] = [
      ['front', [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]],
      ['back', [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1]],
      ['top', [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0]],
      ['bottom', [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0]],
      ['left', [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0]],
      ['right', [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0]],
    ];
    for (const [f, a, b, c, d, n] of faces) {
      const p = paint(f);
      if (p) this.add(a, b, c, d, n, p.uv, p.color);
    }
  }

  get empty() {
    return this.idx.length === 0;
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    if (this.uv.length) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if (this.col.length) g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

const srgb = (hex: string) => new THREE.Color().setStyle(hex, THREE.SRGBColorSpace);

function pixelTex(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestMipmapLinearFilter;
  t.anisotropy = 4;
  return t;
}

/** 위 → 아래 색 띠 (하늘·바다) */
function bandTex(colors: string[], h = 64): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1;
  c.height = h;
  const ctx = c.getContext('2d')!;
  colors.forEach((col, i) => {
    ctx.fillStyle = col;
    ctx.fillRect(0, Math.floor((i * h) / colors.length), 1, Math.ceil(h / colors.length) + 1);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  return t;
}

// ─────────────── 도트 그림을 두께 있게 뽑기 ───────────────

interface Cutout {
  /** 앞·뒤 판 (도트 그림 그대로) */
  planes: THREE.BufferGeometry;
  /** 옆면 (도트 색) */
  sides: THREE.BufferGeometry;
  w: number;
  h: number;
}

/** 도트 그림을 두께 depth만큼 뽑는다. 왼아래가 (0,0), 가운데 z가 0. px = 도트 한 점의 크기 */
function cutout(c: HTMLCanvasElement, depth: number, px: number): Cutout {
  const w = c.width;
  const h = c.height;
  const data = c.getContext('2d')!.getImageData(0, 0, w, h).data;
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && data[(y * w + x) * 4 + 3] > 127;
  const W_ = w * px;
  const H_ = h * px;
  const z0 = -depth / 2;
  const z1 = depth / 2;
  const planes = new Quads();
  planes.add([0, 0, z1], [W_, 0, z1], [W_, H_, z1], [0, H_, z1], [0, 0, 1], [0, 0, 1, 1]);
  planes.add([W_, 0, z0], [0, 0, z0], [0, H_, z0], [W_, H_, z0], [0, 0, -1], [1, 0, 0, 1]);
  const sides = new Quads();
  const color = new THREE.Color();
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!solid(x, y)) continue;
      const i = (y * w + x) * 4;
      color.setRGB(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255, THREE.SRGBColorSpace);
      const X0 = x * px;
      const X1 = X0 + px;
      const Y1 = (h - y) * px;
      const Y0 = Y1 - px;
      sides.box(X0, Y0, z0, X1, Y1, z1, (f) => {
        if (f === 'front' || f === 'back') return null;
        const open = f === 'left' ? !solid(x - 1, y) : f === 'right' ? !solid(x + 1, y) : f === 'top' ? !solid(x, y - 1) : !solid(x, y + 1);
        return open ? { color } : null;
      });
    }
  }
  return { planes: planes.geometry(), sides: sides.geometry(), w: W_, h: H_ };
}

/** 뽑아 낸 그림 한 벌. 재질은 따로 둬서 가구마다 '뒤져 봄' 색을 입힐 수 있게 한다 */
function cutoutMesh(cut: Cutout, tex: THREE.Texture): { obj: THREE.Group; mats: THREE.MeshLambertMaterial[] } {
  const face = new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5 });
  const side = new THREE.MeshLambertMaterial({ vertexColors: true });
  const obj = new THREE.Group();
  for (const [g, m] of [
    [cut.planes, face],
    [cut.sides, side],
  ] as const) {
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    obj.add(mesh);
  }
  return { obj, mats: [face, side] };
}

// ─────────────── 화면 위 이름표 (HTML) ───────────────

/** 이름표의 어느 점을 3D 자리에 맞출지: 아래 가운데 · 왼위 · 왼쪽 가운데 · 오른쪽 가운데 */
type Anchor = 'bc' | 'tl' | 'ml' | 'mr';
const ANCHOR: Record<Anchor, string> = { bc: 'translate(-50%, -100%)', tl: '', ml: 'translate(0, -50%)', mr: 'translate(-100%, -50%)' };

interface Label {
  el: HTMLDivElement;
  pos: THREE.Vector3;
  on: boolean;
  text: string;
  anchor: Anchor;
}

class Labels {
  readonly root: HTMLDivElement;
  private list: Label[] = [];
  private v = new THREE.Vector3();

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'p3-labels';
    parent.appendChild(this.root);
  }

  make(text: string, cls: string, anchor: Anchor = 'bc'): Label {
    const el = document.createElement('div');
    el.className = `p3-label ${cls}`;
    el.textContent = text;
    el.style.visibility = 'hidden';
    this.root.appendChild(el);
    const l: Label = { el, pos: new THREE.Vector3(), on: false, text, anchor };
    this.list.push(l);
    return l;
  }

  static show(l: Label, on: boolean) {
    if (l.on === on) return;
    l.on = on;
    l.el.style.visibility = on ? 'visible' : 'hidden';
  }

  static text(l: Label, s: string) {
    if (l.text === s) return;
    l.text = s;
    l.el.textContent = s;
  }

  /** 켜진 이름표를 3D 자리에서 화면 자리로 옮긴다 */
  place(cam: THREE.Camera, w: number, h: number) {
    for (const l of this.list) {
      if (!l.on) continue;
      this.v.copy(l.pos).project(cam);
      if (this.v.z > 1) {
        l.el.style.transform = 'translate(-9999px, 0)';
        continue;
      }
      const x = Math.round(((this.v.x + 1) / 2) * w);
      const y = Math.round(((1 - this.v.y) / 2) * h);
      l.el.style.transform = `translate(${x}px, ${y}px) ${ANCHOR[l.anchor]}`;
    }
  }
}

// ─────────────── 씬 ───────────────

const CAPTURE = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']);
const KEYS: Record<string, string> = {
  ArrowUp: 'UP',
  ArrowDown: 'DOWN',
  ArrowLeft: 'LEFT',
  ArrowRight: 'RIGHT',
  KeyW: 'W',
  KeyA: 'A',
  KeyS: 'S',
  KeyD: 'D',
  Space: 'SPACE',
  KeyE: 'E',
  Enter: 'ENTER',
  NumpadEnter: 'ENTER',
  KeyZ: 'Z',
  KeyX: 'X',
  KeyP: 'P',
  Escape: 'ESC',
  Backspace: 'BACKSPACE',
};

interface FurnView {
  f: Furniture;
  obj: THREE.Group;
  mats: THREE.MeshLambertMaterial[];
  label: Label;
  bubble?: THREE.Sprite;
  /** 앞면 z */
  front: number;
}

interface FloodView {
  deck: number;
  x0: number;
  x1: number;
  bottom: number;
  body: THREE.Mesh;
  surf: THREE.Mesh;
  marks: THREE.Mesh[];
}

class PrepView3D implements PrepRenderer {
  private sim: PrepSim;
  private ui: PrepUi;
  private host: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private cam: THREE.PerspectiveCamera;
  private mini: THREE.OrthographicCamera;
  private labels: Labels;
  private sun!: THREE.DirectionalLight;
  private skyTex!: THREE.Texture;
  private seaTex!: THREE.CanvasTexture;
  private clouds: THREE.Mesh[] = [];
  private smoke: THREE.Mesh[] = [];
  private furn = new Map<number, FurnView>();
  private items = new Map<number, THREE.Group>();
  private itemCuts = new Map<string, { cut: Cutout; tex: THREE.Texture }>();
  private player!: THREE.Group;
  private frames: THREE.Group[] = [];
  private climbFrame!: THREE.Group;
  private playerShadow!: THREE.Mesh;
  private curtains = new Map<string, THREE.Mesh>();
  private roomLabels = new Map<string, Label>();
  private floods: FloodView[] = [];
  private steps: THREE.Mesh[] = [];
  private stepGeo = new THREE.PlaneGeometry(0.2, 0.13).rotateX(-Math.PI / 2);
  private stepMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75 });
  private brackets!: THREE.Group;
  private arrow!: THREE.Mesh;
  private arrowEdge!: THREE.Mesh;
  private marker!: THREE.Mesh;
  private guideRing!: THREE.Mesh;
  private youTag!: Label;
  private guideText!: Label;
  private edgeText!: Label;
  private bar!: Label;
  private barFill!: HTMLElement;
  private pickables: THREE.Object3D[] = [];
  private raycaster = new THREE.Raycaster();

  private raf = 0;
  private last = 0;
  private time0 = 0;
  private alive = true;
  private width = 1;
  private height = 1;
  private ro: ResizeObserver;

  // 입력
  private down = new Set<string>();
  private just = new Set<string>();
  private lastDir: Dir | null = null;
  private drag: { x: number; pan: number } | null = null;
  private manualPanUntil = 0;
  private panX = W / 2;

  // 카메라
  private target = new THREE.Vector3(W / 2, -H / 2, 0);
  private visH = 24;
  private pitch = 0.17;
  private yaw = 0.1;
  private angle = 0;
  private shakeUntil = 0;
  private shakeAmp = 0;
  private started = false;

  // 연출 상태
  private stepCount = 0;
  private lastTile = '';
  private lastAlarm = 99;
  private sunkCount = 0;
  private bracketFid = -1;

  constructor(host: HTMLElement, sim: PrepSim, ui: PrepUi) {
    this.host = host;
    this.sim = sim;
    this.ui = ui;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.autoClear = false;
    host.appendChild(this.renderer.domElement);
    this.labels = new Labels(host);

    this.cam = new THREE.PerspectiveCamera(FOV, 1, 0.5, 900);
    this.cam.layers.enable(L_MAIN);
    this.mini = new THREE.OrthographicCamera(-1, W + 1, 1, -(H + 1), 0.1, 200);
    this.mini.position.set(0, 0, 60);
    this.mini.layers.enable(L_MINI);

    this.build();
    this.bindInput();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.resize();
    this.raf = requestAnimationFrame(this.frame);
  }

  // ─────────── 만들기 ───────────

  private build() {
    const sim = this.sim;
    const layout = sim.layout;
    const scene = this.scene;

    // 하늘과 빛: 뱃머리 너머 노을에서 비스듬히 들어오는 햇빛 + 하늘빛
    this.skyTex = bandTex(SKY, 128);
    scene.background = this.skyTex;
    scene.fog = new THREE.Fog(srgb('#f2a070'), 180, 520);
    scene.add(new THREE.HemisphereLight(srgb('#ffe2c4'), srgb('#3a4466'), 1.35));
    const sun = new THREE.DirectionalLight(srgb('#fff0d8'), 2.1);
    sun.position.set(W / 2 + 14, -H / 2 + 13, 42);
    sun.target.position.set(W / 2, -H / 2, -DEPTH / 2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -28, right: 28, top: 16, bottom: -16, near: 1, far: 120 });
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;
    scene.add(sun, sun.target);
    this.sun = sun;

    this.buildSea();
    this.buildShip();
    this.buildFunnel();
    this.buildLadders();

    // 가구 + 구명보트
    const cuts = new Map<string, { cut: Cutout; tex: THREE.Texture }>();
    const bubbleTex = pixelTex(drawBubble());
    for (const f of layout.furniture) {
      const boat = f.kind === 'boat';
      const depth = boat ? 1.35 : FURN_DEPTH;
      let c = cuts.get(f.kind);
      if (!c) {
        const canvas = boat ? drawBoat() : drawFurniture(f.kind as Exclude<ContainerKind, 'boat'>, CONTAINERS[f.kind].w, CONTAINERS[f.kind].h);
        c = { cut: cutout(canvas, depth, PX), tex: pixelTex(canvas) };
        cuts.set(f.kind, c);
      }
      const { obj, mats } = cutoutMesh(c.cut, c.tex);
      const z = -DEPTH + 0.06 + depth / 2;
      obj.position.set(f.x, -(f.y + 1), z);
      obj.userData.fid = f.fid;
      scene.add(obj);
      this.pickables.push(obj);
      const front = z + depth / 2;
      const label = this.labels.make(boat ? '🛟 구명보트' : CONTAINERS[f.kind].label, boat ? 'boat' : 'small');
      label.pos.set(f.x + f.w / 2, -(f.y - f.h + 1) + (boat ? 0.05 : 0.08), front);
      const view: FurnView = { f, obj, mats, label, front };
      if (!boat) {
        const b = new THREE.Sprite(new THREE.SpriteMaterial({ map: bubbleTex }));
        b.scale.set(9 / 16, 11 / 16, 1);
        b.layers.set(L_MAIN);
        b.visible = false;
        scene.add(b);
        view.bubble = b;
      }
      this.furn.set(f.fid, view);
    }

    // 주인공 (옆모습 3장 + 사다리 타는 뒷모습)
    const pf = drawPlayerFrames();
    this.player = new THREE.Group();
    for (const c of [...pf.side, pf.climb]) {
      const { obj } = cutoutMesh(cutout(c, 0.24, PX), pixelTex(c));
      obj.position.x = -(PLAYER_W * PX) / 2;
      obj.visible = false;
      this.player.add(obj);
      this.frames.push(obj);
    }
    this.climbFrame = this.frames.pop()!;
    this.player.position.z = LANE_Z;
    scene.add(this.player);
    this.playerShadow = this.blob(0.7, 0.32);
    scene.add(this.playerShadow);

    // 안 가 본 방을 가리는 막 + 방 이름표 + 탭용 뒷판
    const dots = document.createElement('canvas');
    dots.width = dots.height = 16;
    const dctx = dots.getContext('2d')!;
    dctx.fillStyle = '#0b0f16';
    dctx.fillRect(0, 0, 16, 16);
    dctx.fillStyle = '#20252d';
    dctx.fillRect(6, 6, 2, 2);
    const dotTex = pixelTex(dots);
    dotTex.wrapS = dotTex.wrapT = THREE.RepeatWrapping;
    const curtainMat = new THREE.MeshBasicMaterial({ map: dotTex, transparent: true, opacity: 0.9, fog: false });
    const pickMat = new THREE.MeshBasicMaterial({ visible: false });
    for (const r of layout.rooms) {
      const w = r.x1 - r.x0 + 1;
      const h = r.y1 - r.y0 + 1;
      const g = new THREE.PlaneGeometry(w, h);
      const uv = g.getAttribute('uv') as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * h);
      const curtain = new THREE.Mesh(g, curtainMat);
      curtain.position.set(r.x0 + w / 2, -(r.y0 + h / 2), 0.03);
      curtain.renderOrder = 5;
      scene.add(curtain);
      this.curtains.set(r.key, curtain);
      const pick = new THREE.Mesh(new THREE.PlaneGeometry(w, h), pickMat);
      pick.position.set(r.x0 + w / 2, -(r.y0 + h / 2), -DEPTH + 0.02);
      scene.add(pick);
      this.pickables.push(pick);
      const lbl = this.labels.make(r.name, 'room', 'tl');
      lbl.pos.set(r.x0 + 0.12, -r.y0 - 0.08, 0.05);
      this.roomLabels.set(r.key, lbl);
    }

    // 차오르는 물 (층마다)
    const waterMat = new THREE.MeshLambertMaterial({ color: srgb('#2f7fc0'), transparent: true, opacity: 0.5, depthWrite: false });
    const surfMat = new THREE.MeshLambertMaterial({ color: srgb('#bfe4f7'), transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide });
    const markMat = new THREE.MeshBasicMaterial({ color: srgb('#d2402e') });
    for (const fl of sim.floods) {
      const rooms = layout.rooms.filter((r) => r.deck === fl.deck);
      if (!rooms.length) continue;
      const x0 = Math.min(...rooms.map((r) => r.x0)) - 1;
      const x1 = Math.max(...rooms.map((r) => r.x1)) + 2;
      const bottom = -(WALK_ROWS[fl.deck] + 1);
      const body = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1).translate(0.5, 0.5, 0.5), waterMat);
      body.position.set(x0, bottom, -DEPTH);
      body.scale.set(x1 - x0, 0.001, DEPTH + 0.02);
      body.visible = false;
      body.renderOrder = 4;
      const segs = Math.max(4, Math.round((x1 - x0) * 1.5));
      const surf = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, DEPTH, segs, 1).rotateX(-Math.PI / 2), surfMat);
      surf.position.set((x0 + x1) / 2, bottom, -DEPTH / 2);
      surf.visible = false;
      surf.renderOrder = 4;
      const marks: THREE.Mesh[] = [];
      for (const l of layout.ladders) {
        if (l.bottom !== fl.deck) continue;
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.12, 0.8), markMat);
        m.position.set(l.x + 0.5, -(WALK_ROWS[l.top] + 1) + 0.06, LANE_Z);
        m.visible = false;
        marks.push(m);
        scene.add(m);
      }
      scene.add(body, surf);
      this.floods.push({ deck: fl.deck, x0, x1, bottom, body, surf, marks });
    }

    // 고른 가구의 모서리 괄호
    this.brackets = new THREE.Group();
    const bm = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false });
    for (let i = 0; i < 8; i++) this.brackets.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.06), bm));
    this.brackets.visible = false;
    this.brackets.layers.set(L_MAIN);
    this.brackets.children.forEach((c) => c.layers.set(L_MAIN));
    scene.add(this.brackets);

    // 다음 목표 화살표 (큰 화면) + 미니맵 고리
    const arrowGeo = new THREE.ConeGeometry(0.34, 0.5, 4).rotateY(Math.PI / 4);
    this.arrow = new THREE.Mesh(arrowGeo, new THREE.MeshBasicMaterial({ color: 0xffd84d, fog: false }));
    this.arrowEdge = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.66, 4).rotateY(Math.PI / 4), new THREE.MeshBasicMaterial({ color: 0x231d17, fog: false, side: THREE.BackSide }));
    this.arrow.add(this.arrowEdge);
    this.arrow.layers.set(L_MAIN);
    this.arrowEdge.layers.set(L_MAIN);
    this.arrow.visible = false;
    scene.add(this.arrow);
    this.marker = new THREE.Mesh(new THREE.RingGeometry(0.75, 1.25, 24), new THREE.MeshBasicMaterial({ color: 0xffd84d, transparent: true, fog: false }));
    this.marker.layers.set(L_MINI);
    this.marker.position.z = 1;
    this.guideRing = new THREE.Mesh(new THREE.RingGeometry(1.15, 1.5, 24), new THREE.MeshBasicMaterial({ color: 0xffd84d, transparent: true, fog: false }));
    this.guideRing.layers.set(L_MINI);
    this.guideRing.position.z = 1;
    scene.add(this.marker, this.guideRing);

    this.youTag = this.labels.make('나', 'you');
    this.guideText = this.labels.make('', 'guide');
    this.edgeText = this.labels.make('', 'edge');
    this.bar = this.labels.make('', 'bar');
    this.barFill = document.createElement('i');
    this.bar.el.appendChild(this.barFill);
  }

  /** 바닥에 까는 동그란 그림자 */
  private blob(w: number, d: number): THREE.Mesh {
    const m = new THREE.Mesh(new THREE.CircleGeometry(0.5, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false }));
    m.scale.set(w, 1, d);
    m.renderOrder = 2;
    return m;
  }

  /** 바다: 배 뒤로 펼쳐진 수면 + 잘라 낸 앞면의 바닷속 단면 */
  private buildSea() {
    const scene = this.scene;
    const tiles = this.sim.layout.tiles;
    // 수면 물결 무늬
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = SEA[0];
    ctx.fillRect(0, 0, 32, 32);
    ctx.fillStyle = '#3b78a8';
    ctx.fillRect(3, 6, 9, 1);
    ctx.fillRect(18, 20, 7, 1);
    ctx.fillStyle = '#9fd2ee';
    ctx.fillRect(20, 9, 5, 1);
    ctx.fillRect(5, 25, 4, 1);
    this.seaTex = pixelTex(c);
    this.seaTex.wrapS = this.seaTex.wrapT = THREE.RepeatWrapping;
    const seaMat = new THREE.MeshLambertMaterial({ map: this.seaTex });
    const surface = (x0: number, x1: number, z0: number, z1: number, rep: number) => {
      const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2);
      const uv = g.getAttribute('uv') as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, ((uv.getX(i) * (x1 - x0) + x0) / rep), (uv.getY(i) * (z1 - z0) + z0) / rep);
      const m = new THREE.Mesh(g, seaMat);
      m.position.set((x0 + x1) / 2, -WATERLINE, (z0 + z1) / 2);
      m.receiveShadow = true;
      m.layers.set(L_MAIN);
      scene.add(m);
    };
    // 배가 차지한 자리(물에 잠긴 층 안쪽)만 비워 둔다: 사다리 구멍으로 바닷물이 보이지 않게
    const row = Math.floor(WATERLINE);
    let hl = W;
    let hr = -1;
    for (let x = 0; x < W; x++) {
      if (tiles[row * W + x] !== T.Out) {
        hl = Math.min(hl, x);
        hr = Math.max(hr, x);
      }
    }
    surface(-500, 560, -700, -DEPTH, 4);
    surface(-500, hl, -DEPTH, 0, 4);
    surface(hr + 1, 560, -DEPTH, 0, 4);

    // 앞 단면: 선체 바깥만 바다색 띠
    const deep = -(H + 14);
    const band = bandTex(SEA, 64);
    const front = new Quads();
    const vOf = (y: number) => 1 - Math.min(1, Math.max(0, (-WATERLINE - y) / (-WATERLINE - deep)));
    const rect = (x0: number, x1: number, y0: number, y1: number) => {
      if (x1 <= x0) return;
      front.add([x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0], [0, 0, 1], [0.5, vOf(y0), 0.5, vOf(y1)]);
    };
    for (let y = row; y < H; y++) {
      let l = W;
      let r = -1;
      for (let x = 0; x < W; x++) {
        if (tiles[y * W + x] !== T.Out) {
          l = Math.min(l, x);
          r = Math.max(r, x);
        }
      }
      const top = y === row ? -WATERLINE : -y;
      if (r < 0) rect(-500, 560, -(y + 1), top);
      else {
        rect(-500, l, -(y + 1), top);
        rect(r + 1, 560, -(y + 1), top);
      }
    }
    rect(-500, 560, -200, -H);
    const sea = new THREE.Mesh(front.geometry(), new THREE.MeshBasicMaterial({ map: band, fog: false }));
    sea.layers.set(L_MAIN);
    scene.add(sea);

    // 수평선에 걸린 해 (뱃머리 너머), 구름
    const sunDisk = new THREE.Mesh(new THREE.CircleGeometry(26, 40), new THREE.MeshBasicMaterial({ color: srgb('#fff2c4'), fog: false }));
    sunDisk.position.set(W + 70, -WATERLINE + 6, -600);
    sunDisk.layers.set(L_MAIN);
    scene.add(sunDisk);
    const cloudMat = new THREE.MeshBasicMaterial({ color: srgb('#ffe3c8'), transparent: true, opacity: 0.6, fog: false });
    for (let i = 0; i < 9; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(16 + (i % 3) * 9, 1.6, 1), cloudMat);
      const top = new THREE.Mesh(new THREE.BoxGeometry(7 + (i % 2) * 5, 1.4, 1), cloudMat);
      top.position.set(-2, 1.3, 0);
      m.add(top);
      m.position.set(i * 37 - 60, 8 + (i % 4) * 7, -260 - (i % 3) * 60);
      m.layers.set(L_MAIN);
      top.layers.set(L_MAIN);
      scene.add(m);
      this.clouds.push(m);
    }
  }

  /** 선체·바닥판(2D 배 그림을 앞 단면에 그대로), 뒷벽, 칸막이 */
  private buildShip() {
    const layout = this.sim.layout;
    const { tiles } = layout;
    const at = (x: number, y: number) => (x < 0 || y < 0 || x >= W || y >= H ? T.Out : tiles[y * W + x]);
    const base = drawShipBase(layout, false);
    const tex = pixelTex(base);
    const TW = W * ART;
    const TH = H * ART;
    /** 배 그림의 한 부분 (도트 좌표) */
    const rectUV = (px0: number, py0: number, px1: number, py1: number): UV => [px0 / TW, 1 - py1 / TH, px1 / TW, 1 - py0 / TH];
    const shipMat = new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5 });

    // 뒷벽: 방 벽지·창·문틀 그림 그대로
    const back = new THREE.Mesh(new THREE.PlaneGeometry(W, H), shipMat);
    back.position.set(W / 2, -H / 2, -DEPTH);
    back.receiveShadow = true;
    this.scene.add(back);
    this.pickables.push(back);

    // 선체·바닥판: 칸마다 상자. 앞면은 2D 그림, 윗면·옆면은 그 칸 가장자리 색을 늘인다
    const solids = new Quads();
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (at(x, y) !== T.Hull) continue;
        const ox = x * ART;
        const oy = y * ART;
        solids.box(x, -(y + 1), -DEPTH, x + 1, -y, 0, (f) => {
          switch (f) {
            case 'front':
              return { uv: rectUV(ox, oy, ox + ART, oy + ART) };
            case 'back':
              return null;
            case 'top':
              return at(x, y - 1) === T.Hull ? null : { uv: rectUV(ox, oy + 1, ox + ART, oy + 3) };
            case 'bottom':
              return at(x, y + 1) === T.Hull ? null : { uv: rectUV(ox, oy + 13, ox + ART, oy + 15) };
            case 'left':
              return at(x - 1, y) === T.Hull ? null : { uv: rectUV(ox, oy, ox + 2, oy + ART) };
            case 'right':
              return at(x + 1, y) === T.Hull ? null : { uv: rectUV(ox + ART - 2, oy, ox + ART, oy + ART) };
          }
        });
      }
    }
    const hull = new THREE.Mesh(solids.geometry(), new THREE.MeshLambertMaterial({ map: tex }));
    hull.castShadow = true;
    hull.receiveShadow = true;
    this.scene.add(hull);
    this.pickables.push(hull);

    // 칸막이: 위 한 칸은 깊이 끝까지, 아래 두 칸(문)은 뒤쪽 벽과 앞쪽 문설주만 남겨 주인공이 지나간다
    const walls = new Quads();
    const isOpen = (x: number, y: number) => {
      const k = layout.roomOf[y * W + x];
      return !!k && !!layout.rooms.find((r) => r.key === k)?.open;
    };
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const t = at(x, y);
        if (t !== T.Wall && t !== T.Door && t !== T.DoorTop) continue;
        const ext = isOpen(x - 1, y) || isOpen(x + 1, y);
        const side = srgb(ext ? '#e4e0d4' : '#3d3340');
        const face = srgb(ext ? '#f3f0e6' : '#5a4e5e');
        const top = srgb(ext ? '#c9c3b4' : '#2a2531');
        const paint = (f: Face) => (f === 'back' ? null : { color: f === 'front' ? face : f === 'top' || f === 'bottom' ? top : side });
        const x0 = x + 0.36;
        const x1 = x + 0.64;
        if (t === T.Wall) walls.box(x0, -(y + 1), -DEPTH, x1, -y, 0, paint);
        else {
          walls.box(x0, -(y + 1), -DEPTH, x1, -y, LANE_Z - 0.6, paint);
          walls.box(x0, -(y + 1), -0.24, x1, -y, 0, paint);
        }
      }
    }
    if (!walls.empty) {
      const m = new THREE.Mesh(walls.geometry(), new THREE.MeshLambertMaterial({ vertexColors: true }));
      m.castShadow = true;
      m.receiveShadow = true;
      this.scene.add(m);
      this.pickables.push(m);
    }

    // 바깥 갑판 앞 난간 (낮게)
    const deck = layout.rooms.find((r) => r.open);
    if (deck) {
      const rail = new Quads();
      const white = srgb('#f3f0e6');
      const floor = -(deck.y1 + 1);
      const z = -0.12;
      rail.box(deck.x0, floor + 0.62, z - 0.05, deck.x1 + 1, floor + 0.68, z + 0.05, () => ({ color: white }));
      rail.box(deck.x0, floor + 0.32, z - 0.03, deck.x1 + 1, floor + 0.36, z + 0.03, () => ({ color: white }));
      for (let x = deck.x0; x <= deck.x1 + 1; x += 1) rail.box(x - 0.03, floor, z - 0.03, x + 0.03, floor + 0.68, z + 0.03, () => ({ color: white }));
      const m = new THREE.Mesh(rail.geometry(), new THREE.MeshLambertMaterial({ vertexColors: true }));
      m.castShadow = true;
      this.scene.add(m);
    }
  }

  /** 굴뚝과 연기 */
  private buildFunnel() {
    const fx = this.sim.layout.funnelX + 1.5;
    const floor = -(WALK_ROWS[0] + 1);
    const g = new THREE.Group();
    const part = (y0: number, y1: number, color: string, r0 = 1.05, r1 = 1.0) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, y1 - y0, 20), new THREE.MeshLambertMaterial({ color: srgb(color) }));
      m.position.y = (y0 + y1) / 2;
      m.castShadow = true;
      m.receiveShadow = true;
      g.add(m);
    };
    part(floor, -1.2, '#f3f0e6', 1.08, 1.02);
    part(-1.2, -1.0, '#2f4f6e', 1.02, 1.01);
    part(-1.0, -0.25, '#d9493a', 1.01, 0.98);
    part(-0.25, 0, '#2b2220', 0.98, 0.97);
    g.scale.z = 0.62;
    g.position.set(fx, 0, -DEPTH + 0.78);
    this.scene.add(g);
    const smokeMat = new THREE.MeshLambertMaterial({ color: srgb('#4a4450'), transparent: true, opacity: 0.5, flatShading: true, depthWrite: false });
    for (let i = 0; i < 6; i++) {
      const s = new THREE.Mesh(new THREE.IcosahedronGeometry(0.6, 0), smokeMat.clone());
      s.layers.set(L_MAIN);
      this.scene.add(s);
      this.smoke.push(s);
    }
  }

  /** 사다리: 주인공이 타는 줄 바로 뒤에 세우고, 위층 바닥 위로 손잡이를 내민다 */
  private buildLadders() {
    const q = new Quads();
    const rail = srgb('#9aa3a8');
    const rung = srgb('#c9d0d4');
    const z = LANE_Z - 0.3;
    for (const l of this.sim.layout.ladders) {
      const foot = -(WALK_ROWS[l.bottom] + 1);
      const head = -(WALK_ROWS[l.top] + 1);
      for (const rx of [0.16, 0.76]) q.box(l.x + rx, foot, z - 0.05, l.x + rx + 0.08, head + 0.7, z + 0.05, () => ({ color: rail }));
      for (let y = foot + 0.25; y < head + 0.05; y += 0.27) q.box(l.x + 0.2, y, z - 0.03, l.x + 0.8, y + 0.06, z + 0.03, () => ({ color: rung }));
    }
    if (q.empty) return;
    const m = new THREE.Mesh(q.geometry(), new THREE.MeshLambertMaterial({ vertexColors: true }));
    m.castShadow = true;
    this.scene.add(m);
  }

  private itemMesh(id: string): THREE.Group {
    const key = ITEM_ART_IDS.includes(id) ? id : 'unknown';
    let c = this.itemCuts.get(key);
    if (!c) {
      const canvas = itemSprite(key);
      const px = 0.75 / ITEM_ICON_SIZE;
      c = { cut: cutout(canvas, 0.12, px), tex: pixelTex(canvas) };
      this.itemCuts.set(key, c);
    }
    const { obj } = cutoutMesh(c.cut, c.tex);
    obj.children.forEach((ch) => (ch.position.x = -c.cut.w / 2));
    const g = new THREE.Group();
    g.add(obj);
    const shadow = this.blob(0.6, 0.22);
    shadow.name = 'shadow';
    g.add(shadow);
    return g;
  }

  // ─────────── 입력 ───────────

  private onKeyDown = (e: KeyboardEvent) => {
    const k = KEYS[e.code];
    if (!k) return;
    if (CAPTURE.has(e.code)) e.preventDefault();
    if (e.repeat) return;
    if (!this.down.has(k)) this.just.add(k);
    this.down.add(k);
  };
  private onKeyUp = (e: KeyboardEvent) => {
    const k = KEYS[e.code];
    if (k) this.down.delete(k);
  };
  private onBlur = () => this.down.clear();

  private onPointerDown = (e: PointerEvent) => {
    if (e.button > 0) return;
    // 메뉴가 열려 있어도 화면을 탭하면 메뉴를 닫고 그쪽으로 간다 (일시정지·결과 화면은 예외)
    if (this.ui.menuOpen() && !this.ui.dismissMenu()) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const mm = this.miniRect();
    if (!this.peek && x >= mm.x && y >= mm.y && x <= mm.x + mm.w && y <= mm.y + mm.h) return;
    if (this.peek) {
      this.drag = { x, pan: this.target.x };
      this.renderer.domElement.setPointerCapture?.(e.pointerId);
      return;
    }
    this.tap(x, y);
  };
  private onPointerMove = (e: PointerEvent) => {
    if (!this.drag) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const upp = this.visH / this.height;
    this.panX = this.drag.pan - (e.clientX - rect.left - this.drag.x) * upp;
    this.manualPanUntil = this.time0 + 5000;
  };
  private onPointerUp = () => (this.drag = null);

  private bindInput() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', this.onPointerDown);
    el.addEventListener('pointermove', this.onPointerMove);
    el.addEventListener('pointerup', this.onPointerUp);
    el.addEventListener('pointercancel', this.onPointerUp);
  }

  /** 탭한 자리를 칸으로: 가구·물건이면 그것, 아니면 맞은 면에서 바깥쪽으로 살짝 나간 칸 */
  private tap(x: number, y: number) {
    const ndc = new THREE.Vector2((x / this.width) * 2 - 1, -(y / this.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.cam);
    this.raycaster.layers.set(0);
    const targets = [...this.pickables, ...this.items.values(), ...[...this.curtains.values()].filter((c) => c.visible)];
    const hit = this.raycaster.intersectObjects(targets, true)[0];
    if (!hit) return;
    for (let o: THREE.Object3D | null = hit.object; o; o = o.parent) {
      if (o.userData.fid !== undefined) {
        const f = this.furn.get(o.userData.fid)?.f;
        if (f) this.sim.tapTile(f.x, f.y);
        return;
      }
      if (o.userData.uid !== undefined) {
        const it = this.sim.layout.floorItems.find((i) => i.uid === o!.userData.uid);
        if (it) this.sim.tapTile(it.x, it.y);
        return;
      }
    }
    const n = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : new THREE.Vector3(0, 0, 1);
    const p = hit.point.clone().addScaledVector(n, 0.02);
    this.sim.tapTile(Math.floor(p.x), Math.floor(-p.y));
  }

  private readKeys() {
    const d = this.down;
    const J = (k: string) => this.just.has(k);
    const up = J('UP') || J('W');
    const dn = J('DOWN') || J('S');
    const a = J('SPACE') || J('E') || J('ENTER') || J('Z');
    const b = J('ESC') || J('X') || J('BACKSPACE');
    const p = J('P');
    this.just.clear();

    if (this.ui.menuOpen()) {
      // 좌우 이동 키는 메뉴를 닫고 바로 걷는다 (위아래는 메뉴 커서)
      const sideways = d.has('LEFT') || d.has('RIGHT') || d.has('A') || d.has('D');
      if (!(sideways && this.ui.dismissMenu())) {
        if (this.lastDir !== null) {
          this.sim.setDir(null);
          this.lastDir = null;
        }
        if (up) this.ui.menuKey('up');
        if (dn) this.ui.menuKey('down');
        if (a) this.ui.menuKey('a');
        if (b) this.ui.menuKey('b');
        if (p && this.sim.paused) this.sim.togglePause();
        return;
      }
      this.lastDir = null;
    }

    let dir: Dir | null = null;
    if (d.has('UP') || d.has('W')) dir = 'up';
    else if (d.has('DOWN') || d.has('S')) dir = 'down';
    else if (d.has('LEFT') || d.has('A')) dir = 'left';
    else if (d.has('RIGHT') || d.has('D')) dir = 'right';
    if (dir !== this.lastDir) {
      this.sim.setDir(dir);
      this.lastDir = dir;
    }
    if (a) {
      if (this.sim.phase === 'peek') this.sim.startRun();
      else this.sim.interact();
    }
    if (p) this.sim.togglePause();
  }

  // ─────────── 매 프레임 ───────────

  private get peek() {
    return this.sim.phase === 'peek';
  }

  private frame = (now: number) => {
    if (!this.alive) return;
    this.raf = requestAnimationFrame(this.frame);
    const dt = this.last ? Math.min((now - this.last) / 1000, 0.25) : 0;
    this.last = now;
    this.time0 = now;
    this.readKeys();
    this.sim.update(dt);
    this.draw(dt);
  };

  private resize() {
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this.renderer.setSize(w, h);
    this.cam.aspect = w / h;
    this.cam.updateProjectionMatrix();
  }

  private miniRect() {
    const mw = Math.round(Math.max(120, Math.min(260, this.width * 0.24)));
    const mh = Math.min(Math.round((mw * (H + 2)) / (W + 2)), this.height - 20);
    return { x: this.width - mw - 10, y: 10, w: mw, h: mh };
  }

  private draw(dt: number) {
    const sim = this.sim;
    const t = this.time0 / 1000;
    const peek = this.peek;

    // 바다·구름·연기
    this.seaTex.offset.set((t * 0.02) % 1, (t * 0.035) % 1);
    this.clouds.forEach((c, i) => {
      c.position.x += dt * (1.2 + i * 0.25);
      if (c.position.x > W + 260) c.position.x = -260;
    });
    const fx = sim.layout.funnelX + 1.5;
    this.smoke.forEach((s, i) => {
      const k = (t * 0.35 + i / this.smoke.length) % 1;
      s.position.set(fx - k * 3, 0.2 + k * 3.2, -DEPTH + 0.78 + k * 0.4);
      s.scale.setScalar(0.5 + k * 1.6);
      s.rotation.set(k * 2 + i, k * 3, 0);
      (s.material as THREE.MeshLambertMaterial).opacity = 0.55 * (1 - k);
    });

    // 가구: 뒤져 본 것은 바랜 색, 남은 물건이 있으면 '!' 말풍선
    const ctxAction = sim.contextAction();
    const target = ctxAction.kind !== 'none' && ctxAction.kind !== 'pickup' && ctxAction.kind !== 'climb' ? sim.adjacentFurniture() : undefined;
    const faded = srgb('#b8b0a4');
    const white = new THREE.Color(0xffffff);
    for (const v of this.furn.values()) {
      const { f } = v;
      const visible = sim.isRoomVisible(f.room);
      if (f.kind !== 'boat') for (const m of v.mats) m.color.copy(f.searched ? faded : white);
      Labels.show(v.label, visible && (f.kind === 'boat' || (!f.searched && !peek)));
      if (v.bubble) {
        v.bubble.visible = visible && f.searched && f.contents.length > 0;
        v.bubble.position.set(f.x + f.w - 0.2, -(f.y - f.h + 1) + 0.42 + Math.sin(t * 5 + f.fid) * 0.06, v.front);
      }
    }
    this.drawBrackets(target, t);

    // 이동 경로 (발자국)
    while (this.steps.length < sim.path.length) {
      const m = new THREE.Mesh(this.stepGeo, this.stepMat);
      m.layers.set(L_MAIN);
      this.scene.add(m);
      this.steps.push(m);
    }
    this.steps.forEach((m, i) => {
      const p = sim.path[i];
      m.visible = !!p;
      if (p) m.position.set(p.x + 0.5, -(p.y + 1) + 0.015, LANE_Z + 0.05);
    });

    // 바닥 물건: 살짝 흔들리며 떠 있다
    const alive = new Set<number>();
    for (const it of sim.layout.floorItems) {
      alive.add(it.uid);
      let g = this.items.get(it.uid);
      if (!g) {
        g = this.itemMesh(it.id);
        g.userData.uid = it.uid;
        this.scene.add(g);
        this.items.set(it.uid, g);
      }
      const floor = -(it.y + 1);
      const bob = Math.abs(Math.sin(t * 3 + it.uid)) * 0.1;
      g.position.set(it.x + 0.5, floor, LANE_Z - 0.42);
      const art = g.children[0];
      art.position.y = 0.04 + bob;
      art.rotation.y = Math.sin(t * 1.4 + it.uid) * 0.75;
      const shadow = g.getObjectByName('shadow')!;
      shadow.position.y = 0.012;
      const room = sim.layout.roomOf[it.y * W + it.x];
      g.visible = !room || sim.isRoomVisible(room);
    }
    for (const [uid, g] of this.items) {
      if (!alive.has(uid)) {
        this.scene.remove(g);
        this.items.delete(uid);
      }
    }

    // 주인공
    const pos = sim.renderPos();
    const cx = pos.x + 0.5;
    const feet = -(pos.y + 1);
    const tileKey = `${sim.px},${sim.py}`;
    if (tileKey !== this.lastTile) {
      this.lastTile = tileKey;
      this.stepCount++;
    }
    const moving = sim.stepT < 1;
    const vertical = sim.fromY !== sim.py && moving;
    const climbing = sim.onLadder() || vertical;
    const frame = climbing ? this.climbFrame : this.frames[moving ? 1 + (this.stepCount % 2) : 0];
    for (const f of [...this.frames, this.climbFrame]) f.visible = f === frame;
    this.player.scale.x = climbing ? (this.stepCount % 2 === 1 ? -1 : 1) : sim.side === 'left' ? -1 : 1;
    this.player.position.set(cx, feet + (moving && !climbing && this.stepCount % 2 ? 0.06 : 0), LANE_Z);
    this.playerShadow.visible = !climbing;
    this.playerShadow.position.set(cx, feet + 0.012, LANE_Z);

    // 안 가 본 방은 막으로 가리고, 방 이름표
    for (const r of sim.layout.rooms) {
      const visible = sim.isRoomVisible(r.key);
      this.curtains.get(r.key)!.visible = !visible;
      // 둘러보기에서 갑판 이름은 바로 옆 '구명보트' 이름표와 겹치므로 접어 둔다
      Labels.show(this.roomLabels.get(r.key)!, (peek && r.key !== 'deck') || !visible);
    }

    // 차오르는 물
    let sunk = 0;
    for (const fl of this.floods) {
      const level = sim.waterLevel(fl.deck);
      const h = level * 2.4;
      fl.body.visible = fl.surf.visible = level > 0;
      if (level >= 1) sunk++;
      fl.marks.forEach((m) => (m.visible = level >= 1));
      if (level <= 0) continue;
      fl.body.scale.y = h;
      fl.surf.position.y = fl.bottom + h + 0.01;
      const pa = fl.surf.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < pa.count; i++) pa.setY(i, Math.sin(t * 3 + pa.getX(i) * 1.6 + pa.getZ(i)) * 0.05);
      pa.needsUpdate = true;
    }
    if (sunk > this.sunkCount) {
      this.sunkCount = sunk;
      this.shake(500, 0.006);
    }

    // 뒤지기 진행 막대
    Labels.show(this.bar, !!sim.searching);
    if (sim.searching) {
      this.bar.pos.set(cx, feet + PLAYER_H * PX + 0.3, LANE_Z);
      this.barFill.style.width = `${Math.round(sim.searchProgress() * 100)}%`;
    }

    // 둘러보기: 내 자리에 '나' 화살표
    Labels.show(this.youTag, peek);
    if (peek) {
      Labels.text(this.youTag, `나 · ${DECK_NAMES[sim.deck]}\n▼`);
      this.youTag.pos.set(cx, feet + PLAYER_H * PX + 0.25 + Math.abs(Math.sin(t * 4)) * 0.15, LANE_Z);
    }

    // 미니맵 내 위치
    const mat = this.marker.material as THREE.MeshBasicMaterial;
    mat.opacity = 0.5 + 0.5 * Math.abs(Math.sin(t * 4));
    this.marker.position.set(cx, feet + (PLAYER_H * PX) / 2, 1);

    this.updateCamera(dt, cx, feet);
    this.drawGuide(t, cx, feet);

    // 종료 직전 경보: 화면 흔들림
    const left = Math.ceil(sim.timeLeft);
    if (sim.phase === 'run' && left !== this.lastAlarm && (left === 10 || left === 5)) this.shake(350, 0.004);
    this.lastAlarm = left;

    this.renderAll();
  }

  /** 뒤질 수 있는 가구의 앞면 네 모서리에 깜빡이는 괄호 */
  private drawBrackets(target: Furniture | undefined, t: number) {
    this.brackets.visible = !!target;
    if (!target) return;
    const v = this.furn.get(target.fid)!;
    const o = 0.04 + Math.max(0, Math.sin(t * 9)) * 0.08;
    const x0 = target.x - o;
    const x1 = target.x + target.w + o;
    const y0 = -(target.y + 1) - o + 0.02;
    const y1 = -(target.y - target.h + 1) + o;
    const z = v.front + 0.04;
    const L = 0.28;
    const th = 0.07;
    const cs = this.brackets.children;
    if (this.bracketFid !== target.fid) this.bracketFid = target.fid;
    const corners: [number, number, number, number][] = [
      [x0, y1, 1, -1],
      [x1, y1, -1, -1],
      [x0, y0, 1, 1],
      [x1, y0, -1, 1],
    ];
    corners.forEach(([cx, cy, sx, sy], i) => {
      const hBar = cs[i * 2];
      const vBar = cs[i * 2 + 1];
      hBar.scale.set(L, th, 1);
      hBar.position.set(cx + (sx * L) / 2, cy + (sy * th) / 2, z);
      vBar.scale.set(th, L, 1);
      vBar.position.set(cx + (sx * th) / 2, cy + (sy * L) / 2, z);
    });
  }

  private shake(ms: number, intensity: number) {
    this.shakeUntil = this.time0 + ms;
    this.shakeAmp = intensity;
  }

  /**
   * 둘러보기 = 배 전체(좁은 화면이면 높이에 맞추고 좌우로 훑기), 시작 후 = 주인공을 따라간다.
   * 2D와 같은 규칙으로 화면 높이에 몇 칸이 보일지(visH)를 정하고, 그만큼 보이는 거리에 카메라를 둔다.
   */
  private updateCamera(dt: number, cx: number, feet: number) {
    const sim = this.sim;
    const peek = this.peek;
    const w = this.width;
    const h = this.height;
    const aspect = w / h;
    let want: number;
    if (peek) {
      const availH = Math.max(120, h - this.ui.bottomInset());
      const vH = ((H + 3) * h) / availH;
      const vA = Math.max(vH, (W + 2) / aspect);
      want = vA <= vH / 0.6 ? vA : vH;
    } else want = Math.max(10, 14 / aspect);
    const first = !this.started;
    this.started = true;
    const k = first ? 1 : 1 - Math.exp(-dt * 6);
    this.visH += (want - this.visH) * k;
    const upp = this.visH / h;
    const visW = this.visH * aspect;

    const goal = new THREE.Vector3();
    if (peek) {
      const spare = W + 2 - visW;
      goal.y = -(H / 2) + 1 - (this.ui.bottomInset() / 2) * upp;
      if (spare <= 0) goal.x = W / 2;
      else if (this.drag || this.time0 < this.manualPanUntil) {
        this.panX = Math.min(W + 1 - visW / 2, Math.max(-1 + visW / 2, this.panX));
        goal.x = this.panX;
      } else {
        const kk = (1 - Math.cos((this.time0 / 1000) * 0.45)) / 2;
        goal.x = -1 + visW / 2 + spare * kk;
        this.panX = goal.x;
      }
      goal.z = 0;
    } else {
      // 주인공 발이 화면 높이 62% 쯤에 오게: 위층이 더 보이고, 아래 대화창에 가리지 않는다
      const feetY = Math.min(h * 0.62, h - DIALOG_ESTIMATE);
      let footX = w / 2;
      const box = this.ui.menuOpen() && !sim.paused ? this.ui.menuRect() : null;
      if (box) {
        // 좁은 화면에서 열린 메뉴 상자가 가운데의 주인공을 덮으면, 주인공을 메뉴 왼쪽 빈자리로 비켜 세운다
        const half = (PLAYER_W * PX) / upp / 2 + 12;
        const headY = feetY - (PLAYER_H * PX) / upp - 12;
        const covers = box.left < w / 2 + half && box.right > w / 2 - half && box.top < feetY && box.bottom > headY;
        if (covers) footX = Math.max(half, box.left / 2);
      }
      goal.set(cx - (footX - w / 2) * upp, feet + (feetY - h / 2) * upp, LANE_Z);
      if (W + 6 > visW) goal.x = Math.min(W + 3 - visW / 2, Math.max(-3 + visW / 2, goal.x));
      goal.y = Math.max(-(H + 3) + this.visH / 2, Math.min(4 - this.visH / 2, goal.y));
    }
    const kt = first ? 1 : peek ? 1 - Math.exp(-dt * 8) : 1 - Math.pow(1 - 0.16, dt * 60);
    this.target.lerp(goal, kt);

    // 둘러보기는 거의 정면, 따라가기는 위에서 비스듬히 내려다봐 방의 깊이가 보이게
    const ka = first ? 1 : 1 - Math.exp(-dt * 4);
    this.pitch += ((peek ? 0.1 : 0.2) - this.pitch) * ka;
    this.yaw += ((peek ? 0.06 : 0.16) - this.yaw) * ka;
    const dist = this.visH / (2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2)));
    const cam = this.cam;
    cam.position.set(
      this.target.x + Math.sin(this.yaw) * Math.cos(this.pitch) * dist,
      this.target.y + Math.sin(this.pitch) * dist,
      this.target.z + Math.cos(this.yaw) * Math.cos(this.pitch) * dist,
    );
    if (this.time0 < this.shakeUntil) {
      const a = this.shakeAmp * this.visH * 1.6;
      cam.position.x += (Math.random() - 0.5) * 2 * a;
      cam.position.y += (Math.random() - 0.5) * 2 * a;
    }
    cam.lookAt(this.target);
    // 가라앉는 배: 살짝 기운 채 출렁인다
    const targetAngle = 0.012 + Math.sin((this.time0 / 1000) * 0.8) * 0.006;
    this.angle += (targetAngle - this.angle) * 0.05;
    cam.rotateZ(this.angle);
    cam.updateMatrixWorld();

    // 그림자는 화면에 보이는 쪽을 따라간다
    this.sun.target.position.set(this.target.x, this.target.y, -DEPTH / 2);
    this.sun.position.set(this.target.x + 14, this.target.y + 13, 42);
    const span = Math.max(28, visW * 0.65);
    const sc = this.sun.shadow.camera;
    if (sc.right !== span) {
      Object.assign(sc, { left: -span, right: span, top: Math.max(16, this.visH * 0.65), bottom: -Math.max(16, this.visH * 0.65) });
      sc.updateProjectionMatrix();
    }
  }

  /**
   * 구명보트로 가는 다음 목표를 짚는다. 사다리(노랑)와 구명보트(빨강)를 다른 색으로,
   * 목표가 화면 밖이면 주인공 높이의 화면 가장자리에 그쪽 화살표를 띄운다. 미니맵에는 고리를 친다.
   */
  private drawGuide(t: number, cx: number, feet: number) {
    const sim = this.sim;
    this.arrow.visible = false;
    this.guideRing.visible = false;
    Labels.show(this.guideText, false);
    Labels.show(this.edgeText, false);
    const gd = this.peek || sim.paused ? null : sim.guideTarget();
    if (!gd) return;
    const boat = gd.kind === 'boat';
    const color = boat ? 0xff7a5c : 0xffd84d;
    const tx = boat ? gd.x : gd.x + 0.5;
    const bob = Math.abs(Math.sin(t * 4)) * 0.12;
    const here = Math.abs(tx - cx) < (boat ? 2 : 0.75) && gd.y === sim.py;
    const up = !boat && gd.dir === 'up';
    const tipY = boat ? -(gd.y - 2) + 0.25 + bob : -gd.y + 0.75 + bob;
    if (!here) {
      this.arrow.visible = true;
      (this.arrow.material as THREE.MeshBasicMaterial).color.setHex(color);
      this.arrow.rotation.z = up ? 0 : Math.PI;
      this.arrow.position.set(tx, tipY + (up ? -0.25 : 0.25), LANE_Z);
      if (!boat) {
        Labels.text(this.guideText, up ? '위층으로' : '아래로');
        this.guideText.el.style.color = '#ffd84d';
        this.guideText.pos.set(tx, tipY + 0.55, LANE_Z);
        Labels.show(this.guideText, true);
      }
    }
    // 화면 밖이면 가장자리 표시 (주인공 허리 높이)
    const v = new THREE.Vector3(tx, -gd.y, LANE_Z).project(this.cam);
    const sx = ((v.x + 1) / 2) * this.width;
    const margin = 28;
    if (sx < margin || sx > this.width - margin) {
      const leftSide = sx < margin;
      const label = boat ? '구명보트' : up ? '위층 사다리' : '사다리';
      Labels.text(this.edgeText, leftSide ? `◀ ${label}` : `${label} ▶`);
      this.edgeText.el.style.color = boat ? '#ffb4a0' : '#ffd84d';
      this.edgeText.anchor = leftSide ? 'ml' : 'mr';
      // 화면 가장자리 = 주인공 깊이에서 화면 끝이 닿는 자리
      const waist = new THREE.Vector3(cx, feet + (PLAYER_H * PX) / 2, LANE_Z).project(this.cam);
      const edge = new THREE.Vector3(leftSide ? -0.985 : 0.985, waist.y, waist.z).unproject(this.cam);
      this.edgeText.pos.copy(edge);
      Labels.show(this.edgeText, true);
    }
    const ring = this.guideRing;
    ring.visible = true;
    const rm = ring.material as THREE.MeshBasicMaterial;
    rm.color.setHex(color);
    rm.opacity = 0.6 + 0.4 * Math.abs(Math.sin(t * 4));
    ring.position.set(tx, boat ? -(gd.y - 1) : -gd.y, 1);
  }

  private renderAll() {
    const r = this.renderer;
    const w = this.width;
    const h = this.height;
    r.setScissorTest(false);
    r.setViewport(0, 0, w, h);
    r.clear();
    r.shadowMap.needsUpdate = true;
    r.render(this.scene, this.cam);
    this.labels.place(this.cam, w, h);

    // 미니맵: 정면에서 본 배 단면 전체
    if (!this.peek) {
      const m = this.miniRect();
      const y = h - m.y - m.h;
      r.setScissorTest(true);
      r.setViewport(m.x, y, m.w, m.h);
      r.setScissor(m.x, y, m.w, m.h);
      const bg = this.scene.background;
      const fog = this.scene.fog;
      this.scene.background = null;
      this.scene.fog = null;
      r.setClearColor(0x101422, 1);
      r.clear();
      r.render(this.scene, this.mini);
      this.scene.background = bg;
      this.scene.fog = fog;
      r.setScissorTest(false);
    }
  }

  destroy() {
    this.alive = false;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      // 말풍선(Sprite)의 도형은 Three.js가 모든 Sprite와 함께 쓰는 것이라 두고 간다
      if (!(o instanceof THREE.Sprite)) m.geometry?.dispose();
      const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
      for (const mat of mats) {
        for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose();
        mat.dispose();
      }
    });
    this.skyTex.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.labels.root.remove();
  }
}

export function createPrep3D(parent: HTMLElement, sim: PrepSim, ui: PrepUi): PrepRenderer {
  return new PrepView3D(parent, sim, ui);
}
