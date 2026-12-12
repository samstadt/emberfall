/**
 * Touch controls for phones and tablets: an overlay of plain page elements over the game.
 *
 * In a run: touch anywhere on the left half and drag to move (a stick appears under the thumb); the same on the
 * right half aims and shoots (snapped to the four shooting directions, as a gamepad's right stick is). Buttons
 * down the right edge: item, flare, use, swap; pause and map at the top. Everywhere else (menus, the pause
 * screen, the intro): a d-pad, OK and BACK. Buttons press the keys they stand for (InputSystem.touchKey), so
 * every screen works with them as it does with a keyboard, rebound keys included.
 *
 * Shown on touch screens (`pointer: coarse`), or with `?touch=1` in the address; `?touch=0` hides it.
 */
import type { Action, InputSystem } from '../core/input';

/** Which layout a screen wants: the run's sticks and buttons, menu keys, or nothing. */
export type TouchLayout = 'run' | 'menu';

/** How far a thumb moves the stick to full tilt, in CSS pixels. */
const STICK_RADIUS = 56;

interface Stick {
  id: number | null;
  ox: number;
  oy: number;
  x: number;
  y: number;
  base: HTMLDivElement;
  knob: HTMLDivElement;
}

export function touchWanted(): boolean {
  const q = new URLSearchParams(globalThis.location?.search ?? '').get('touch');
  if (q === '1') return true;
  if (q === '0') return false;
  return !!globalThis.matchMedia?.('(pointer: coarse)').matches;
}

const CSS = `
#touch { position: fixed; inset: 0; z-index: 4; pointer-events: none; user-select: none;
  -webkit-user-select: none; -webkit-touch-callout: none; touch-action: none;
  font: 700 12px/1 ui-monospace, Menlo, Consolas, monospace; letter-spacing: 0.05em; }
#touch .zone { position: absolute; top: 0; bottom: 0; width: 50%; pointer-events: auto; touch-action: none; }
#touch .zone.left { left: 0; } #touch .zone.right { right: 0; }
#touch .base { position: absolute; width: ${STICK_RADIUS * 2}px; height: ${STICK_RADIUS * 2}px;
  margin: -${STICK_RADIUS}px 0 0 -${STICK_RADIUS}px; border-radius: 50%; border: 2px solid rgba(243,230,196,0.35);
  background: rgba(26,22,38,0.35); display: none; pointer-events: none; }
#touch .knob { position: absolute; width: 44px; height: 44px; margin: -22px 0 0 -22px; border-radius: 50%;
  background: rgba(255,193,77,0.55); border: 2px solid rgba(255,210,122,0.8); display: none; pointer-events: none; }
#touch .knob.aim { background: rgba(111,242,255,0.45); border-color: rgba(111,242,255,0.8); }
#touch .btn { position: absolute; pointer-events: auto; touch-action: none; display: flex; align-items: center;
  justify-content: center; color: #f3e6c4; background: rgba(26,22,38,0.62); border: 2px solid rgba(243,230,196,0.45);
  border-radius: 14px; box-sizing: border-box; }
#touch .btn.down { background: rgba(255,193,77,0.55); color: #0b0a12; }
#touch .round { width: 50px; height: 50px; border-radius: 50%; font-size: 11px; }
#touch .small { width: 48px; height: 32px; font-size: 11px; }
#touch .full { right: 6px; top: 88px; display: none; }
#touch[data-layout="run"] .full, #touch[data-layout="menu"] .full { display: flex; }
#touch .note { position: absolute; left: 50%; top: 12px; transform: translateX(-50%); max-width: 70%; padding: 8px 12px;
  background: rgba(11,10,18,0.9); border: 2px solid rgba(255,193,77,0.6); border-radius: 10px; color: #f3e6c4;
  text-align: center; line-height: 1.4; display: none; pointer-events: none; }
#touch .layout { display: none; } #touch[data-layout="run"] .run, #touch[data-layout="menu"] .menu { display: block; }
#touch .rotate { position: fixed; inset: 0; display: none; align-items: center; justify-content: center;
  text-align: center; padding: 24px; background: rgba(11,10,18,0.92); color: #ffc14d; font-size: 16px;
  line-height: 1.5; pointer-events: auto; }
@media (orientation: portrait) { #touch .rotate { display: flex; } }
`;

/** Buttons in a run: label, the action whose key it presses, and where it sits. */
const RUN_BUTTONS: { label: string; action: Action; css: string; cls: string }[] = [
  // Two narrow columns, so on a phone they sit in the strip beside the game rather than over it.
  { label: 'ITEM', action: 'active', css: 'right: 6px; bottom: 118px;', cls: 'round' },
  { label: 'USE', action: 'consumable', css: 'right: 6px; bottom: 62px;', cls: 'round' },
  { label: 'FLARE', action: 'flare', css: 'right: 58px; bottom: 90px;', cls: 'round' },
  { label: 'SWAP', action: 'swap', css: 'right: 58px; bottom: 40px;', cls: 'small' },
  { label: 'II', action: 'pause', css: 'right: 6px; top: 8px;', cls: 'small' },
  { label: 'MAP', action: 'map', css: 'right: 6px; top: 48px;', cls: 'small' },
];

/** Menu keys: label, key code, where. */
const MENU_KEYS: { label: string; code: string; css: string; cls: string }[] = [
  { label: '▲', code: 'ArrowUp', css: 'left: 76px; bottom: 112px;', cls: 'round' },
  { label: '▼', code: 'ArrowDown', css: 'left: 76px; bottom: 16px;', cls: 'round' },
  { label: '◀', code: 'ArrowLeft', css: 'left: 16px; bottom: 64px;', cls: 'round' },
  { label: '▶', code: 'ArrowRight', css: 'left: 136px; bottom: 64px;', cls: 'round' },
  { label: 'OK', code: 'Enter', css: 'right: 16px; bottom: 64px;', cls: 'round' },
  { label: 'BACK', code: 'Escape', css: 'right: 84px; bottom: 24px;', cls: 'round' },
];

export class TouchControls {
  readonly root: HTMLDivElement;
  private layout: TouchLayout | null = null;
  private readonly move: Stick;
  private readonly aim: Stick;

  constructor(
    private readonly input: InputSystem,
    /** Asked every frame which layout the screen showing wants. */
    private readonly wanted: () => TouchLayout | null,
    /** Called each frame the "turn sideways" cover is up (the run pauses, whatever the unfocused setting says). */
    private readonly onCovered: () => void = () => undefined,
  ) {
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    const root = document.createElement('div');
    root.id = 'touch';
    this.root = root;

    const run = this.div(root, 'layout run');
    const left = this.div(run, 'zone left');
    const right = this.div(run, 'zone right');
    this.move = this.stick(run, false);
    this.aim = this.stick(run, true);
    this.bindStick(left, this.move);
    this.bindStick(right, this.aim);
    // The key is looked up at each press, so a key changed in Settings moves the button with it.
    for (const b of RUN_BUTTONS)
      this.button(run, b.label, b.css, b.cls, () => input.bindings.keyboard[b.action][0]);

    const menu = this.div(root, 'layout menu');
    for (const k of MENU_KEYS) this.button(menu, k.label, k.css, k.cls, () => k.code);

    this.fullButton(root);

    const rotate = this.div(root, 'rotate');
    rotate.textContent = 'Turn your phone sideways to play.';

    document.body.appendChild(root);
    const portrait = globalThis.matchMedia?.('(orientation: portrait)');
    const tick = (): void => {
      this.setLayout(this.wanted());
      if (portrait?.matches) this.onCovered();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  /**
   * FULL: the page goes full screen, hiding the browser's bars (and EXIT brings them back). Phones that don't
   * allow it (an iPhone's browsers allow it only for videos) get a short note saying so instead.
   */
  private fullButton(root: HTMLElement): void {
    const b = this.div(root, 'btn small full');
    const note = this.div(root, 'note');
    const doc = document as Document & {
      webkitFullscreenElement?: Element;
      webkitExitFullscreen?: () => void;
    };
    const page = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
    const isFull = (): boolean => !!(doc.fullscreenElement ?? doc.webkitFullscreenElement);
    const label = (): void => {
      b.textContent = isFull() ? 'EXIT' : 'FULL';
    };
    label();
    document.addEventListener('fullscreenchange', label);
    document.addEventListener('webkitfullscreenchange', label);
    let noteTimer = 0;
    const say = (text: string): void => {
      note.textContent = text;
      note.style.display = 'block';
      clearTimeout(noteTimer);
      noteTimer = window.setTimeout(() => (note.style.display = 'none'), 3500);
    };
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      b.classList.add('down');
    });
    b.addEventListener('pointercancel', () => b.classList.remove('down'));
    // Browsers only allow full screen straight after a tap, and a touch counts once the finger lifts.
    b.addEventListener('pointerup', (e) => {
      e.preventDefault();
      b.classList.remove('down');
      if (isFull()) {
        void (doc.exitFullscreen?.() ?? doc.webkitExitFullscreen?.());
        return;
      }
      const cant = (): void =>
        say("This phone's browser can't go full screen. The game already fills all the height it's given.");
      try {
        if (page.requestFullscreen) page.requestFullscreen({ navigationUI: 'hide' }).catch(() => undefined);
        else page.webkitRequestFullscreen?.();
      } catch {
        // refused: the check below says so
      }
      // Some browsers refuse without an error, so look a moment later.
      window.setTimeout(() => {
        if (!isFull()) cant();
      }, 700);
    });
  }

  private div(parent: HTMLElement, cls: string): HTMLDivElement {
    const d = document.createElement('div');
    d.className = cls;
    parent.appendChild(d);
    return d;
  }

  private setLayout(layout: TouchLayout | null): void {
    if (layout === this.layout) return;
    this.layout = layout;
    this.root.dataset['layout'] = layout ?? '';
    // Whatever was held is let go: a stick held into the pause menu mustn't keep Wick walking after it.
    this.release(this.move);
    this.release(this.aim);
    this.sync();
  }

  private stick(parent: HTMLElement, aim: boolean): Stick {
    const base = this.div(parent, 'base');
    const knob = this.div(parent, aim ? 'knob aim' : 'knob');
    return { id: null, ox: 0, oy: 0, x: 0, y: 0, base, knob };
  }

  private bindStick(zone: HTMLElement, s: Stick): void {
    zone.addEventListener('pointerdown', (e) => {
      if (s.id !== null) return;
      e.preventDefault();
      zone.setPointerCapture?.(e.pointerId);
      s.id = e.pointerId;
      s.ox = e.clientX;
      s.oy = e.clientY;
      s.x = s.y = 0;
      for (const el of [s.base, s.knob]) el.style.display = 'block';
      s.base.style.left = `${s.ox}px`;
      s.base.style.top = `${s.oy}px`;
      this.place(s);
      this.sync();
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== s.id) return;
      e.preventDefault();
      let dx = (e.clientX - s.ox) / STICK_RADIUS;
      let dy = (e.clientY - s.oy) / STICK_RADIUS;
      const len = Math.hypot(dx, dy);
      if (len > 1) {
        dx /= len;
        dy /= len;
      }
      s.x = dx;
      s.y = dy;
      this.place(s);
      this.sync();
    });
    const up = (e: PointerEvent): void => {
      if (e.pointerId === s.id) {
        this.release(s);
        this.sync();
      }
    };
    zone.addEventListener('pointerup', up);
    zone.addEventListener('pointercancel', up);
  }

  private place(s: Stick): void {
    s.knob.style.left = `${s.ox + s.x * STICK_RADIUS}px`;
    s.knob.style.top = `${s.oy + s.y * STICK_RADIUS}px`;
  }

  private release(s: Stick): void {
    s.id = null;
    s.x = s.y = 0;
    for (const el of [s.base, s.knob]) el.style.display = 'none';
  }

  private sync(): void {
    this.input.setTouchSticks(this.move.x, this.move.y, this.aim.x, this.aim.y);
  }

  private button(
    parent: HTMLElement,
    label: string,
    css: string,
    cls: string,
    code: () => string | undefined,
  ): void {
    const b = document.createElement('div');
    b.className = `btn ${cls}`;
    b.textContent = label;
    b.style.cssText = css;
    let held: string | null = null;
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      b.setPointerCapture?.(e.pointerId);
      held = code() ?? null; // an action with no key bound: the button does nothing
      if (held === null) return;
      b.classList.add('down');
      this.input.touchKey(held, true);
    });
    const up = (e: PointerEvent): void => {
      e.preventDefault();
      if (held === null) return;
      this.input.touchKey(held, false);
      held = null;
      b.classList.remove('down');
    };
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
    parent.appendChild(b);
  }
}
