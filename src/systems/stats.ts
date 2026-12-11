/**
 * The stat pipeline (PROMPT.md §8). Stats are always recalculated from scratch: the character's base value,
 * then flat bonuses, then the points curves, then multipliers, then caps. Nothing changes a stat in place.
 */

export const STAT_NAMES = ['speed', 'fireRate', 'damage', 'range', 'shotSpeed', 'luck'] as const;
export type StatName = (typeof STAT_NAMES)[number];

export type PlayerStats = Record<StatName, number>;

/** What one source (an item, a pickup, a character trait) adds. Every field is optional. */
export interface StatMods {
  speed?: number;
  /** "Fire Rate Up" points, fed through the diminishing curve. */
  fireRatePoints?: number;
  fireRateMult?: number;
  /** "Damage Up" points, fed through the square-root curve. */
  damagePoints?: number;
  /** Flat damage, added after the curve. */
  damageFlat?: number;
  damageMult?: number;
  range?: number;
  shotSpeed?: number;
  luck?: number;
}

export const STAT_MOD_KEYS: readonly (keyof StatMods)[] = [
  'speed',
  'fireRatePoints',
  'fireRateMult',
  'damagePoints',
  'damageFlat',
  'damageMult',
  'range',
  'shotSpeed',
  'luck',
];

/** tuning.stats: the curve constants and caps. */
export interface StatTuning {
  fireRateCurveMax: number;
  fireRateCurveRate: number;
  damageCurveRate: number;
  min: PlayerStats;
  /** Damage has no maximum: use a very large number. */
  max: PlayerStats;
}

export interface StatLine {
  base: number;
  /** Sum of flat bonuses (speed, range, shot speed, luck, damage flat). */
  flat: number;
  /** Fire rate and damage points. */
  points: number;
  /** Product of multipliers (1 when none). */
  mult: number;
  /** Before caps. */
  raw: number;
  final: number;
  capped: boolean;
}

export type StatBreakdown = Record<StatName, StatLine>;

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/** Recomputes every stat from the base values and the list of sources (in pickup order). */
export function computeStats(
  base: PlayerStats,
  sources: readonly StatMods[],
  t: StatTuning,
): { stats: PlayerStats; breakdown: StatBreakdown } {
  const sum = (k: keyof StatMods): number => sources.reduce((a, m) => a + (m[k] ?? 0), 0);
  const prod = (k: keyof StatMods): number => sources.reduce((a, m) => a * (m[k] ?? 1), 1);

  const line = (name: StatName, flat: number, points: number, mult: number, raw: number): StatLine => {
    const final = clamp(raw, t.min[name], t.max[name]);
    return { base: base[name], flat, points, mult, raw, final, capped: final !== raw };
  };

  const speedFlat = sum('speed');
  const frPoints = sum('fireRatePoints');
  const frMult = prod('fireRateMult');
  const frRaw =
    (base.fireRate + t.fireRateCurveMax * (1 - Math.exp(-t.fireRateCurveRate * frPoints))) * frMult;
  const dmgPoints = sum('damagePoints');
  const dmgFlat = sum('damageFlat');
  const dmgMult = prod('damageMult');
  // Below about −1.7 points the curve would take a square root of a negative number: floor it at zero.
  const dmgRaw =
    (base.damage * Math.sqrt(Math.max(0, 1 + t.damageCurveRate * dmgPoints)) + dmgFlat) * dmgMult;
  const rangeFlat = sum('range');
  const ssFlat = sum('shotSpeed');
  const luckFlat = sum('luck');

  const breakdown: StatBreakdown = {
    speed: line('speed', speedFlat, 0, 1, base.speed + speedFlat),
    fireRate: line('fireRate', 0, frPoints, frMult, frRaw),
    damage: line('damage', dmgFlat, dmgPoints, dmgMult, dmgRaw),
    range: line('range', rangeFlat, 0, 1, base.range + rangeFlat),
    shotSpeed: line('shotSpeed', ssFlat, 0, 1, base.shotSpeed + ssFlat),
    luck: line('luck', luckFlat, 0, 1, Math.round(base.luck + luckFlat)),
  };
  const stats = {} as PlayerStats;
  for (const n of STAT_NAMES) stats[n] = breakdown[n].final;
  return { stats, breakdown };
}

/** The `stats` debug command's text. */
export function formatBreakdown(b: StatBreakdown): string {
  const f = (v: number): string => (Math.round(v * 100) / 100).toString();
  return STAT_NAMES.map((n) => {
    const l = b[n];
    const parts = [`${n}: ${f(l.final)}`, `base ${f(l.base)}`];
    if (l.flat) parts.push(`flat ${l.flat > 0 ? '+' : ''}${f(l.flat)}`);
    if (l.points) parts.push(`points ${f(l.points)}`);
    if (l.mult !== 1) parts.push(`x${f(l.mult)}`);
    if (l.capped) parts.push(`(capped from ${f(l.raw)})`);
    return parts.join('  ');
  }).join('\n');
}
