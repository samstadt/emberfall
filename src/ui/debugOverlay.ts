import Phaser from 'phaser';
import { PALETTE } from '../art/palette';
import { OWNER_PLAYER } from '../entities/projectile';
import type { World } from '../systems/world';
import { FONT_KEY } from './pixelFont';

export interface DebugInfo {
  fps: number;
  stepMs: number;
  particles: number;
  speed: number;
}

/** F1 overlay: FPS, step time, entity counts, pool usage, seed/floor/room, colliders and AI states. */
export class DebugOverlay {
  visible = false;
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly text: Phaser.GameObjects.BitmapText;
  private readonly bg: Phaser.GameObjects.Rectangle;
  private readonly labels: Phaser.GameObjects.BitmapText[] = [];

  constructor(private readonly scene: Phaser.Scene) {
    this.g = scene.add.graphics().setDepth(90);
    this.bg = scene.add.rectangle(2, 30, 112, 66, PALETTE.void, 0.75).setOrigin(0).setDepth(91);
    this.text = scene.add.bitmapText(5, 33, FONT_KEY, '').setDepth(92).setTint(PALETTE.wax);
    this.setVisible(false);
  }

  setVisible(v: boolean): void {
    this.visible = v;
    this.g.setVisible(v);
    this.bg.setVisible(v);
    this.text.setVisible(v);
    if (!v) for (const l of this.labels) l.setVisible(false);
  }

  draw(world: World, info: DebugInfo, alpha: number): void {
    if (!this.visible) return;
    const g = this.g;
    g.clear();
    const room = world.room;
    // Solid tiles
    g.lineStyle(1, PALETTE.slate, 0.6);
    for (let ty = 0; ty < room.rows; ty++)
      for (let tx = 0; tx < room.cols; tx++)
        if (room.isSolid(tx, ty))
          g.strokeRect(tx * room.tile + 0.5, ty * room.tile + 0.5, room.tile - 1, room.tile - 1);
    const lerp = (a: number, b: number): number => a + (b - a) * alpha;
    const p = world.player;
    g.lineStyle(1, PALETTE.yellow, 1);
    g.strokeCircle(lerp(p.px, p.x), lerp(p.py, p.y), p.radius);
    let li = 0;
    let enemies = 0;
    for (const e of world.enemies.items) {
      if (!e.active) continue;
      enemies++;
      g.lineStyle(1, e.dying >= 0 ? PALETTE.slate : PALETTE.flareRed, 1);
      const ex = lerp(e.px, e.x);
      const ey = lerp(e.py, e.y);
      g.strokeCircle(ex, ey, e.radius);
      let label = this.labels[li];
      if (!label) {
        label = this.scene.add
          .bitmapText(0, 0, FONT_KEY, '')
          .setDepth(93)
          .setOrigin(0.5, 1)
          .setTint(PALETTE.cyan);
        this.labels.push(label);
      }
      label
        .setText(`${e.state} ${Math.max(0, Math.ceil(e.hp))}`.toUpperCase()) // the font is uppercase only
        .setPosition(Math.round(ex), Math.round(ey - e.radius - 2 - e.z))
        .setVisible(true);
      li++;
    }
    for (let i = li; i < this.labels.length; i++) this.labels[i]!.setVisible(false);
    let ps = 0;
    let es = 0;
    for (const s of world.shots.items) {
      if (!s.active) continue;
      if (s.owner === OWNER_PLAYER) ps++;
      else es++;
      g.lineStyle(1, s.owner === OWNER_PLAYER ? PALETTE.orange : PALETTE.cyan, 1);
      g.strokeCircle(lerp(s.px, s.x), lerp(s.py, s.y), s.radius);
    }
    const lines = [
      `FPS ${info.fps.toFixed(0)}  STEP ${info.stepMs.toFixed(2)}MS`,
      `SPEED X${info.speed}  ${world.god ? 'GOD' : ''}`,
      `SEED ${world.seed}  FLOOR ${world.floor}`,
      `ROOM ${world.roomIndex} ${world.currentRoom.type.toUpperCase()} ${world.room.id.toUpperCase()}`,
      `STEP ${world.runSteps}  ${world.cutscene ? world.cutscene.toUpperCase() : ''}`,
      `PLAYER 1  ENEMIES ${enemies}`,
      `P.SHOTS ${ps}  E.SHOTS ${es}`,
      `POOL ENEMY ${world.enemies.inUse}/${world.enemies.capacity}`,
      `POOL SHOT ${world.shots.inUse}/${world.shots.capacity}`,
      `PARTICLES ${info.particles}`,
    ];
    this.text.setText(lines.join('\n'));
  }
}
