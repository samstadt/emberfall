/**
 * The Journal (§23): Relics, Bestiary, Lore, Characters, History, Stats and Music. Left/right switches tabs on
 * the tab bar; Down goes into the tab. Read-only: it shows the save, it never changes it (except copying a seed).
 * Music is a player for every track, with its fight layer on or off.
 */
import Phaser from 'phaser';
import { addArt, hasArt } from '../art/sheet';
import { PALETTE } from '../art/palette';
import { BASE_HEIGHT, BASE_WIDTH } from '../config';
import { formatSeed } from '../core/rng';
import { hasAllMarks, MARK_LABEL, MARKS, type MetaState } from '../meta/meta';
import { lockedKeys, unlockFor } from '../meta/unlocks';
import { SERVICES_KEY, type Services } from '../services';
import { readNav, type Nav } from '../ui/menu';
import { FONT_KEY } from '../ui/pixelFont';
import { wrapText } from './Pause';

/** Two-letter column heads for the mark boxes on the Characters tab. */
const MARK_CODE: Record<string, string> = {
  matron_cistern: 'MC',
  gearwright: 'GW',
  bound_librarian: 'BL',
  glowmaw: 'GM',
  undertow: 'UT',
  keeper: 'KH',
  hollow: 'HW',
  hard: 'HD',
  daily: 'DY',
};

/** Where the tracks that aren't a biome's play. */
const TRACK_PLACE: Record<string, string> = {
  title: 'The title screen',
  miniboss: 'Mini-bosses (odd floors)',
  boss: 'Bosses (even floors)',
  finale: 'The last fight',
  gameover: 'Snuffed out',
  victory: 'A won run',
};

const TABS = ['Relics', 'Bestiary', 'Lore', 'Characters', 'History', 'Stats', 'Music'] as const;
type Tab = (typeof TABS)[number];

const TOP = 24;
const CELL = 18;
const COLS = 13;
const GRID_ROWS = 6;
const LIST_ROWS = 13;

/** One cell of a grid tab. */
interface Entry {
  texture: string;
  name: string;
  text: string;
  /** 'found', 'open' (unlocked, never found) or 'locked'. */
  state: 'found' | 'open' | 'locked';
  scale?: number;
}

export class JournalScene extends Phaser.Scene {
  private services!: Services;
  private tab = 0;
  /** True while the cursor is in the tab, not on the tab bar. */
  private inside = false;
  private sel = 0;
  private scroll = 0;
  private detail = false;
  private tabTexts: Phaser.GameObjects.BitmapText[] = [];
  private layer!: Phaser.GameObjects.Container;
  private footer!: Phaser.GameObjects.BitmapText;
  private message = '';
  private messageMs = 0;

  constructor() {
    super('Journal');
  }

  private get meta(): MetaState {
    return this.services.saves.meta;
  }

  create(): void {
    this.services = this.registry.get(SERVICES_KEY) as Services;
    this.tab = 0;
    this.fightLayer = false;
    this.inside = false;
    this.sel = 0;
    this.scroll = 0;
    this.detail = false;
    this.add.rectangle(0, 0, BASE_WIDTH, BASE_HEIGHT, PALETTE.ink).setOrigin(0);
    let x = 8;
    this.tabTexts = TABS.map((t) => {
      const txt = this.add.bitmapText(x, 8, FONT_KEY, t.toUpperCase());
      x += t.length * 4 + 12;
      return txt;
    });
    this.add.rectangle(4, 18, BASE_WIDTH - 8, 1, PALETTE.stoneLight).setOrigin(0);
    this.layer = this.add.container(0, 0);
    this.footer = this.add.bitmapText(BASE_WIDTH / 2, BASE_HEIGHT - 9, FONT_KEY, '').setOrigin(0.5, 0);
    this.redraw();
    this.services.input.clearUi();
  }

  private get tabName(): Tab {
    return TABS[this.tab]!;
  }

  // ------------------------------------------------------------------ content

  private relics(): Entry[] {
    const d = this.services.data;
    const locked = new Set(lockedKeys(this.meta, d.unlocks));
    const found = new Set(this.meta.relics);
    const entry = (key: string, texture: string, name: string, text: string): Entry => {
      if (locked.has(key)) {
        const u = unlockFor(d.unlocks, key);
        return { texture, name: '???', text: `Locked. ${u?.goal ?? ''}`, state: 'locked' };
      }
      const id = key.includes(':') && !key.startsWith('item:') ? key : key.slice('item:'.length);
      // Like the Bestiary: what you haven't found yet stays a shadow until you find it.
      return found.has(id)
        ? { texture, name, text, state: 'found' }
        : { texture, name: '???', text: 'Not found yet. It can turn up in a run.', state: 'open' };
    };
    return [
      ...[...d.items.values()].map((i) =>
        entry(`item:${i.id}`, `item_${i.id}`, i.name, `${i.tagline} ${i.description}`),
      ),
      ...[...d.charms.values()].map((c) =>
        entry(`charm:${c.id}`, `pickup_charm_${c.id}`, `${c.name} (charm)`, c.description),
      ),
      ...[...d.tinctures.values()].map((t) =>
        entry(`tincture:${t.id}`, `pickup_tincture_${t.id}`, `${t.name} (tincture)`, t.description),
      ),
      ...[...d.cards.values()].map((c) =>
        entry(`card:${c.id}`, `pickup_card_${c.id}`, `${c.name} (card)`, c.description),
      ),
    ];
  }

  private bestiary(): Entry[] {
    const kills = this.meta.kills;
    return [...this.services.data.enemies.values()].map((e) => {
      const n = kills[e.id] ?? 0;
      return n > 0
        ? {
            texture: `enemy_${e.id}`,
            name: e.name,
            text: `Put out ${n} time${n === 1 ? '' : 's'}.${e.boss ? ' A boss.' : ''}`,
            state: 'found',
          }
        : {
            texture: `enemy_${e.id}`,
            name: '???',
            text: 'Not met yet.',
            state: 'locked',
          };
    });
  }

  private historyRows(): string[] {
    return this.meta.history.map((r) => {
      const end = r.won ? 'WON' : r.ending === 'blocked' ? 'BLOCKED' : 'DIED';
      const t = `${Math.floor(r.seconds / 60)}:${String(r.seconds % 60).padStart(2, '0')}`;
      const ch = this.services.data.characters.get(r.character)?.name ?? r.character;
      return `${r.date.slice(5, 10)} ${ch.toUpperCase().padEnd(10)} ${r.floorName.toUpperCase().slice(0, 22).padEnd(22)} ${end.padEnd(7)} ${t}`;
    });
  }

  private count(): number {
    switch (this.tabName) {
      case 'Relics':
        return this.relics().length;
      case 'Bestiary':
        return this.services.data.enemies.size;
      case 'Lore':
        return this.services.data.lore.length;
      case 'Characters':
        return this.services.data.characters.size;
      case 'History':
        return this.meta.history.length;
      case 'Stats':
        return 0;
      case 'Music':
        return this.services.music.trackIds.length;
    }
  }

  private isGrid(): boolean {
    return this.tabName === 'Relics' || this.tabName === 'Bestiary';
  }

  // ------------------------------------------------------------------ drawing

  private text(x: number, y: number, t: string, tint: number = PALETTE.wax): Phaser.GameObjects.BitmapText {
    const b = this.add.bitmapText(x, y, FONT_KEY, t.toUpperCase()).setTint(tint);
    this.layer.add(b);
    return b;
  }

  private redraw(): void {
    this.layer.removeAll(true);
    this.tabTexts.forEach((t, i) =>
      t.setTint(i === this.tab ? (this.inside ? PALETTE.amber : PALETTE.yellow) : PALETTE.stoneLight),
    );
    const cursor = this.tabTexts[this.tab]!;
    if (!this.inside) this.text(cursor.x - 6, 8, '>', PALETTE.yellow);
    let footer = this.inside ? 'ARROWS MOVE   ESC BACK' : 'LEFT/RIGHT TAB   DOWN OPEN   ESC TITLE';
    switch (this.tabName) {
      case 'Relics':
      case 'Bestiary':
        this.drawGrid(this.tabName === 'Relics' ? this.relics() : this.bestiary());
        break;
      case 'Lore':
        this.drawLore();
        break;
      case 'Characters':
        this.drawCharacters();
        break;
      case 'History':
        this.drawHistory();
        if (this.inside) footer = this.detail ? 'ENTER COPY SEED   ESC BACK' : 'ENTER OPEN   ESC BACK';
        break;
      case 'Stats':
        this.drawStats();
        break;
      case 'Music':
        this.drawMusic();
        if (this.inside) footer = 'ENTER PLAY OR STOP   LEFT/RIGHT FIGHT LAYER   ESC BACK';
        break;
    }
    if (this.messageMs > 0) footer = this.message;
    this.footer.setText(footer).setTint(this.messageMs > 0 ? PALETTE.yellow : PALETTE.stoneLight);
  }

  private drawGrid(list: Entry[]): void {
    const rows = Math.ceil(list.length / COLS);
    const selRow = Math.floor(this.sel / COLS);
    if (selRow < this.scroll) this.scroll = selRow;
    if (selRow >= this.scroll + GRID_ROWS) this.scroll = selRow - GRID_ROWS + 1;
    const left = BASE_WIDTH / 2 - (COLS * CELL) / 2 + CELL / 2;
    for (let i = this.scroll * COLS; i < Math.min(list.length, (this.scroll + GRID_ROWS) * COLS); i++) {
      const e = list[i]!;
      const x = left + (i % COLS) * CELL;
      const y = TOP + 8 + (Math.floor(i / COLS) - this.scroll) * CELL;
      if (!hasArt(this, e.texture)) continue;
      const img = addArt(this, x, y, e.texture);
      img.setScale(e.scale ?? Math.min(1, 16 / Math.max(img.width, img.height)));
      if (e.state === 'locked') img.setTintFill(PALETTE.stoneDark);
      else if (e.state === 'open') img.setTintFill(PALETTE.stone);
      this.layer.add(img);
    }
    if (this.scroll > 0) this.text(BASE_WIDTH - 10, TOP, '^', PALETTE.stoneLight);
    if (this.scroll + GRID_ROWS < rows)
      this.text(BASE_WIDTH - 10, TOP + GRID_ROWS * CELL - 6, 'V', PALETTE.stoneLight);
    const found = list.filter((e) => e.state === 'found').length;
    this.text(8, TOP + GRID_ROWS * CELL + 2, `${found} / ${list.length}`, PALETTE.stoneLight);
    if (!this.inside) return;
    const sx = left + (this.sel % COLS) * CELL;
    const sy = TOP + 8 + (selRow - this.scroll) * CELL;
    this.layer.add(this.add.rectangle(sx, sy, CELL - 1, CELL - 1).setStrokeStyle(1, PALETTE.amber));
    const e = list[this.sel];
    if (!e) return;
    const y = TOP + GRID_ROWS * CELL + 2;
    this.text(BASE_WIDTH / 2, y, e.name, e.state === 'locked' ? PALETTE.stoneLight : PALETTE.amber).setOrigin(
      0.5,
      0,
    );
    this.text(BASE_WIDTH / 2, y + 9, wrapText(e.text.toUpperCase(), 64).slice(0, 3).join('\n'))
      .setOrigin(0.5, 0)
      .setCenterAlign();
  }

  private drawLore(): void {
    const notes = this.services.data.lore;
    const read = new Set(this.meta.lore);
    notes.forEach((n, i) => {
      const has = read.has(n.id);
      const sel = this.inside && i === this.sel;
      this.text(
        10,
        TOP + i * 9,
        `${sel ? '>' : ' '} NOTE ${i + 1}`,
        sel ? PALETTE.amber : has ? PALETTE.wax : PALETTE.stoneLight,
      );
    });
    const n = notes[this.inside ? this.sel : 0];
    if (!n) return;
    const body = read.has(n.id) ? n.text : 'Not found yet. Notes turn up in rooms, on the floor.';
    this.text(
      80,
      TOP,
      wrapText(body.toUpperCase(), 44).join('\n'),
      read.has(n.id) ? PALETTE.cream : PALETTE.stoneLight,
    );
    this.text(80, TOP + 108, `${read.size} OF ${notes.length} FOUND`, PALETTE.stoneLight);
  }

  private drawCharacters(): void {
    const s = this.services;
    const locked = new Set(lockedKeys(this.meta, s.data.unlocks));
    const chars = [...s.data.characters.values()];
    // A short code over each column of mark boxes; the line under the rows spells the selected one out.
    MARKS.forEach((m, j) =>
      this.text(100 + j * 12, TOP + 1, MARK_CODE[m] ?? '', PALETTE.stoneLight).setOrigin(0.5, 0),
    );
    chars.forEach((c, i) => {
      const y = TOP + 14 + i * 15;
      const isLocked = locked.has(`character:${c.id}`);
      const tex = isLocked
        ? `char_${c.id}_locked`
        : hasAllMarks(this.meta, c.id)
          ? `char_${c.id}_alt`
          : `char_${c.id}`;
      this.layer.add(addArt(this, 16, y - 2, tex).setScale(0.75));
      const sel = this.inside && i === this.sel;
      this.text(28, y - 3, isLocked ? '???' : c.name, sel ? PALETTE.amber : PALETTE.wax);
      const marks = this.meta.marks[c.id] ?? [];
      MARKS.forEach((m, j) => {
        const box = this.add
          .rectangle(100 + j * 12, y, 8, 8, marks.includes(m) ? PALETTE.amber : PALETTE.night)
          .setStrokeStyle(1, PALETTE.stoneLight);
        this.layer.add(box);
        if (sel && this.inside && j === Math.min(MARKS.length - 1, this.markCol))
          this.layer.add(this.add.rectangle(100 + j * 12, y, 11, 11).setStrokeStyle(1, PALETTE.yellow));
      });
    });
    if (!this.inside) {
      this.text(
        BASE_WIDTH / 2,
        TOP + 121,
        'MARKS: THE FLOOR 2, 4, 6 AND 8 BOSSES, THE THREE',
        PALETTE.stoneLight,
      ).setOrigin(0.5, 0);
      this.text(
        BASE_WIDTH / 2,
        TOP + 130,
        'LAST BOSSES, HARD AND DAILY. DOWN TO READ THEM.',
        PALETTE.stoneLight,
      ).setOrigin(0.5, 0);
    }
    if (this.inside) {
      const c = chars[this.sel];
      const m = MARKS[Math.min(MARKS.length - 1, this.markCol)]!;
      const has = c && (this.meta.marks[c.id] ?? []).includes(m);
      this.text(BASE_WIDTH / 2, TOP + 121, `${MARK_LABEL[m]}${has ? ': DONE' : ''}`, PALETTE.cream).setOrigin(
        0.5,
        0,
      );
      this.text(BASE_WIDTH / 2, TOP + 130, 'EVERY MARK: A NEW FLAME COLOUR', PALETTE.stoneLight).setOrigin(
        0.5,
        0,
      );
    }
  }

  private markCol = 0;
  /** Music tab: the fight layer is on. */
  private fightLayer = false;
  private shownFinished = false;

  /** Where each track plays in a run (biome tracks are named after their biome). */
  private trackPlace(id: string): string {
    const biome = this.services.data.biomes.find((b) => b.id === id);
    if (biome) return biome.name;
    return TRACK_PLACE[id] ?? '';
  }

  private drawMusic(): void {
    const s = this.services;
    const ids = s.music.trackIds;
    const playing = s.music.track;
    ids.forEach((id, i) => {
      const sel = this.inside && i === this.sel;
      const on = playing === id && !s.music.finished;
      const name = s.data.music.tracks[id]?.name ?? id;
      const y = TOP + i * 10;
      this.text(
        10,
        y,
        `${sel ? '>' : ' '} ${on ? '~' : ' '} ${name}`,
        sel ? PALETTE.amber : on ? PALETTE.yellow : PALETTE.wax,
      );
      this.text(150, y, this.trackPlace(id), PALETTE.stoneLight);
    });
    const y = TOP + ids.length * 10 + 6;
    const sel = ids[this.inside ? this.sel : -1];
    const none = sel !== undefined && (s.data.music.tracks[sel]?.combat.length ?? 0) === 0;
    this.text(
      10,
      y,
      `Fight layer: ${this.fightLayer ? 'on' : 'off'}${none ? ' (this track has none)' : ''}`,
      this.fightLayer && !none ? PALETTE.flareRed : PALETTE.stoneLight,
    );
    this.text(10, y + 10, 'The fight layer comes in while enemies are in the room.', PALETTE.stoneLight);
  }

  /** Leaving the Journal: back to the title music, without the fight layer. */
  private resetMusic(): void {
    this.fightLayer = false;
    this.services.music.setCombat(false);
    this.services.music.play('title');
  }

  private drawHistory(): void {
    const runs = this.meta.history;
    if (!runs.length) {
      this.text(BASE_WIDTH / 2, TOP + 40, 'NO RUNS YET.', PALETTE.stoneLight).setOrigin(0.5, 0);
      return;
    }
    if (this.detail && this.inside) {
      const r = runs[this.sel]!;
      const ch = this.services.data.characters.get(r.character)?.name ?? r.character;
      const lines = [
        `${r.date.slice(0, 10)}  ${ch}  ${r.mode}`,
        `${r.floorName}`,
        r.won ? 'Won.' : r.ending === 'blocked' ? 'The way down was blocked.' : `Snuffed by ${r.cause}.`,
        `Seed ${formatSeed(r.seed)}`,
      ];
      lines.forEach((l, i) => this.text(10, TOP + i * 9, l, i === 3 ? PALETTE.yellow : PALETTE.wax));
      r.items.slice(0, 26).forEach((id, i) => {
        if (!this.textures.exists(`item_${id}`)) return;
        this.layer.add(
          this.add.image(18 + (i % 13) * CELL, TOP + 52 + Math.floor(i / 13) * CELL, `item_${id}`),
        );
      });
      if (!r.items.length) this.text(10, TOP + 46, 'No items.', PALETTE.stoneLight);
      return;
    }
    const rows = this.historyRows();
    if (this.sel < this.scroll) this.scroll = this.sel;
    if (this.sel >= this.scroll + LIST_ROWS) this.scroll = this.sel - LIST_ROWS + 1;
    for (let i = this.scroll; i < Math.min(rows.length, this.scroll + LIST_ROWS); i++) {
      const sel = this.inside && i === this.sel;
      this.text(
        6,
        TOP + (i - this.scroll) * 9,
        `${sel ? '>' : ' '}${rows[i]!}`,
        sel ? PALETTE.amber : PALETTE.wax,
      );
    }
  }

  private drawStats(): void {
    const st = this.meta.stats;
    const time = `${Math.floor(st.playSeconds / 3600)}H ${Math.floor((st.playSeconds % 3600) / 60)}M`;
    const left = [
      `Runs ${st.runs}`,
      `Wins ${st.wins}`,
      `Deaths ${st.deaths}`,
      `Play time ${time}`,
      `Enemies put out ${st.kills}`,
      `Gears spent ${st.gearsSpent}`,
      `Flares dropped ${st.flaresUsed}`,
      `Secret rooms ${st.secretRooms}`,
      `Machines broken ${st.machinesBroken}`,
      `Challenges won ${st.challengesWon}`,
      `Bargains ${st.bargains}   Graces ${st.graces}`,
      `Most items held ${st.mostItems}`,
      `Unlocks ${this.meta.unlocks.length} / ${this.services.data.unlocks.length}`,
    ];
    left.forEach((l, i) => this.text(10, TOP + i * 9, l));
    this.text(150, TOP, 'Deaths by cause', PALETTE.amber);
    Object.entries(this.meta.deathsBy)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 11)
      .forEach(([cause, n], i) =>
        this.text(150, TOP + 9 + i * 9, `${n}  ${cause}`.slice(0, 28), PALETTE.wax),
      );
  }

  // ------------------------------------------------------------------ input

  override update(_t: number, delta: number): void {
    const input = this.services.input;
    input.pollGamepad();
    const nav = readNav(input);
    input.clearUi();
    if (this.messageMs > 0) {
      this.messageMs -= delta;
      if (this.messageMs <= 0) this.redraw();
    }
    // A track that plays once has ended: take its playing mark off.
    if (this.tabName === 'Music' && this.services.music.finished !== this.shownFinished) {
      this.shownFinished = this.services.music.finished;
      this.redraw();
    }
    if (!nav.up && !nav.down && !nav.left && !nav.right && !nav.confirm && !nav.back) return;
    this.services.synth.play(nav.back ? 'menuBack' : 'menuMove');
    if (!this.inside) this.onBar(nav);
    else this.onContent(nav);
    this.redraw();
  }

  private onBar(nav: Nav): void {
    if (nav.back) {
      this.resetMusic();
      this.scene.start('Title');
      return;
    }
    if (nav.left || nav.right) {
      this.tab = (this.tab + (nav.left ? -1 : 1) + TABS.length) % TABS.length;
      this.sel = this.scroll = this.markCol = 0;
    }
    if ((nav.down || nav.confirm) && this.count() > 0) this.inside = true;
  }

  private onContent(nav: Nav): void {
    const n = this.count();
    if (nav.back) {
      if (this.detail) this.detail = false;
      else this.inside = false;
      return;
    }
    if (this.tabName === 'History' && this.detail) {
      if (nav.confirm) this.copySeed(this.meta.history[this.sel]!.seed);
      return;
    }
    if (this.isGrid()) {
      if (nav.left) this.sel = Math.max(0, this.sel - 1);
      if (nav.right) this.sel = Math.min(n - 1, this.sel + 1);
      if (nav.down) this.sel = Math.min(n - 1, this.sel + COLS);
      if (nav.up) {
        if (this.sel < COLS) this.inside = false;
        else this.sel -= COLS;
      }
      return;
    }
    if (this.tabName === 'Music') {
      const m = this.services.music;
      const id = m.trackIds[this.sel]!;
      if (nav.confirm) {
        // Enter on the track playing stops it; on one that has played to its end (game over, the win), plays it again.
        if (m.track === id && !m.finished) m.play(null);
        else m.replay(id);
        m.setCombat(this.fightLayer);
      }
      if (nav.left || nav.right) {
        this.fightLayer = !this.fightLayer;
        m.setCombat(this.fightLayer);
      }
    }
    if (this.tabName === 'Characters') {
      if (nav.left) this.markCol = Math.max(0, this.markCol - 1);
      if (nav.right) this.markCol = Math.min(MARKS.length - 1, this.markCol + 1);
    }
    if (nav.down) this.sel = Math.min(n - 1, this.sel + 1);
    if (nav.up) {
      if (this.sel === 0) this.inside = false;
      else this.sel--;
    }
    if (nav.confirm && this.tabName === 'History') this.detail = true;
  }

  private copySeed(seed: string): void {
    this.message = 'SEED COPIED.';
    this.messageMs = 2000;
    void globalThis.navigator?.clipboard?.writeText(formatSeed(seed)).catch(() => {
      this.message = `SEED ${formatSeed(seed)} (COPY BLOCKED)`;
      this.redraw();
    });
  }
}
