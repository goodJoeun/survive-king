/**
 * 준비 단계 렌더러 (Phaser 4). 도트 타일맵 + 주인공을 따라가는 카메라.
 * 게임 규칙은 PrepSim에 있고, 여기서는 그리기와 입력 전달만 한다.
 * 메뉴(가구 열기·가방 교체·탑승 확인 등)가 열려 있으면 키 입력을 React 쪽 메뉴로 넘긴다.
 */
import Phaser from 'phaser';
import type { Dir, PrepSim } from './prepSim';
import { ART, drawBoat, drawBubble, drawFurniture, drawPlayerFrames, drawSeaTile, drawShipBase } from './pixelArt';
import { CONTAINERS, type ContainerKind, FLOOD_ROWS, H, ROOM_NAMES, W, idx } from './shipGen';

export const TILE = 32;
const SCALE = TILE / ART;
/** 둘러보기 때 아래 대화창이 가리는 높이(px) */
const OVERVIEW_DIALOG = 130;

export type MenuKey = 'up' | 'down' | 'a' | 'b';

/** React HUD와 주고받는 통로 */
export interface PrepUi {
  menuOpen(): boolean;
  menuKey(k: MenuKey): void;
}

const EMOJI_FONT = '"Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';
export const PIXEL_FONT = 'Galmuri11, "Malgun Gothic", sans-serif';
const PIXEL_FONT_SMALL = 'Galmuri9, Galmuri11, "Malgun Gothic", sans-serif';

const KINDS = Object.keys(CONTAINERS).filter((k) => k !== 'boat') as Exclude<ContainerKind, 'boat'>[];

export class PrepScene extends Phaser.Scene {
  private sim: PrepSim;
  private ui: PrepUi;
  private dyn!: Phaser.GameObjects.Graphics;
  private water!: Phaser.GameObjects.Graphics;
  private fog!: Phaser.GameObjects.Graphics;
  private top!: Phaser.GameObjects.Graphics;
  private marker!: Phaser.GameObjects.Graphics;
  private seaBg!: Phaser.GameObjects.TileSprite;
  private furnSprites = new Map<number, Phaser.GameObjects.Image>();
  private furnLabels = new Map<number, Phaser.GameObjects.Text>();
  private bubbles = new Map<number, Phaser.GameObjects.Image>();
  private itemTexts = new Map<number, Phaser.GameObjects.Text>();
  private player!: Phaser.GameObjects.Image;
  private mini!: Phaser.Cameras.Scene2D.Camera;
  private minimapOnly: Phaser.GameObjects.GameObject[] = [];
  private mainOnly: Phaser.GameObjects.GameObject[] = [];
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private lastDir: Dir | null = null;
  private lastStage = 0;
  private angle = 0;
  private time0 = 0;
  private following = false;
  private stepCount = 0;
  private lastTile = '';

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
    this.addTex('sea', drawSeaTile());
    this.addTex('bubble', drawBubble());
    for (const k of KINDS) this.addTex(`furn-${k}`, drawFurniture(k));
    const frames = drawPlayerFrames();
    for (const dir of ['down', 'up', 'right'] as const) frames[dir].forEach((c, i) => this.addTex(`pl-${dir}-${i}`, c));

    // 바깥 바다
    const span = Math.max(W, H) * TILE * 3;
    this.seaBg = this.add
      .tileSprite((W * TILE) / 2, (H * TILE) / 2, span, span, 'sea')
      .setTileScale(SCALE)
      .setDepth(-1);
    this.add.image(0, 0, 'ship-base').setOrigin(0).setScale(SCALE).setDepth(0);

    // 가구
    for (const f of sim.layout.furniture) {
      if (f.kind === 'boat') {
        this.addTex(`boat-${f.w}`, drawBoat(f.w));
        const img = this.add.image(f.x * TILE, f.y * TILE, `boat-${f.w}`).setOrigin(0).setScale(SCALE).setDepth(2);
        this.furnSprites.set(f.fid, img);
        const lbl = this.pixelText((f.x + f.w / 2) * TILE, f.y * TILE + TILE + 2, '구명보트', 9, '#ffffff', PIXEL_FONT_SMALL).setOrigin(0.5, 0);
        this.furnLabels.set(f.fid, lbl);
        continue;
      }
      const img = this.add
        .image(f.x * TILE, f.y * TILE, `furn-${f.kind}`)
        .setOrigin(0)
        .setScale(SCALE)
        .setDepth(2 + f.y * 0.01);
      this.furnSprites.set(f.fid, img);
      const lbl = this.pixelText(f.x * TILE + TILE / 2, f.y * TILE + TILE - 4, CONTAINERS[f.kind].label, 9, '#fff6dc', PIXEL_FONT_SMALL).setOrigin(
        0.5,
        0,
      );
      this.furnLabels.set(f.fid, lbl);
      const b = this.add
        .image(f.x * TILE + TILE - 6, f.y * TILE - 4, 'bubble')
        .setScale(SCALE)
        .setDepth(8.5)
        .setVisible(false);
      this.bubbles.set(f.fid, b);
    }

    this.dyn = this.add.graphics().setDepth(1);
    this.player = this.add.image(0, 0, 'pl-up-0').setScale(SCALE).setOrigin(0.5, 0.78);
    this.water = this.add.graphics().setDepth(5);
    this.fog = this.add.graphics().setDepth(7);
    this.top = this.add.graphics().setDepth(9);

    for (const r of sim.layout.rooms) {
      if (r.id === 'corridor') continue;
      const y = r.id === 'lifeboat' ? (r.y1 + 1) * TILE - 16 : r.y0 * TILE + 3;
      const t = this.pixelText(r.x0 * TILE + 4, y, ROOM_NAMES[r.id], 11, '#ffffff', PIXEL_FONT).setDepth(8);
      this.mainOnly.push(t);
    }

    // 미니맵 전용: 테두리와 내 위치 표시
    const frame = this.add.graphics().setDepth(20);
    frame.lineStyle(TILE * 0.6, 0x231d17, 1);
    frame.strokeRect(-TILE * 0.3, -TILE * 0.3, W * TILE + TILE * 0.6, H * TILE + TILE * 0.6);
    this.marker = this.add.graphics().setDepth(21);
    this.minimapOnly.push(frame, this.marker);

    const kb = this.input.keyboard!;
    this.keys = kb.addKeys('UP,DOWN,LEFT,RIGHT,W,A,S,D,SPACE,E,ENTER,Z,X,P,ESC,BACKSPACE') as Record<string, Phaser.Input.Keyboard.Key>;
    kb.addCapture('UP,DOWN,LEFT,RIGHT,SPACE');

    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (this.ui.menuOpen()) return;
      if (this.mini.visible && this.mini.worldView && p.x >= this.mini.x && p.y >= this.mini.y && p.x <= this.mini.x + this.mini.width && p.y <= this.mini.y + this.mini.height) return;
      const wp = this.cameras.main.getWorldPoint(p.x, p.y);
      this.sim.tapTile(Math.floor(wp.x / TILE), Math.floor(wp.y / TILE));
    });

    const cam = this.cameras.main;
    cam.setBackgroundColor('#245f93');
    cam.setBounds(-TILE * 2, -TILE * 2, (W + 4) * TILE, (H + 4) * TILE);
    cam.useBounds = false;
    cam.setRoundPixels(true);
    cam.ignore(this.minimapOnly);

    this.mini = this.cameras.add(0, 0, 100, 100).setName('mini');
    this.mini.setBackgroundColor('rgba(10,20,30,0.85)');
    this.mini.ignore([...this.mainOnly, ...this.furnLabels.values(), ...this.bubbles.values(), this.seaBg]);

    this.layoutCameras();
    cam.setZoom(this.overviewZoom());
    this.centerOverview();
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

  /** 픽셀이 고르게 보이도록 0.5 단위로 맞춘 따라가기 배율 */
  private followZoom(): number {
    const { width, height } = this.scale;
    const z = Math.min(height / (10.5 * TILE), width / (12 * TILE));
    return Math.max(1, Math.floor(z * 2) / 2);
  }

  /** 둘러보기: 배 전체가 대화창 위로 보이게 */
  private overviewZoom(): number {
    const { width, height } = this.scale;
    return Math.min(width / ((W + 1) * TILE), (height - OVERVIEW_DIALOG) / ((H + 0.6) * TILE));
  }

  private centerOverview() {
    const cam = this.cameras.main;
    cam.centerOn((W * TILE) / 2, (H * TILE) / 2 + OVERVIEW_DIALOG / 2 / cam.zoom);
  }

  private layoutCameras() {
    const { width, height } = this.scale;
    const mw = Math.round(Math.max(84, Math.min(150, width * 0.16)));
    const mh = Math.round((mw * H) / W);
    const margin = 10;
    this.mini.setViewport(width - mw - margin, margin, mw, Math.min(mh, height - margin * 2));
    this.mini.setZoom(mw / ((W + 0.6) * TILE));
    this.mini.centerOn((W * TILE) / 2, (H * TILE) / 2);
  }

  update(time: number, delta: number) {
    const dt = Math.min(delta / 1000, 0.25);
    this.time0 = time;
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
    g.clear();

    // 가구 상태
    const ctxAction = sim.contextAction();
    const target = ctxAction.kind !== 'none' && ctxAction.kind !== 'pickup' ? sim.adjacentFurniture() : undefined;
    for (const f of sim.layout.furniture) {
      const img = this.furnSprites.get(f.fid);
      const visible = sim.isRoomVisible(f.room);
      if (f.kind !== 'boat' && img) {
        if (f.searched) img.setTint(0xb8b0a4);
        else img.clearTint();
      }
      const lbl = this.furnLabels.get(f.fid);
      if (lbl) lbl.setVisible(visible && (f.kind === 'boat' || !f.searched));
      const b = this.bubbles.get(f.fid);
      if (b) {
        b.setVisible(visible && f.searched && f.contents.length > 0);
        b.y = f.y * TILE - 4 + Math.round(Math.sin(t * 5 + f.fid) * 2);
      }
    }
    if (target) {
      // 깜빡이는 모서리 괄호
      const x0 = target.x * TILE;
      const y0 = target.y * TILE;
      const w = target.w * TILE;
      const o = Math.round(1 + Math.sin(t * 9) * 2);
      const L = 8;
      g.fillStyle(0xffffff, 1);
      for (const [cx, cy, sx, sy] of [
        [x0 - o, y0 - o, 1, 1],
        [x0 + w + o, y0 - o, -1, 1],
        [x0 - o, y0 + TILE + o, 1, -1],
        [x0 + w + o, y0 + TILE + o, -1, -1],
      ]) {
        g.fillRect(sx > 0 ? cx : cx - L, sy > 0 ? cy : cy - 3, L, 3);
        g.fillRect(sx > 0 ? cx : cx - 3, sy > 0 ? cy : cy - L, 3, L);
      }
    }

    // 이동 경로 (네모 발자국)
    g.fillStyle(0xffffff, 0.7);
    for (const p of sim.path) g.fillRect(p.x * TILE + TILE / 2 - 3, p.y * TILE + TILE / 2 - 3, 6, 6);

    // 바닥 물건
    const alive = new Set<number>();
    for (const it of sim.layout.floorItems) {
      alive.add(it.uid);
      let txt = this.itemTexts.get(it.uid);
      if (!txt) {
        txt = this.add
          .text(0, 0, this.emojiFor(it.id), { fontFamily: EMOJI_FONT, fontSize: '20px', resolution: 3 })
          .setOrigin(0.5);
        txt.texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
        this.itemTexts.set(it.uid, txt);
      }
      txt.setDepth(2 + it.y * 0.01 + 0.004);
      txt.setPosition(it.x * TILE + TILE / 2, it.y * TILE + TILE / 2 - 2 + Math.round(Math.sin(t * 3 + it.uid) * 1.5));
      const room = sim.layout.roomOf[idx(it.x, it.y)];
      const vis = !room || sim.isRoomVisible(room);
      txt.setVisible(vis);
      if (vis) {
        g.fillStyle(0x000000, 0.25);
        g.fillEllipse(it.x * TILE + TILE / 2, it.y * TILE + TILE - 6, 18, 6);
        // 반짝임
        const tw = (t * 1.5 + it.uid * 0.37) % 1;
        if (tw < 0.25) {
          const sx = it.x * TILE + TILE - 7;
          const sy = it.y * TILE + 5;
          g.fillStyle(0xffffff, 1 - tw * 4);
          g.fillRect(sx - 1, sy - 4, 2, 8);
          g.fillRect(sx - 4, sy - 1, 8, 2);
        }
      }
    }
    for (const [uid, txt] of this.itemTexts) {
      if (!alive.has(uid)) {
        txt.destroy();
        this.itemTexts.delete(uid);
      }
    }

    // 물
    const w = this.water;
    w.clear();
    const row = FLOOD_ROWS[sim.stage];
    if (sim.stage > 0) {
      w.fillStyle(0x2f7fc0, 0.62);
      w.fillRect(-TILE * 3, row * TILE, (W + 6) * TILE, (H - row + 3) * TILE);
      w.fillStyle(0xbfe4f7, 0.8);
      for (let x = -TILE * 3; x < (W + 3) * TILE; x += 8) {
        const yy = row * TILE + Math.round(Math.sin(t * 4 + x * 0.08) * 2) * 2;
        w.fillRect(x, yy, 6, 2);
      }
    }
    if (sim.warnStage > sim.stage && sim.phase === 'run') {
      const wrow = FLOOD_ROWS[sim.warnStage];
      w.fillStyle(0xe4472f, 0.12 + 0.12 * Math.sin(t * 10));
      w.fillRect(0, wrow * TILE, W * TILE, (row - wrow) * TILE);
    }

    // 주인공
    const pos = sim.renderPos();
    const cx = pos.x * TILE + TILE / 2;
    const cy = pos.y * TILE + TILE / 2;
    const tileKey = `${sim.px},${sim.py}`;
    if (tileKey !== this.lastTile) {
      this.lastTile = tileKey;
      this.stepCount++;
    }
    const moving = sim.stepT < 1;
    const frame = moving ? 1 + (this.stepCount % 2) : 0;
    const dir = sim.facing === 'left' ? 'right' : sim.facing;
    this.player.setTexture(`pl-${dir}-${frame}`);
    this.player.setFlipX(sim.facing === 'left');
    this.player.setDepth(2 + sim.py * 0.01 + 0.006);
    const shake = sim.stun > 0 ? Math.round(Math.sin(t * 40) * 2) : 0;
    this.player.setPosition(Math.round(cx) + shake, Math.round(cy + TILE * 0.28) - (moving && frame ? 2 : 0));
    g.fillStyle(0x000000, 0.28);
    g.fillEllipse(cx, cy + TILE * 0.3, 20, 7);

    // 미니맵 위치 점
    const m = this.marker;
    m.clear();
    m.fillStyle(0xffd84d, 0.5 + 0.5 * Math.abs(Math.sin(t * 4)));
    m.fillCircle(cx, cy, TILE * 0.9);
    m.lineStyle(TILE * 0.25, 0x231d17, 1);
    m.strokeCircle(cx, cy, TILE * 0.9);

    // 어둠 (가 본 적 없는 방)
    const f = this.fog;
    f.clear();
    for (const r of sim.layout.rooms) {
      if (sim.isRoomVisible(r.id)) continue;
      f.fillStyle(0x0b0f16, 0.86);
      f.fillRect(r.x0 * TILE, r.y0 * TILE, (r.x1 - r.x0 + 1) * TILE, (r.y1 - r.y0 + 1) * TILE);
      // 물음표 무늬
      f.fillStyle(0xffffff, 0.08);
      for (let yy = r.y0; yy <= r.y1; yy += 2) for (let xx = r.x0 + (yy % 4 ? 1 : 0); xx <= r.x1; xx += 3) f.fillRect(xx * TILE + 14, yy * TILE + 14, 4, 4);
    }

    // 뒤지기 진행 막대
    const tp = this.top;
    tp.clear();
    if (sim.searching) {
      const p = sim.searchProgress();
      const bx = Math.round(cx - 20);
      const by = Math.round(cy - TILE - 6);
      tp.fillStyle(0x231d17, 1);
      tp.fillRect(bx - 2, by - 2, 44, 10);
      tp.fillStyle(0xfff6dc, 1);
      tp.fillRect(bx, by, 40, 6);
      tp.fillStyle(0x4cb05a, 1);
      tp.fillRect(bx, by, Math.round(40 * p), 6);
    }

    // 카메라: 둘러보기 = 전체, 시작 후 = 주인공을 따라감
    const cam = this.cameras.main;
    const peek = sim.phase === 'peek';
    const want = peek ? this.overviewZoom() : this.followZoom();
    const z = cam.zoom + (want - cam.zoom) * 0.12;
    cam.setZoom(Math.abs(want - z) < 0.01 ? want : z);
    if (!peek && !this.following) {
      cam.useBounds = true;
      cam.startFollow(this.player, true, 0.18, 0.18);
      this.following = true;
    }
    if (peek) this.centerOverview();
    this.mini.setVisible(!peek);

    // 기울기·흔들림
    if (sim.stage !== this.lastStage) {
      this.lastStage = sim.stage;
      cam.shake(450, 0.008);
    }
    const targetAngle = sim.stage * 0.028 + (sim.stage > 0 ? Math.sin(t * 0.9) * 0.006 : 0);
    this.angle += (targetAngle - this.angle) * 0.05;
    cam.setRotation(this.angle);
    this.seaBg.tilePositionX = (t * 3) % (ART * 2);
  }

  private emojiFor(id: string): string {
    if (id === 'dog') return '🐕';
    if (id === 'cat') return '🐈';
    return ITEM_EMOJI[id] ?? '❔';
  }
}

let ITEM_EMOJI: Record<string, string> = {};

export function createPrepGame(parent: HTMLElement, sim: PrepSim, emoji: Record<string, string>, ui: PrepUi): Phaser.Game {
  ITEM_EMOJI = emoji;
  return new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: parent.clientWidth || 800,
    height: parent.clientHeight || 600,
    backgroundColor: '#245f93',
    pixelArt: true,
    roundPixels: true,
    scale: { mode: Phaser.Scale.RESIZE },
    scene: [new PrepScene(sim, ui)],
    banner: false,
    audio: { noAudio: true },
    input: { activePointers: 2 },
  });
}
