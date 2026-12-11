/**
 * Title screen (§25): the logo, a flickering Wick and the menu. Continue appears when there's a saved run.
 */
import Phaser from 'phaser';
import { addArt, setArt } from '../art/sheet';
import { PALETTE } from '../art/palette';
import { BASE_HEIGHT, BASE_WIDTH } from '../config';
import { Rng } from '../core/rng';
import { SERVICES_KEY, type Services } from '../services';
import type { RunSave } from '../systems/runSave';
import { Menu, readNav, type MenuItem } from '../ui/menu';
import { FONT_KEY } from '../ui/pixelFont';
import { TUTORIAL_MODE, type RunData } from './Run';
import type { SettingsData } from './Settings';
import { toCharacterSelect } from './Story';

export class TitleScene extends Phaser.Scene {
  private services!: Services;
  private menu!: Menu;
  private hintText!: Phaser.GameObjects.BitmapText;
  private problemText!: Phaser.GameObjects.BitmapText;
  private wick!: Phaser.GameObjects.Image;
  private glow!: Phaser.GameObjects.Image;
  private flicker = Rng.fromString('title|cosmetic');
  private flickerMs = 0;
  private wickFrame = 0;
  /** New Run with a saved run waiting asks twice. */
  private armed = false;
  private saved: RunSave | null = null;

  constructor() {
    super('Title');
  }

  create(): void {
    this.services = this.registry.get(SERVICES_KEY) as Services;
    const s = this.services;
    const cx = BASE_WIDTH / 2;
    this.flicker = Rng.fromString('title|cosmetic');
    this.armed = false;
    s.music.setCombat(false);
    s.music.play('title');
    s.input.stopAutoFire();

    this.glow = this.add
      .image(cx, 68, 'light_warm')
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.45)
      .setScale(1.2);
    this.add
      .bitmapText(cx + 1, 21, FONT_KEY, 'EMBERFALL')
      .setOrigin(0.5, 0)
      .setScale(3)
      .setTint(PALETTE.ember);
    this.add.bitmapText(cx, 20, FONT_KEY, 'EMBERFALL').setOrigin(0.5, 0).setScale(3).setTint(PALETTE.amber);
    this.wick = addArt(this, cx, 78, 'char_wick').setScale(2).setOrigin(0.5, 1);

    this.menu = new Menu(this, { x: cx, y: 88, layout: 'center', rowHeight: 9, visibleRows: 7 });
    this.hintText = this.add
      .bitmapText(cx, 152, FONT_KEY, '')
      .setOrigin(0.5, 0)
      .setTint(PALETTE.stoneLight)
      .setCenterAlign();
    this.problemText = this.add
      .bitmapText(cx, BASE_HEIGHT - 9, FONT_KEY, '')
      .setOrigin(0.5, 0)
      .setTint(PALETTE.flareRed);
    this.refresh();
    const onWake = (): void => {
      this.armed = false;
      this.refresh();
      s.input.clearUi();
    };
    this.events.on(Phaser.Scenes.Events.WAKE, onWake);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.events.off(Phaser.Scenes.Events.WAKE, onWake));
    s.input.clearUi();
  }

  private refresh(): void {
    const s = this.services;
    this.saved = s.saves.hasRun() ? s.saves.loadRun() : null;
    if (!this.saved && s.saves.hasRun()) s.saves.clearRun(); // unreadable: its backup is kept
    // A new save's first visit puts the tutorial first, once. After that it sits lower down.
    const offer = !s.saves.meta.tutorialOffered && s.saves.meta.stats.runs === 0 && !this.saved;
    const howTo: MenuItem = {
      label: 'How to play',
      confirm: () => this.tutorial(),
      hint: offer ? 'New here? Six small rooms, two minutes.' : 'The tutorial: six small rooms.',
    };
    const items: MenuItem[] = [
      ...(offer ? [howTo] : []),
      {
        label: 'Continue',
        hidden: () => !this.saved,
        confirm: () => this.continueRun(),
        hint: () => (this.saved ? `${this.saved.floorName}. Saved ${when(this.saved.savedAt)}.` : ''),
      },
      {
        label: () => (this.armed ? 'New run: lose the saved run?' : 'New run'),
        confirm: () => this.newRun(),
        hint: () =>
          this.armed ? 'Press again to start over. The saved run is lost.' : 'Choose a flame and go down.',
      },
      {
        label: 'Daily run',
        confirm: () => {
          s.synth.play('menuSelect');
          this.scene.start('Daily');
        },
        hint: 'One tower for everyone today. Your first try counts.',
      },
      {
        label: 'Trials',
        confirm: () => {
          s.synth.play('menuSelect');
          this.scene.start('Trials');
        },
        hint: 'Five runs with set rules. Each one opens a charm.',
      },
      ...(offer ? [] : [howTo]),
      {
        label: 'Journal',
        confirm: () => {
          s.synth.play('menuSelect');
          this.scene.start('Journal');
        },
        hint: 'Relics, Bestiary, Lore, Characters, History and Stats.',
      },
      {
        label: 'Settings',
        confirm: () => {
          s.synth.play('menuSelect');
          this.scene.launch('Settings', { back: 'Title' } satisfies SettingsData);
          this.scene.sleep();
        },
        hint: 'Sound, video, controls and your save.',
      },
      {
        label: 'Quit',
        hidden: () => !s.desktop,
        confirm: () => window.close(),
      },
    ];
    this.menu.setItems(items, 0);
    this.problemText.setText(s.saves.problems[0]?.toUpperCase().slice(0, 66) ?? '');
  }

  private continueRun(): void {
    const s = this.services;
    const run = this.saved;
    if (!run) return;
    // One save, one Continue.
    s.saves.clearRun();
    s.synth.play('menuSelect');
    this.scene.start('Run', { resume: run } satisfies RunData);
  }

  /** The tutorial floor. It leaves a saved run alone and is never counted. */
  private tutorial(): void {
    const s = this.services;
    this.offered();
    s.synth.play('menuSelect');
    this.scene.start('Run', { mode: TUTORIAL_MODE } satisfies RunData);
  }

  /** The tutorial has had its turn at the top of the menu. */
  private offered(): void {
    const meta = this.services.saves.meta;
    if (meta.tutorialOffered) return;
    meta.tutorialOffered = true;
    this.services.saves.saveMeta();
  }

  private newRun(): void {
    const s = this.services;
    if (this.saved && !this.armed) {
      this.armed = true;
      s.synth.play('menuSelect');
      return;
    }
    this.offered();
    s.saves.clearRun();
    s.synth.play('menuSelect');
    toCharacterSelect(this, s);
  }

  override update(_t: number, delta: number): void {
    const input = this.services.input;
    input.pollGamepad();
    const nav = readNav(input);
    const before = this.menu.index;
    this.menu.handle(nav);
    if (this.menu.index !== before) {
      this.armed = false;
      this.services.synth.play('menuMove');
    }
    input.clearUi();
    const hint = this.menu.hint().toUpperCase();
    if (this.hintText.text !== hint) this.hintText.setText(hint);

    // The flame flickers.
    this.flickerMs -= delta;
    if (this.flickerMs <= 0) {
      const r = this.flicker;
      this.flickerMs = 60 + r.next() * 90;
      this.wickFrame = (this.wickFrame + 1) % 8;
      setArt(this.wick, `char_wick.idle_d_${this.wickFrame >> 1}`);
      this.glow.setAlpha(0.38 + r.next() * 0.16).setScale(1.15 + r.next() * 0.1);
    }
  }
}

/** "today", "yesterday" or the date, for the Continue hint. */
function when(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'earlier';
  const days = Math.floor((Date.now() - d.getTime()) / 86400000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  return d.toISOString().slice(0, 10);
}
