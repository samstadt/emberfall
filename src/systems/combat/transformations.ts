/**
 * Transformations (§11): holding tuning.transformations.need items from one set triggers that set's
 * transformation once per run: a banner, a costume and a permanent bonus (stats, gifts and perks).
 */
import type { TransformationDef } from '../../schema/types';
import type { World } from '../world';

/**
 * How many items of each set Wick has: passives held, plus every active he has picked up this run (only one
 * active fits in the slot, and two sets have two actives, so a swapped-out active still counts).
 */
export function setCounts(w: World): Map<string, number> {
  const counts = new Map<string, number>();
  const items = [...w.inventory.items, ...w.inventory.activesTaken];
  const seen = new Set<string>();
  for (const it of items) {
    if (seen.has(it.id)) continue;
    seen.add(it.id);
    for (const s of it.sets) counts.set(s, (counts.get(s) ?? 0) + 1);
  }
  return counts;
}

/** Triggers any transformation that's now earned. Returns the ones that triggered. */
export function checkTransformations(w: World): TransformationDef[] {
  const counts = setCounts(w);
  const need = w.tuning.transformations.need;
  const out: TransformationDef[] = [];
  for (const t of w.data.transformations) {
    if (w.transformations.some((x) => x.id === t.id)) continue;
    if ((counts.get(t.set) ?? 0) < need) continue;
    w.transformations.push(t);
    for (const perk of t.perks) w.perks.add(perk);
    const g = t.onGain;
    // The Pair: both flames get the hearts.
    for (const fl of w.twin ? [w.player, w.twin] : [w.player]) {
      const h = fl.health;
      if (g.waxContainers) for (let i = 0; i < g.waxContainers; i++) h.addContainer(true);
      if (g.ember) h.addEmber(g.ember);
      if (g.soot) h.addSoot(g.soot);
    }
    if (g.keys) w.inventory.add('keys', g.keys);
    if (g.flares) w.inventory.add('flares', g.flares);
    if (g.gears) w.inventory.add('gears', g.gears);
    out.push(t);
    w.bus.emit('transformed', { id: t.id, name: t.name, tagline: t.tagline });
  }
  return out;
}
