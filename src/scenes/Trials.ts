/**
 * Trials (§24): five preset runs with their own rules. Each one won opens a charm (§23). Up/down picks, Enter
 * starts, Esc goes back.
 */
import Phaser from 'phaser';
import { PALETTE } from '../art/palette';
import { BASE_HEIGHT, BASE_WIDTH } from '../config';
import type { TrialDef } from '../schema/types';
import { SERVICES_KEY, type Services } from '../services';
import { lockedKeys, unlockFor } from '../meta/unlocks';
import { Menu, readNav } from '../ui/menu';
import { FONT_KEY } from '../ui/pixelFont';
import { wrapText } from './Pause';
import type { RunData } from './Run';

export class TrialsScene extends Phaser.Scene {
  private services!: Services;
  private menu!: Menu;
  private trials: TrialDef[] = [];
  private blurb!: Phaser.GameObjects.BitmapText;
  private reward!: Phaser.GameObjects.BitmapText;
  private warn!: Phaser.GameObjects.BitmapText;
  private armed = false;
  private ageMs = 0;
  /** What opens the Trials, while the finale is still locked (a Trial is won at the Great Lantern). */
  private closedBy: string | null = null;

  constructor() {
    super('Trials');
  }

  create(): void {
    this.services = this.registry.get(SERVICES_KEY) as Services;
    const s = this.services;
    const cx = BASE_WIDTH / 2;
    this.armed = false;
    this.ageMs = 0;
    this.trials = [...s.data.trials.values()];
    const won = new Set(s.saves.meta.trials);
    this.closedBy = lockedKeys(s.saves.meta, s.data.unlocks).includes('finale')
      ? (unlockFor(s.data.unlocks, 'finale')?.goal ?? 'Open the Great Lantern.')
      : null;
    this.add.bitmapText(cx, 8, FONT_KEY, 'TRIALS').setOrigin(0.5, 0).setScale(2).setTint(PALETTE.amber);
    this.add
      .bitmapText(cx, 24, FONT_KEY, 'SET RULES. WIN ONE TO OPEN A CHARM.')
      .setOrigin(0.5, 0)
      .setTint(PALETTE.stoneLight);
    this.menu = new Menu(this, { x: 64, y: 40, layout: 'left', width: 144, rowHeight: 11 });
    this.menu.setItems(
      this.trials.map((t) => ({
        label: t.name,
        value: () => (this.closedBy ? 'LOCKED' : won.has(t.id) ? 'WON' : ''),
        confirm: () => this.start(t),
      })),
      0,
    );
    this.blurb = this.add.bitmapText(cx, 102, FONT_KEY, '').setOrigin(0.5, 0).setCenterAlign();
    this.blurb.setTint(PALETTE.wax);
    this.reward = this.add.bitmapText(cx, 124, FONT_KEY, '').setOrigin(0.5, 0).setTint(PALETTE.brass);
    this.warn = this.add.bitmapText(cx, 140, FONT_KEY, '').setOrigin(0.5, 0).setTint(PALETTE.flareRed);
    this.add
      .bitmapText(cx, BASE_HEIGHT - 9, FONT_KEY, 'UP/DOWN CHOOSE   ENTER START   ESC BACK')
      .setOrigin(0.5, 0)
      .setTint(PALETTE.stoneLight);
    this.refresh();
    s.input.clearUi();
  }

  private refresh(): void {
    const s = this.services;
    const t = this.trials[this.menu.index];
    if (!t) return;
    const who = s.data.characters.get(t.character)?.name ?? t.character;
    this.blurb.setText(wrapText(`${t.blurb} Played as ${who}.`.toUpperCase(), 56).join('\n'));
    const unlock = s.data.unlocks.find((u) => u.condition.type === 'trial' && u.condition.id === t.id);
    this.reward.setText(unlock ? `REWARD: ${unlock.reward.toUpperCase()}` : '');
    this.warn.setText(
      this.closedBy
        ? `LOCKED: ${this.closedBy.toUpperCase()}`
        : this.armed
          ? 'PRESS AGAIN: THE SAVED RUN IS LOST'
          : '',
    );
  }

  private start(t: TrialDef): void {
    const s = this.services;
    // Each Trial is won at the Great Lantern, so they open with the finale.
    if (this.closedBy) {
      s.synth.play('deny');
      return;
    }
    if (s.saves.hasRun() && !this.armed) {
      this.armed = true;
      s.synth.play('menuSelect');
      this.refresh();
      return;
    }
    s.saves.clearRun();
    s.synth.play('menuSelect');
    const d: RunData = { character: t.character, mode: `trial:${t.id}` };
    this.scene.start('Run', d);
  }

  override update(_t: number, delta: number): void {
    this.ageMs += delta;
    const input = this.services.input;
    input.pollGamepad();
    const nav = readNav(input);
    input.clearUi();
    if (this.ageMs < 200) return;
    if (nav.back) {
      this.services.synth.play('menuBack');
      this.scene.start('Title');
      return;
    }
    const before = this.menu.index;
    this.menu.handle({ ...nav, back: false });
    if (this.menu.index !== before) {
      this.armed = false;
      this.services.synth.play('menuMove');
    }
    this.refresh();
  }
}
