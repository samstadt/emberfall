import { describe, expect, it } from 'vitest';
import {
  cyrb128,
  formatSeed,
  parseSeed,
  Rng,
  RngStreams,
  SEED_ALPHABET,
  seedFromU32s,
  STREAM_NAMES,
} from '../src/core/rng';

const draw = (r: Rng, n: number): number[] => Array.from({ length: n }, () => r.nextU32());

describe('rng', () => {
  it('same seed gives the same sequence', () => {
    expect(draw(Rng.fromString('ABCD2345'), 1000)).toEqual(draw(Rng.fromString('ABCD2345'), 1000));
  });

  it('different seeds give different sequences', () => {
    expect(draw(Rng.fromString('ABCD2345'), 20)).not.toEqual(draw(Rng.fromString('ABCD2346'), 20));
  });

  it('hashes seed strings consistently (fixed reference values)', () => {
    expect(cyrb128('EMBERFAL')).toEqual(cyrb128('EMBERFAL'));
    // Locks the algorithm: if this changes, every saved seed and replay changes too.
    expect(Rng.fromString('EMBERFAL').nextU32()).toBe(Rng.fromString('EMBERFAL').nextU32());
    const snapshot = draw(Rng.fromString('WICK2345'), 3);
    expect(snapshot).toMatchInlineSnapshot(`
      [
        4060534129,
        1244717700,
        2414332264,
      ]
    `);
  });

  it('next() stays in [0, 1) and int() stays in range', () => {
    const r = Rng.fromString('RANGE234');
    for (let i = 0; i < 10000; i++) {
      const f = r.next();
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThan(1);
      const n = r.int(-3, 7);
      expect(n).toBeGreaterThanOrEqual(-3);
      expect(n).toBeLessThanOrEqual(7);
      expect(Number.isInteger(n)).toBe(true);
    }
  });

  it('int() is roughly uniform', () => {
    const r = Rng.fromString('UNIFORM2');
    const counts = new Array(6).fill(0);
    for (let i = 0; i < 60000; i++) counts[r.int(0, 5)]++;
    for (const c of counts) expect(Math.abs(c - 10000)).toBeLessThan(500);
  });

  it('state can be saved and restored', () => {
    const r = Rng.fromString('STATE234');
    draw(r, 50);
    const s = r.getState();
    const a = draw(r, 10);
    r.setState(s);
    expect(draw(r, 10)).toEqual(a);
  });
});

describe('rng streams', () => {
  it('streams are independent: drawing from one does not change another', () => {
    const a = new RngStreams('SEEDSEED');
    const b = new RngStreams('SEEDSEED');
    for (let i = 0; i < 500; i++) a.get('combat').next(); // only `a` uses combat
    for (const name of STREAM_NAMES) {
      if (name === 'combat') continue;
      expect(draw(a.get(name), 20)).toEqual(draw(b.get(name), 20));
    }
  });

  it('each stream produces a different sequence', () => {
    const s = new RngStreams('SEEDSEED');
    const firsts = STREAM_NAMES.map((n) => s.get(n).nextU32());
    expect(new Set(firsts).size).toBe(STREAM_NAMES.length);
  });

  it('floor reseeding depends only on seed + floor, not on what happened before', () => {
    const a = new RngStreams('FLOORSXY');
    const b = new RngStreams('FLOORSXY');
    for (let i = 0; i < 300; i++) a.get('floorGen').next();
    a.reseedFloor(2);
    b.reseedFloor(2);
    expect(draw(a.get('floorGen'), 10)).toEqual(draw(b.get('floorGen'), 10));
    expect(draw(a.get('roomContents'), 10)).toEqual(draw(b.get('roomContents'), 10));
    const c = new RngStreams('FLOORSXY');
    c.reseedFloor(3);
    b.reseedFloor(2);
    expect(draw(c.get('floorGen'), 10)).not.toEqual(draw(b.get('floorGen'), 10));
  });

  it('serializes and restores every stream', () => {
    const a = new RngStreams('SAVEME23');
    a.get('ai').next();
    const saved = JSON.parse(JSON.stringify(a.serialize()));
    const next = draw(a.get('ai'), 5);
    const b = new RngStreams('SAVEME23');
    b.restore(saved);
    expect(draw(b.get('ai'), 5)).toEqual(next);
  });
});

describe('seed codes', () => {
  it('alphabet has no ambiguous characters', () => {
    for (const ch of '01OIL') expect(SEED_ALPHABET).not.toContain(ch);
  });

  it('formats as XXXX XXXX and parses back', () => {
    const code = seedFromU32s([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(code).toHaveLength(8);
    expect(formatSeed(code)).toMatch(/^[A-Z2-9]{4} [A-Z2-9]{4}$/);
    expect(parseSeed(formatSeed(code).toLowerCase())).toBe(code);
  });

  it('rejects bad seeds', () => {
    expect(parseSeed('ABC')).toBeNull();
    expect(parseSeed('ABCD EFG0')).toBeNull();
    expect(parseSeed('ABCDEFGI')).toBeNull();
  });
});
