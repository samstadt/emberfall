/**
 * Status effects (PROMPT.md §7) on enemies and on Wick. Durations are stored as steps left on the entity.
 * Bosses resist: durations × tuning.status.bossDurationMult, and freeze becomes a short slow.
 */
import type { Enemy } from '../../entities/enemy';
import type { Player } from '../../entities/player';
import type { StatusKind } from '../../schema/types';
import type { Tuning } from '../../schema';

export interface StatusWorld {
  readonly tuning: Tuning;
  readonly hz: number;
  /** Player damage, for burn ticks. */
  readonly stats: { damage: number };
}

/** Applies `kind` to an enemy. `seconds` 0 uses the tuning default. Returns false if it didn't take. */
export function applyStatus(
  w: StatusWorld,
  e: Enemy,
  kind: StatusKind,
  seconds = 0,
  opts: { shardDamage?: number } = {},
): boolean {
  const ts = w.tuning.status;
  const boss = !!e.def.boss;
  const scale = boss ? ts.bossDurationMult : 1;
  const steps = (s: number): number => Math.max(1, Math.round((seconds || s) * scale * w.hz));
  switch (kind) {
    case 'burn': {
      // Refreshes the duration; ticks for 20% of Wick's damage (at least 1).
      e.burn = steps(ts.burn.seconds);
      e.burnDamage = Math.max(ts.burn.minDamage, w.stats.damage * ts.burn.damageMult);
      if (e.burnTick <= 0) e.burnTick = ts.burn.tickSteps;
      return true;
    }
    case 'freeze': {
      if (boss) {
        // Bosses only slow down for a moment.
        const s = Math.max(1, Math.round(ts.bossFreezeSlowSeconds * w.hz));
        if (s > e.slow) {
          e.slow = s;
          e.slowMult = ts.slow.mult;
        }
        return true;
      }
      if (e.freezeImmune > 0 || e.frozen > 0) return false;
      e.frozen = steps(ts.freeze.seconds);
      e.freezeImmune = e.frozen + Math.round(ts.freeze.immuneSeconds * w.hz);
      e.shardDamage = opts.shardDamage ?? 0;
      e.burn = 0;
      return true;
    }
    case 'slow': {
      // Doesn't stack: the longest wins.
      const s = steps(ts.slow.seconds);
      if (s > e.slow) e.slow = s;
      e.slowMult = ts.slow.mult;
      return true;
    }
    case 'fear':
      e.fear = steps(ts.fear.seconds);
      e.charm = 0;
      return true;
    case 'charm':
      e.charm = steps(ts.charm.seconds);
      e.fear = 0;
      return true;
  }
}

/** Counts statuses down. Returns burn damage due this step (0 if none). */
export function tickStatus(w: StatusWorld, e: Enemy): number {
  let dmg = 0;
  if (e.burn > 0) {
    e.burn--;
    if (--e.burnTick <= 0) {
      e.burnTick = w.tuning.status.burn.tickSteps;
      dmg = e.burnDamage;
    }
  }
  if (e.frozen > 0 && --e.frozen === 0) e.shardDamage = 0;
  if (e.freezeImmune > 0) e.freezeImmune--;
  if (e.slow > 0 && --e.slow === 0) e.slowMult = 1;
  if (e.fear > 0) e.fear--;
  if (e.charm > 0) e.charm--;
  if (e.stun > 0) e.stun--;
  if (e.charmHitCd > 0) e.charmHitCd--;
  return dmg;
}

export function clearStatus(e: Enemy): void {
  e.burn = e.burnTick = e.burnDamage = 0;
  e.frozen = e.freezeImmune = e.shardDamage = 0;
  e.slow = 0;
  e.slowMult = 1;
  e.fear = e.charm = e.stun = e.charmHitCd = 0;
  e.timeAcc = 0;
}

/** Enemy can't act (frozen or stunned). */
export function isHeld(e: Enemy): boolean {
  return e.frozen > 0 || e.stun > 0;
}

/** Wick's statuses: soak (slower fire) and slow. Burn and freeze don't apply to him. */
export function applyPlayerStatus(w: StatusWorld, p: Player, kind: 'soak' | 'slow', seconds = 0): void {
  const ts = w.tuning.status;
  if (kind === 'soak') p.soak = Math.max(p.soak, Math.round((seconds || ts.soak.seconds) * w.hz));
  else p.slow = Math.max(p.slow, Math.round((seconds || ts.slow.seconds) * w.hz));
}
