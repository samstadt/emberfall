/**
 * Story panels (§2): the intro before the first run, and the ending after each final boss. One picture and one
 * line each. Confirm goes to the next panel, Back skips the rest. The pictures are placeholders drawn with
 * shapes until Milestone 8's art.
 */
import Phaser from 'phaser';
import { addArt } from '../art/sheet';
import { PALETTE } from '../art/palette';
import { BASE_HEIGHT, BASE_WIDTH } from '../config';
import type { StoryPanel } from '../schema/types';
import { SERVICES_KEY, type Services } from '../services';
import { readNav } from '../ui/menu';
import { FONT_KEY } from '../ui/pixelFont';
import { wrapText } from './Pause';

export interface StoryData {
  panels: readonly StoryPanel[];
  /** Where to go after the last panel: launched over the scene below, or started in this one's place. */
  then: { scene: string; data?: object; start?: boolean };
}

/** Presses are ignored this long after a panel appears (so a mashed key doesn't skip the story). */
const PANEL_GRACE_MS = 350;
const FRAME_W = 176;
const FRAME_H = 100;
const FRAME_Y = 12;

/**
 * On to choosing a flame for a new run. The first time on a save, the intro's panels come first (§2). Every
 * way into a first run goes through here, so the intro can't be skipped by coming in sideways.
 */
export function toCharacterSelect(scene: Phaser.Scene, s: Services): void {
  if (s.saves.meta.introSeen) {
    scene.scene.start('CharacterSelect');
    return;
  }
  s.saves.meta.introSeen = true;
  s.saves.saveMeta();
  const story: StoryData = { panels: s.data.story.intro, then: { scene: 'CharacterSelect', start: true } };
  scene.scene.start('Story', story);
}

export class StoryScene extends Phaser.Scene {
  private services!: Services;
  private d!: StoryData;
  private index = 0;
  private ageMs = 0;
  private panel!: Phaser.GameObjects.Container;
  private text!: Phaser.GameObjects.BitmapText;
  private count!: Phaser.GameObjects.BitmapText;

  constructor() {
    super('Story');
  }

  create(d: StoryData): void {
    this.services = this.registry.get(SERVICES_KEY) as Services;
    this.d = d;
    this.index = 0;
    const cx = BASE_WIDTH / 2;
    this.add.rectangle(0, 0, BASE_WIDTH, BASE_HEIGHT, PALETTE.void, 1).setOrigin(0);
    this.add
      .rectangle(cx, FRAME_Y + FRAME_H / 2, FRAME_W + 4, FRAME_H + 4, PALETTE.ink)
      .setStrokeStyle(2, PALETTE.brass);
    this.panel = this.add.container(cx - FRAME_W / 2, FRAME_Y);
    this.text = this.add
      .bitmapText(cx, FRAME_Y + FRAME_H + 10, FONT_KEY, '')
      .setOrigin(0.5, 0)
      .setCenterAlign()
      .setTint(PALETTE.wax);
    this.count = this.add.bitmapText(BASE_WIDTH - 6, BASE_HEIGHT - 9, FONT_KEY, '').setOrigin(1, 0);
    this.count.setTint(PALETTE.stoneLight);
    const skip = this.services.input.lastDevice === 'gamepad' ? 'A NEXT   B SKIP' : 'ENTER NEXT   ESC SKIP';
    this.add.bitmapText(6, BASE_HEIGHT - 9, FONT_KEY, skip).setTint(PALETTE.stoneLight);
    this.show();
    this.services.input.clearUi();
  }

  private show(): void {
    const p = this.d.panels[this.index];
    if (!p) return;
    this.ageMs = 0;
    this.panel.removeAll(true);
    this.panel.setAlpha(0);
    drawPanelArt(this, this.panel, p.art, FRAME_W, FRAME_H);
    this.tweens.add({ targets: this.panel, alpha: 1, duration: 400 });
    this.text.setText(wrapText(p.text.toUpperCase(), 52).join('\n')).setAlpha(0);
    this.tweens.add({ targets: this.text, alpha: 1, duration: 500, delay: 150 });
    this.count.setText(`${this.index + 1}/${this.d.panels.length}`);
  }

  private finish(): void {
    const then = this.d.then;
    this.services.input.clearUi();
    if (then.start) {
      this.scene.start(then.scene, then.data);
      return;
    }
    this.scene.launch(then.scene, then.data);
    this.scene.stop();
  }

  override update(_t: number, delta: number): void {
    this.ageMs += delta;
    const input = this.services.input;
    input.pollGamepad();
    const nav = readNav(input);
    input.clearUi();
    if (this.ageMs < PANEL_GRACE_MS) return;
    if (nav.back) {
      this.services.synth.play('menuBack');
      this.finish();
    } else if (nav.confirm) {
      this.services.synth.play('menuSelect');
      this.index++;
      if (this.index >= this.d.panels.length) this.finish();
      else this.show();
    }
  }
}

/** The placeholder picture for one panel, drawn into `c` (its top-left is the frame's). */
export function drawPanelArt(
  scene: Phaser.Scene,
  c: Phaser.GameObjects.Container,
  art: string,
  w: number,
  h: number,
): void {
  const g = scene.add.graphics();
  c.add(g);
  const cx = w / 2;
  const glow = (x: number, y: number, r: number, color: number, alpha: number): void => {
    for (let k = 4; k >= 1; k--) {
      g.fillStyle(color, (alpha * (5 - k)) / 10);
      g.fillCircle(x, y, (r * k) / 4);
    }
  };
  const flame = (x: number, y: number, scale: number, tint?: number): void => {
    const img = addArt(scene, x, y, 'char_wick').setScale(scale);
    if (tint !== undefined) img.setTint(tint);
    c.add(img);
  };
  const lantern = (x: number, y: number, lit: boolean): void => {
    if (lit) glow(x, y, 46, PALETTE.amber, 0.5);
    g.fillStyle(PALETTE.brass, 1);
    g.fillRect(x - 12, y - 26, 24, 5);
    g.fillRect(x - 3, y - 32, 6, 6);
    g.fillStyle(lit ? PALETTE.yellow : PALETTE.stoneDark, 1);
    g.fillRect(x - 14, y - 21, 28, 34);
    g.lineStyle(2, PALETTE.brass, 1);
    g.strokeRect(x - 14, y - 21, 28, 34);
    g.lineBetween(x, y - 21, x, y + 13);
    g.fillStyle(PALETTE.brass, 1);
    g.fillRect(x - 16, y + 13, 32, 5);
  };
  const water = (top: number, color: number = PALETTE.waterDeep): void => {
    g.fillStyle(color, 1);
    g.fillRect(0, top, w, h - top);
    g.lineStyle(1, PALETTE.waterLight, 1);
    for (let x = 4; x < w; x += 14) g.lineBetween(x, top + 3, x + 6, top + 3);
  };
  const gear = (x: number, y: number, r: number, color: number): void => {
    g.fillStyle(color, 1);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      g.fillCircle(x + Math.cos(a) * r, y + Math.sin(a) * r, r * 0.28);
    }
    g.fillCircle(x, y, r * 0.9);
    g.fillStyle(PALETTE.ink, 1);
    g.fillCircle(x, y, r * 0.35);
  };
  g.fillStyle(PALETTE.night, 1);
  g.fillRect(0, 0, w, h);
  switch (art) {
    case 'wake':
      water(h - 18);
      glow(cx, h / 2, 34, PALETTE.amber, 0.35);
      flame(cx, h / 2, 2);
      break;
    case 'lantern_dark':
      water(h - 22);
      glow(cx, 48, 30, PALETTE.slateBlue, 0.2);
      lantern(cx, 52, false);
      break;
    case 'relight':
      water(h - 12, PALETTE.waterLight);
      lantern(cx, 52, true);
      flame(cx, 50, 1);
      break;
    case 'tower':
      g.fillStyle(PALETTE.stoneDark, 1);
      g.fillRect(cx - 26, 6, 52, h - 6);
      g.fillTriangle(cx - 30, 10, cx + 30, 10, cx, -8);
      gear(cx - 34, 40, 12, PALETTE.brass);
      gear(cx + 36, 58, 15, PALETTE.rust);
      g.fillStyle(PALETTE.amber, 1);
      for (let y = 22; y < h - 30; y += 16) g.fillRect(cx - 4, y, 8, 9);
      water(h - 24);
      break;
    case 'descend':
      g.fillStyle(PALETTE.stone, 1);
      for (let k = 0; k < 7; k++) g.fillRect(30 + k * 18, 20 + k * 10, 22, 6);
      glow(40, 14, 16, PALETTE.amber, 0.4);
      flame(40, 12, 1);
      water(h - 16);
      break;
    case 'keeper':
      glow(cx, h / 2, 40, PALETTE.brass, 0.25);
      g.fillStyle(PALETTE.brass, 1);
      g.fillCircle(cx, h / 2, 34);
      g.fillStyle(PALETTE.cream, 1);
      g.fillCircle(cx, h / 2, 29);
      g.lineStyle(2, PALETTE.ink, 1);
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        g.lineBetween(
          cx + Math.cos(a) * 24,
          h / 2 + Math.sin(a) * 24,
          cx + Math.cos(a) * 28,
          h / 2 + Math.sin(a) * 28,
        );
      }
      g.lineBetween(cx, h / 2, cx, h / 2 - 20);
      g.lineBetween(cx, h / 2, cx + 13, h / 2 + 5);
      break;
    case 'ledger':
      g.fillStyle(PALETTE.rust, 1);
      g.fillRect(cx - 52, 24, 104, 56);
      g.fillStyle(PALETTE.wax, 1);
      g.fillRect(cx - 48, 27, 46, 50);
      g.fillRect(cx + 2, 27, 46, 50);
      g.lineStyle(1, PALETTE.stoneLight, 1);
      for (let y = 34; y < 74; y += 6) {
        g.lineBetween(cx - 44, y, cx - 6, y);
        g.lineBetween(cx + 6, y, cx + 44, y);
      }
      g.lineStyle(1, PALETTE.ember, 1);
      g.strokeCircle(cx + 26, 64, 6);
      break;
    case 'hollow':
      glow(cx, h / 2, 34, PALETTE.violet, 0.3);
      flame(cx, h / 2, 2, PALETTE.violet);
      g.fillStyle(PALETTE.void, 1);
      g.fillCircle(cx - 4, h / 2 + 2, 2);
      g.fillCircle(cx + 4, h / 2 + 2, 2);
      break;
    case 'snuffer':
      water(h - 16);
      g.lineStyle(3, PALETTE.brass, 1);
      g.lineBetween(cx - 40, 72, cx + 20, 30);
      g.fillStyle(PALETTE.brass, 1);
      g.fillTriangle(cx + 14, 24, cx + 38, 24, cx + 26, 46);
      g.fillStyle(PALETTE.yellow, 0.6);
      g.fillCircle(cx + 22, 30, 2);
      break;
    default:
      break;
  }
}
