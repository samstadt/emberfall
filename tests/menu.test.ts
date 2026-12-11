import { describe, expect, it } from 'vitest';
import { defaultBindings, rebind } from '../src/core/input';
import { copyBindings } from '../src/services';
import { keyName, padName } from '../src/ui/menu';
import { FONT_CHARS } from '../src/ui/pixelFont';
import { previewLines } from '../src/ui/preview';
import { checkSettings, defaultSettings } from '../src/core/settings';
import { data } from './combatKit';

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

describe('fixes from the UX and QA review', () => {
  it('every item description fits the preview band whole: four lines of 40 at most, nothing cut', () => {
    for (const it of data.items.values()) {
      const text = previewLines(it.description, 40);
      const lines = text.split('\n');
      expect(lines.length, it.id).toBeLessThanOrEqual(4);
      for (const l of lines) expect(l.length, it.id).toBeLessThanOrEqual(40);
      expect(text.endsWith('...'), it.id).toBe(false);
      for (const ch of text.replace(/\n/g, '')) expect(FONT_CHARS, `${it.id}: ${ch}`).toContain(ch);
    }
    // Everything the HUD, pause screen and Journal spell out must be in the pixel font.
    const texts = [
      ...[...data.items.values()].flatMap((i) => [i.name, i.tagline, i.description]),
      ...[...data.tinctures.values(), ...data.cards.values(), ...data.charms.values()].flatMap((c) => [
        c.name,
        c.description,
      ]),
    ];
    for (const t of texts) for (const ch of t.toUpperCase()) expect(FONT_CHARS, `${t}: ${ch}`).toContain(ch);
    expect(previewLines('a '.repeat(200), 10).split('\n')).toHaveLength(4);
    expect(previewLines('a '.repeat(200), 10).endsWith('...')).toBe(true);
  });

  it('pause when unfocused is on by default, and a bad saved value falls back to that', () => {
    expect(defaultSettings(0.7).pauseUnfocused).toBe(true);
    const d = defaultSettings(0.7);
    expect(checkSettings({ pauseUnfocused: 'no' }, d).pauseUnfocused).toBe(true);
    expect(checkSettings({ pauseUnfocused: false }, d).pauseUnfocused).toBe(false);
  });
});
