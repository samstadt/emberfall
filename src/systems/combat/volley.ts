/**
 * Shot composition (PROMPT.md §11). `composeLoadout` turns the held items into one description of how Wick
 * shoots; `buildVolley` turns that into the shots of one trigger pull. Both are pure, so they're easy to test.
 *
 * Order: base shot → weapon type → multiplicity → movement → collision → on-hit/on-expire → final modifiers.
 */
import { PALETTE } from '../../art/palette';
import type { ItemDef, StatusKind, WeaponKind } from '../../schema/types';
import type { Tuning } from '../../schema';
import type { PlayerStats } from '../stats';
import type { ShotSpec } from './hooks';

export interface StatusOnHit {
  effect: StatusKind;
  chance: number;
  perLuck: number;
  /** Seconds; 0 uses the effect's tuning default. */
  seconds: number;
  shardDamageMult: number;
}

/** Every behaviour a shot carries. Built once per loadout and shared by its shots (read-only). */
export interface ShotMods {
  homing: { strength: number; range: number } | null;
  spiral: { amp: number; period: number } | null;
  /** Extra speed per second, as a fraction of the starting speed. */
  accel: number;
  boomerang: boolean;
  pierce: number;
  bounce: number;
  spectral: boolean;
  explode: { radius: number; mult: number } | null;
  split: { count: number; mult: number } | null;
  puddle: { steps: number; mult: number; tick: number; radius: number } | null;
  chain: { count: number; range: number; mult: number } | null;
  status: StatusOnHit[];
  /** Tidewalker: leaves a slowing trail. */
  trail: boolean;
}

export const NO_MODS: ShotMods = Object.freeze({
  homing: null,
  spiral: null,
  accel: 0,
  boomerang: false,
  pierce: 0,
  bounce: 0,
  spectral: false,
  explode: null,
  split: null,
  puddle: null,
  chain: null,
  status: [],
  trail: false,
}) as ShotMods;

export interface Loadout {
  weapon: WeaponKind;
  count: number;
  spreadDeg: number;
  parallelPx: number;
  mods: ShotMods;
  everyNth: { n: number; sizeMult: number; damageMult: number }[];
  /** Mixed tint of the held items (0xRRGGBB), or -1 for the default look. */
  color: number;
  /** Tiles added by behaviours this weapon can't use. */
  rangeBonus: number;
  /** Lob: blast radius multiplier from behaviours it can't use. */
  blastMult: number;
  /** Item id → what its behaviour became with this weapon (shown in the pause menu). */
  notes: Map<string, string>;
}

/** Blends 0xRRGGBB colours by averaging each channel. */
export function mixColors(colors: readonly number[]): number {
  if (colors.length === 0) return -1;
  let r = 0;
  let g = 0;
  let b = 0;
  for (const c of colors) {
    r += (c >> 16) & 0xff;
    g += (c >> 8) & 0xff;
    b += c & 0xff;
  }
  const n = colors.length;
  return (Math.round(r / n) << 16) | (Math.round(g / n) << 8) | Math.round(b / n);
}

/** The weapon held items give, by tuning.weapons.priority (earlier wins). A debug override beats everything. */
export function pickWeapon(
  items: readonly ItemDef[],
  priority: readonly string[],
  override: WeaponKind | null,
): WeaponKind {
  if (override) return override;
  let best: WeaponKind = 'spark';
  let bestRank = priority.indexOf('spark');
  for (const it of items) {
    const w = it.shot?.weapon;
    if (!w) continue;
    const r = priority.indexOf(w);
    if (r >= 0 && (bestRank < 0 || r < bestRank)) {
      best = w;
      bestRank = r;
    }
  }
  return best;
}

const WEAPON_NAMES: Record<WeaponKind, string> = {
  spark: 'sparks',
  beam: 'a beam',
  lob: 'lobbed shots',
  orbit: 'orbiting shots',
  blade: 'a blade',
};

export function composeLoadout(
  items: readonly ItemDef[],
  t: Tuning,
  opts: { weapon?: WeaponKind | null; trail?: boolean } = {},
): Loadout {
  const T = t.tileSize;
  const weapon = pickWeapon(items, t.weapons.priority, opts.weapon ?? null);
  const mods: ShotMods = { ...NO_MODS, status: [], trail: !!opts.trail };
  const notes = new Map<string, string>();
  let count = 0;
  let spread = 0;
  let parallel = 0;
  let rangeBonus = 0;
  let blastMult = 1;
  const everyNth: Loadout['everyNth'] = [];
  const colors: number[] = [];
  const conv = t.weapons.conversions.rangeTiles;
  const note = (it: ItemDef, text: string): void => {
    notes.set(it.id, `With ${WEAPON_NAMES[weapon]}: ${text}`);
  };

  for (const it of items) {
    const sh = it.shot;
    if (!sh) continue;
    if (sh.tint) colors.push(PALETTE[sh.tint]);
    if (sh.multiplicity) {
      // Several multiplicity items: counts add (Prism 3 + Twin 2 = 5), spread uses the widest.
      count += sh.multiplicity.count;
      spread = Math.max(spread, sh.multiplicity.spreadDeg ?? 0);
      parallel = Math.max(parallel, sh.multiplicity.parallelPx ?? 0);
    }
    if (sh.everyNth) everyNth.push(sh.everyNth);
    for (const b of sh.behaviors ?? []) {
      switch (b.kind) {
        case 'homing':
          mods.homing = {
            strength: Math.max(mods.homing?.strength ?? 0, b.strength),
            range: Math.max(mods.homing?.range ?? 0, b.rangeTiles * T),
          };
          break;
        case 'spiral':
          mods.spiral = {
            amp: Math.max(mods.spiral?.amp ?? 0, b.amplitudePx),
            period: mods.spiral ? Math.min(mods.spiral.period, b.periodSteps) : b.periodSteps,
          };
          break;
        case 'accelerate':
          // A beam is instant and a lob's flight is a fixed arc: neither can speed up.
          if (weapon === 'beam' || weapon === 'lob') {
            rangeBonus += conv;
            note(it, `+${conv} Range instead.`);
          } else mods.accel += b.perSecond;
          break;
        case 'boomerang':
          if (weapon === 'beam' || weapon === 'lob' || weapon === 'blade') {
            rangeBonus += conv;
            note(it, `+${conv} Range instead.`);
          } else mods.boomerang = true;
          break;
        case 'pierce':
          if (weapon === 'beam' || weapon === 'blade') note(it, 'already passes through enemies.');
          else if (weapon === 'lob') {
            blastMult *= t.weapons.conversions.lobPierceBlastMult;
            note(
              it,
              `blasts are ${Math.round((t.weapons.conversions.lobPierceBlastMult - 1) * 100)}% bigger instead.`,
            );
          } else mods.pierce += b.count;
          break;
        case 'bounce':
          if (weapon === 'beam' || weapon === 'blade') {
            const bonus = weapon === 'beam' ? t.weapons.beam.bounceRangeBonus : conv * 2;
            rangeBonus += bonus;
            note(it, `+${bonus} Range instead.`);
          } else mods.bounce += b.count;
          break;
        case 'spectral':
          mods.spectral = true;
          break;
        case 'explode':
          mods.explode = {
            radius: Math.max(mods.explode?.radius ?? 0, b.radiusTiles * T),
            mult: Math.max(mods.explode?.mult ?? 0, b.damageMult),
          };
          if (weapon === 'blade') note(it, 'the blade explodes at its farthest point.');
          break;
        case 'split':
          mods.split = {
            count: Math.max(mods.split?.count ?? 0, b.count),
            mult: Math.max(mods.split?.mult ?? 0, b.damageMult),
          };
          break;
        case 'puddle':
          mods.puddle = {
            steps: Math.max(mods.puddle?.steps ?? 0, Math.round(b.seconds * t.sim.hz)),
            mult: Math.max(mods.puddle?.mult ?? 0, b.damageMult),
            tick: mods.puddle ? Math.min(mods.puddle.tick, b.tickSteps) : b.tickSteps,
            radius: Math.max(mods.puddle?.radius ?? 0, b.radiusTiles * T),
          };
          break;
        case 'chain':
          mods.chain = {
            count: (mods.chain?.count ?? 0) + b.count,
            range: Math.max(mods.chain?.range ?? 0, b.rangeTiles * T),
            mult: Math.max(mods.chain?.mult ?? 0, b.damageMult),
          };
          break;
        case 'status':
          mods.status.push({
            effect: b.effect,
            chance: b.chance,
            perLuck: b.perLuck ?? 0,
            seconds: b.seconds ?? 0,
            shardDamageMult: b.shardDamageMult ?? t.shotFx.shardDamageMult,
          });
          break;
      }
    }
  }
  count = Math.max(1, count);
  if (count > 1 && spread === 0 && parallel === 0) parallel = t.shotFx.defaultParallelPx;
  return {
    weapon,
    count,
    spreadDeg: spread,
    parallelPx: parallel,
    mods,
    everyNth,
    color: mixColors(colors),
    rangeBonus,
    blastMult,
    notes,
  };
}

/** Damage, size and the rest of the base shot (§7), before multiplicity. */
export function baseShot(stats: PlayerStats, t: Tuning): { damage: number; sizeMult: number } {
  const ts = t.shots;
  return {
    damage: stats.damage,
    sizeMult: Math.min(ts.maxSizeMult, Math.sqrt(stats.damage / ts.sizeDamageRef)),
  };
}

/**
 * The shots of one volley, fanned across the spread and offset sideways for parallel shots.
 * `volley` counts trigger pulls from 1 (for every-nth effects).
 */
export function buildVolley(
  lo: Loadout,
  stats: PlayerStats,
  t: Tuning,
  angle: number,
  volley: number,
): ShotSpec[] {
  const base = baseShot(stats, t);
  let damage = base.damage;
  let size = 1;
  let big = false;
  for (const e of lo.everyNth)
    if (volley % e.n === 0) {
      damage *= e.damageMult;
      size *= e.sizeMult;
      big = true;
    }
  const out: ShotSpec[] = [];
  const n = lo.count;
  const spread = (lo.spreadDeg * Math.PI) / 180;
  for (let i = 0; i < n; i++) {
    const f = n > 1 ? i / (n - 1) - 0.5 : 0;
    out.push({
      angle: angle + spread * f,
      offset: lo.parallelPx * (i - (n - 1) / 2),
      damage,
      sizeMult: base.sizeMult * size,
      big,
    });
  }
  return out;
}
