import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import { loadGameData } from '../src/schema';
import type { ItemDef, PoolsDef } from '../src/schema/types';
import { Drops, enemyDropChance, roomClearChance } from '../src/systems/drops';
import { ItemPools } from '../src/systems/pools';

const data = loadGameData();

function item(id: string, quality: number, pools: Record<string, number>): ItemDef {
  const base = data.items.values().next().value as ItemDef;
  return { ...base, id, name: id, quality, pools };
}

const POOLS: PoolsDef = {
  pools: {
    treasure: { qualityWeights: [1, 1, 1, 1, 0] },
    shop: { qualityWeights: [1, 1, 1, 1, 1] },
    tiny: { qualityWeights: [1, 1, 1, 1, 1] },
  },
  fallbackPool: 'treasure',
  emptyRelic: 'relic',
};

describe('item pools (§20)', () => {
  const items = new Map<string, ItemDef>([
    ['a', item('a', 1, { treasure: 3, shop: 1 })],
    ['b', item('b', 2, { treasure: 1, shop: 1 })],
    ['q4', item('q4', 4, { treasure: 10 })],
    ['t', item('t', 0, { tiny: 1 })],
  ]);

  it('weights draws by pool weight × quality weight (quality 4 at weight 0 never comes)', () => {
    const counts = { a: 0, b: 0 } as Record<string, number>;
    const rng = Rng.fromString('pools-weights');
    for (let i = 0; i < 4000; i++) {
      const pools = new ItemPools(items, POOLS, rng);
      const id = pools.draw('treasure')!;
      counts[id] = (counts[id] ?? 0) + 1;
    }
    expect(counts['q4']).toBeUndefined();
    expect(counts['a']! / 4000).toBeGreaterThan(0.7);
    expect(counts['a']! / 4000).toBeLessThan(0.8);
  });

  it('removes an item once seen, falls back to the fallback pool, then to the relic', () => {
    const pools = new ItemPools(items, POOLS, Rng.fromString('pools-seen'));
    expect(pools.draw('tiny')).toBe('t');
    // tiny is empty now: it falls back to treasure.
    const next = pools.draw('tiny');
    expect(['a', 'b']).toContain(next);
    const last = pools.draw('treasure');
    expect(['a', 'b']).toContain(last);
    expect(last).not.toBe(next);
    expect(pools.draw('treasure')).toBe('relic');
    expect(pools.draw('tiny')).toBe('relic');
  });

  it('shops get null instead of the relic, and skip excluded (held) items', () => {
    const pools = new ItemPools(items, POOLS, Rng.fromString('pools-shop'));
    const held = new Set(['a']);
    for (let i = 0; i < 20; i++) {
      const p = new ItemPools(items, POOLS, Rng.fromString(`pools-shop-${i}`));
      expect(p.draw('shop', { exclude: held, allowRelic: false })).toBe('b');
    }
    pools.seen.add('b');
    expect(pools.draw('shop', { exclude: held, allowRelic: false })).toBeNull();
  });

  it('every real pool can draw, and the relic is in no pool', () => {
    const pools = new ItemPools(data.items, data.pools, Rng.fromString('real'));
    for (const id of ['treasure', 'shop', 'boss', 'secret'])
      expect(pools.candidates(id).length).toBeGreaterThan(0);
    const relic = data.items.get(data.pools.emptyRelic)!;
    expect(Object.keys(relic.pools)).toEqual([]);
  });
});

describe('drop tables (§10, §20)', () => {
  const drops = new Drops(data.pickups, data.dropTables);

  it('rolls only pickups that exist, and kinds pick variants by weight', () => {
    const rng = Rng.fromString('drops');
    for (const table of Object.keys(data.dropTables))
      for (let i = 0; i < 300; i++) expect(data.pickups.has(drops.roll(rng, table))).toBe(true);
    const counts = new Map<string, number>();
    for (let i = 0; i < 3000; i++) {
      const id = drops.variant(rng, 'gear');
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    // Copper is the common gear.
    expect(counts.get('gear_copper')!).toBeGreaterThan(counts.get('gear_brass') ?? 0);
    expect(counts.get('gear_copper')!).toBeGreaterThan(counts.get('gear_silver') ?? 0);
  });

  it('weight multipliers favour a kind (wax at low health)', () => {
    const rng = Rng.fromString('drops-mult');
    const wax = (mult?: Record<string, number>): number => {
      let n = 0;
      for (let i = 0; i < 4000; i++)
        if (data.pickups.get(drops.roll(rng, 'room_clear', mult))!.kind === 'wax') n++;
      return n;
    };
    expect(wax({ wax: 2 })).toBeGreaterThan(wax() * 1.5);
  });

  it('drop rules convert to the nearest variant, or pair a drop', () => {
    const rng = Rng.fromString('rules');
    expect(drops.applyRules(rng, 'gear_copper', [{ fromKind: 'gear', chance: 1, toKind: 'key' }])).toEqual([
      'key_single',
    ]);
    expect(drops.applyRules(rng, 'gear_copper', [{ fromKind: 'gear', chance: 1, pair: true }])).toEqual([
      'gear_copper',
      'gear_copper',
    ]);
    expect(drops.applyRules(rng, 'key_single', [{ fromKind: 'gear', chance: 1, pair: true }])).toEqual([
      'key_single',
    ]);
    expect(drops.applyRules(rng, 'gear_copper', [{ fromKind: 'gear', chance: 0, pair: true }])).toEqual([
      'gear_copper',
    ]);
  });

  it('room-clear and enemy-drop chances follow luck within their caps', () => {
    const d = data.tuning.drops;
    expect(roomClearChance(0, d)).toBeCloseTo(d.roomClearBase);
    expect(roomClearChance(2, d)).toBeCloseTo(d.roomClearBase + 2 * d.roomClearPerLuck);
    expect(roomClearChance(100, d)).toBe(d.roomClearCap);
    expect(roomClearChance(-100, d)).toBe(0);
    expect(enemyDropChance(0, d)).toBeCloseTo(d.enemyDropBase);
    expect(enemyDropChance(-100, d)).toBe(0);
  });
});
