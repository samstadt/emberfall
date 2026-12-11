/**
 * End of a run (§25): "Your flame went out." with what did it, or the ending; the floor, time, items held;
 * then New run or Title. R (or Start) is still a one-press restart.
 */
import Phaser from 'phaser';
import { addArt } from '../art/sheet';
import { PALETTE } from '../art/palette';
import { BASE_HEIGHT, BASE_WIDTH } from '../config';
import { PAD } from '../core/input';
import { formatSeed } from '../core/rng';
import { MARK_LABEL, MARKS, modeLabel } from '../meta/meta';
import { SERVICES_KEY, type Services } from '../services';
import { Menu, readNav, type MenuItem } from '../ui/menu';
import { wrapText } from './Pause';
import { FONT_KEY } from '../ui/pixelFont';
import type { RunScene } from './Run';
import type { RunSummary } from '../meta/summary';

export interface GameOverData {
  /** True when the demo's last floor was finished. */
  won: boolean;
  cause: string;
  steps: number;
  floor: number;
  floorName: string;
  kills: number;
  seed: string;
  /** Texture keys of the items held, active first. */
  items: string[];
  /** 'death', 'undertow', 'blocked' (the way down isn't open yet). */
  ending: string;
  character: string;
  /** Unlocks this run earned (§23), shown one at a time on parchment. */
  unlocks: { name: string; reward: string }[];
  /** 'normal', 'hard', 'seeded', 'daily', 'practice' or 'trial:<id>'. */
  mode: string;
  /** A Daily's score (§24); 0 otherwise. */
  score: number;
  /** The character's completion marks after this run, and the ones this run earned (§22, §25). */
  marks: string[];
  newMarks: string[];
  /** The run summary page (Summary on the menu). */
  summary?: RunSummary;
}

/** The victory screen's title and line for each ending. */
const VICTORY: Record<string, [string, string]> = {
  undertow: ['THE LANTERN BURNS', 'THE FLOOD FALLS BACK FROM THE GREAT LANTERN.'],
  keeper: ['THE COUNT IS DONE', 'THE KEEPER OF HOURS WINDS DOWN, AND THE LANTERN BURNS.'],
  hollow: ['ONE FLAME, NOT TWO', 'THE HOLLOW WICK GOES OUT, AND THE LANTERN BURNS.'],
};

/** Menu presses are ignored this long after the screen appears (a mashed shoot or item button). */
const MENU_GRACE_MS = 700;
const MAX_ICONS = 13;

export class GameOverScene extends Phaser.Scene {
  private services!: Services;
  private ageMs = 0;
  private menu!: Menu;
  private popups: { name: string; reward: string }[] = [];
  private popup!: Phaser.GameObjects.Container;
  /** The Summary page, over everything else while it's open. */
  private summaryPage: Phaser.GameObjects.Container | null = null;

  constructor() {
    super('GameOver');
  }

  create(d: GameOverData): void {
    this.services = this.registry.get(SERVICES_KEY) as Services;
    this.ageMs = 0;
    this.summaryPage = null;
    const cx = BASE_WIDTH / 2;
    const bg = this.add.rectangle(0, 0, BASE_WIDTH, BASE_HEIGHT, PALETTE.void, 0).setOrigin(0);
    this.tweens.add({ targets: bg, fillAlpha: d.won ? 0.9 : 0.78, duration: d.won ? 600 : 250 });

    if (d.mode === 'tutorial') {
      this.tutorialEnd(d, cx);
      return;
    }
    if (d.ending === 'blocked') {
      this.add
        .bitmapText(cx, 22, FONT_KEY, 'THE WAY DOWN IS BLOCKED.')
        .setOrigin(0.5)
        .setScale(2)
        .setTint(PALETTE.amber);
      this.add
        .bitmapText(cx, 42, FONT_KEY, 'THE STAIRS BELOW ARE FLOODED SHUT. FOR NOW.')
        .setOrigin(0.5)
        .setTint(PALETTE.wax);
      const flame = addArt(this, cx, 58, `char_${d.character}`).setScale(1.5);
      this.tweens.add({ targets: flame, alpha: 0.7, duration: 500, yoyo: true, repeat: -1 });
    } else if (d.won) {
      // The victory screen (§25): after the ending panels, a summary with the marks earned.
      const [title, line] = VICTORY[d.ending] ?? VICTORY['undertow']!;
      this.add.bitmapText(cx, 14, FONT_KEY, title).setOrigin(0.5).setScale(2).setTint(PALETTE.amber);
      this.add.bitmapText(cx, 30, FONT_KEY, line).setOrigin(0.5).setTint(PALETTE.wax);
      this.drawMarks(cx, 44, d);
      const flame = addArt(this, cx, 62, `char_${d.character}`).setScale(1.5);
      this.tweens.add({ targets: flame, scaleY: 1.62, duration: 300, yoyo: true, repeat: -1 });
    } else {
      this.add
        .bitmapText(cx, 22, FONT_KEY, 'YOUR FLAME WENT OUT.')
        .setOrigin(0.5)
        .setScale(2)
        .setTint(PALETTE.amber);
      // Cause of death, with the enemy drawn.
      let causeDef = null;
      for (const e of this.services.data.enemies.values()) if (e.name === d.cause) causeDef = e;
      const causeY = 50;
      if (causeDef) {
        const img = addArt(this, cx - 30, causeY, `enemy_${causeDef.id}`);
        img.setScale(Math.min(1.5, 30 / Math.max(img.width, img.height)));
      }
      this.add
        .bitmapText(causeDef ? cx - 14 : cx, causeY, FONT_KEY, `SNUFFED BY ${d.cause.toUpperCase()}`)
        .setOrigin(causeDef ? 0 : 0.5, 0.5)
        .setTint(PALETTE.wax);
    }

    const secs = Math.floor(d.steps / this.services.data.tuning.sim.hz);
    const time = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
    this.add.bitmapText(cx, 78, FONT_KEY, d.floorName.toUpperCase()).setOrigin(0.5).setTint(PALETTE.wax);
    this.add
      .bitmapText(cx, 87, FONT_KEY, `TIME ${time}   KILLS ${d.kills}`)
      .setOrigin(0.5)
      .setTint(PALETTE.wax);
    const label = modeLabel(d.mode, (id) => this.services.data.trials.get(id)?.name ?? id).toUpperCase();
    const score = d.mode === 'daily' || d.mode === 'practice' ? `   SCORE ${d.score}` : '';
    const seed = d.mode === 'daily' || d.mode === 'practice' ? '' : `SEED ${formatSeed(d.seed)}`;
    this.add
      .bitmapText(cx, 96, FONT_KEY, [seed, label].filter(Boolean).join('   ') + score)
      .setOrigin(0.5)
      .setTint(score ? PALETTE.yellow : PALETTE.stoneLight);
    // The items held.
    const icons = d.items.slice(0, MAX_ICONS);
    icons.forEach((tex, i) => {
      if (this.textures.exists(tex)) this.add.image(cx + (i - (icons.length - 1) / 2) * 18, 114, tex);
    });
    if (d.items.length > MAX_ICONS)
      this.add
        .bitmapText(cx + ((MAX_ICONS + 1) / 2) * 18, 114, FONT_KEY, `+${d.items.length - MAX_ICONS}`)
        .setOrigin(0.5)
        .setTint(PALETTE.stoneLight);

    const run = (): RunScene => this.scene.get('Run') as RunScene;
    this.menu = new Menu(this, { x: cx, y: 134, layout: 'horizontal', gap: 20 });
    this.menu.setItems(
      [
        { label: 'New run', confirm: () => run().restart() },
        { label: 'Choose', confirm: () => run().quitToTitle('CharacterSelect') },
        { label: 'Title', confirm: () => run().quitToTitle() },
        ...(d.summary ? [{ label: 'Summary', confirm: () => this.openSummary(d.summary!) }] : []),
      ],
      0,
    );
    // New unlocks, on parchment, one at a time (§23).
    this.popups = [...d.unlocks];
    this.popup = this.add.container(cx, 88).setDepth(50).setVisible(false);
    this.showPopup();
    const prompt = this.services.input.lastDevice === 'gamepad' ? 'START  QUICK NEW RUN' : 'R  QUICK NEW RUN';
    const p = this.add.bitmapText(cx, 154, FONT_KEY, prompt).setOrigin(0.5).setTint(PALETTE.yellow);
    this.tweens.add({ targets: p, alpha: 0.4, duration: 500, yoyo: true, repeat: -1 });
    this.services.input.clearUi();
  }

  /** The tutorial's last screen: no summary, just where to go next. */
  private tutorialEnd(d: GameOverData, cx: number): void {
    const done = d.ending === 'tutorial';
    this.add
      .bitmapText(cx, 30, FONT_KEY, done ? 'THAT IS ALL OF IT.' : 'YOUR FLAME WENT OUT.')
      .setOrigin(0.5)
      .setScale(2)
      .setTint(PALETTE.amber);
    const lines = done
      ? ['EVERY FLOOR BELOW IS BUILT FRESH EACH TIME.', 'FIND ITEMS, BEAT THE BOSS, TAKE THE TRAPDOOR.']
      : ['IT HAPPENS TO EVERY FLAME.', 'NOTHING IS LOST HERE. TRY IT AGAIN.'];
    lines.forEach((line, i) =>
      this.add
        .bitmapText(cx, 52 + i * 9, FONT_KEY, line)
        .setOrigin(0.5)
        .setTint(PALETTE.wax),
    );
    const flame = addArt(this, cx, 92, `char_${d.character}`).setScale(1.5);
    this.tweens.add({ targets: flame, alpha: 0.7, duration: 500, yoyo: true, repeat: -1 });
    const run = (): RunScene => this.scene.get('Run') as RunScene;
    this.menu = new Menu(this, { x: cx, y: 126, layout: 'horizontal', gap: 20 });
    // With a saved run waiting, the way on is the title: Continue is there, and New run asks before it's lost.
    const saved = this.services.saves.hasRun();
    const again: MenuItem = { label: done ? 'Again' : 'Try again', confirm: () => run().restart() };
    const start: MenuItem = {
      label: done ? 'Start a run' : 'Skip it',
      confirm: () => run().quitToTitle('CharacterSelect'),
    };
    const title: MenuItem = { label: 'Title', confirm: () => run().quitToTitle() };
    this.menu.setItems(
      saved ? (done ? [title, again] : [again, title]) : done ? [start, again, title] : [again, start, title],
      0,
    );
    this.popups = [];
    this.popup = this.add.container(cx, 88).setVisible(false);
    this.services.input.clearUi();
  }

  override update(_t: number, delta: number): void {
    this.ageMs += delta;
    const input = this.services.input;
    input.pollGamepad();
    // A short grace period so a key mashed at the moment of death doesn't skip the screen.
    if (this.ageMs < 250) {
      input.clearUi();
      return;
    }
    // Keyboard R or gamepad Start, pressed after the screen appeared. Neither is a shoot button,
    // so firing at the moment of death can't skip this screen.
    const restart = input.consume('restart') || input.consumePadButton(PAD.START);
    if (restart) {
      input.clearUi();
      const run = this.scene.get('Run') as RunScene;
      run.restart();
      return;
    }
    if (this.ageMs < MENU_GRACE_MS) {
      input.clearUi();
      return;
    }
    const nav = readNav(input);
    input.clearUi();
    if (this.summaryPage) {
      if (nav.confirm || nav.back) {
        this.summaryPage.destroy();
        this.summaryPage = null;
        this.menu.setVisible(true);
        this.services.synth.play('menuBack');
      }
      return;
    }
    if (this.popups.length) {
      if (nav.confirm || nav.back) {
        this.popups.shift();
        this.showPopup();
      }
      return;
    }
    const before = this.menu.index;
    this.menu.handle({ ...nav, back: false });
    if (this.menu.index !== before) this.services.synth.play('menuMove');
  }

  /** The Summary page: totals on the left, each floor and its items on the right, the last floor's map below. */
  private openSummary(s: RunSummary): void {
    const c = this.add.container(0, 0).setDepth(60);
    this.summaryPage = c;
    this.menu.setVisible(false);
    this.services.synth.play('menuSelect');
    const text = (x: number, y: number, t: string, tint: number): Phaser.GameObjects.BitmapText => {
      const b = this.add.bitmapText(x, y, FONT_KEY, t.toUpperCase()).setTint(tint);
      c.add(b);
      return b;
    };
    c.add(this.add.rectangle(0, 0, BASE_WIDTH, BASE_HEIGHT, PALETTE.void, 1).setOrigin(0));
    text(BASE_WIDTH / 2, 6, 'Run summary', PALETTE.amber).setOrigin(0.5, 0);

    // Totals.
    const rows: [string, string][] = [
      ['Damage dealt', String(s.damageDealt)],
      ['Hearts lost', String(s.hitsHalves / 2)],
      ['Rooms cleared', String(s.roomsCleared)],
      ['Bosses beaten', String(s.bosses)],
      ['Gears found', String(s.gearsGained)],
      ['Gears spent', String(s.gearsSpent)],
      ['Flares used', String(s.flaresUsed)],
      ['Secret rooms', String(s.secrets)],
    ];
    rows.forEach(([k, v], i) => {
      text(8, 20 + i * 9, k, PALETTE.stoneLight);
      text(100, 20 + i * 9, v, PALETTE.wax).setOrigin(1, 0);
    });

    // Each floor: number, time, and the items found there in the order they came.
    const hz = this.services.data.tuning.sim.hz;
    const clock = (steps: number): string => {
      const secs = Math.floor(steps / hz);
      return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
    };
    const x0 = 112;
    text(x0, 20, 'Floor   Time   Items found', PALETTE.stoneLight);
    s.floors.slice(-9).forEach((f, i) => {
      const y = 31 + i * 13;
      text(x0, y, `${f.floor}`, PALETTE.amber);
      text(x0 + 30, y, clock(f.steps), PALETTE.wax).setOrigin(1, 0);
      const shown = f.items.slice(0, 9);
      shown.forEach((id, j) => {
        const tex = `item_${id}`;
        if (!this.textures.exists(tex)) return;
        const img = this.add.image(x0 + 44 + j * 12, y + 3, tex);
        img.setScale(Math.min(1, 11 / Math.max(img.width, img.height)));
        c.add(img);
      });
      if (f.items.length > shown.length)
        text(x0 + 44 + shown.length * 12 - 4, y, `+${f.items.length - shown.length}`, PALETTE.stoneLight);
      if (!f.items.length) text(x0 + 40, y, '-', PALETTE.stoneDark);
    });

    // The last floor's map, with the way Wick went.
    const rooms = s.map.rooms;
    const shown = rooms.filter((r) => r.cw > 0);
    if (shown.length) {
      const minX = Math.min(...shown.map((r) => r.cx));
      const minY = Math.min(...shown.map((r) => r.cy));
      const CW = 7;
      const CH = 5;
      const mx = 10 - minX * CW;
      const my = 104 - minY * CH;
      text(8, 95, 'The way you went', PALETTE.stoneLight);
      const g = this.add.graphics();
      c.add(g);
      const visited = new Set(s.map.route);
      for (const [i, r] of rooms.entries()) {
        if (!r.cw) continue;
        const color = !visited.has(i)
          ? PALETTE.stoneDark
          : r.type === 'boss'
            ? PALETTE.ember
            : r.type === 'treasure'
              ? PALETTE.amber
              : r.type === 'shop'
                ? PALETTE.brass
                : PALETTE.stoneLight;
        g.fillStyle(color, 1).fillRect(mx + r.cx * CW, my + r.cy * CH, r.cw * CW - 1, r.ch * CH - 1);
      }
      // The route as a line through the rooms' centres, from the start (a dot) to where the run ended.
      const centre = (i: number): [number, number] => {
        const r = rooms[i]!;
        return [mx + r.cx * CW + (r.cw * CW - 1) / 2, my + r.cy * CH + (r.ch * CH - 1) / 2];
      };
      g.lineStyle(1, PALETTE.yellow, 0.9);
      const pts = s.map.route.filter((i) => rooms[i]?.cw).map(centre);
      for (let i = 1; i < pts.length; i++)
        g.lineBetween(pts[i - 1]![0], pts[i - 1]![1], pts[i]![0], pts[i]![1]);
      if (pts[0]) g.fillStyle(PALETTE.cream, 1).fillCircle(pts[0][0], pts[0][1], 1.5);
      const last = pts[pts.length - 1];
      if (last) g.fillStyle(PALETTE.flareRed, 1).fillCircle(last[0], last[1], 1.5);
    }
    text(BASE_WIDTH / 2, BASE_HEIGHT - 10, 'Enter or Esc: back', PALETTE.yellow).setOrigin(0.5, 0);
  }

  /** The character's nine marks as boxes, the new ones blinking, and what the first new one is. */
  private drawMarks(cx: number, y: number, d: GameOverData): void {
    const n = MARKS.length;
    MARKS.forEach((m, i) => {
      const has = d.marks.includes(m);
      const box = this.add
        .rectangle(cx + (i - (n - 1) / 2) * 11, y, 7, 7, has ? PALETTE.amber : PALETTE.night)
        .setStrokeStyle(1, PALETTE.stoneLight);
      if (d.newMarks.includes(m)) {
        box.setFillStyle(PALETTE.yellow);
        this.tweens.add({ targets: box, alpha: 0.4, duration: 400, yoyo: true, repeat: -1 });
      }
    });
    const first = d.newMarks[0];
    const text = first
      ? `NEW MARK: ${(MARK_LABEL[first] ?? first).toUpperCase()}${d.newMarks.length > 1 ? ` +${d.newMarks.length - 1}` : ''}`
      : 'COMPLETION MARKS';
    this.add
      .bitmapText(cx, y + 8, FONT_KEY, text)
      .setOrigin(0.5)
      .setTint(first ? PALETTE.yellow : PALETTE.stoneLight);
  }

  private showPopup(): void {
    const c = this.popup;
    c.removeAll(true);
    const u = this.popups[0];
    this.menu.setVisible(!u);
    c.setVisible(!!u);
    if (!u) return;
    this.services.synth.play('unlock');
    const lines = wrapText(u.reward.toUpperCase(), 44);
    const h = 34 + lines.length * 7;
    // Dim everything under the parchment.
    c.add(this.add.rectangle(0, 0, BASE_WIDTH * 2, BASE_HEIGHT * 2, PALETTE.void, 0.6));
    c.add(this.add.rectangle(0, 0, 200, h, PALETTE.wax).setStrokeStyle(2, PALETTE.brass));
    c.add(this.add.rectangle(0, 0, 192, h - 8).setStrokeStyle(1, PALETTE.rust));
    const top = -h / 2;
    c.add(
      this.add
        .bitmapText(0, top + 7, FONT_KEY, 'UNLOCKED')
        .setOrigin(0.5, 0)
        .setTint(PALETTE.rust),
    );
    c.add(
      this.add
        .bitmapText(0, top + 15, FONT_KEY, u.name.toUpperCase())
        .setOrigin(0.5, 0)
        .setTint(PALETTE.ink),
    );
    c.add(
      this.add
        .bitmapText(0, top + 25, FONT_KEY, lines.join('\n'))
        .setOrigin(0.5, 0)
        .setCenterAlign()
        .setTint(PALETTE.stoneDark),
    );
    const more = this.popups.length > 1 ? `  (${this.popups.length - 1} MORE)` : '';
    c.add(
      this.add
        .bitmapText(0, h / 2 + 3, FONT_KEY, `ENTER${more}`)
        .setOrigin(0.5, 0)
        .setTint(PALETTE.yellow),
    );
  }
}
