import { describe, expect, it } from 'vitest';
import { emptyFrame } from '../src/core/input';
import { freshMeta, hasAllMarks, MARKS, recordRun, type RunRecord, type RunSummary } from '../src/meta/meta';
import { newTally } from '../src/meta/tally';
import { earnUnlocks, lockedKeys } from '../src/meta/unlocks';
import { bargainLabel, bargainPrice, payBargain } from '../src/systems/alcoves';
import { World } from '../src/systems/world';
import { data, dummy, RIGHT, shoot, step } from './combatKit';

function as(character: string, opts: { seed?: string; locked?: string[]; floor?: number } = {}): World {
  const w = new World({ seed: opts.seed ?? 'CHARS', data, character, locked: opts.locked ?? [] });
  w.start();
  w.cutscene = null;
  if (opts.floor) w.debugFloor(opts.floor);
  w.cutscene = null;
  return w;
}

function inArena(character: string): World {
  const w = new World({ seed: 'CHARARENA', data, character, testRoom: 'special_empty' });
  w.start();
  w.god = true;
  return w;
}

describe('characters (§22)', () => {
  it('all seven start and play', () => {
    expect([...data.characters.keys()]).toEqual([
      'wick',
      'tallow',
      'spark',
      'soot',
      'gilda',
      'ghostlight',
      'pair',
    ]);
    for (const id of data.characters.keys()) {
      const w = as(id);
      w.god = true;
      step(w, 300, { ...emptyFrame(), moveX: 1, shoot: RIGHT });
      expect(w.character.id).toBe(id);
    }
  });

  it('Tallow: big, strong, starts with Tallow Pact, and wax heals double', () => {
    const w = as('tallow');
    expect(w.player.radius).toBe(8);
    expect(w.stats.damage).toBeGreaterThan(as('wick').stats.damage);
    expect(w.inventory.active?.item.id).toBe('tallow_pact');
    expect(w.player.health.waxContainers).toBe(4);
    w.player.health.damage(4);
    const before = w.player.health.totalHalves;
    w.spawnPickup('wax_half', w.player.x, w.player.y);
    step(w, 60);
    expect(w.player.health.totalHalves).toBe(before + 2);
  });

  it('Spark: no wax ever, and two small sparks a shot', () => {
    const w = inArena('spark');
    const h = w.player.health;
    expect(h.waxContainers).toBe(0);
    expect(h.emberHalves).toBe(4);
    h.addContainer(true);
    expect(h.waxContainers).toBe(0);
    shoot(w, RIGHT, 1);
    const mine = w.shots.items.filter((s) => s.active && s.owner === 0);
    expect(mine.length).toBe(2);
    expect(mine[0]!.radius).toBeLessThan(data.tuning.shots.baseRadius);
  });

  it('Soot: soot hearts only, a flare each time it is hurt, and its own flares never hurt it', () => {
    const w = as('soot');
    const h = w.player.health;
    expect([h.waxContainers, h.emberHalves, h.sootHalves]).toEqual([0, 0, 6]);
    // Ember becomes soot for Soot.
    h.addEmber(2);
    expect([h.emberHalves, h.sootHalves]).toEqual([0, 8]);
    const flares = w.inventory.flares;
    w.player.invuln = 0;
    expect(w.hurtPlayer(1, 'Bellhop', w.player.x + 10, w.player.y)).toBe(true);
    expect(w.inventory.flares).toBe(flares + 1);
    w.player.invuln = 0;
    expect(w.hurtPlayer(1, 'Flare', w.player.x, w.player.y)).toBe(false);
  });

  it('Gilda: gears, luck and gilded hearts; an extra shop item; Bargains in gears while she has them', () => {
    const w = as('gilda');
    expect(w.inventory.gears).toBe(15);
    expect(w.stats.luck).toBe(2);
    expect(w.player.health.hearts.filter((x) => x.gilded).length).toBe(2);
    // The shop: one more item than Wick's.
    const shopOf = (x: World): number => {
      const shop = x.layout.rooms.find((r) => r.type === 'shop');
      if (!shop) return -1;
      x.debugGoto(shop.index);
      return x.pedestals.filter((p) => p.price > 0).length;
    };
    for (const seed of ['SHOPA', 'SHOPB', 'SHOPC']) {
      const g = as('gilda', { seed, floor: 2 });
      const k = as('wick', { seed, floor: 2 });
      const a = shopOf(g);
      if (a < 0) continue;
      expect(a).toBe(shopOf(k) + 1);
    }
    const item = [...data.items.values()].find((i) => i.quality === 3)!;
    // 15 gears: not enough for a 2-container Bargain (30), and 2 containers would leave her nothing.
    expect(bargainPrice(w, item)).toBe(null);
    w.inventory.add('gears', 20);
    expect(bargainPrice(w, item)).toEqual({ containers: 0, emberHalves: 0, gears: 30 });
    expect(bargainLabel(w, item)).toBe('-30 GEARS');
    payBargain(w, bargainPrice(w, item)!);
    expect(w.inventory.gears).toBe(5);
    expect(w.player.health.waxContainers).toBe(2);
    // Out of gears: hearts, like anyone.
    expect(bargainPrice(w, item)?.gears).toBeUndefined();
  });

  it('Ghostlight: flies, shoots through rocks, one ember heart, ember pickups count half', () => {
    const w = inArena('ghostlight');
    expect(w.canFly).toBe(true);
    expect(w.loadout.mods.spectral).toBe(true);
    const h = w.player.health;
    expect([h.waxContainers, h.emberHalves]).toEqual([0, 2]);
    w.spawnPickup('ember_full', w.player.x, w.player.y);
    step(w, 60);
    expect(h.emberHalves).toBe(3);
    dummy(w, 40, 0);
    shoot(w, RIGHT, 30);
  });
});

describe('locked content (§23)', () => {
  it('locked items never come out of a pool', () => {
    const lockedIds = ['fuse_chain', 'second_wick', 'gear_reroller', 'alcove_seal'];
    const w = as('wick', { locked: lockedIds.map((i) => `item:${i}`) });
    for (let i = 0; i < 400; i++) {
      const id = w.itemPools.draw(['treasure', 'secret', 'shop', 'grace', 'bargain', 'book', 'star'][i % 7]!);
      expect(lockedIds).not.toContain(id);
    }
  });

  it('a new save: floors 1–2 only, so beating floor 2 ends the run with "the way down is blocked"', () => {
    const meta = freshMeta();
    const locked = lockedKeys(meta, data.unlocks);
    expect(locked).toContain('biome:gearworks');
    expect(locked).toContain('character:soot');
    expect(locked).not.toContain('character:tallow');
    const w = as('wick', { locked, floor: 2 });
    w.god = true;
    const ends: string[] = [];
    w.bus.on('runEnded', (e) => ends.push(e.ending));
    w.debugGoto(w.layout.bossIndex);
    w.cutscene = null;
    step(w, 2);
    w.debugKillAll();
    for (let i = 0; i < 600 && !w.room.trapdoorOpen; i++) {
      w.cutscene = null;
      step(w, 1);
    }
    // Step off the trapdoor, then onto it.
    const t = w.room.trapdoor!;
    w.player.x = (t.tx + 3.5) * w.room.tile;
    w.player.y = (t.ty + 0.5) * w.room.tile;
    step(w, 1);
    w.player.x = (t.tx + 0.5) * w.room.tile;
    step(w, 2);
    expect(ends).toEqual(['blocked']);
    expect(w.floor).toBe(2);
  });

  it('locked consumables and charms never drop', () => {
    const locked = ['charm:chalk_nub', 'tincture:clarity', 'card:stopped_clock'];
    const w = as('wick', { locked });
    const bad = new Set(['charm_chalk_nub', 'tincture_clarity', 'card_stopped_clock']);
    const rng = w.dropRng;
    for (let i = 0; i < 2000; i++) {
      expect(bad.has(w.dropper.variant(rng, 'charm'))).toBe(false);
      expect(bad.has(w.dropper.variant(rng, 'tincture'))).toBe(false);
      expect(bad.has(w.dropper.variant(rng, 'card'))).toBe(false);
    }
  });
});

const record = (over: Partial<RunRecord> = {}): RunRecord => ({
  date: '2026-12-11T00:00:00Z',
  seed: 'AAAAAAAA',
  character: 'wick',
  mode: 'normal',
  floor: 2,
  floorName: 'The Flooded Belfry II',
  won: false,
  ending: 'death',
  cause: 'Bellhop',
  seconds: 60,
  items: [],
  score: 0,
  ...over,
});
const ctx = { transformations: data.transformations.map((t) => t.id), lore: data.lore.map((l) => l.id) };

describe('unlocks and marks (§22, §23)', () => {
  it('unlocks.json has 32 unlocks (The Pair and the Chandlery added after M8); a fresh save starts with Wick, Tallow and Spark', () => {
    expect(data.unlocks.length).toBe(32);
    const locked = lockedKeys(freshMeta(), data.unlocks);
    const open = [...data.characters.keys()].filter((c) => !locked.includes(`character:${c}`));
    expect(open).toEqual(['wick', 'tallow', 'spark']);
  });

  it('beating Matron Cistern opens the Gearworks; without a hit, Soot too', () => {
    const meta = freshMeta();
    const tally = newTally();
    tally.bosses.push('matron_cistern');
    const run: RunSummary = {
      record: record({ ending: 'blocked' }),
      tally,
      lore: [],
      debt: 0,
      grace: 0,
      counts: true,
    };
    recordRun(meta, run);
    expect(earnUnlocks(meta, data.unlocks, ctx, run).map((u) => u.id)).toEqual(['gearworks']);
    tally.hitlessBosses.push('matron_cistern');
    recordRun(meta, run);
    expect(earnUnlocks(meta, data.unlocks, ctx, run).map((u) => u.id)).toEqual(['soot']);
    expect(lockedKeys(meta, data.unlocks)).not.toContain('biome:gearworks');
  });

  it('a seeded run earns nothing, but still goes in the history', () => {
    const meta = freshMeta();
    const tally = newTally();
    tally.bosses.push('matron_cistern');
    const run: RunSummary = {
      record: record({ mode: 'seeded' }),
      tally,
      lore: [],
      debt: 0,
      grace: 0,
      counts: false,
    };
    recordRun(meta, run);
    expect(earnUnlocks(meta, data.unlocks, ctx, run)).toEqual([]);
    expect(meta.history.length).toBe(1);
  });

  it('totals over many runs: 300 gears spent gives Gilda; 20 items in one run gives Gear Reroller', () => {
    const meta = freshMeta();
    const tally = newTally();
    tally.gearsSpent = 150;
    tally.mostItems = 12;
    const run: RunSummary = { record: record(), tally, lore: [], debt: 0, grace: 0, counts: true };
    recordRun(meta, run);
    expect(earnUnlocks(meta, data.unlocks, ctx, run).map((u) => u.id)).toEqual([]);
    tally.mostItems = 20;
    recordRun(meta, run);
    expect(
      earnUnlocks(meta, data.unlocks, ctx, run)
        .map((u) => u.id)
        .sort(),
    ).toEqual(['gear_reroller', 'gilda']);
  });

  it('a won run with a Grace opens the Grace path; marks fill in per character', () => {
    const meta = freshMeta();
    const tally = newTally();
    tally.bosses.push('matron_cistern', 'gearwright', 'bound_librarian', 'glowmaw', 'undertow');
    const run: RunSummary = {
      record: record({ won: true, ending: 'undertow', cause: '', character: 'spark' }),
      tally,
      lore: [],
      debt: 0,
      grace: 2,
      counts: true,
    };
    recordRun(meta, run);
    const got = earnUnlocks(meta, data.unlocks, ctx, run).map((u) => u.id);
    expect(got).toEqual(
      expect.arrayContaining(['gearworks', 'archive', 'well', 'finale', 'undertow', 'grace_path']),
    );
    expect(got).not.toContain('debt_path');
    expect(meta.marks['spark']).toEqual(
      expect.arrayContaining(['matron_cistern', 'gearwright', 'bound_librarian', 'glowmaw', 'undertow']),
    );
    expect(hasAllMarks(meta, 'spark')).toBe(false);
    meta.marks['spark'] = [...MARKS];
    expect(hasAllMarks(meta, 'spark')).toBe(true);
  });
});

describe('the new Bargain and Grace items (§23)', () => {
  it('each of the 12 is in its pool and locked until its unlock', () => {
    const bargain = data.unlocks.find((u) => u.id === 'bargain_items')!.gives.map((g) => g.slice(5));
    const grace = data.unlocks.find((u) => u.id === 'grace_items')!.gives.map((g) => g.slice(5));
    expect(bargain.length + grace.length).toBe(12);
    for (const id of bargain) expect(data.items.get(id)!.pools['bargain']).toBeGreaterThan(0);
    for (const id of grace) expect(data.items.get(id)!.pools['grace']).toBeGreaterThan(0);
  });

  it('Votive Glass blocks the first hit in each room', () => {
    const w = as('wick', { seed: 'VOTIVE' });
    w.debugGive('votive_glass');
    const n = w.currentRoom.links.find((i) => i >= 0)!;
    w.debugGoto(n);
    step(w, 2);
    const hp = w.player.health.totalHalves;
    w.player.invuln = 0;
    expect(w.hurtPlayer(1, 'Bellhop', w.player.x + 10, w.player.y)).toBe(false);
    w.player.invuln = 0;
    expect(w.hurtPlayer(1, 'Bellhop', w.player.x + 10, w.player.y)).toBe(true);
    expect(w.player.health.totalHalves).toBe(hp - 1);
  });

  it('Mended Wick heals a heart on each new floor; Cinder Tithe costs gears when hurt', () => {
    const w = as('wick', { seed: 'MENDED' });
    w.debugGive('mended_wick');
    w.debugGive('cinder_tithe');
    w.inventory.add('gears', 10);
    w.player.invuln = 0;
    w.hurtPlayer(2, 'Bellhop', w.player.x + 10, w.player.y);
    expect(w.inventory.gears).toBe(7);
    const hp = w.player.health.totalHalves;
    w.debugFloor(2);
    expect(w.player.health.totalHalves).toBe(hp + 2);
  });
});
