import { describe, expect, it, vi } from 'vitest';
import {
  applyDeadZone,
  defaultBindings,
  digitalMove,
  InputSystem,
  rebind,
  ShootStack,
  snapToDir,
  emptyFrame,
  PRESS_FLARE,
} from '../src/core/input';

class FakeTarget {
  private listeners = new Map<string, ((e: Event) => void)[]>();
  addEventListener(t: string, fn: (e: Event) => void): void {
    this.listeners.set(t, [...(this.listeners.get(t) ?? []), fn]);
  }
  removeEventListener(t: string, fn: (e: Event) => void): void {
    this.listeners.set(
      t,
      (this.listeners.get(t) ?? []).filter((f) => f !== fn),
    );
  }
  key(type: 'keydown' | 'keyup', code: string): void {
    const e = { code, repeat: false, target: null, preventDefault: () => {} } as unknown as Event;
    for (const fn of this.listeners.get(type) ?? []) fn(e);
  }
}

describe('input helpers', () => {
  it('normalizes diagonal movement', () => {
    const o = { x: 0, y: 0 };
    digitalMove(true, false, false, true, o);
    expect(Math.hypot(o.x, o.y)).toBeCloseTo(1);
    digitalMove(false, false, true, false, o);
    expect(o).toEqual({ x: -1, y: 0 });
    digitalMove(true, true, false, false, o);
    expect(o.x === 0 && o.y === 0).toBe(true);
  });

  it('applies a radial dead zone', () => {
    const o = { x: 0, y: 0 };
    applyDeadZone(0.2, 0, 0.25, o);
    expect(o).toEqual({ x: 0, y: 0 });
    applyDeadZone(1, 0, 0.25, o);
    expect(o.x).toBeCloseTo(1);
    applyDeadZone(0.7, 0.7, 0.25, o);
    expect(Math.hypot(o.x, o.y)).toBeLessThanOrEqual(1);
  });

  it('snaps sticks to 4 directions', () => {
    expect(snapToDir(0.9, 0.2)).toBe(2);
    expect(snapToDir(-0.3, -0.8)).toBe(1);
    expect(snapToDir(0, 0)).toBe(0);
  });

  it('most recently pressed shoot direction wins', () => {
    const s = new ShootStack();
    s.press(1);
    s.press(2);
    expect(s.current).toBe(2);
    s.release(2);
    expect(s.current).toBe(1);
    s.press(4);
    s.press(1);
    expect(s.current).toBe(1);
    s.release(1);
    expect(s.current).toBe(4);
  });

  it('rebinding detects conflicts and can swap', () => {
    const b = defaultBindings();
    expect(rebind(b, 'keyboard', 'flare', 'KeyQ', false)).toEqual({ conflict: 'consumable', swapped: false });
    expect(b.keyboard.flare).toEqual(['KeyE']);
    expect(rebind(b, 'keyboard', 'flare', 'KeyQ', true)).toEqual({ conflict: 'consumable', swapped: true });
    expect(b.keyboard.flare).toEqual(['KeyQ']);
    expect(b.keyboard.consumable).toEqual(['KeyE']);
  });
});

describe('InputSystem', () => {
  it('turns key events into frames', () => {
    const t = new FakeTarget();
    const input = new InputSystem(t);
    const f = emptyFrame();
    t.key('keydown', 'KeyW');
    t.key('keydown', 'KeyD');
    t.key('keydown', 'ArrowLeft');
    t.key('keydown', 'ArrowUp');
    t.key('keydown', 'KeyE');
    input.sample(f);
    expect(f.moveX).toBeCloseTo(Math.SQRT1_2);
    expect(f.moveY).toBeCloseTo(-Math.SQRT1_2);
    expect(f.shoot).toBe(1);
    expect(f.pressed & PRESS_FLARE).toBeTruthy();
    input.sample(f);
    expect(f.pressed).toBe(0); // edges only last one step
    t.key('keyup', 'ArrowUp');
    input.sample(f);
    expect(f.shoot).toBe(4);
  });

  it('ignores game input while suppressed (console open)', () => {
    const t = new FakeTarget();
    const input = new InputSystem(t);
    input.suppressed = true;
    t.key('keydown', 'KeyW');
    const f = emptyFrame();
    input.sample(f);
    expect(f.moveY).toBe(0);
  });
});

describe('gamepad disconnect', () => {
  it('releases held pad buttons when the pad is unplugged', () => {
    const buttons = Array.from({ length: 16 }, () => ({ pressed: false, value: 0 }));
    buttons[12] = { pressed: true, value: 1 }; // D-pad up
    buttons[3] = { pressed: true, value: 1 }; // Y = shoot up
    let pads: unknown[] = [{ connected: true, buttons, axes: [0, 0, 0, 0] }];
    vi.stubGlobal('navigator', { getGamepads: () => pads });
    const input = new InputSystem(new FakeTarget());
    const f = emptyFrame();
    input.pollGamepad();
    input.sample(f);
    expect(f.moveY).toBe(-1);
    expect(f.shoot).toBe(1);
    pads = [];
    input.pollGamepad();
    input.sample(f);
    expect(f.moveY).toBe(0);
    expect(f.shoot).toBe(0);
    vi.unstubAllGlobals();
  });
});

describe('gamepad: console, unplug and raw buttons', () => {
  const pad = (pressed: number[]): unknown => ({
    connected: true,
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 16 }, (_, i) => ({
      pressed: pressed.includes(i),
      value: pressed.includes(i) ? 1 : 0,
    })),
  });

  it('ignores the pad while the console is open', () => {
    let pads: unknown[] = [pad([])];
    vi.stubGlobal('navigator', { getGamepads: () => pads });
    const input = new InputSystem(new FakeTarget());
    input.suppressed = true;
    pads = [pad([12, 3, 7])]; // D-pad up, Y (shoot up), RT (active)
    input.pollGamepad();
    input.suppressed = false;
    const f = emptyFrame();
    input.sample(f);
    expect(f.pressed).toBe(0);
    expect(input.consume('active')).toBe(false);
    vi.unstubAllGlobals();
  });

  it('switches prompts back to keyboard when the pad is unplugged', () => {
    let pads: unknown[] = [pad([0])];
    vi.stubGlobal('navigator', { getGamepads: () => pads });
    const input = new InputSystem(new FakeTarget());
    input.pollGamepad();
    expect(input.lastDevice).toBe('gamepad');
    pads = [];
    input.pollGamepad();
    expect(input.lastDevice).toBe('keyboard');
    vi.unstubAllGlobals();
  });

  it('tracks raw button presses until cleared', () => {
    let pads: unknown[] = [pad([])];
    vi.stubGlobal('navigator', { getGamepads: () => pads });
    const input = new InputSystem(new FakeTarget());
    input.pollGamepad();
    pads = [pad([9])]; // Start
    input.pollGamepad();
    expect(input.consumePadButton(0)).toBe(false); // A was not pressed
    expect(input.consumePadButton(9)).toBe(true);
    expect(input.consumePadButton(9)).toBe(false);
    pads = [pad([])];
    input.pollGamepad();
    pads = [pad([9])];
    input.pollGamepad();
    input.clearUi();
    expect(input.consumePadButton(9)).toBe(false);
    vi.unstubAllGlobals();
  });
});

describe('touch controls (src/ui/touch.ts)', () => {
  it('the left stick moves, the right stick shoots the nearest of four ways, letting go stops both', () => {
    const input = new InputSystem(new FakeTarget());
    const f = emptyFrame();
    input.setTouchSticks(1, 0, 0.2, -0.9);
    input.sample(f);
    expect(f.moveX).toBeGreaterThan(0.9);
    expect(f.moveY).toBe(0);
    expect(f.shoot).toBe(1);
    expect(input.usingTouch).toBe(true);
    input.setTouchSticks(0.05, 0, 0.1, 0.1); // inside the dead zones
    input.sample(f);
    expect(f.moveX).toBe(0);
    expect(f.shoot).toBe(0);
  });

  it('buttons press the keys they stand for, so menus and the run see them as keys', () => {
    const t = new FakeTarget();
    const input = new InputSystem(t);
    const f = emptyFrame();
    input.touchKey('KeyE', true);
    input.sample(f);
    expect(f.pressed & PRESS_FLARE).toBeTruthy();
    input.touchKey('KeyE', false);
    input.touchKey('Escape', true);
    expect(input.consume('pause')).toBe(true);
    input.touchKey('Escape', false);
    input.touchKey('Enter', true);
    expect(input.consumeKey('Enter')).toBe(true);
    // A real key press hands the prompts back to the keyboard.
    t.key('keydown', 'KeyW');
    expect(input.usingTouch).toBe(false);
  });

  it('a held key or the pad wins over the touch stick', () => {
    const t = new FakeTarget();
    const input = new InputSystem(t);
    const f = emptyFrame();
    input.setTouchSticks(1, 0, 0, 0);
    t.key('keydown', 'KeyA');
    input.sample(f);
    expect(f.moveX).toBe(-1);
  });
});
