/**
 * Drop tables (PROMPT.md §20). A table entry names a pickup kind (then a variant is picked by the variants'
 * own weights) or one exact pickup. Held items can change what comes out (conversions, pairs).
 */
import type { Rng } from '../core/rng';
import type { DropRule, DropTables, PickupDef, PickupKind } from '../schema/types';

export class Drops {
  private readonly byKind = new Map<PickupKind, PickupDef[]>();

  constructor(
    private readonly pickups: ReadonlyMap<string, PickupDef>,
    private readonly tables: DropTables,
    /** Pickups this save hasn't unlocked (locked consumables and charms, §23): never dropped. */
    private readonly locked: ReadonlySet<string> = new Set(),
  ) {
    for (const p of pickups.values()) {
      if (locked.has(p.id)) continue;
      const list = this.byKind.get(p.kind) ?? [];
      list.push(p);
      this.byKind.set(p.kind, list);
    }
  }

  /** A variant of `kind`, by weight. */
  variant(rng: Rng, kind: PickupKind): string {
    const list = (this.byKind.get(kind) ?? []).filter((p) => p.weight > 0);
    let total = 0;
    for (const p of list) total += p.weight;
    let r = rng.next() * total;
    for (const p of list) {
      r -= p.weight;
      if (r < 0) return p.id;
    }
    return list[list.length - 1]!.id;
  }

  /** One roll on a table. `weightMult` scales entries by kind (wax doubles at low health). */
  roll(rng: Rng, tableId: string, weightMult?: Partial<Record<PickupKind, number>>): string {
    const table = this.tables[tableId];
    if (!table?.length) throw new Error(`No drop table "${tableId}"`);
    const weightOf = (e: (typeof table)[number]): number => {
      if (e.pickup && this.locked.has(e.pickup)) return 0;
      const kind = e.kind ?? this.pickups.get(e.pickup ?? '')?.kind;
      return e.weight * (kind ? (weightMult?.[kind] ?? 1) : 1);
    };
    let total = 0;
    for (const e of table) total += weightOf(e);
    let r = rng.next() * total;
    let pick = table[table.length - 1]!;
    for (const e of table) {
      r -= weightOf(e);
      if (r < 0) {
        pick = e;
        break;
      }
    }
    return pick.pickup ?? this.variant(rng, pick.kind!);
  }

  /**
   * Applies held items' drop rules to one drop: a conversion swaps it for the nearest variant of another kind
   * (by amount); a pair doubles it. Returns the pickups that actually come out.
   */
  applyRules(rng: Rng, pickupId: string, rules: readonly DropRule[]): string[] {
    let id = pickupId;
    let count = 1;
    for (const rule of rules) {
      const def = this.pickups.get(id);
      if (!def || def.kind !== rule.fromKind) continue;
      if (!rng.chance(rule.chance)) continue;
      if (rule.toKind) id = this.nearest(rule.toKind, def.amount) ?? id;
      else if (rule.pair) count *= 2;
    }
    return new Array<string>(count).fill(id);
  }

  /** The variant of `kind` with the largest amount not above `amount` (or the smallest one). */
  nearest(kind: PickupKind, amount: number): string | null {
    const list = (this.byKind.get(kind) ?? []).filter((p) => p.weight > 0 && !p.golden);
    if (!list.length) return null;
    const fit = list.filter((p) => p.amount <= amount).sort((a, b) => b.amount - a.amount);
    return (fit[0] ?? [...list].sort((a, b) => a.amount - b.amount)[0]!).id;
  }
}

/** §20: the room-clear reward chance. */
export function roomClearChance(
  luck: number,
  t: { roomClearBase: number; roomClearPerLuck: number; roomClearCap: number },
): number {
  return Math.max(0, Math.min(t.roomClearCap, t.roomClearBase + t.roomClearPerLuck * luck));
}

/** §20: the chance an enemy drops something. */
export function enemyDropChance(
  luck: number,
  t: { enemyDropBase: number; enemyDropPerLuck: number },
): number {
  return Math.max(0, Math.min(1, t.enemyDropBase + t.enemyDropPerLuck * luck));
}
