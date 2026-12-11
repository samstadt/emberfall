/**
 * A small list menu for the title, settings, pause and game-over screens.
 *
 * Menus read their own keys, separate from the game's bindings, so a rebind can never lock the player out:
 * the move actions or the arrow keys move, Enter/Space or pad A picks, Escape/Backspace or pad B goes back.
 * Shoot actions are never read here (pad A is "shoot down" in the game).
 */
import type Phaser from 'phaser';
import { PALETTE } from '../art/palette';
import { PAD, type InputSystem } from '../core/input';
import { FONT_KEY } from './pixelFont';

export interface Nav {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  confirm: boolean;
  back: boolean;
}

/** Reads (and consumes) this frame's menu presses. Every source is read, so nothing is left for next frame. */
export function readNav(input: InputSystem): Nav {
  const either = (a: boolean, b: boolean): boolean => a || b;
  return {
    up: either(input.consume('moveUp'), input.consumeKey('ArrowUp')),
    down: either(input.consume('moveDown'), input.consumeKey('ArrowDown')),
    left: either(input.consume('moveLeft'), input.consumeKey('ArrowLeft')),
    right: either(input.consume('moveRight'), input.consumeKey('ArrowRight')),
    confirm: either(input.consumeKey('Enter', 'NumpadEnter', 'Space'), input.consumePadButton(PAD.A)),
    back: either(input.consumeKey('Escape', 'Backspace'), input.consumePadButton(PAD.B)),
  };
}

export interface MenuItem {
  label: string | (() => string);
  /** Shown to the right (or after the label in a centred menu). */
  value?: () => string;
  /** Greyed out; it can still be selected (its hint says why), but picking it does nothing. */
  disabled?: () => boolean;
  confirm?: () => void;
  /** Left/right on this row. Rows with `adjust` show arrows around their value while selected. */
  adjust?: (dir: -1 | 1) => void;
  /** A line about the selected row, for the screen to show. */
  hint?: string | (() => string);
  hidden?: () => boolean;
}

export interface MenuOptions {
  /** Left edge (left layout), centre (centre layout) or centre of the row of items (horizontal). */
  x: number;
  y: number;
  /** Row width in the left layout (the value is right-aligned at x + width). */
  width?: number;
  layout?: 'left' | 'center' | 'horizontal';
  rowHeight?: number;
  /** Rows shown at once (left and centre layouts); the list scrolls past that. */
  visibleRows?: number;
  /** Space between items in the horizontal layout, in pixels. */
  gap?: number;
  depth?: number;
}

const str = (v: string | (() => string) | undefined): string => (typeof v === 'function' ? v() : (v ?? ''));

export class Menu {
  index = 0;
  private items: MenuItem[] = [];
  private shown: MenuItem[] = [];
  private top = 0;
  private readonly labels: Phaser.GameObjects.BitmapText[] = [];
  private readonly values: Phaser.GameObjects.BitmapText[] = [];
  private readonly cursor: Phaser.GameObjects.BitmapText;
  private readonly upMark: Phaser.GameObjects.BitmapText;
  private readonly downMark: Phaser.GameObjects.BitmapText;
  private readonly o: Required<MenuOptions>;
  private visible = true;

  constructor(
    private readonly scene: Phaser.Scene,
    opts: MenuOptions,
  ) {
    this.o = {
      width: 160,
      layout: 'left',
      rowHeight: 9,
      visibleRows: 12,
      gap: 18,
      depth: 10,
      ...opts,
    };
    this.cursor = scene.add.bitmapText(0, 0, FONT_KEY, '>').setTint(PALETTE.amber).setDepth(this.o.depth);
    const cx = this.o.layout === 'left' ? this.o.x + this.o.width / 2 : this.o.x;
    this.upMark = scene.add
      .bitmapText(cx, this.o.y - 7, FONT_KEY, '^')
      .setOrigin(0.5, 0)
      .setTint(PALETTE.stoneLight)
      .setDepth(this.o.depth);
    this.downMark = scene.add
      .bitmapText(cx, this.o.y + this.o.visibleRows * this.o.rowHeight, FONT_KEY, 'V')
      .setOrigin(0.5, 0)
      .setTint(PALETTE.stoneLight)
      .setDepth(this.o.depth);
  }

  /** Replaces the rows. The selection stays on the same row number where it can. */
  setItems(items: MenuItem[], index = this.index): void {
    this.items = items;
    this.refreshShown();
    this.index = Math.max(0, Math.min(this.shown.length - 1, index));
    this.draw();
  }

  get selected(): MenuItem | undefined {
    return this.shown[this.index];
  }

  hint(): string {
    return str(this.selected?.hint);
  }

  setVisible(v: boolean): void {
    this.visible = v;
    this.draw();
  }

  /** Handles one frame of presses; returns true if Back was pressed. */
  handle(nav: Nav): boolean {
    const horizontal = this.o.layout === 'horizontal';
    // A row of choices also follows Up and Down, since players try those first.
    const prev = horizontal ? nav.left || nav.up : nav.up;
    const next = horizontal ? nav.right || nav.down : nav.down;
    const n = this.shown.length;
    if (n) {
      if (prev) this.index = (this.index - 1 + n) % n;
      if (next) this.index = (this.index + 1) % n;
      const item = this.shown[this.index]!;
      const off = item.disabled?.() ?? false;
      if (!horizontal && !off && item.adjust) {
        if (nav.left) item.adjust(-1);
        if (nav.right) item.adjust(1);
      }
      if (nav.confirm && !off) {
        if (item.confirm) item.confirm();
        else if (item.adjust) item.adjust(1);
      }
    }
    this.refreshShown();
    this.draw();
    return nav.back;
  }

  private refreshShown(): void {
    const cur = this.shown[this.index];
    this.shown = this.items.filter((it) => !(it.hidden?.() ?? false));
    if (cur) {
      const i = this.shown.indexOf(cur);
      if (i >= 0) this.index = i;
    }
    this.index = Math.max(0, Math.min(this.shown.length - 1, this.index));
  }

  /** Redraws every row's text (values can change on their own: call each frame). */
  draw(): void {
    const o = this.o;
    const horizontal = o.layout === 'horizontal';
    const rows = horizontal ? this.shown.length : Math.min(o.visibleRows, this.shown.length);
    if (!horizontal) {
      if (this.index < this.top) this.top = this.index;
      if (this.index >= this.top + rows) this.top = this.index - rows + 1;
      this.top = Math.max(0, Math.min(this.top, this.shown.length - rows));
    } else this.top = 0;
    while (this.labels.length < rows) {
      this.labels.push(this.scene.add.bitmapText(0, 0, FONT_KEY, '').setDepth(o.depth));
      this.values.push(this.scene.add.bitmapText(0, 0, FONT_KEY, '').setDepth(o.depth));
    }
    // Horizontal: lay the labels out centred on x.
    const texts = this.shown.map((it) => str(it.label).toUpperCase());
    const widths = texts.map((t) => t.length * 4);
    const total = widths.reduce((a, b) => a + b, 0) + o.gap * Math.max(0, texts.length - 1);
    let hx = o.x - total / 2;
    for (let r = 0; r < this.labels.length; r++) {
      const label = this.labels[r]!;
      const value = this.values[r]!;
      const i = this.top + r;
      const item = r < rows ? this.shown[i] : undefined;
      label.setVisible(this.visible && !!item);
      value.setVisible(this.visible && !!item);
      if (!item) continue;
      const sel = i === this.index;
      const off = item.disabled?.() ?? false;
      const tint = off ? PALETTE.stoneLight : sel ? PALETTE.amber : PALETTE.wax;
      const text = texts[i]!;
      let v = item.value ? item.value().toUpperCase() : '';
      if (v && sel && item.adjust && !off && !horizontal) v = `< ${v} >`;
      const y = o.y + (horizontal ? 0 : r * o.rowHeight);
      if (horizontal) {
        label.setOrigin(0, 0).setPosition(Math.round(hx), y);
        value.setText('');
        if (sel) this.cursor.setPosition(Math.round(hx) - 6, y);
        hx += widths[i]! + o.gap;
      } else if (o.layout === 'center') {
        const full = v ? `${text}  ${v}` : text;
        label.setOrigin(0.5, 0).setPosition(o.x, y);
        if (label.text !== full) label.setText(full);
        value.setText('');
        if (sel) this.cursor.setPosition(Math.round(o.x - (full.length * 4) / 2) - 7, y);
        label.setTint(tint);
        continue;
      } else {
        label.setOrigin(0, 0).setPosition(o.x, y);
        value.setOrigin(1, 0).setPosition(o.x + o.width, y);
        if (value.text !== v) value.setText(v);
        value.setTint(off ? PALETTE.stoneLight : sel ? PALETTE.yellow : PALETTE.stoneLight);
        if (sel) this.cursor.setPosition(o.x - 7, y);
      }
      if (label.text !== text) label.setText(text);
      label.setTint(tint);
    }
    this.cursor.setVisible(this.visible && this.shown.length > 0);
    this.upMark.setVisible(this.visible && !horizontal && this.top > 0);
    this.downMark.setVisible(this.visible && !horizontal && this.top + rows < this.shown.length);
  }
}

/** Readable names for key codes and pad buttons (Settings → Controls). */
export function keyName(code: string): string {
  const named: Record<string, string> = {
    ArrowUp: 'UP',
    ArrowDown: 'DOWN',
    ArrowLeft: 'LEFT',
    ArrowRight: 'RIGHT',
    Space: 'SPACE',
    Escape: 'ESC',
    Enter: 'ENTER',
    Backquote: '`',
    Backspace: 'BKSP',
    ControlLeft: 'LCTRL',
    ControlRight: 'RCTRL',
    ShiftLeft: 'LSHIFT',
    ShiftRight: 'RSHIFT',
    AltLeft: 'LALT',
    AltRight: 'RALT',
    Tab: 'TAB',
    CapsLock: 'CAPS',
    Minus: '-',
    Equal: '=',
    BracketLeft: '[',
    BracketRight: ']',
    Semicolon: ';',
    Quote: "'",
    Comma: ',',
    Period: '.',
    Slash: '/',
    Backslash: 'BSLASH',
  };
  if (named[code]) return named[code];
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (/^Numpad/.test(code)) return `NUM${code.slice(6).toUpperCase()}`;
  return code.toUpperCase();
}

const PAD_NAMES = [
  'A',
  'B',
  'X',
  'Y',
  'LB',
  'RB',
  'LT',
  'RT',
  'SELECT',
  'START',
  'L3',
  'R3',
  'UP',
  'DOWN',
  'LEFT',
  'RIGHT',
];

export function padName(button: number): string {
  return PAD_NAMES[button] ?? `B${button}`;
}
