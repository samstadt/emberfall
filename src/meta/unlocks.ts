/**
 * Unlocks (§23): which goals a save has met, what is still locked, and what a finished run just opened.
 * Pure functions over the save and unlocks.json, so they're easy to test.
 */
import type { UnlockDef } from '../schema/types';
import type { MetaState, RunSummary } from './meta';

/** What some conditions compare against: every transformation and every lore note in the game. */
export interface UnlockContext {
  transformations: readonly string[];
  lore: readonly string[];
}

/** Is this unlock's goal met? `run` is the run just finished (for goals about one run). */
export function goalMet(u: UnlockDef, meta: MetaState, ctx: UnlockContext, run?: RunSummary): boolean {
  const c = u.condition;
  switch (c.type) {
    case 'boss':
      return meta.bosses.includes(c.id);
    case 'bossHitless':
      return meta.hitlessBosses.includes(c.id);
    case 'hitlessBosses':
      return meta.hitlessBosses.length >= c.n;
    case 'stat':
      return ((meta.stats as unknown as Record<string, number>)[c.key] ?? 0) >= c.n;
    case 'allTransformations':
      return ctx.transformations.every((t) => meta.transformations.includes(t));
    case 'allLore':
      return ctx.lore.every((l) => meta.lore.includes(l));
    case 'ending':
      return meta.endings.includes(c.id);
    case 'trial':
      return meta.trials.includes(c.id);
    case 'marks':
      return c.characters.every((id) => (meta.marks[id] ?? []).includes(c.mark));
    case 'run':
      return (
        !!run &&
        run.counts &&
        run.record.won === c.won &&
        run.grace >= (c.minGrace ?? 0) &&
        run.debt >= (c.minDebt ?? 0)
      );
  }
}

/**
 * Adds every unlock whose goal is now met to the save; returns the new ones (for the end-of-run pop-ups).
 * Seeded runs never get here (their RunSummary doesn't count).
 */
export function earnUnlocks(
  meta: MetaState,
  defs: readonly UnlockDef[],
  ctx: UnlockContext,
  run?: RunSummary,
): UnlockDef[] {
  if (run && !run.counts) return [];
  const out: UnlockDef[] = [];
  for (const u of defs) {
    if (meta.unlocks.includes(u.id) || !goalMet(u, meta, ctx, run)) continue;
    meta.unlocks.push(u.id);
    out.push(u);
  }
  return out;
}

/** Content keys still locked for this save (World's `locked` option, character select, the Journal). */
export function lockedKeys(meta: MetaState, defs: readonly UnlockDef[]): string[] {
  return defs.filter((u) => !meta.unlocks.includes(u.id)).flatMap((u) => u.gives);
}

/** The unlock that gives a content key, if any (for the "how to unlock" hint). */
export function unlockFor(defs: readonly UnlockDef[], key: string): UnlockDef | undefined {
  return defs.find((u) => u.gives.includes(key));
}
