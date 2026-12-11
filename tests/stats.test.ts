import { describe, expect, it } from 'vitest';
import { loadGameData } from '../src/schema';
import { computeStats, type PlayerStats } from '../src/systems/stats';
import { World } from '../src/systems/world';

const data = loadGameData();
const t = data.tuning.stats;
const base: PlayerStats = { speed: 1, fireRate: 2.7, damage: 3.5, range: 6.5, shotSpeed: 1, luck: 0 };
const close = (a: number, b: number): void => expect(a).toBeCloseTo(b, 6);

describe('stat pipeline (§8)', () => {
  it('uses the base values with no sources', () => {
    expect(computeStats(base, [], t).stats).toEqual(base);
  });

  it('fire rate: base + 2.6 × (1 − e^(−0.35 × points)), then multipliers, then caps', () => {
    close(
      computeStats(base, [{ fireRatePoints: 1.5 }], t).stats.fireRate,
      2.7 + 2.6 * (1 - Math.exp(-0.35 * 1.5)),
    );
    close(
      computeStats(base, [{ fireRatePoints: 1 }, { fireRateMult: 2 }], t).stats.fireRate,
      (2.7 + 2.6 * (1 - Math.exp(-0.35))) * 2,
    );
    // Diminishing returns: 100 points never pass base + 2.6.
    expect(computeStats(base, [{ fireRatePoints: 100 }], t).stats.fireRate).toBeLessThan(2.7 + 2.6);
    expect(computeStats(base, [{ fireRateMult: 10 }], t).stats.fireRate).toBe(10);
    expect(computeStats(base, [{ fireRatePoints: -50 }], t).stats.fireRate).toBe(0.8);
  });

  it('damage: base × sqrt(1 + 0.6 × points) + flat, then multipliers; minimum 0.5, no maximum', () => {
    close(computeStats(base, [{ damagePoints: 1 }], t).stats.damage, 3.5 * Math.sqrt(1.6));
    close(
      computeStats(base, [{ damagePoints: 1, damageFlat: 1 }, { damageMult: 0.8 }], t).stats.damage,
      (3.5 * Math.sqrt(1.6) + 1) * 0.8,
    );
    expect(computeStats(base, [{ damageMult: 0.01 }], t).stats.damage).toBe(0.5);
    expect(computeStats(base, [{ damageMult: 100 }], t).stats.damage).toBe(350);
    // Very negative points can't take the square root of a negative number.
    expect(computeStats(base, [{ damagePoints: -10 }], t).stats.damage).toBe(0.5);
  });

  it('multipliers multiply together and apply after flats', () => {
    const a = computeStats(base, [{ damageMult: 1.5 }, { damageFlat: 2 }, { damageMult: 2 }], t).stats.damage;
    close(a, (3.5 + 2) * 3);
  });

  it('flat stats add up and are capped', () => {
    const s = computeStats(
      base,
      [{ speed: 0.25 }, { speed: 2 }, { range: 20 }, { shotSpeed: -2 }, { luck: 30 }],
      t,
    ).stats;
    expect(s.speed).toBe(2);
    expect(s.range).toBe(16);
    expect(s.shotSpeed).toBe(0.5);
    expect(s.luck).toBe(10);
    expect(computeStats(base, [{ speed: -1 }, { luck: -9 }], t).stats).toMatchObject({
      speed: 0.4,
      luck: -5,
    });
  });

  it('the breakdown shows base, flats, points, multipliers and caps', () => {
    const b = computeStats(base, [{ speed: 5 }, { damagePoints: 1 }, { damageMult: 2 }], t).breakdown;
    expect(b.speed).toMatchObject({ base: 1, flat: 5, raw: 6, final: 2, capped: true });
    expect(b.damage).toMatchObject({ points: 1, mult: 2, capped: false });
  });

  it('recomputes from scratch when items are gained and lost', () => {
    const w = new World({ seed: 'STATSTST', data, testRoom: 'belfry_four_stones' });
    expect(w.stats).toEqual(base);
    w.debugGive('quickstep_gear');
    w.debugGive('flint_shard');
    w.debugGive('long_wick');
    expect(w.stats.speed).toBeCloseTo(1.25);
    expect(w.stats.damage).toBeCloseTo(3.5 * Math.sqrt(1.6));
    expect(w.stats.range).toBeCloseTo(9);
    expect(w.stats.shotSpeed).toBeCloseTo(1.15);
    w.removeItem('flint_shard');
    expect(w.stats.damage).toBe(3.5);
    w.removeItem('quickstep_gear');
    w.removeItem('long_wick');
    expect(w.stats).toEqual(base);
  });
});
