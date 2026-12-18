/**
 * 준비 단계 렌더러 (Phaser 4). 옆에서 자른 배 단면 + 주인공을 따라가는 카메라.
 * 게임 규칙은 PrepSim에 있고, 여기서는 그리기와 입력 전달만 한다.
 * 메뉴(가구 열기·가방 교체·탑승 확인 등)가 열려 있으면 키 입력을 React 쪽 메뉴로 넘긴다.
 */
import Phaser from 'phaser';
import { fast3D } from '../core/graphics';
import { ITEM_ART_IDS, itemSprite } from '../art/itemArt';
import type { Dir, PrepSim } from './prepSim';
import type { PrepUi } from './prepUi';
import { ART, PLAYER_H, PLAYER_W, drawBoat, drawBubble, drawFurniture, drawPlayerFrames, drawShipBase } from './pixelArt';
import { CONTAINERS, type ContainerKind, DECK_NAMES, H, W, WALK_ROWS, WATERLINE, idx } from './shipGen';

export const TILE = 32;
const SCALE = TILE / ART;
/** 따라가기 중 아래 대화창이 가릴 수 있는 높이 어림값(px) */
const DIALOG_ESTIMATE = 150;
/**
 * 둘러보기에서 이름표가 화면에 찍히는 배율. 글자 텍스처는 2배 해상도라 0.5배 이하로 줄면
 * 도트 글꼴의 획이 통째로 빠져 글자가 깨진다. 넉넉히 위로 잡는다
 */
const PEEK_LABEL_ON_SCREEN = 1.4;
const PEEK_LABEL_MAX = 3.5;

export type { MenuKey, PrepUi } from './prepUi';

export const PIXEL_FONT = 'Galmuri11, "Malgun Gothic", sans-serif';
const PIXEL_FONT_SMALL = 'Galmuri9, Galmuri11, "Malgun Gothic", sans-serif';

const KINDS = Object.keys(CONTAINERS).filter((k) => k !== 'boat') as Exclude<ContainerKind, 'boat'>[];

/** 노을 하늘 (위 → 수평선) */
const SKY = [0x2b2a5a, 0x3a3874, 0x51428a, 0x6e4a98, 0x9a5294, 0xc25a86, 0xe0706e, 0xf28f5e, 0xfab463, 0xffd88a];
/** 바다 (수면 → 깊은 곳) */
const SEA = [0x2a6496, 0x225886, 0x1b4b75, 0x153e63, 0x103251];

/** 화면 밖 여유 (칸) */
const PAD_X = 8;
const PAD_TOP = 10;
const PAD_BOTTOM = 6;

export class PrepScene extends Phaser.Scene {
  private sim: PrepSim;
  private ui: PrepUi;
  private bg!: Phaser.GameObjects.Graphics;
  private sky!: Phaser.GameObjects.Graphics;
  private dyn!: Phaser.GameObjects.Graphics;
  private fog!: Phaser.GameObjects.Graphics;
  private water!: Phaser.GameObjects.Graphics;
  private sunkCount = 0;
  private top!: Phaser.GameObjects.Graphics;
  /** 방 이름표 밑에 까는 어두운 받침 (사다리·벽 장식 위에서도 읽히게) */
  private plates!: Phaser.GameObjects.Graphics;
  private marker!: Phaser.GameObjects.Graphics;
  private furnSprites = new Map<number, Phaser.GameObjects.Image>();
  private furnLabels = new Map<number, Phaser.GameObjects.Text>();
  private bubbles = new Map<number, Phaser.GameObjects.Image>();
  private itemSprites = new Map<number, Phaser.GameObjects.Image>();
  private roomLabels = new Map<string, Phaser.GameObjects.Text>();
  private player!: Phaser.GameObjects.Image;
  /** 둘러보기에서 내 자리를 가리키는 '나' 표시 */
  private youTag!: Phaser.GameObjects.Text;
  /** 달리는 중: 구명보트로 가는 다음 목표(사다리·보트) 표시와, 화면 밖이면 가장자리 화살표 */
  private guideG!: Phaser.GameObjects.Graphics;
  private guideText!: Phaser.GameObjects.Text;
  private guideHits: Phaser.Geom.Rectangle[] = [];
  private edgeText!: Phaser.GameObjects.Text;
  private mini!: Phaser.Cameras.Scene2D.Camera;
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private lastDir: Dir | null = null;
  private angle = 0;
  private time0 = 0;
  private following = false;
  private stepCount = 0;
  private lastTile = '';
  private lastAlarm = 99;
  /** 둘러보기 화면을 끌어서 옮길 때 */
  private drag: { x: number; scroll: number } | null = null;
  private manualPanUntil = 0;

  constructor(sim: PrepSim, ui: PrepUi) {
    super({ key: 'prep' });
    this.sim = sim;
    this.ui = ui;
  }

  private addTex(key: string, c: HTMLCanvasElement) {
    if (this.textures.exists(key)) this.textures.remove(key);
    this.textures.addCanvas(key, c);
  }

  create() {
    const sim = this.sim;
    this.addTex('ship-base', drawShipBase(sim.layout));
    this.addTex('bubble', drawBubble());
    this.addTex('boat', drawBoat());
    // Phaser가 종료 시 텍스처를 해제해도 공용 원본은 보존한다.
    for (const id of [...ITEM_ART_IDS, 'unknown']) {
      const source = itemSprite(id), texture = document.createElement('canvas');
      texture.width = source.width; texture.height = source.height;
      texture.getContext('2d')!.drawImage(source, 0, 0);
      this.addTex(`item-${id}`, texture);
    }
    for (const k of KINDS) this.addTex(`furn-${k}`, drawFurniture(k, CONTAINERS[k].w, CONTAINERS[k].h));
    const frames = drawPlayerFrames();
    frames.side.forEach((c, i) => this.addTex(`pl-side-${i}`, c));
    this.addTex('pl-climb', frames.climb);

    // 하늘·해·바다 (배 뒤 배경)
    this.bg = this.add.graphics().setDepth(-3);
    this.drawBackdrop();
    this.sky = this.add.graphics().setDepth(-2);
    this.add.image(0, 0, 'ship-base').setOrigin(0).setScale(SCALE).setDepth(0);

    // 가구
    for (const f of sim.layout.furniture) {
      const tex = f.kind === 'boat' ? 'boat' : `furn-${f.kind}`;
      const topY = (f.y - f.h + 1) * TILE;
      const img = this.add
        .image(f.x * TILE, topY, tex)
        .setOrigin(0)
        .setScale(SCALE)
        .setDepth(2 + f.x * 0.0001);
      this.furnSprites.set(f.fid, img);
      const label = f.kind === 'boat' ? '🛟 구명보트' : CONTAINERS[f.kind].label;
      const lbl = this.pixelText((f.x + f.w / 2) * TILE, topY - 1, label, f.kind === 'boat' ? 11 : 9, '#fff6dc', f.kind === 'boat' ? PIXEL_FONT : PIXEL_FONT_SMALL).setOrigin(0.5, 1);
      if (f.kind === 'boat') lbl.setY(topY + 2);
      this.furnLabels.set(f.fid, lbl);
      if (f.kind !== 'boat') {
        const b = this.add
          .image((f.x + f.w) * TILE - 8, topY - 6, 'bubble')
          .setScale(SCALE)
          .setDepth(8.5)
          .setVisible(false);
        this.bubbles.set(f.fid, b);
      }
    }

    this.dyn = this.add.graphics().setDepth(3);
    this.player = this.add.image(0, 0, 'pl-side-0').setScale(SCALE).setOrigin(0.5, 1).setDepth(7.5);
    this.fog = this.add.graphics().setDepth(7);
    // 차오르는 물은 주인공 위에 반투명하게 덮어 '물속을 걷는' 느낌을 낸다
    this.water = this.add.graphics().setDepth(7.6);
    this.top = this.add.graphics().setDepth(9);
    this.plates = this.add.graphics().setDepth(7.95);
    this.youTag = this.pixelText(0, 0, '나', 13, '#ffd84d', PIXEL_FONT).setOrigin(0.5, 1).setDepth(9.1).setVisible(false);
    this.guideG = this.add.graphics().setDepth(9.15);
    this.guideText = this.pixelText(0, 0, '', 11, '#ffd84d', PIXEL_FONT).setOrigin(0.5, 1).setDepth(9.2).setVisible(false);
    this.edgeText = this.pixelText(0, 0, '', 11, '#ffd84d', PIXEL_FONT).setOrigin(0, 0.5).setDepth(9.2).setVisible(false);

    for (const r of sim.layout.rooms) {
      const t = this.pixelText(r.x0 * TILE + 6, r.y0 * TILE + 6, r.name, 11, '#ffffff', PIXEL_FONT).setDepth(8);
      this.roomLabels.set(r.key, t);
    }

    // 미니맵 전용: 내 위치 표시
    this.marker = this.add.graphics().setDepth(21);

    const kb = this.input.keyboard!;
    this.keys = kb.addKeys('UP,DOWN,LEFT,RIGHT,W,A,S,D,SPACE,E,ENTER,Z,X,P,ESC,BACKSPACE') as Record<string, Phaser.Input.Keyboard.Key>;
    kb.addCapture('UP,DOWN,LEFT,RIGHT,SPACE');

    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      // 메뉴가 열려 있어도 화면을 탭하면 메뉴를 닫고 그쪽으로 간다 (일시정지·결과 화면은 예외)
      if (this.ui.menuOpen() && !this.ui.dismissMenu()) return;
      if (this.mini.visible && p.x >= this.mini.x && p.y >= this.mini.y && p.x <= this.mini.x + this.mini.width && p.y <= this.mini.y + this.mini.height) return;
      if (this.sim.phase === 'peek') {
        this.drag = { x: p.x, scroll: this.cameras.main.scrollX };
        return;
      }
      const wp = this.cameras.main.getWorldPoint(p.x, p.y);
      if (this.guideHits.some(rect => rect.contains(wp.x, wp.y))) {
        this.sim.tapGuide();
        return;
      }
      this.sim.tapTile(Math.floor(wp.x / TILE), Math.floor(wp.y / TILE));
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!this.drag || !p.isDown) return;
      const cam = this.cameras.main;
      cam.scrollX = this.drag.scroll - (p.x - this.drag.x) / cam.zoom;
      this.manualPanUntil = this.time0 + 5000;
    });
    this.input.on('pointerup', () => (this.drag = null));

    const cam = this.cameras.main;
    cam.setBackgroundColor(SKY[0]);
    // 따라가기 카메라는 배 밑바닥보다 조금 아래까지만 (맨 아래층에서도 주인공이 대화창 위에 오도록 여유를 둔다)
    cam.setBounds(-PAD_X * TILE, -PAD_TOP * TILE, (W + PAD_X * 2) * TILE, (H + PAD_TOP + 3) * TILE);
    cam.useBounds = false;
    cam.setRoundPixels(true);
    cam.ignore(this.marker);

    this.mini = this.cameras.add(0, 0, 100, 100).setName('mini');
    this.mini.setBackgroundColor('rgba(16,20,34,0.88)');
    this.mini.ignore([
      this.bg,
      this.sky,
      this.top,
      this.plates,
      this.youTag,
      this.guideG,
      this.guideText,
      this.edgeText,
      ...this.roomLabels.values(),
      ...this.furnLabels.values(),
      ...this.bubbles.values(),
    ]);

    this.layoutCameras();
    cam.setZoom(this.overviewZoom());
    this.centerOverview(0);
    this.scale.on('resize', () => this.layoutCameras());
  }

  private pixelText(x: number, y: number, s: string, size: number, color: string, font: string) {
    return this.add
      .text(Math.round(x), Math.round(y), s, {
        fontFamily: font,
        fontSize: `${size}px`,
        color,
        stroke: '#231d17',
        strokeThickness: 3,
        resolution: 2,
      })
      .setDepth(8);
  }

  /** 노을 하늘 띠, 해, 바다 (정적인 부분) */
  private drawBackdrop() {
    const g = this.bg;
    const x0 = -PAD_X * 2 * TILE;
    const w = (W + PAD_X * 4) * TILE;
    const top = -PAD_TOP * 2 * TILE;
    const horizon = WATERLINE * TILE;
    const band = (horizon - top) / SKY.length;
    SKY.forEach((c, i) => {
      g.fillStyle(c, 1);
      g.fillRect(x0, Math.round(top + i * band), w, Math.ceil(band) + 1);
    });
    // 수평선에 걸린 해 (뱃머리 너머)
    const sx = (W + 5) * TILE;
    const sy = horizon - TILE * 0.5;
    const R = TILE * 3.2;
    for (let y = -R; y < 0; y += 4) {
      const half = Math.sqrt(R * R - y * y);
      g.fillStyle(y < -R * 0.6 ? 0xffe9a8 : 0xfff2c4, 1);
      g.fillRect(Math.round(sx - half), Math.round(sy + y), Math.round(half * 2), 4);
    }
    const deep = (H + PAD_BOTTOM * 2) * TILE - horizon;
    const sb = deep / SEA.length;
    SEA.forEach((c, i) => {
      g.fillStyle(c, 1);
      g.fillRect(x0, Math.round(horizon + i * sb), w, Math.ceil(sb) + 1);
    });
  }

  /** 따라가기 배율: 위아래로 층 두 개 반쯤 보이게. 0.5 단위로 맞춘다 */
  private followZoom(): number {
    const { width, height } = this.scale;
    const z = Math.min(height / (10 * TILE), width / (14 * TILE));
    return Math.max(1, Math.floor(z * 2) / 2);
  }

  /** 둘러보기: 넓은 화면이면 배 전체, 좁은 화면이면 높이에 맞추고 좌우로 훑는다 */
  private overviewZoom(): number {
    const { width, height } = this.scale;
    const availH = Math.max(120, height - this.ui.bottomInset());
    const fitH = availH / ((H + 3) * TILE);
    const fitAll = Math.min(width / ((W + 2) * TILE), fitH);
    return fitAll >= fitH * 0.6 ? fitAll : Math.min(fitH, 0.6);
  }

  private centerOverview(time: number) {
    const cam = this.cameras.main;
    const viewW = this.scale.width / cam.zoom;
    const spare = W * TILE + TILE * 2 - viewW;
    const cy = (H * TILE) / 2 + this.ui.bottomInset() / 2 / cam.zoom - TILE;
    if (spare <= 0) {
      cam.centerOn((W * TILE) / 2, cy);
      return;
    }
    if (this.drag || time < this.manualPanUntil) {
      // 끌어서 보는 중: 배 밖으로 너무 나가지 않게만
      const min = -TILE;
      const max = W * TILE + TILE - viewW;
      cam.scrollX = Phaser.Math.Clamp(cam.scrollX, min, max);
      cam.centerOnY(cy);
      return;
    }
    // 고물 → 이물 → 고물 천천히 왕복
    const k = (1 - Math.cos((time / 1000) * 0.45)) / 2;
    cam.scrollX = -TILE + spare * k;
    cam.centerOnY(cy);
  }

  private layoutCameras() {
    const { width, height } = this.scale;
    const mw = Math.round(Math.max(120, Math.min(260, width * 0.24)));
    const mh = Math.round((mw * (H + 2)) / (W + 2));
    const margin = 10;
    this.mini.setViewport(width - mw - margin, margin, mw, Math.min(mh, height - margin * 2));
    this.mini.setZoom(mw / ((W + 2) * TILE));
    this.mini.centerOn((W * TILE) / 2, (H * TILE) / 2);
  }

  update(time: number, delta: number) {
    const dt = Math.min(delta / 1000, 0.25);
    this.time0 = time;
    if (document.hidden) return;
    this.readKeys();
    this.sim.update(dt);
    this.render();
  }

  private readKeys() {
    const k = this.keys;
    const JD = Phaser.Input.Keyboard.JustDown;
    const up = JD(k.UP) || JD(k.W);
    const down = JD(k.DOWN) || JD(k.S);
    JD(k.LEFT);
    JD(k.RIGHT);
    JD(k.A);
    JD(k.D);
    const a = JD(k.SPACE) || JD(k.E) || JD(k.ENTER) || JD(k.Z);
    const b = JD(k.ESC) || JD(k.X) || JD(k.BACKSPACE);
    const p = JD(k.P);

    if (this.ui.menuOpen()) {
      // 좌우 이동 키는 메뉴를 닫고 바로 걷는다 (위아래는 메뉴 커서)
      const sideways = k.LEFT.isDown || k.RIGHT.isDown || k.A.isDown || k.D.isDown;
      if (!(sideways && this.ui.dismissMenu())) {
        if (this.lastDir !== null) {
          this.sim.setDir(null);
          this.lastDir = null;
        }
        if (up) this.ui.menuKey('up');
        if (down) this.ui.menuKey('down');
        if (a) this.ui.menuKey('a');
        if (b) this.ui.menuKey('b');
        if (p && this.sim.paused) this.sim.togglePause();
        return;
      }
      this.lastDir = null;
    }

    let dir: Dir | null = null;
    if (k.UP.isDown || k.W.isDown) dir = 'up';
    else if (k.DOWN.isDown || k.S.isDown) dir = 'down';
    else if (k.LEFT.isDown || k.A.isDown) dir = 'left';
    else if (k.RIGHT.isDown || k.D.isDown) dir = 'right';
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

  private render() {
    const sim = this.sim;
    const g = this.dyn;
    const t = this.time0 / 1000;
    const peek = sim.phase === 'peek';
    g.clear();

    // 움직이는 배경: 구름, 물결, 굴뚝 연기
    const s = this.sky;
    s.clear();
    s.fillStyle(0xffe3c8, 0.55);
    for (let i = 0; i < 6; i++) {
      const span = (W + PAD_X * 4) * TILE;
      const cx = ((i * 397 + t * (6 + i)) % span) - PAD_X * 2 * TILE;
      const cy = (-6 + i * 2.1) * TILE;
      const cw = TILE * (3 + (i % 3));
      s.fillRect(Math.round(cx), Math.round(cy), Math.round(cw), 8);
      s.fillRect(Math.round(cx + cw * 0.2), Math.round(cy - 6), Math.round(cw * 0.5), 6);
    }
    s.fillStyle(0xbfe4f7, 0.85);
    const wy = WATERLINE * TILE;
    for (let x = -PAD_X * 2 * TILE; x < (W + PAD_X * 2) * TILE; x += 12) {
      const yy = wy + Math.round(Math.sin(t * 2 + x * 0.05) * 2) * 2;
      s.fillRect(x, yy, 7, 2);
    }
    s.fillStyle(0xfff2c4, 0.6);
    for (let i = 0; i < 6; i++) {
      const yy = wy + 8 + i * 10;
      const ww = TILE * (3 - i * 0.4) + Math.sin(t * 3 + i) * 6;
      s.fillRect(Math.round((W + 5) * TILE - ww / 2), yy, Math.round(ww), 3);
    }
    const fx = (sim.layout.funnelX + 1.5) * TILE;
    for (let i = 0; i < 5; i++) {
      const k = (t * 0.35 + i / 5) % 1;
      const rr = 6 + k * 18;
      s.fillStyle(0x4a4450, 0.55 * (1 - k));
      s.fillCircle(fx - k * TILE * 3, -k * TILE * 3, rr);
    }

    // 가구 상태
    const ctxAction = sim.contextAction();
    const target = ctxAction.kind !== 'none' && ctxAction.kind !== 'pickup' && ctxAction.kind !== 'climb' ? sim.adjacentFurniture() : undefined;
    for (const f of sim.layout.furniture) {
      const img = this.furnSprites.get(f.fid);
      const visible = sim.isRoomVisible(f.room);
      if (f.kind !== 'boat' && img) {
        if (this.game.renderer.type === Phaser.CANVAS) img.setAlpha(f.searched ? 0.72 : 1);
        else if (f.searched) img.setTint(0xb8b0a4);
        else img.clearTint();
      }
      const lbl = this.furnLabels.get(f.fid);
      // 둘러보기에서는 배 전체를 한 화면에 담느라 가구 이름이 읽히지 않을 만큼 작다: 방 이름과 구명보트만 남긴다
      if (lbl) lbl.setVisible(visible && (f.kind === 'boat' || (!f.searched && !peek)));
      const b = this.bubbles.get(f.fid);
      if (b) {
        b.setVisible(visible && f.searched && f.contents.length > 0);
        b.y = (f.y - f.h + 1) * TILE - 6 + Math.round(Math.sin(t * 5 + f.fid) * 2);
      }
    }
    if (target) {
      // 깜빡이는 모서리 괄호
      const x0 = target.x * TILE;
      const y0 = (target.y - target.h + 1) * TILE;
      const w = target.w * TILE;
      const h = target.h * TILE;
      const o = Math.round(1 + Math.sin(t * 9) * 2);
      const L = 8;
      g.fillStyle(0xffffff, 1);
      for (const [cx, cy, sx, sy] of [
        [x0 - o, y0 - o, 1, 1],
        [x0 + w + o, y0 - o, -1, 1],
        [x0 - o, y0 + h + o, 1, -1],
        [x0 + w + o, y0 + h + o, -1, -1],
      ]) {
        g.fillRect(sx > 0 ? cx : cx - L, sy > 0 ? cy : cy - 3, L, 3);
        g.fillRect(sx > 0 ? cx : cx - 3, sy > 0 ? cy : cy - L, 3, L);
      }
    }

    // 이동 경로 (발자국)
    g.fillStyle(0xffffff, 0.75);
    for (const p of sim.path) g.fillRect(p.x * TILE + TILE / 2 - 3, (p.y + 1) * TILE - 8, 6, 4);

    // 바닥 물건
    const alive = new Set<number>();
    for (const it of sim.layout.floorItems) {
      alive.add(it.uid);
      let txt = this.itemSprites.get(it.uid);
      if (!txt) {
        txt = this.add
          .image(0, 0, `item-${ITEM_ART_IDS.includes(it.id) ? it.id : 'unknown'}`)
          .setOrigin(0.5, 1)
          .setDepth(4);
        txt.texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
        this.itemSprites.set(it.uid, txt);
      }
      const baseY = (it.y + 1) * TILE - 3;
      txt.setPosition(it.x * TILE + TILE / 2, baseY - Math.round(Math.abs(Math.sin(t * 3 + it.uid)) * 3));
      const room = sim.layout.roomOf[idx(it.x, it.y)];
      const vis = !room || sim.isRoomVisible(room);
      txt.setVisible(vis);
      if (vis) {
        g.fillStyle(0x000000, 0.3);
        g.fillEllipse(it.x * TILE + TILE / 2, baseY, 18, 5);
        const tw = (t * 1.5 + it.uid * 0.37) % 1;
        if (tw < 0.25) {
          const sx = it.x * TILE + TILE - 7;
          const sy = it.y * TILE + 6;
          g.fillStyle(0xffffff, 1 - tw * 4);
          g.fillRect(sx - 1, sy - 4, 2, 8);
          g.fillRect(sx - 4, sy - 1, 8, 2);
        }
      }
    }
    for (const [uid, txt] of this.itemSprites) {
      if (!alive.has(uid)) {
        txt.destroy();
        this.itemSprites.delete(uid);
      }
    }

    // 주인공
    const pos = sim.renderPos();
    const cx = pos.x * TILE + TILE / 2;
    const feet = (pos.y + 1) * TILE;
    const tileKey = `${sim.px},${sim.py}`;
    if (tileKey !== this.lastTile) {
      this.lastTile = tileKey;
      this.stepCount++;
    }
    const moving = sim.stepT < 1;
    const vertical = sim.fromY !== sim.py && moving;
    const climbing = sim.onLadder() || vertical;
    if (climbing) {
      this.player.setTexture('pl-climb');
      this.player.setFlipX(this.stepCount % 2 === 1);
    } else {
      const frame = moving ? 1 + (this.stepCount % 2) : 0;
      this.player.setTexture(`pl-side-${frame}`);
      this.player.setFlipX(sim.side === 'left');
    }
    this.player.setPosition(Math.round(cx), Math.round(feet) - (moving && !climbing && this.stepCount % 2 ? 2 : 0));
    if (!climbing) {
      g.fillStyle(0x000000, 0.3);
      g.fillEllipse(cx, feet, 22, 6);
    }

    // 미니맵 위치 점
    const m = this.marker;
    m.clear();
    const my = feet - (PLAYER_H * SCALE) / 2;
    m.fillStyle(0xffd84d, 0.5 + 0.5 * Math.abs(Math.sin(t * 4)));
    m.fillCircle(cx, my, TILE * 1.1);
    m.lineStyle(TILE * 0.3, 0x231d17, 1);
    m.strokeCircle(cx, my, TILE * 1.1);

    // 어둠 (가 본 적 없는 방) + 방 이름표
    const f = this.fog;
    f.clear();
    for (const r of sim.layout.rooms) {
      const visible = sim.isRoomVisible(r.key);
      const lbl = this.roomLabels.get(r.key);
      // 둘러보기에서 갑판 이름은 바로 옆 '구명보트' 이름표와 겹치므로 접어 둔다
      lbl?.setVisible((peek && r.key !== 'deck') || !visible);
      if (visible) continue;
      const rx = r.x0 * TILE;
      const ry = r.y0 * TILE;
      const rw = (r.x1 - r.x0 + 1) * TILE;
      const rh = (r.y1 - r.y0 + 1) * TILE;
      f.fillStyle(0x0b0f16, 0.88);
      f.fillRect(rx, ry, rw, rh);
      f.fillStyle(0xffffff, 0.07);
      for (let yy = r.y0; yy <= r.y1; yy++) for (let xx = r.x0 + (yy % 2); xx <= r.x1; xx += 2) f.fillRect(xx * TILE + 14, yy * TILE + 14, 4, 4);
    }

    // 차오르는 물 (아래층부터)
    const wg = this.water;
    wg.clear();
    let sunk = 0;
    for (const fl of sim.floods) {
      const level = sim.waterLevel(fl.deck);
      if (level <= 0) continue;
      if (level >= 1) sunk++;
      const rooms = sim.layout.rooms.filter((r) => r.deck === fl.deck);
      if (!rooms.length) continue;
      const x0 = (Math.min(...rooms.map((r) => r.x0)) - 1) * TILE;
      const x1 = (Math.max(...rooms.map((r) => r.x1)) + 2) * TILE;
      const bottom = (WALK_ROWS[fl.deck] + 1) * TILE;
      const h = Math.round(level * TILE * 2.4);
      const top = bottom - h;
      wg.fillStyle(0x2f7fc0, 0.5);
      wg.fillRect(x0, top, x1 - x0, h);
      wg.fillStyle(0x1b4b75, 0.35);
      wg.fillRect(x0, top + Math.round(h * 0.5), x1 - x0, Math.round(h * 0.5));
      // 물결
      wg.fillStyle(0xbfe4f7, 0.85);
      for (let x = x0; x < x1; x += 12) {
        const yy = top + Math.round(Math.sin(t * 3 + x * 0.06) * 1.5) * 2;
        wg.fillRect(x, yy - 1, 7, 2);
      }
      // 잠긴 층의 사다리 머리: 위층에서 내려가지 못한다는 표시
      if (level >= 1) {
        for (const l of sim.layout.ladders) {
          if (l.bottom !== fl.deck) continue;
          const hx = l.x * TILE;
          const hy = (WALK_ROWS[l.top] + 1) * TILE - 4;
          wg.fillStyle(0xd2402e, 1);
          wg.fillRect(hx + 4, hy, TILE - 8, 4);
        }
      }
    }
    if (sunk > this.sunkCount) {
      this.sunkCount = sunk;
      this.cameras.main.shake(500, 0.006);
    }

    // 뒤지기 진행 막대
    const tp = this.top;
    tp.clear();
    if (sim.searching) {
      const p = sim.searchProgress();
      const bx = Math.round(cx - 20);
      const by = Math.round(feet - PLAYER_H * SCALE - 14);
      tp.fillStyle(0x231d17, 1);
      tp.fillRect(bx - 2, by - 2, 44, 10);
      tp.fillStyle(0xfff6dc, 1);
      tp.fillRect(bx, by, 40, 6);
      tp.fillStyle(0x4cb05a, 1);
      tp.fillRect(bx, by, Math.round(40 * p), 6);
    }

    // 둘러보기: 배 전체가 한 화면에 들어오느라 작아진 글자를 읽을 만큼 키우고, 내 자리에 '나' 화살표를 띄운다
    const cam = this.cameras.main;
    const grow = peek ? Phaser.Math.Clamp(PEEK_LABEL_ON_SCREEN / cam.zoom, 1, PEEK_LABEL_MAX) : 1;
    const pl = this.plates;
    pl.clear();
    pl.fillStyle(0x231d17, 0.72);
    for (const room of sim.layout.rooms) {
      const l = this.roomLabels.get(room.key);
      if (!l?.visible) continue;
      // 작은 화면에서도 옆방 이름표를 덮지 않도록 방 폭 안에 맞춘다.
      const width = (room.x1 - room.x0 + 1) * TILE;
      const scale = Math.min(grow, (width - 6) / (l.width + 6));
      l.setScale(scale);
      pl.fillRect(l.x - 3 * scale, l.y, l.displayWidth + 6 * scale, l.displayHeight);
    }
    const boatLabel = this.furnLabels.get(sim.layout.furniture.find((x) => x.kind === 'boat')?.fid ?? -1);
    boatLabel?.setScale(grow);
    if (peek) {
      const bob = Math.round(Math.abs(Math.sin(t * 4)) * 4) * grow;
      const tipY = Math.round(feet - PLAYER_H * SCALE - 4 * grow - bob);
      const aw = 9 * grow;
      const ah = 9 * grow;
      const rim = 3 * grow;
      tp.fillStyle(0x231d17, 1);
      tp.fillTriangle(cx - aw - rim, tipY - ah - rim * 0.6, cx + aw + rim, tipY - ah - rim * 0.6, cx, tipY + rim);
      tp.fillStyle(0xffd84d, 1);
      tp.fillTriangle(cx - aw, tipY - ah, cx + aw, tipY - ah, cx, tipY);
      // 시작 층도 같이: 둘러보기에서 '어디서 출발해 어디로 올라가야 하나'를 먼저 읽는다
      const tag = cam.width < 480 ? '나' : `나 · ${DECK_NAMES[sim.deck]}`;
      if (this.youTag.text !== tag) this.youTag.setText(tag);
      this.youTag.setPosition(Math.round(cx), tipY - ah - rim).setScale(grow).setVisible(true);
    } else this.youTag.setVisible(false);

    this.drawGuide(t, cx, feet, peek);

    // 카메라: 둘러보기 = 전체, 시작 후 = 주인공을 따라감
    const want = peek ? this.overviewZoom() : this.followZoom();
    const z = cam.zoom + (want - cam.zoom) * 0.12;
    cam.setZoom(Math.abs(want - z) < 0.01 ? want : z);
    if (!peek && !this.following) {
      cam.useBounds = true;
      cam.startFollow(this.player, true, 0.16, 0.16);
      this.following = true;
    }
    // 주인공 발이 화면 높이 62% 쯤에 오게: 위층이 더 보이고, 아래 대화창에 가리지 않는다.
    // 대화창이 뜰 때마다 카메라가 출렁이지 않도록 실제 높이 대신 어림값을 쓴다.
    if (this.following) {
      const { width: sw, height: sh } = this.scale;
      const feetY = Math.min(sh * 0.62, sh - DIALOG_ESTIMATE);
      // 좁은 화면에서 열린 메뉴 상자가 가운데의 주인공을 덮으면, 주인공을 메뉴 왼쪽 빈자리로 비켜 세운다
      let footX = sw / 2;
      const box = this.ui.menuOpen() && !sim.paused ? this.ui.menuRect() : null;
      if (box) {
        const half = (PLAYER_W * SCALE * cam.zoom) / 2 + 12;
        const headY = feetY - PLAYER_H * SCALE * cam.zoom - 12;
        const covers = box.left < sw / 2 + half && box.right > sw / 2 - half && box.top < feetY && box.bottom > headY;
        if (covers) footX = Math.max(half, box.left / 2);
      }
      cam.setFollowOffset((footX - sw / 2) / cam.zoom, (feetY - sh / 2) / cam.zoom);
    }
    if (peek) this.centerOverview(this.time0);
    this.mini.setVisible(!peek);

    // 종료 직전 경보: 화면 흔들림
    const left = Math.ceil(sim.timeLeft);
    if (sim.phase === 'run' && left !== this.lastAlarm && (left === 10 || left === 5)) cam.shake(350, 0.004);
    this.lastAlarm = left;

    // 가라앉는 배: 살짝 기운 채 출렁인다
    const targetAngle = 0.012 + Math.sin(t * 0.8) * 0.006;
    this.angle += (targetAngle - this.angle) * 0.05;
    cam.setRotation(this.angle);
  }


  /**
   * 구명보트로 가는 다음 목표를 짚는다. 사다리(노랑)와 구명보트(빨강)를 다른 색으로,
   * 목표가 화면 밖이면 주인공 높이의 화면 가장자리에 그쪽 화살표를 띄운다. 미니맵에는 고리를 친다.
   */
  private drawGuide(t: number, cx: number, feet: number, peek: boolean) {
    const sim = this.sim;
    const g = this.guideG;
    g.clear();
    this.guideHits.length = 0;
    this.guideText.setVisible(false);
    this.edgeText.setVisible(false);
    const gd = peek || sim.paused ? null : sim.guideTarget();
    if (!gd) return;
    const boat = gd.kind === 'boat';
    const color = boat ? 0xff7a5c : 0xffd84d;
    const css = boat ? '#ffb4a0' : '#ffd84d';
    const tx = boat ? gd.x * TILE : gd.x * TILE + TILE / 2;
    const bob = Math.round(Math.abs(Math.sin(t * 4)) * 4);
    // 목표 위: 사다리는 오를 쪽을 가리키는 화살표, 구명보트는 내려꽂는 화살표
    const here = Math.abs(tx - cx) < TILE * (boat ? 2 : 0.75) && gd.y === sim.py;
    const view = this.cameras.main.worldView;
    const z = this.cameras.main.zoom;
    const m = 14 / z;
    const y = Math.round(feet - PLAYER_H * SCALE - 28 / z);
    const leftSide = tx < view.x + m * 2;
    const rightSide = tx > view.right - m * 2;
    if (!here && !leftSide && !rightSide) {
      const tipY = boat ? (gd.y - 2) * TILE - 6 - bob : gd.y * TILE - 6 - bob;
      const w = 9;
      const hgt = 10;
      g.fillStyle(0x231d17, 1);
      if (!boat && gd.dir === 'up') g.fillTriangle(tx - w - 3, tipY + 2, tx + w + 3, tipY + 2, tx, tipY - hgt - 4);
      else g.fillTriangle(tx - w - 3, tipY - hgt - 2, tx + w + 3, tipY - hgt - 2, tx, tipY + 4);
      g.fillStyle(color, 1);
      if (!boat && gd.dir === 'up') g.fillTriangle(tx - w, tipY, tx + w, tipY, tx, tipY - hgt);
      else g.fillTriangle(tx - w, tipY - hgt, tx + w, tipY - hgt, tx, tipY);
      if (!boat) {
        const label = gd.dir === 'up' ? '위층으로' : '아래로';
        if (this.guideText.text !== label) this.guideText.setText(label);
        this.guideText.setColor(css).setPosition(Math.round(tx), tipY - hgt - 6).setVisible(true);
      }
    }
    // 화면 밖이면 가장자리 화살표 (가구를 가리지 않도록 머리 위)
    const hitHeight = Math.max(44 / z, 36);
    if (!here && !leftSide && !rightSide) {
      const width = Math.max(44 / z, boat ? 36 : this.guideText.width + 8);
      const centerY = (boat ? gd.y - 2 : gd.y) * TILE - 20 - bob;
      this.guideHits.push(new Phaser.Geom.Rectangle(tx - width / 2, centerY - hitHeight / 2, width, hitHeight));
    }
    if (leftSide || rightSide) {
      const ax = leftSide ? view.x + m : view.right - m;
      const s = 9;
      const dirX = leftSide ? -1 : 1;
      const label = boat ? '구명보트' : gd.dir === 'up' ? '위층 사다리' : '사다리';
      if (this.edgeText.text !== label) this.edgeText.setText(label);
      const textX = Math.round(ax - dirX * (s * 1.4 + 5));
      this.edgeText
        .setColor(css)
        .setOrigin(leftSide ? 0 : 1, 0.5)
        .setPosition(textX, y)
        .setVisible(true);
      // 받침: 화살표 끝부터 글자 끝까지
      const far = textX - dirX * (this.edgeText.width + 6);
      const x0 = Math.min(ax + dirX * 4, far);
      const x1 = Math.max(ax + dirX * 4, far);
      this.guideHits.push(new Phaser.Geom.Rectangle(x0, y - hitHeight / 2, x1 - x0, hitHeight));
      g.fillStyle(0x231d17, 0.85);
      g.fillRoundedRect(x0, y - s - 5, x1 - x0, (s + 5) * 2, 6);
      g.fillStyle(color, 1);
      g.fillTriangle(ax, y, ax - dirX * s * 1.4, y - s, ax - dirX * s * 1.4, y + s);
    }
    // 미니맵: 목표에 고리
    const mk = this.marker;
    const ty = boat ? (gd.y - 1) * TILE : gd.y * TILE;
    mk.lineStyle(TILE * 0.35, color, 0.6 + 0.4 * Math.abs(Math.sin(t * 4)));
    mk.strokeCircle(tx, ty, TILE * 1.4);
  }
}

export function createPrepGame(parent: HTMLElement, sim: PrepSim, ui: PrepUi): Phaser.Game {
  return new Phaser.Game({
    // 소프트웨어 WebGL에서는 같은 픽셀 원화를 Canvas 2D로 그린다.
    type: fast3D() ? Phaser.AUTO : Phaser.CANVAS,
    parent,
    width: parent.clientWidth || 800,
    height: parent.clientHeight || 600,
    backgroundColor: '#2b2a5a',
    pixelArt: true,
    roundPixels: true,
    scale: { mode: Phaser.Scale.RESIZE },
    scene: [new PrepScene(sim, ui)],
    banner: false,
    audio: { noAudio: true },
    input: { activePointers: 2 },
  });
}
