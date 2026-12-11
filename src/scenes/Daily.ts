/**
 * The Daily Run (§24): today's date (UTC), today's character, and whether today's first try is still to come.
 * Below, the table of past Dailies once "Finish a Daily Run" has opened it (§23).
 */
import Phaser from 'phaser';
import { addArt } from '../art/sheet';
import { PALETTE } from '../art/palette';
import { BASE_HEIGHT, BASE_WIDTH } from '../config';
import { dailyCharacter, dailySeed, utcDate } from '../meta/daily';
import { dailyPlayed } from '../meta/meta';
import { lockedKeys } from '../meta/unlocks';
import { SERVICES_KEY, type Services } from '../services';
import { Menu, readNav } from '../ui/menu';
import { FONT_KEY } from '../ui/pixelFont';
import type { RunData } from './Run';

const TABLE_ROWS = 5;

export class DailyScene extends Phaser.Scene {
  private services!: Services;
  private menu!: Menu;
  private date = '';
  private character = '';
  /** Starting with a saved run waiting asks twice. */
  private armed = false;
  private hintText!: Phaser.GameObjects.BitmapText;
  private ageMs = 0;

  constructor() {
    super('Daily');
  }

  create(): void {
    this.services = this.registry.get(SERVICES_KEY) as Services;
    const s = this.services;
    const meta = s.saves.meta;
    const cx = BASE_WIDTH / 2;
    this.armed = false;
    this.ageMs = 0;
    this.date = utcDate(new Date());
    this.character = dailyCharacter(this.date, [...s.data.characters.keys()]);
    const ch = s.data.characters.get(this.character)!;
    const played = dailyPlayed(meta, this.date);
    const today = meta.dailyScores.find((d) => d.date === this.date);

    this.add.bitmapText(cx, 8, FONT_KEY, 'DAILY RUN').setOrigin(0.5, 0).setScale(2).setTint(PALETTE.amber);
    this.add
      .bitmapText(cx, 24, FONT_KEY, `${this.date}  (UTC)   THE SAME TOWER FOR EVERYONE TODAY`)
      .setOrigin(0.5, 0)
      .setTint(PALETTE.stoneLight);
    addArt(this, cx, 40, `char_${ch.id}`).setScale(1.5);
    this.add.bitmapText(cx, 56, FONT_KEY, ch.name.toUpperCase()).setOrigin(0.5, 0).setTint(PALETTE.amber);
    this.add
      .bitmapText(
        cx,
        66,
        FONT_KEY,
        played
          ? `TODAY'S SCORE ${today?.score ?? 0}. ANOTHER GO IS PRACTICE.`
          : 'YOUR FIRST TRY TODAY IS THE ONE THAT COUNTS.',
      )
      .setOrigin(0.5, 0)
      .setTint(played ? PALETTE.stoneLight : PALETTE.wax);

    this.menu = new Menu(this, { x: cx, y: 80, layout: 'horizontal', gap: 24 });
    this.menu.setItems(
      [
        {
          label: () => (this.armed ? 'Lose the saved run?' : played ? 'Practice' : 'Start'),
          confirm: () => this.start(played),
        },
        { label: 'Back', confirm: () => this.back() },
      ],
      0,
    );
    this.hintText = this.add.bitmapText(cx, 89, FONT_KEY, '').setOrigin(0.5, 0).setTint(PALETTE.flareRed);

    // The table of past Dailies (§23: "Finish a Daily Run").
    const open = !lockedKeys(meta, s.data.unlocks).includes('feature:dailyHistory');
    const top = 100;
    if (!open) {
      this.add
        .bitmapText(cx, top + 16, FONT_KEY, 'FINISH A DAILY RUN TO KEEP A TABLE\nOF YOUR PAST DAILIES HERE.')
        .setOrigin(0.5, 0)
        .setCenterAlign()
        .setTint(PALETTE.stoneLight);
    } else {
      const best = Math.max(0, ...meta.dailyScores.map((d) => d.score));
      this.add
        .bitmapText(cx, top, FONT_KEY, `PAST DAILIES   BEST ${best}`)
        .setOrigin(0.5, 0)
        .setTint(PALETTE.brass);
      const rows = meta.dailyScores.slice(0, TABLE_ROWS);
      if (!rows.length)
        this.add
          .bitmapText(cx, top + 12, FONT_KEY, 'NONE YET')
          .setOrigin(0.5, 0)
          .setTint(PALETTE.stoneLight);
      rows.forEach((d, i) => {
        const name = (s.data.characters.get(d.character)?.name ?? d.character).toUpperCase();
        const how = d.won ? 'WON' : `FLOOR ${d.floor}`;
        const y = top + 11 + i * 9;
        const tint = d.score === best && best > 0 ? PALETTE.yellow : PALETTE.wax;
        this.add.bitmapText(28, y, FONT_KEY, d.date).setTint(tint);
        this.add.bitmapText(96, y, FONT_KEY, name).setTint(tint);
        this.add.bitmapText(170, y, FONT_KEY, how).setTint(tint);
        this.add
          .bitmapText(BASE_WIDTH - 28, y, FONT_KEY, String(d.score))
          .setOrigin(1, 0)
          .setTint(tint);
      });
    }
    this.add
      .bitmapText(cx, BASE_HEIGHT - 9, FONT_KEY, 'ENTER CHOOSE   ESC BACK')
      .setOrigin(0.5, 0)
      .setTint(PALETTE.stoneLight);
    s.input.clearUi();
  }

  private start(played: boolean): void {
    const s = this.services;
    if (s.saves.hasRun() && !this.armed) {
      this.armed = true;
      this.hintText.setText('PRESS AGAIN: THE SAVED RUN IS LOST');
      s.synth.play('menuSelect');
      return;
    }
    s.saves.clearRun();
    s.synth.play('menuSelect');
    const d: RunData = {
      seed: dailySeed(this.date),
      character: this.character,
      mode: played ? 'practice' : 'daily',
    };
    this.scene.start('Run', d);
  }

  private back(): void {
    this.services.synth.play('menuBack');
    this.scene.start('Title');
  }

  override update(_t: number, delta: number): void {
    this.ageMs += delta;
    const input = this.services.input;
    input.pollGamepad();
    const nav = readNav(input);
    input.clearUi();
    if (this.ageMs < 200) return;
    if (nav.back) {
      this.back();
      return;
    }
    const before = this.menu.index;
    this.menu.handle({ ...nav, back: false });
    if (this.menu.index !== before) {
      this.armed = false;
      this.hintText.setText('');
      this.services.synth.play('menuMove');
    }
  }
}
