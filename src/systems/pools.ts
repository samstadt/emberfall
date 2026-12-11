/**
 * Item pools (PROMPT.md §20). Draws are weighted by each item's pool weight times the pool's quality weight.
 * An item drawn and shown on a pedestal is gone from every pool for the rest of the run, even if left behind.
 * An empty pool falls back to the fallback pool, and then to the empty-pool relic.
 */
import type { Rng } from '../core/rng';
import type { ItemDef, PoolsDef } from '../schema/types';

export class ItemPools {
  /** Items already seen on a pedestal (or given): never drawn again this run. */
  readonly seen = new Set<string>();

  constructor(
    private readonly items: ReadonlyMap<string, ItemDef>,
    private readonly def: PoolsDef,
    private readonly rng: Rng,
    /** Items this save hasn't unlocked (§23): never drawn. */
    private readonly locked: ReadonlySet<string> = new Set(),
  ) {}

  /** Weighted candidates in a pool, in items.json order (so draws are stable). */
  candidates(pool: string, exclude?: ReadonlySet<string>): { item: ItemDef; weight: number }[] {
    const qw = this.def.pools[pool]?.qualityWeights;
    if (!qw) return [];
    const out: { item: ItemDef; weight: number }[] = [];
    for (const item of this.items.values()) {
      const w = (item.pools[pool] ?? 0) * (qw[item.quality] ?? 0);
      if (w <= 0 || this.seen.has(item.id) || exclude?.has(item.id) || this.locked.has(item.id)) continue;
      out.push({ item, weight: w });
    }
    return out;
  }

  private pickFrom(list: { item: ItemDef; weight: number }[]): ItemDef {
    let total = 0;
    for (const c of list) total += c.weight;
    let r = this.rng.next() * total;
    for (const c of list) {
      r -= c.weight;
      if (r < 0) return c.item;
    }
    return list[list.length - 1]!.item;
  }

  /**
   * Draws an item id and marks it seen. With `allowRelic` false (shops), returns null instead of the relic,
   * so a shop never offers something you already hold.
   */
  draw(pool: string, opts: { exclude?: ReadonlySet<string>; allowRelic?: boolean } = {}): string | null {
    let list = this.candidates(pool, opts.exclude);
    if (!list.length && pool !== this.def.fallbackPool)
      list = this.candidates(this.def.fallbackPool, opts.exclude);
    if (!list.length) return opts.allowRelic === false ? null : this.def.emptyRelic;
    const item = this.pickFrom(list);
    this.seen.add(item.id);
    return item.id;
  }
}
