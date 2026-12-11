/**
 * Inventory and resources (PROMPT.md §10–§11). Holds the items Wick has picked up, in pickup order, and his
 * gears, flares and keys. What an item *does* on pickup (hearts, map, stats) is applied by the World.
 */
import type { CharmDef, DropRule, ItemDef } from '../schema/types';
import type { ActiveSlot } from './combat/actives';
import { charmPerk, type HeldConsumable } from './consumables';
import type { StatMods } from './stats';

export interface ResourceCaps {
  gearCap: number;
  flareCap: number;
  keyCap: number;
}

export type Resource = 'gears' | 'flares' | 'keys';

export class Inventory {
  /** Passive items in pickup order (hooks and stat sources run in this order). */
  readonly items: ItemDef[] = [];
  gears = 0;
  flares = 0;
  keys = 0;
  /** Golden flare / golden key: unlimited until the floor ends. */
  goldenFlare = false;
  goldenKey = false;
  /** Permanent stat bonuses that came from pickups (lucky gears). */
  readonly pickupStats: StatMods[] = [];
  /** The active item and its charge (§11). */
  active: ActiveSlot | null = null;
  /** Every active item picked up this run, in order (transformations count them). */
  readonly activesTaken: ItemDef[] = [];
  /** Tinctures and clock cards held, the first one used by Q (§13). */
  readonly consumables: HeldConsumable[] = [];
  consumableSlots = 1;
  /** Charms held (§13); a new one past the slots puts the oldest down. */
  readonly charms: CharmDef[] = [];
  charmSlots = 1;

  constructor(private readonly caps: ResourceCaps) {}

  /** A charm perk summed over held charms (multipliers multiply). */
  perk(key: Parameters<typeof charmPerk>[1]): number {
    return charmPerk(this.charms, key);
  }

  has(id: string): boolean {
    return this.items.some((i) => i.id === id) || this.active?.item.id === id;
  }

  heldIds(): Set<string> {
    const ids = new Set(this.items.map((i) => i.id));
    if (this.active) ids.add(this.active.item.id);
    return ids;
  }

  /** Extra Alcove room chance from held items (Milestone 6 rolls it). */
  alcoveChance(): number {
    return this.items.reduce((a, i) => a + (i.alcoveChance ?? 0), 0) + this.perk('alcoveChance');
  }

  /** Every stat source, items first (in pickup order), then pickups. */
  statSources(): StatMods[] {
    const charms = this.charms.filter((c) => c.perks.luck).map((c): StatMods => ({ luck: c.perks.luck! }));
    return [...this.items.map((i) => i.stats), ...charms, ...this.pickupStats];
  }

  dropRules(): DropRule[] {
    return this.items.flatMap((i) => i.dropRules);
  }

  /** Chance a locked chest opens without a key (several sources stack as independent rolls). */
  lockedChestFreeChance(): number {
    return 1 - this.items.reduce((a, i) => a * (1 - i.lockedChestFreeChance), 1);
  }

  /** The widest map reveal any held item gives. */
  mapReveal(): '' | 'special' | 'all' {
    let best: '' | 'special' | 'all' = '';
    for (const i of this.items) {
      if (i.mapReveal === 'all') return 'all';
      if (i.mapReveal === 'special') best = 'special';
    }
    return best;
  }

  cap(r: Resource): number {
    return r === 'gears' ? this.caps.gearCap : r === 'flares' ? this.caps.flareCap : this.caps.keyCap;
  }

  /** Adds up to the cap; returns how many were added. */
  add(r: Resource, n: number): number {
    const added = Math.max(0, Math.min(n, this.cap(r) - this[r]));
    this[r] += added;
    return added;
  }

  isFull(r: Resource): boolean {
    return this[r] >= this.cap(r);
  }

  /** Spends n if there are enough (golden flares and keys are free); returns false otherwise. */
  spend(r: Resource, n: number): boolean {
    if (r === 'flares' && this.goldenFlare) return true;
    if (r === 'keys' && this.goldenKey) return true;
    if (this[r] < n) return false;
    this[r] -= n;
    return true;
  }

  canSpend(r: Resource, n: number): boolean {
    if (r === 'flares' && this.goldenFlare) return true;
    if (r === 'keys' && this.goldenKey) return true;
    return this[r] >= n;
  }

  remove(id: string): ItemDef | null {
    const i = this.items.findIndex((x) => x.id === id);
    if (i < 0) return null;
    return this.items.splice(i, 1)[0]!;
  }
}
