/**
 * 준비 단계 렌더러 (Phaser 4). 탑뷰 2D 회색 박스 맵.
 * 게임 규칙은 PrepSim에 있고, 여기서는 그리기와 입력 전달만 한다.
 */
import Phaser from 'phaser';
import type { RoomId } from '../content/types';
import type { Dir, PrepSim } from './prepSim';
import { CONTAINERS, FLOOD_ROWS, H, ROOM_NAMES, T, W, idx } from './shipGen';

export const TILE = 32;

const COLORS = {
  sea: 0x0e2f44,
  wall: 0x27323b,
  door: 0x6b5a46,
  furniture: 0x5b4b3c,
  furnitureSearched: 0x8a8177,
  boat: 0xf08a24,
  water: 0x1f6fa8,
  fog: 0x0a1016,
  player: 0xffd84d,
  highlight: 0xffe066,
};

const ROOM_COLORS: Record<RoomId, number> = {
  my_cabin: 0xc8b89a,
  next_cabin: 0xbcaa8a,
  corridor: 0x98a3a9,
  dining: 0xb39a72,
  kitchen: 0xa5b7ae,
  infirmary: 0xd3dce0,
  storage: 0x8c8270,
  lifeboat: 0x9bb3bf,
};

const EMOJI_FONT = '"Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';
const LABEL_FONT = '"Pretendard","Apple SD Gothic Neo","Malgun Gothic",sans-serif';

export class PrepScene extends Phaser.Scene {
  private sim: PrepSim;
  private base!: Phaser.GameObjects.Graphics;
  private dyn!: Phaser.GameObjects.Graphics;
  private fog!: Phaser.GameObjects.Graphics;
  private top!: Phaser.GameObjects.Graphics;
  private furnLabels = new Map<number, Phaser.GameObjects.Text>();
  private itemTexts = new Map<number, Phaser.GameObjects.Text>();
  private roomLabels: { id: RoomId; text: Phaser.GameObjects.Text }[] = [];
  private playerText!: Phaser.GameObjects.Text;
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private lastDir: Dir | null = null;
  private lastStage = 0;
  private angle = 0;
  private time0 = 0;

  constructor(sim: PrepSim) {
    super({ key: 'prep' });
    this.sim = sim;
  }

  create() {
    const res = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
    this.base = this.add.graphics().setDepth(0);
    this.drawBase();

    for (const f of this.sim.layout.furniture) {
      const info = CONTAINERS[f.kind];
      const t = this.add
        .text((f.x + f.w / 2) * TILE, f.y * TILE + TILE / 2, info.label, {
          fontFamily: LABEL_FONT,
          fontSize: f.kind === 'boat' ? '15px' : '12px',
          color: '#ffffff',
          fontStyle: 'bold',
          resolution: res,
        })
        .setOrigin(0.5)
        .setDepth(3.5);
      this.furnLabels.set(f.fid, t);
    }

    this.dyn = this.add.graphics().setDepth(3);
    this.playerText = this.add
      .text(0, 0, '🧍', { fontFamily: EMOJI_FONT, fontSize: '26px', resolution: res })
      .setOrigin(0.5, 0.6)
      .setDepth(6);
    this.fog = this.add.graphics().setDepth(7);
    this.top = this.add.graphics().setDepth(9);

    for (const r of this.sim.layout.rooms) {
      if (r.id === 'corridor') continue;
      const t = this.add
        .text(r.x0 * TILE + 3, r.y0 * TILE + 2, ROOM_NAMES[r.id], {
          fontFamily: LABEL_FONT,
          fontSize: '14px',
          fontStyle: 'bold',
          color: '#ffffff',
          stroke: '#000000',
          strokeThickness: 4,
          resolution: res,
        })
        .setDepth(8)
        .setAlpha(0.9);
      if (r.id === 'lifeboat') t.setPosition(r.x0 * TILE + 3, (r.y1 + 1) * TILE - 19);
      this.roomLabels.push({ id: r.id, text: t });
    }
    const corr = this.add
      .text(8 * TILE + TILE / 2, 14 * TILE, '복\n도', {
        fontFamily: LABEL_FONT,
        fontSize: '11px',
        color: '#ffffff',
        stroke: '#000000',
        strokeThickness: 3,
        align: 'center',
        resolution: res,
      })
      .setOrigin(0.5)
      .setDepth(8)
      .setAlpha(0.6);
    void corr;

    const kb = this.input.keyboard!;
    this.keys = kb.addKeys('UP,DOWN,LEFT,RIGHT,W,A,S,D,SPACE,E,ENTER,P,ESC') as Record<string, Phaser.Input.Keyboard.Key>;
    kb.addCapture('UP,DOWN,LEFT,RIGHT,SPACE');

    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      const wp = this.cameras.main.getWorldPoint(p.x, p.y);
      this.sim.tapTile(Math.floor(wp.x / TILE), Math.floor(wp.y / TILE));
    });

    const cam = this.cameras.main;
    cam.setBackgroundColor(COLORS.sea);
    cam.centerOn((W * TILE) / 2, (H * TILE) / 2);
  }

  private drawBase() {
    const g = this.base;
    const { tiles, roomOf } = this.sim.layout;
    g.clear();
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = idx(x, y);
        const t = tiles[i];
        let color = COLORS.wall;
        if (t === T.Floor) color = ROOM_COLORS[roomOf[i] ?? 'corridor'];
        else if (t === T.Door) color = COLORS.door;
        g.fillStyle(color, 1);
        g.fillRect(x * TILE, y * TILE, TILE, TILE);
        if (t === T.Floor) {
          g.lineStyle(1, 0x000000, 0.06);
          g.strokeRect(x * TILE + 0.5, y * TILE + 0.5, TILE - 1, TILE - 1);
        }
      }
    }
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
    let dir: Dir | null = null;
    if (k.UP.isDown || k.W.isDown) dir = 'up';
    else if (k.DOWN.isDown || k.S.isDown) dir = 'down';
    else if (k.LEFT.isDown || k.A.isDown) dir = 'left';
    else if (k.RIGHT.isDown || k.D.isDown) dir = 'right';
    if (dir !== this.lastDir) {
      this.sim.setDir(dir);
      this.lastDir = dir;
    }
    const JD = Phaser.Input.Keyboard.JustDown;
    if (JD(k.SPACE) || JD(k.E)) {
      if (this.sim.confirmBoard) this.sim.board();
      else if (this.sim.phase === 'peek') this.sim.startRun();
      else this.sim.interact();
    }
    if (JD(k.ENTER) && this.sim.confirmBoard) this.sim.board();
    if (JD(k.ESC)) {
      if (this.sim.confirmBoard) this.sim.cancelBoard();
      else if (this.sim.pendingSwap) this.sim.cancelSwap();
      else if (this.sim.openFid !== null) this.sim.closeContainer();
    }
    if (JD(k.P)) this.sim.togglePause();
  }

  private render() {
    const sim = this.sim;
    const g = this.dyn;
    const t = this.time0 / 1000;
    g.clear();

    // 가구
    const ctxAction = sim.contextAction();
    const target = ctxAction.kind !== 'none' && ctxAction.kind !== 'pickup' ? sim.adjacentFurniture() : undefined;
    for (const f of sim.layout.furniture) {
      const x = f.x * TILE;
      const y = f.y * TILE;
      const wpx = f.w * TILE;
      if (f.kind === 'boat') {
        g.fillStyle(COLORS.boat, 1);
        g.fillRoundedRect(x + 2, y + 4, wpx - 4, TILE - 6, 10);
        g.lineStyle(2, 0xffffff, 0.8);
        g.strokeRoundedRect(x + 2, y + 4, wpx - 4, TILE - 6, 10);
        continue;
      }
      g.fillStyle(f.searched ? COLORS.furnitureSearched : COLORS.furniture, 1);
      g.fillRect(x + 3, y + 3, TILE - 6, TILE - 6);
      if (f.searched && f.contents.length > 0) {
        g.fillStyle(0xffd84d, 1);
        g.fillCircle(x + TILE - 6, y + 6, 5);
      }
      const label = this.furnLabels.get(f.fid);
      if (label) label.setAlpha(f.searched ? 0.55 : 1);
    }
    if (target) {
      g.lineStyle(2, COLORS.highlight, 0.6 + 0.4 * Math.sin(t * 8));
      g.strokeRect(target.x * TILE + 1, target.y * TILE + 1, target.w * TILE - 2, TILE - 2);
    }

    // 이동 경로
    g.fillStyle(0xffffff, 0.55);
    for (const p of sim.path) g.fillCircle(p.x * TILE + TILE / 2, p.y * TILE + TILE / 2, 2.5);

    // 바닥 물건
    const alive = new Set<number>();
    for (const it of sim.layout.floorItems) {
      alive.add(it.uid);
      let txt = this.itemTexts.get(it.uid);
      if (!txt) {
        txt = this.add
          .text(it.x * TILE + TILE / 2, it.y * TILE + TILE / 2, this.emojiFor(it.id), {
            fontFamily: EMOJI_FONT,
            fontSize: '25px',
            resolution: Math.min(3, Math.max(1, window.devicePixelRatio || 1)),
          })
          .setOrigin(0.5)
          .setDepth(4);
        this.itemTexts.set(it.uid, txt);
      }
      txt.setPosition(it.x * TILE + TILE / 2, it.y * TILE + TILE / 2 + Math.sin(t * 3 + it.uid) * 1.2);
      const room = sim.layout.roomOf[idx(it.x, it.y)];
      txt.setVisible(!room || sim.isRoomVisible(room));
    }
    for (const [uid, txt] of this.itemTexts) {
      if (!alive.has(uid)) {
        txt.destroy();
        this.itemTexts.delete(uid);
      }
    }

    // 물
    const row = FLOOD_ROWS[sim.stage];
    if (sim.stage > 0) {
      g.fillStyle(COLORS.water, 0.62);
      g.fillRect(0, row * TILE, W * TILE, (H - row) * TILE);
      g.lineStyle(2, 0x9fd8ff, 0.5);
      for (let x = 0; x < W * TILE; x += 16) {
        const yy = row * TILE + 3 + Math.sin(t * 4 + x * 0.15) * 2;
        g.lineBetween(x, yy, x + 10, yy);
      }
    }
    if (sim.warnStage > sim.stage && sim.phase === 'run') {
      const wrow = FLOOD_ROWS[sim.warnStage];
      g.fillStyle(0x3aa0ff, 0.15 + 0.15 * Math.sin(t * 10));
      g.fillRect(0, wrow * TILE, W * TILE, (row - wrow) * TILE);
    }

    // 플레이어
    const pos = sim.renderPos();
    const cx = pos.x * TILE + TILE / 2;
    const cy = pos.y * TILE + TILE / 2;
    g.fillStyle(0x000000, 0.25);
    g.fillEllipse(cx, cy + 10, 20, 8);
    g.lineStyle(3, COLORS.player, 1);
    g.strokeCircle(cx, cy, 13);
    this.playerText.setPosition(cx, cy + (sim.stun > 0 ? Math.sin(t * 40) * 2 : 0));

    // 안개(가 본 적 없는 방)
    const f = this.fog;
    f.clear();
    for (const r of sim.layout.rooms) {
      if (sim.isRoomVisible(r.id)) continue;
      f.fillStyle(COLORS.fog, 0.78);
      f.fillRect(r.x0 * TILE, r.y0 * TILE, (r.x1 - r.x0 + 1) * TILE, (r.y1 - r.y0 + 1) * TILE);
    }

    // 뒤지기 진행 막대
    const tp = this.top;
    tp.clear();
    if (sim.searching) {
      const p = sim.searchProgress();
      tp.fillStyle(0x000000, 0.7);
      tp.fillRoundedRect(cx - 18, cy - 26, 36, 7, 3);
      tp.fillStyle(0x7fd1ff, 1);
      tp.fillRoundedRect(cx - 17, cy - 25, 34 * p, 5, 2);
    }

    // 기울기·흔들림
    const cam = this.cameras.main;
    if (sim.stage !== this.lastStage) {
      this.lastStage = sim.stage;
      cam.shake(450, 0.008);
    }
    const targetAngle = sim.stage * 0.028 + (sim.stage > 0 ? Math.sin(t * 0.9) * 0.006 : 0);
    this.angle += (targetAngle - this.angle) * 0.05;
    cam.setRotation(this.angle);
    cam.setZoom(1 - sim.stage * 0.03);
  }

  private emojiFor(id: string): string {
    if (id === 'dog') return '🐕';
    if (id === 'cat') return '🐈';
    return ITEM_EMOJI[id] ?? '❔';
  }
}

let ITEM_EMOJI: Record<string, string> = {};

export function createPrepGame(parent: HTMLElement, sim: PrepSim, emoji: Record<string, string>): Phaser.Game {
  ITEM_EMOJI = emoji;
  return new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: W * TILE,
    height: H * TILE,
    backgroundColor: '#0e2f44',
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    scene: [new PrepScene(sim)],
    banner: false,
    audio: { noAudio: true },
    input: { activePointers: 2 },
  });
}
