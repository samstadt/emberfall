/**
 * Character select (§25): the characters in a row (locked ones as silhouettes with their hint), the chosen one's
 * stats, hearts and twist, and an optional seed. Left/right picks, Enter starts, Down goes to the seed.
 */
import Phaser from 'phaser';
import type { Difficulty } from '../systems/floorGen';
import { addArt } from '../art/sheet';
import { PALETTE } from '../art/palette';
import { BASE_HEIGHT, BASE_WIDTH } from '../config';
import { formatSeed, parseSeed, SEED_ALPHABET } from '../core/rng';
import { MARKS } from '../meta/meta';
import { lockedKeys } from '../meta/unlocks';
import type { CharacterDef } from '../schema/types';
import { SERVICES_KEY, type Services } from '../services';
import { computeStats, STAT_NAMES, type StatName } from '../systems/stats';
import { readNav } from '../ui/menu';
import { FONT_KEY } from '../ui/pixelFont';
import { wrapText } from './Pause';
import type { RunData } from './Run';

const STAT_LABEL: Record<StatName, string> = {
  speed: 'SPD',
  fireRate: 'FIR',
  damage: 'DMG',
  range: 'RNG',
  shotSpeed: 'SHT',
  luck: 'LCK',
};
const SPACING = 40;
const ROW_Y = 38;

const DIFFICULTIES: readonly Difficulty[] = ['easy', 'normal', 'hard'];
const DIFFICULTY_TINT: Record<Difficulty, number> = {
  easy: PALETTE.seafoam,
  normal: PALETTE.stoneLight,
  hard: PALETTE.flareRed,
};
const DIFFICULTY_HINT: Record<Difficulty, string> = {
  easy: 'EASY: WEAKER, FEWER ENEMIES, AN EXTRA HEART, CHEAPER SHOPS',
  normal: 'NORMAL: THE TOWER AS IT IS. LEFT/RIGHT FOR EASY OR HARD',
  hard: 'HARD: TOUGHER FLOORS, FEWER PICKUPS, DEARER SHOPS',
};

export class CharacterSelectScene extends Phaser.Scene {
  private services!: Services;
  private chars: CharacterDef[] = [];
  private locked = new Set<string>();
  private index = 0;
  /** 0: the characters, 1: the difficulty, 2: the seed. */
  private row = 0;
  private difficulty: Difficulty = 'normal';
  private modeText!: Phaser.GameObjects.BitmapText;
  private seed = '';
  private typing = false;
  private sprites: Phaser.GameObjects.Image[] = [];
  private frame!: Phaser.GameObjects.Rectangle;
  private nameText!: Phaser.GameObjects.BitmapText;
  private blurbText!: Phaser.GameObjects.BitmapText;
  private statText!: Phaser.GameObjects.BitmapText;
  private twistText!: Phaser.GameObjects.BitmapText;
  private seedText!: Phaser.GameObjects.BitmapText;
  private hintText!: Phaser.GameObjects.BitmapText;
  private ageMs = 0;

  constructor() {
    super('CharacterSelect');
  }

  create(): void {
    this.services = this.registry.get(SERVICES_KEY) as Services;
    const s = this.services;
    const cx = BASE_WIDTH / 2;
    this.chars = [...s.data.characters.values()];
    this.locked = new Set(
      lockedKeys(s.saves.meta, s.data.unlocks)
        .filter((k) => k.startsWith('character:'))
        .map((k) => k.slice('character:'.length)),
    );
    // Start on the last character played, if it's open.
    const last = s.saves.meta.history[0]?.character;
    this.index = Math.max(
      0,
      this.chars.findIndex((c) => c.id === last && !this.locked.has(c.id)),
    );
    // The difficulty stays as the last run's (Easy or Hard); anything else starts on Normal.
    const lastMode = s.saves.meta.history[0]?.mode;
    this.difficulty = lastMode === 'easy' || lastMode === 'hard' ? lastMode : 'normal';
    this.row = 0;
    this.seed = '';
    this.typing = false;
    this.ageMs = 0;

    this.add.bitmapText(cx, 8, FONT_KEY, 'CHOOSE YOUR FLAME').setOrigin(0.5, 0).setTint(PALETTE.amber);
    this.frame = this.add.rectangle(0, ROW_Y, 30, 34).setStrokeStyle(1, PALETTE.brass);
    this.sprites = this.chars.map((c, i) =>
      addArt(
        this,
        cx + (i - (this.chars.length - 1) / 2) * SPACING,
        ROW_Y - 2,
        this.locked.has(c.id) ? `char_${c.id}_locked` : `char_${c.id}`,
      ).setScale(1.5),
    );
    this.nameText = this.add.bitmapText(cx, 62, FONT_KEY, '').setOrigin(0.5, 0).setScale(2);
    this.blurbText = this.add.bitmapText(cx, 78, FONT_KEY, '').setOrigin(0.5, 0).setTint(PALETTE.stoneLight);
    this.statText = this.add
      .bitmapText(cx, 90, FONT_KEY, '')
      .setOrigin(0.5, 0)
      .setCenterAlign()
      .setTint(PALETTE.wax);
    this.twistText = this.add
      .bitmapText(cx, 117, FONT_KEY, '')
      .setOrigin(0.5, 0)
      .setCenterAlign()
      .setTint(PALETTE.cream);
    this.modeText = this.add.bitmapText(cx - 4, 146, FONT_KEY, '').setOrigin(1, 0);
    this.seedText = this.add.bitmapText(cx + 12, 146, FONT_KEY, '');
    this.seedText.setOrigin(0, 0);
    this.hintText = this.add
      .bitmapText(cx, BASE_HEIGHT - 9, FONT_KEY, '')
      .setOrigin(0.5, 0)
      .setTint(PALETTE.stoneLight)
      .setAlpha(0.8);
    this.refresh();
    s.input.clearUi();
  }

  private get current(): CharacterDef {
    return this.chars[this.index]!;
  }

  private refresh(): void {
    const s = this.services;
    const c = this.current;
    const locked = this.locked.has(c.id);
    const cx = BASE_WIDTH / 2;
    this.frame.setX(cx + (this.index - (this.chars.length - 1) / 2) * SPACING);
    this.frame.setStrokeStyle(1, this.row === 0 ? PALETTE.amber : PALETTE.stoneLight);
    this.nameText
      .setText(locked ? '???' : c.name.toUpperCase())
      .setTint(locked ? PALETTE.stoneLight : PALETTE.amber);
    this.blurbText.setText(locked ? '' : c.blurb.toUpperCase());
    if (locked) {
      this.statText.setText('LOCKED');
      this.twistText.setText(wrapText(c.hint.toUpperCase(), 60).join('\n')).setTint(PALETTE.yellow);
    } else {
      const st = computeStats(c.stats, [], s.data.tuning.stats).stats;
      const stats = STAT_NAMES.map(
        (n) => `${STAT_LABEL[n]} ${n === 'luck' ? String(st[n]) : st[n].toFixed(2)}`,
      );
      const marks = (s.saves.meta.marks[c.id] ?? []).length;
      this.statText.setText(
        `${stats.slice(0, 3).join('  ')}\n${stats.slice(3).join('  ')}\n${heartsLine(c)}   MARKS ${marks}/${MARKS.length}`,
      );
      this.twistText
        .setText(wrapText(c.twist.toUpperCase(), 60).slice(0, 3).join('\n'))
        .setTint(PALETTE.cream);
    }
    const shown = this.seed ? formatSeed(this.seed.padEnd(8, '_')) : this.typing ? '____ ____' : 'RANDOM';
    this.seedText
      .setText(`SEED  ${shown}${this.typing ? '<' : ''}`)
      .setTint(this.row === 2 ? (this.typing ? PALETTE.yellow : PALETTE.amber) : PALETTE.stoneLight);
    this.modeText
      .setText(`< ${this.difficulty.toUpperCase()} >`)
      .setTint(this.row === 1 ? PALETTE.amber : DIFFICULTY_TINT[this.difficulty]);
    this.hintText.setText(
      this.typing
        ? 'TYPE 8 CHARACTERS   BKSP DELETE   ENTER DONE'
        : this.row === 2
          ? 'ENTER TYPE A SEED (SEEDED RUNS DO NOT UNLOCK ANYTHING)'
          : this.row === 1
            ? DIFFICULTY_HINT[this.difficulty]
            : 'LEFT/RIGHT CHOOSE   ENTER START   DOWN MORE   ESC BACK',
    );
    this.sprites.forEach((img) => img.setY(ROW_Y));
  }

  private start(): void {
    const s = this.services;
    const c = this.current;
    if (this.locked.has(c.id)) {
      s.synth.play('deny');
      return;
    }
    const seed = parseSeed(this.seed);
    if (this.seed && !seed) {
      s.synth.play('deny');
      this.row = 2;
      return;
    }
    s.synth.play('menuSelect');
    const d: RunData = { character: c.id };
    if (seed) {
      d.seed = seed;
      if (this.difficulty === 'hard') d.hard = true;
      if (this.difficulty === 'easy') d.easy = true;
    } else if (this.difficulty !== 'normal') d.mode = this.difficulty;
    this.scene.start('Run', d);
  }

  override update(_t: number, delta: number): void {
    const input = this.services.input;
    input.pollGamepad();
    this.ageMs += delta;
    if (this.typing) {
      for (let key = input.takeKey(); key; key = input.takeKey()) {
        if (key === 'Enter' || key === 'NumpadEnter' || key === 'Escape') this.typing = false;
        else if (key === 'Backspace') this.seed = this.seed.slice(0, -1);
        else {
          const ch = key.startsWith('Key') ? key.slice(3) : key.startsWith('Digit') ? key.slice(5) : '';
          if (ch.length === 1 && SEED_ALPHABET.includes(ch) && this.seed.length < 8) this.seed += ch;
        }
      }
      input.clearUi();
      this.refresh();
      return;
    }
    const nav = readNav(input);
    input.clearUi();
    if (nav.back) {
      this.services.synth.play('menuBack');
      this.scene.start('Title');
      return;
    }
    const n = this.chars.length;
    if (this.row === 0) {
      if (nav.left || nav.right) {
        this.index = (this.index + (nav.left ? -1 : 1) + n) % n;
        this.services.synth.play('menuMove');
      }
      if (nav.down) this.row = 1;
      if (nav.confirm && this.ageMs > 200) this.start();
    } else if (this.row === 1) {
      if (nav.up) this.row = 0;
      if (nav.down) this.row = 2;
      if (nav.left || nav.right) {
        const i = DIFFICULTIES.indexOf(this.difficulty) + (nav.left ? -1 : 1);
        this.difficulty = DIFFICULTIES[Math.max(0, Math.min(DIFFICULTIES.length - 1, i))]!;
        this.services.synth.play('menuMove');
      }
      if (nav.confirm) this.start();
    } else {
      if (nav.up) this.row = 1;
      if (nav.left || nav.right) {
        this.row = 0;
        this.index = (this.index + (nav.left ? -1 : 1) + n) % n;
      }
      if (nav.confirm) this.typing = true;
    }
    this.refresh();
    // The chosen one bobs.
    const img = this.sprites[this.index];
    if (img) img.setY(ROW_Y + Math.round(Math.sin(this.ageMs / 160)));
  }
}

function heartsLine(c: CharacterDef): string {
  const parts: string[] = [];
  const h = c.hearts;
  if (h.wax) parts.push(`${h.wax} ${h.gilded ? 'GILDED ' : ''}WAX`);
  if (h.ember) parts.push(`${h.ember} EMBER`);
  if (h.soot) parts.push(`${h.soot} SOOT`);
  return `HEARTS ${parts.join(' ')}`;
}
