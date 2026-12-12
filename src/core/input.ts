/**
 * Keyboard + gamepad → actions. The simulation only ever sees an `InputFrame`, sampled once per step.
 * Designed so a second InputSystem (second player) can be added later with its own bindings.
 */

export const ACTIONS = [
  'moveUp',
  'moveDown',
  'moveLeft',
  'moveRight',
  'shootUp',
  'shootDown',
  'shootLeft',
  'shootRight',
  'active',
  'flare',
  'consumable',
  'swap',
  'map',
  'pause',
  'restart',
  'debugOverlay',
  'debugConsole',
] as const;
export type Action = (typeof ACTIONS)[number];

/** 0 = none, 1 = up, 2 = right, 3 = down, 4 = left. */
export type ShootDir = 0 | 1 | 2 | 3 | 4;
export const DIR_X: readonly number[] = [0, 0, 1, 0, -1];
export const DIR_Y: readonly number[] = [0, -1, 0, 1, 0];

/** Buttons the simulation buffers (bitmask on InputFrame.pressed). */
export const PRESS_ACTIVE = 1;
export const PRESS_FLARE = 2;
export const PRESS_CONSUMABLE = 4;
export const PRESS_SWAP = 8;

export interface InputFrame {
  moveX: number;
  moveY: number;
  shoot: ShootDir;
  /** Bitmask of PRESS_* edges since the previous step. */
  pressed: number;
}

export function emptyFrame(): InputFrame {
  return { moveX: 0, moveY: 0, shoot: 0, pressed: 0 };
}

export type Device = 'keyboard' | 'gamepad';

export interface Bindings {
  keyboard: Record<Action, string[]>;
  gamepad: Record<Action, number[]>;
}

/** Standard Gamepad API button indices. */
export const PAD = {
  A: 0,
  B: 1,
  X: 2,
  Y: 3,
  LB: 4,
  RB: 5,
  LT: 6,
  RT: 7,
  SELECT: 8,
  START: 9,
  UP: 12,
  DOWN: 13,
  LEFT: 14,
  RIGHT: 15,
} as const;

export function defaultBindings(): Bindings {
  return {
    keyboard: {
      moveUp: ['KeyW'],
      moveDown: ['KeyS'],
      moveLeft: ['KeyA'],
      moveRight: ['KeyD'],
      shootUp: ['ArrowUp'],
      shootDown: ['ArrowDown'],
      shootLeft: ['ArrowLeft'],
      shootRight: ['ArrowRight'],
      active: ['Space'],
      flare: ['KeyE'],
      consumable: ['KeyQ'],
      swap: ['ControlLeft'],
      map: ['Tab'],
      pause: ['Escape'],
      restart: ['KeyR'],
      debugOverlay: ['F1'],
      debugConsole: ['Backquote'],
    },
    gamepad: {
      moveUp: [PAD.UP],
      moveDown: [PAD.DOWN],
      moveLeft: [PAD.LEFT],
      moveRight: [PAD.RIGHT],
      shootUp: [PAD.Y],
      shootDown: [PAD.A],
      shootLeft: [PAD.X],
      shootRight: [PAD.B],
      active: [PAD.RT],
      flare: [PAD.LT],
      consumable: [PAD.RB],
      swap: [PAD.LB],
      map: [PAD.SELECT],
      pause: [PAD.START],
      restart: [],
      debugOverlay: [],
      debugConsole: [],
    },
  };
}

export interface RebindResult {
  /** The action that already used this input, if any. */
  conflict: Action | null;
  swapped: boolean;
}

/**
 * Bind `input` to `action` on `device`. If another action already uses it, either swap
 * (the other action gets this action's old input) or leave the conflict for the UI to resolve.
 */
export function rebind<D extends Device>(
  bindings: Bindings,
  device: D,
  action: Action,
  input: D extends 'keyboard' ? string : number,
  swap: boolean,
): RebindResult {
  const table = bindings[device] as Record<Action, (string | number)[]>;
  let conflict: Action | null = null;
  for (const a of ACTIONS) {
    if (a !== action && table[a].includes(input)) conflict = a;
  }
  if (conflict && !swap) return { conflict, swapped: false };
  const old = table[action][0];
  if (conflict) {
    table[conflict] = table[conflict].filter((v) => v !== input);
    if (old !== undefined) table[conflict].push(old);
  }
  table[action] = [input];
  return { conflict, swapped: conflict !== null };
}

/** Radial dead zone, rescaled so output starts at 0 just past the dead zone. Magnitude clamped to 1. */
export function applyDeadZone(x: number, y: number, deadZone: number, out: { x: number; y: number }): void {
  const mag = Math.hypot(x, y);
  if (mag <= deadZone || mag === 0) {
    out.x = 0;
    out.y = 0;
    return;
  }
  const scaled = Math.min(1, (mag - deadZone) / (1 - deadZone));
  out.x = (x / mag) * scaled;
  out.y = (y / mag) * scaled;
}

/** Snap a stick to one of 4 directions. */
export function snapToDir(x: number, y: number): ShootDir {
  if (x === 0 && y === 0) return 0;
  if (Math.abs(x) > Math.abs(y)) return x > 0 ? 2 : 4;
  return y > 0 ? 3 : 1;
}

/** Digital movement: diagonals normalized so diagonal speed equals straight speed. */
export function digitalMove(
  up: boolean,
  down: boolean,
  left: boolean,
  right: boolean,
  out: { x: number; y: number },
): void {
  const x = (right ? 1 : 0) - (left ? 1 : 0);
  const y = (down ? 1 : 0) - (up ? 1 : 0);
  if (x !== 0 && y !== 0) {
    out.x = x * Math.SQRT1_2;
    out.y = y * Math.SQRT1_2;
  } else {
    out.x = x;
    out.y = y;
  }
}

/** Held shoot directions in press order; the most recently pressed one wins. */
export class ShootStack {
  private readonly dirs: ShootDir[] = [];

  press(dir: ShootDir): void {
    if (dir === 0) return;
    this.release(dir);
    this.dirs.push(dir);
  }

  release(dir: ShootDir): void {
    const i = this.dirs.indexOf(dir);
    if (i >= 0) this.dirs.splice(i, 1);
  }

  get current(): ShootDir {
    return this.dirs.length ? (this.dirs[this.dirs.length - 1] as ShootDir) : 0;
  }

  clear(): void {
    this.dirs.length = 0;
  }
}

const SHOOT_ACTIONS: readonly [Action, ShootDir][] = [
  ['shootUp', 1],
  ['shootRight', 2],
  ['shootDown', 3],
  ['shootLeft', 4],
];
const PRESS_ACTIONS: readonly [Action, number][] = [
  ['active', PRESS_ACTIVE],
  ['flare', PRESS_FLARE],
  ['consumable', PRESS_CONSUMABLE],
  ['swap', PRESS_SWAP],
];

interface EventSource {
  addEventListener(type: string, fn: (e: Event) => void): void;
  removeEventListener(type: string, fn: (e: Event) => void): void;
}

/** Live input from the browser. Construct with `window`; nothing touches the DOM at import time. */
export class InputSystem {
  readonly bindings: Bindings;
  deadZone: number;
  lastDevice: Device = 'keyboard';
  /** When true (console open), game input is ignored. */
  suppressed = false;
  /**
   * Auto-fire (§26): a shoot press keeps firing that way, with no key held, until another direction is
   * pressed (pressing the same one again stops it).
   */
  autoFire = false;
  private autoDir: ShootDir = 0;
  /** Every key pressed since the last clearUi(), bound or not (menus and rebinding read these). */
  private readonly rawKeys: string[] = [];

  private readonly held = new Set<string>();
  private readonly keyShoot = new ShootStack();
  private simPressed = 0;
  private readonly uiPressed = new Set<Action>();
  private readonly padPrev: boolean[] = [];
  private readonly padHeld: boolean[] = [];
  private padMoveX = 0;
  private padMoveY = 0;
  private padShoot: ShootDir = 0;
  private readonly padShootStack = new ShootStack();
  /** Raw gamepad button presses since the last clearUi(), for screens that want a specific button. */
  private readonly padEdges = new Set<number>();
  private padConnected = false;
  /** On-screen sticks (src/ui/touch.ts): movement, and the aim snapped to a shoot direction. */
  private touchMoveX = 0;
  private touchMoveY = 0;
  private touchShoot: ShootDir = 0;
  /** The last input came from the touch screen (prompts say so instead of naming keys). */
  usingTouch = false;
  private readonly tmp = { x: 0, y: 0 };
  private readonly codeToAction = new Map<string, Action[]>();

  constructor(
    private readonly target: EventSource,
    bindings: Bindings = defaultBindings(),
    deadZone = 0.25,
  ) {
    this.bindings = bindings;
    this.deadZone = deadZone;
    this.rebuildLookup();
    target.addEventListener('keydown', this.onKeyDown);
    target.addEventListener('keyup', this.onKeyUp);
    target.addEventListener('blur', this.onBlur);
  }

  destroy(): void {
    this.target.removeEventListener('keydown', this.onKeyDown);
    this.target.removeEventListener('keyup', this.onKeyUp);
    this.target.removeEventListener('blur', this.onBlur);
  }

  rebuildLookup(): void {
    this.codeToAction.clear();
    for (const a of ACTIONS) {
      for (const code of this.bindings.keyboard[a]) {
        const list = this.codeToAction.get(code) ?? [];
        list.push(a);
        this.codeToAction.set(code, list);
      }
    }
  }

  /** The on-screen sticks: a move vector (length up to 1) and an aim, or zeros when let go. */
  setTouchSticks(moveX: number, moveY: number, aimX: number, aimY: number): void {
    applyDeadZone(moveX, moveY, this.deadZone * 0.6, this.tmp);
    this.touchMoveX = this.tmp.x;
    this.touchMoveY = this.tmp.y;
    applyDeadZone(aimX, aimY, this.deadZone, this.tmp);
    this.touchShoot = snapToDir(this.tmp.x, this.tmp.y);
    if (moveX || moveY || aimX || aimY) this.usingTouch = true;
  }

  /** An on-screen button: works exactly like pressing (down) or letting go of (up) a key. */
  touchKey(code: string, down: boolean): void {
    this.usingTouch = true;
    const e = { code, repeat: false, target: null, preventDefault: (): void => undefined };
    if (down) this.keyDown(e);
    else this.onKeyUp(e as unknown as Event);
  }

  private readonly onKeyDown = (ev: Event): void => {
    this.usingTouch = false;
    this.keyDown(ev as KeyboardEvent);
  };

  private keyDown(e: Pick<KeyboardEvent, 'code' | 'repeat' | 'target' | 'preventDefault'>): void {
    const t = e.target as { tagName?: string } | null;
    if (t && t.tagName === 'INPUT') return;
    if (!e.repeat) {
      this.rawKeys.push(e.code);
      if (this.rawKeys.length > 16) this.rawKeys.shift();
    }
    const actions = this.codeToAction.get(e.code);
    if (!actions) return;
    e.preventDefault();
    if (e.repeat) return;
    this.lastDevice = 'keyboard';
    this.held.add(e.code);
    for (const a of actions) {
      if (a === 'debugConsole' || a === 'debugOverlay' || a === 'pause') {
        this.uiPressed.add(a);
        continue;
      }
      if (this.suppressed) continue;
      this.uiPressed.add(a);
      for (const [sa, dir] of SHOOT_ACTIONS)
        if (sa === a) {
          this.keyShoot.press(dir);
          this.autoPress(dir);
        }
      for (const [pa, bit] of PRESS_ACTIONS) if (pa === a) this.simPressed |= bit;
    }
  }

  private autoPress(dir: ShootDir): void {
    if (!this.autoFire) return;
    this.autoDir = this.autoDir === dir ? 0 : dir;
  }

  private readonly onKeyUp = (ev: Event): void => {
    const e = ev as KeyboardEvent;
    this.held.delete(e.code);
    const actions = this.codeToAction.get(e.code);
    if (!actions) return;
    for (const a of actions) for (const [sa, dir] of SHOOT_ACTIONS) if (sa === a) this.keyShoot.release(dir);
  };

  private readonly onBlur = (): void => {
    this.touchMoveX = this.touchMoveY = 0;
    this.touchShoot = 0;
    this.held.clear();
    this.keyShoot.clear();
    this.padShootStack.clear();
  };

  private keyHeld(a: Action): boolean {
    if (this.suppressed) return false;
    for (const code of this.bindings.keyboard[a]) if (this.held.has(code)) return true;
    return false;
  }

  private padButtonHeld(a: Action): boolean {
    if (this.suppressed) return false;
    for (const b of this.bindings.gamepad[a]) if (this.padHeld[b]) return true;
    return false;
  }

  /** Poll the first connected gamepad. Call once per rendered frame. */
  pollGamepad(): void {
    const nav = globalThis.navigator as Navigator | undefined;
    const pads = nav?.getGamepads ? nav.getGamepads() : [];
    let pad: Gamepad | null = null;
    for (const p of pads) if (p && p.connected) pad = pad ?? p;
    if (!pad) {
      // Unplugged (or never connected): release everything the pad was holding.
      this.padMoveX = this.padMoveY = 0;
      this.padShoot = 0;
      this.padHeld.length = 0;
      this.padPrev.length = 0;
      this.padShootStack.clear();
      if (this.padConnected) this.lastDevice = 'keyboard'; // so prompts stop asking for pad buttons
      this.padConnected = false;
      return;
    }
    this.padConnected = true;
    let any = false;
    for (let i = 0; i < pad.buttons.length; i++) {
      const b = pad.buttons[i];
      const down = !!b && (b.pressed || b.value > 0.5);
      this.padPrev[i] = this.padHeld[i] ?? false;
      this.padHeld[i] = down;
      if (down) any = true;
      if (down && !this.padPrev[i]) {
        this.padEdges.add(i);
        for (const a of ACTIONS) {
          if (!this.bindings.gamepad[a].includes(i)) continue;
          // While the console is open, only debug and pause keys get through (same as the keyboard).
          if (this.suppressed && a !== 'debugConsole' && a !== 'debugOverlay' && a !== 'pause') continue;
          this.uiPressed.add(a);
          for (const [sa, dir] of SHOOT_ACTIONS)
            if (sa === a) {
              this.padShootStack.press(dir);
              this.autoPress(dir);
            }
          for (const [pa, bit] of PRESS_ACTIONS) if (pa === a) this.simPressed |= bit;
        }
      }
      if (!down && this.padPrev[i]) {
        for (const [sa, dir] of SHOOT_ACTIONS)
          if (this.bindings.gamepad[sa].includes(i)) this.padShootStack.release(dir);
      }
    }
    if (this.suppressed) this.padShootStack.clear();
    applyDeadZone(pad.axes[0] ?? 0, pad.axes[1] ?? 0, this.deadZone, this.tmp);
    this.padMoveX = this.suppressed ? 0 : this.tmp.x;
    this.padMoveY = this.suppressed ? 0 : this.tmp.y;
    applyDeadZone(pad.axes[2] ?? 0, pad.axes[3] ?? 0, this.deadZone, this.tmp);
    const stickDir = snapToDir(this.tmp.x, this.tmp.y);
    this.padShoot = this.suppressed ? 0 : stickDir !== 0 ? stickDir : this.padShootStack.current;
    if (any || this.padMoveX !== 0 || this.padMoveY !== 0 || stickDir !== 0) {
      this.lastDevice = 'gamepad';
      this.usingTouch = false;
    }
  }

  /** Fill `frame` for one simulation step and clear the per-step press edges. */
  sample(frame: InputFrame): void {
    digitalMove(
      this.keyHeld('moveUp') || this.padButtonHeld('moveUp'),
      this.keyHeld('moveDown') || this.padButtonHeld('moveDown'),
      this.keyHeld('moveLeft') || this.padButtonHeld('moveLeft'),
      this.keyHeld('moveRight') || this.padButtonHeld('moveRight'),
      this.tmp,
    );
    if (this.tmp.x === 0 && this.tmp.y === 0 && !this.suppressed) {
      const pad = this.padMoveX !== 0 || this.padMoveY !== 0;
      frame.moveX = pad ? this.padMoveX : this.touchMoveX;
      frame.moveY = pad ? this.padMoveY : this.touchMoveY;
    } else {
      frame.moveX = this.tmp.x;
      frame.moveY = this.tmp.y;
    }
    if (!this.autoFire) this.autoDir = 0;
    frame.shoot = this.suppressed
      ? 0
      : this.keyShoot.current || this.padShoot || this.touchShoot || this.autoDir;
    frame.pressed = this.suppressed ? 0 : this.simPressed;
    this.simPressed = 0;
  }

  /** UI-level press (pause, debug, restart...). Consumes the press. */
  consume(a: Action): boolean {
    if (!this.uiPressed.has(a)) return false;
    this.uiPressed.delete(a);
    return true;
  }

  isHeld(a: Action): boolean {
    return this.keyHeld(a) || this.padButtonHeld(a);
  }

  /** True if this gamepad button was pressed since the last clearUi(). Consumes the press. */
  consumePadButton(button: number): boolean {
    if (!this.padEdges.has(button)) return false;
    this.padEdges.delete(button);
    return true;
  }

  /** True if any of these keys was pressed since the last clearUi() (bound or not). Consumes the press. */
  consumeKey(...codes: string[]): boolean {
    const i = this.rawKeys.findIndex((c) => codes.includes(c));
    if (i < 0) return false;
    this.rawKeys.splice(i, 1);
    return true;
  }

  /** The oldest key pressed since the last clearUi(), or null. Consumes it (rebinding). */
  takeKey(): string | null {
    return this.rawKeys.shift() ?? null;
  }

  /** The oldest gamepad button pressed since the last clearUi(), or null. Consumes it (rebinding). */
  takePadButton(): number | null {
    for (const b of this.padEdges) {
      this.padEdges.delete(b);
      return b;
    }
    return null;
  }

  /** Stops auto-fire (a new run, a menu). */
  stopAutoFire(): void {
    this.autoDir = 0;
  }

  clearUi(): void {
    this.uiPressed.clear();
    this.padEdges.clear();
    this.rawKeys.length = 0;
  }
}
