import { describe, expect, it } from 'vitest';
import { defaultBindings, rebind } from '../src/core/input';
import { copyBindings } from '../src/services';
import { keyName, padName } from '../src/ui/menu';
import { FONT_CHARS } from '../src/ui/pixelFont';

describe('settings screen helpers', () => {
  it('names keys and buttons with characters the pixel font has', () => {
    const codes = [
      'KeyW',
      'ArrowUp',
      'Space',
      'ControlLeft',
      'Digit7',
      'Numpad5',
      'Backslash',
      'Escape',
      'F5',
    ];
    for (const c of codes) {
      const n = keyName(c);
      expect(n.length).toBeGreaterThan(0);
      for (const ch of n) expect(FONT_CHARS, `${c} -> ${n}`).toContain(ch);
    }
    expect(keyName('KeyW')).toBe('W');
    expect(padName(0)).toBe('A');
    expect(padName(9)).toBe('START');
    expect(padName(20)).toBe('B20');
  });

  it('reset copies the defaults in place and leaves the debug keys alone', () => {
    const live = defaultBindings();
    const keyboard = live.keyboard;
    rebind(live, 'keyboard', 'moveUp', 'KeyI', true);
    live.keyboard.debugConsole = [];
    copyBindings(live, defaultBindings(), true);
    expect(live.keyboard).toBe(keyboard);
    expect(live.keyboard.moveUp).toEqual(['KeyW']);
    expect(live.keyboard.debugConsole).toEqual([]);
    copyBindings(live, defaultBindings(), false);
    expect(live.keyboard.debugOverlay).toEqual([]);
  });
});
