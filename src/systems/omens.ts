/**
 * Omens (§17): a floor curse, one at most, from floor 2. The roll has its own little stream per floor, so it never
 * moves the floor's layout or anything else. And the extra-life items (§12), which also hang off the floor's
 * state: Second Wick and Spare Ember.
 */
import { Rng } from '../core/rng';
import type { OmenDef } from '../schema/types';
import { linkKey } from './floorGen';
import type { World } from './world';

/** This floor's omen, or null (20% from floor 2; Doubled Floor only on odd floors). */
export function pickOmen(w: World, floor: number): OmenDef | null {
  const t = w.tuning.omens;
  if (floor < t.fromFloor || floor > t.toFloor) return null;
  const rng = Rng.fromString(`${w.seed}|omen|${floor}`);
  if (!rng.chance(t.chance)) return null;
  const list = w.data.omens.filter((o) => o.weight > 0 && (!o.oddFloorsOnly || floor % 2 === 1));
  let total = 0;
  for (const o of list) total += o.weight;
  let r = rng.next() * total;
  for (const o of list) {
    r -= o.weight;
    if (r < 0) return o;
  }
  return list[list.length - 1] ?? null;
}

/**
 * Restless Doors: the door slot Wick actually goes through. Usually the one he chose; sometimes another door of
 * this room, but never into the boss room, a locked room not yet opened, or a secret room not yet found.
 */
export function restlessSlot(w: World, slot: number): number {
  if (!w.dropRng.chance(w.tuning.omens.restlessChance)) return slot;
  const fr = w.currentRoom;
  const options: number[] = [];
  for (const d of w.room.doors) {
    if (d.slot === slot || d.locked) continue;
    const to = fr.links[d.slot] ?? -1;
    const r = w.layout.rooms[to];
    if (!r || to === w.layout.bossIndex || w.challengeBarred(to)) continue;
    if (r.hidden && !w.openedLinks.has(linkKey(fr.index, to))) continue;
    options.push(d.slot);
  }
  return options.length ? options[w.dropRng.int(0, options.length - 1)]! : slot;
}

/** Wick's death is about to end the run: an extra life, if he holds one, brings him back. */
export function useExtraLife(w: World): boolean {
  const inv = w.inventory;
  const item = inv.items.find((i) => i.extraLife);
  if (!item) return false;
  const t = w.tuning.extraLives;
  const p = w.player;
  const h = p.health;
  inv.remove(item.id);
  p.state = 'alive';
  p.deathTimer = 0;
  p.vx = p.vy = 0;
  p.invuln = t.reviveInvulnSteps;
  if (item.extraLife === 'previousRoom') {
    // Back in the room before this one with 2 full wax hearts (adding containers if he had fewer).
    while (h.waxContainers < t.secondWickWaxHearts && h.addContainer(false));
    h.heal(t.secondWickWaxHearts * 2);
    if (h.totalHalves <= 0) h.forceEmber(t.secondWickFallbackEmberHalves);
  }
  // The Pair's second flame comes back where it stands; the first goes back a room, the second with it.
  if (item.extraLife === 'previousRoom' && !w.twinPhase) {
    const back =
      w.roomHistory.length >= 2 ? w.roomHistory[w.roomHistory.length - 2]!.index : w.layout.startIndex;
    w.teleportTo(back);
  } else if (item.extraLife !== 'previousRoom') {
    h.forceEmber(t.spareEmberHalves);
    for (const e of w.enemies.items)
      if (e.active && e.dying < 0) w.dealDamage(e, t.spareEmberDamage * w.fixedDamageScale, 0, 0, 0);
  }
  w.afterItemChange();
  w.bus.emit('revived', { item: item.id, name: item.name, x: p.x, y: p.y });
  return true;
}
