import Phaser from 'phaser';
import { PALETTE } from '../art/palette';
import { BASE_HEIGHT, BASE_WIDTH } from '../config';
import { formatSeed } from '../core/rng';
import type { ItemDef } from '../schema/types';
import { SERVICES_KEY, type Services } from '../services';
import { Menu, readNav } from '../ui/menu';
import { FONT_KEY } from '../ui/pixelFont';
import type { RunScene } from './Run';
import type { SettingsData } from './Settings';

export interface PauseData {
  seed: string;
  /** The active item first (if any), then passives in pickup order. */
  items: readonly ItemDef[];
  /** What an item's behaviour became with the current weapon (§11), by item id. */
  notes?: Readonly<Record<string, string>>;
  /** Transformations so far, by name. */
  transformations?: readonly string[];
  /** Consumables and charms held, after the items. */
  extras?: readonly PauseEntry[];
}

/** One cell of the pause grid: its picture, name and description. */
export interface PauseEntry {
  texture: string;
  name: string;
  description: string;
}

const COLS = 10;
const CELL = 20;
const GRID_Y = 58;
const MENU_Y = 146;
/** Characters per description line. */
const WRAP = 60;

/** Splits text into lines of at most `width` characters, at spaces. */
export function wrapText(text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (line && line.length + 1 + word.length > width) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Overlay shown while the run is paused: the seed, the held items (pick one to read it) and a menu: Resume,
 * Settings, and Save and quit. The Run scene owns the pause state; this scene asks it to resume or quit.
 */
export class PauseScene extends Phaser.Scene {
  private services!: Services;
  private items: readonly PauseEntry[] = [];
  private selected = 0;
  private frame!: Phaser.GameObjects.Rectangle;
  private name!: Phaser.GameObjects.BitmapText;
  private desc!: Phaser.GameObjects.BitmapText;
  private menu!: Menu;
  /** True while the cursor is in the item grid rather than the menu. */
  private inGrid = false;

  constructor() {
    super('Pause');
  }

  create(data: PauseData): void {
    this.services = this.registry.get(SERVICES_KEY) as Services;
    const notes = data.notes ?? {};
    this.items = [
      ...data.items.map((item): PauseEntry => ({
        texture: `item_${item.id}`,
        name: `${item.name}${item.type === 'active' ? ' (ACTIVE)' : ''}`,
        description: notes[item.id] ? `${item.description} ${notes[item.id]}` : item.description,
      })),
      ...(data.extras ?? []),
    ];
    this.selected = 0;
    this.inGrid = false;
    this.services.input.clearUi();
    // The tutorial has no seed worth showing, and nothing of it is saved.
    const run = (): RunScene => this.scene.get('Run') as RunScene;
    const tutorial = run().mode === 'tutorial';
    this.add.rectangle(0, 0, BASE_WIDTH, BASE_HEIGHT, PALETTE.void, 0.8).setOrigin(0);
    this.add
      .bitmapText(BASE_WIDTH / 2, 18, FONT_KEY, 'PAUSED')
      .setOrigin(0.5)
      .setScale(2)
      .setTint(PALETTE.amber);
    this.add
      .bitmapText(
        BASE_WIDTH / 2,
        32,
        FONT_KEY,
        tutorial ? run().world.floorName().toUpperCase() : `SEED ${formatSeed(data.seed)}`,
      )
      .setOrigin(0.5)
      .setTint(PALETTE.wax);
    this.add
      .bitmapText(
        BASE_WIDTH / 2,
        44,
        FONT_KEY,
        data.transformations?.length
          ? data.transformations.join('  ').toUpperCase()
          : this.items.length
            ? 'ITEMS'
            : 'NO ITEMS YET',
      )
      .setOrigin(0.5)
      .setTint(PALETTE.stoneLight);

    const rows = Math.ceil(this.items.length / COLS);
    this.frame = this.add
      .rectangle(0, 0, CELL - 2, CELL - 2)
      .setStrokeStyle(1, PALETTE.amber)
      .setVisible(this.items.length > 0);
    this.items.forEach((item, i) => {
      const p = this.cellPos(i);
      this.add.image(p.x, p.y, item.texture);
    });
    const textY = GRID_Y + Math.max(1, rows) * CELL + 2;
    this.name = this.add
      .bitmapText(BASE_WIDTH / 2, textY, FONT_KEY, '')
      .setOrigin(0.5, 0)
      .setTint(PALETTE.amber);
    this.desc = this.add
      .bitmapText(BASE_WIDTH / 2, textY + 9, FONT_KEY, '')
      .setOrigin(0.5, 0)
      .setTint(PALETTE.wax)
      .setCenterAlign();
    this.add
      .bitmapText(BASE_WIDTH / 2, BASE_HEIGHT - 10, FONT_KEY, 'ESC  RESUME     HOLD R  RESTART')
      .setOrigin(0.5)
      .setTint(PALETTE.stoneLight)
      .setAlpha(0.7);
    this.menu = new Menu(this, { x: BASE_WIDTH / 2, y: MENU_Y, layout: 'horizontal', gap: 20 });
    this.menu.setItems(
      [
        { label: 'Resume', confirm: () => run().setPaused(false) },
        {
          label: 'Settings',
          confirm: () => {
            this.services.synth.play('menuSelect');
            this.scene.launch('Settings', { back: 'Pause' } satisfies SettingsData);
            this.scene.sleep();
          },
        },
        { label: tutorial ? 'Leave' : 'Save and quit', confirm: () => run().quitToTitle() },
      ],
      0,
    );
    const onWake = (): void => this.services.input.clearUi();
    this.events.on(Phaser.Scenes.Events.WAKE, onWake);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.events.off(Phaser.Scenes.Events.WAKE, onWake));
    this.select(0);
    this.frame.setVisible(false);
  }

  private cellPos(i: number): { x: number; y: number } {
    const n = Math.min(COLS, this.items.length - Math.floor(i / COLS) * COLS);
    const left = BASE_WIDTH / 2 - (n * CELL) / 2 + CELL / 2;
    return { x: Math.round(left + (i % COLS) * CELL), y: GRID_Y + Math.floor(i / COLS) * CELL + CELL / 2 };
  }

  private select(i: number): void {
    if (!this.items.length) return;
    this.selected = Math.max(0, Math.min(this.items.length - 1, i));
    const item = this.items[this.selected]!;
    const p = this.cellPos(this.selected);
    this.frame.setPosition(p.x, p.y);
    this.name.setText(item.name.toUpperCase());
    // As many lines as fit above the menu.
    const room = Math.max(1, Math.floor((MENU_Y - 3 - this.desc.y) / 7));
    this.desc.setText(wrapText(item.description.toUpperCase(), WRAP).slice(0, room).join('\n'));
  }

  override update(): void {
    const input = this.services.input;
    input.pollGamepad();
    const nav = readNav(input);
    const resume = input.consume('pause');
    input.clearUi();
    const run = this.scene.get('Run') as RunScene;
    if (resume || nav.back) {
      run.setPaused(false);
      return;
    }
    if (this.inGrid) {
      const n = this.items.length;
      if (nav.left) this.select(this.selected - 1);
      if (nav.right) this.select(this.selected + 1);
      if (nav.up && this.selected >= COLS) this.select(this.selected - COLS);
      else if (nav.up) this.inGrid = false;
      if (nav.down && this.selected + COLS < n) this.select(this.selected + COLS);
      else if (nav.down) this.inGrid = false;
      if (nav.confirm) this.inGrid = false;
      if (!this.inGrid) this.services.synth.play('menuMove');
    } else if ((nav.up || nav.down) && this.items.length) {
      this.inGrid = true;
      this.services.synth.play('menuMove');
    } else {
      const before = this.menu.index;
      this.menu.handle(nav);
      if (this.menu.index !== before) this.services.synth.play('menuMove');
    }
    this.frame.setVisible(this.inGrid);
    this.menu.setVisible(true);
  }
}
