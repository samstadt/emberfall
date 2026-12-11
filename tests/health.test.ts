import { describe, expect, it } from 'vitest';
import { Health } from '../src/systems/health';

const wax = (n: number, ember = 0, soot = 0): Health => new Health(12, { wax: n, ember, soot });
const row = (h: Health): string =>
  h.hearts.map((x) => `${x.kind[0]}${x.halves}${x.gilded ? 'g' : ''}`).join(' ');

describe('hearts (§9)', () => {
  it('starts full and takes damage in halves', () => {
    const h = wax(3);
    expect(h.totalHalves).toBe(6);
    expect(h.damage(1).taken).toBe(1);
    expect(h.totalHalves).toBe(5);
    expect(h.damage(10).taken).toBe(5);
    expect(h.isDead).toBe(true);
  });

  it('heals only empty wax containers', () => {
    const h = wax(2, 1);
    h.damage(5); // ember first (2), then 3 wax halves
    expect(row(h)).toBe('w1 w0');
    expect(h.heal(5)).toBe(3);
    expect(h.totalHalves).toBe(4);
    expect(h.heal(1)).toBe(0);
    expect(h.canHeal).toBe(false);
  });

  it('shows wax first, then ember and soot in the order gained, then cracked', () => {
    const h = wax(2);
    h.addCracked();
    h.addEmber(2);
    h.addSoot(2);
    h.addContainer(false);
    expect(row(h)).toBe('w2 w2 w0 e2 s2 c0');
  });

  it('loses the last heart in the row first: soot and ember before wax, cracked holds nothing', () => {
    const h = wax(2, 1, 1);
    h.addCracked();
    expect(h.damage(1).taken).toBe(1);
    expect(row(h)).toBe('w2 w2 e2 s1 c0');
    const r = h.damage(1);
    expect(r.losses).toEqual(['soot']);
    expect(row(h)).toBe('w2 w2 e2 c0');
    h.damage(2);
    expect(row(h)).toBe('w2 w2 c0');
    h.damage(4);
    expect(h.isDead).toBe(true);
    expect(row(h)).toBe('w0 w0 c0');
  });

  it('tops up a half ember heart before adding a new one', () => {
    const h = wax(1);
    h.addEmber(1);
    h.addEmber(1);
    expect(row(h)).toBe('w2 e2');
    h.addEmber(3);
    expect(row(h)).toBe('w2 e2 e2 e1');
  });

  it('a gilded heart bursts when it is lost', () => {
    const h = wax(2);
    expect(h.gild()).toBe(true);
    expect(row(h)).toBe('w2 w2g');
    expect(h.damage(1).losses).toEqual([]);
    expect(h.damage(1).losses).toEqual(['gilded']);
    expect(row(h)).toBe('w2 w0');
    expect(h.canGild).toBe(true);
    h.damage(2);
    expect(h.canGild).toBe(false);
    expect(h.gild()).toBe(false);
  });

  it('respects the 12-heart cap for every kind', () => {
    const h = wax(10);
    h.addCracked();
    expect(h.addContainer(true)).toBe(true);
    expect(h.addContainer(true)).toBe(false);
    expect(h.addEmber(2)).toBe(0);
    expect(h.canAdd('ember')).toBe(false);
    expect(h.addCracked()).toBe(false);
    expect(h.hearts.length).toBe(12);
    const e = wax(11);
    e.addEmber(1);
    expect(e.canAdd('ember')).toBe(true); // a half heart can still be topped up
    expect(e.addEmber(3)).toBe(1);
  });

  it('zero-wax characters turn wax containers into 2 ember hearts and ignore wax pickups', () => {
    const h = new Health(12, { wax: 0, ember: 2, soot: 0 }, true);
    expect(row(h)).toBe('e2 e2');
    h.damage(1);
    expect(h.heal(2)).toBe(0);
    expect(h.canHeal).toBe(false);
    h.addContainer(true);
    expect(row(h)).toBe('e2 e2 e2 e1');
  });
});
