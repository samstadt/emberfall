/**
 * The second set of items: 34 more (docs/more-items.md). Most are data over behaviours the engine already
 * had; these tests cover the new effects and that each kind of item does what its description says.
 */
import { describe, expect, it } from 'vitest';
import { emptyFrame } from '../src/core/input';
import { RAW_DATA, validateAll } from '../src/schema';
import { useActive } from '../src/systems/combat/actives';
import { TILE_CRATE, TILE_FLOOR, TILE_URN } from '../src/systems/roomLoader';
import { World } from '../src/systems/world';
import { arena, damageTaken, data, dummy, RIGHT, shoot, step } from './combatKit';

const NEW = [
  'whetstone',
  'tinder_bundle',
  'iron_filings',
  'double_wick',
  'forge_heart',
  'red_tallow',
  'storm_glass',
  'clock_oil',
  'heavy_taper',
  'ember_jar',
  'feather_wick',
  'mortar_cup',
  'halo_ring',
  'candle_knife',
  'splinter_wax',
  'storm_coil',
  'returning_ember',
  'wisp_oil',
  'quick_fuse',
  'tar_brand',
  'warning_bell',
  'honeyed_wick',
  'tidal_charm',
  'drip_stone',
  'death_knell',
  'moth_lamp',
  'kindling_purse',
  'grudge_coal',
  'proud_flame',
  'flare_pouch',
  'burning_soles',
  'thunder_sheet',
  'tinderbox',
  'wax_ladle',
];

/** Puts an urn `dx` tiles to Wick's right; returns its tile index. */
function urnAt(w: World, dx: number): number {
  const T = w.room.tile;
  const i = Math.floor(w.player.y / T) * w.room.cols + Math.floor(w.player.x / T) + dx;
  w.room.tiles[i] = TILE_URN;
  return i;
}

describe('the second set of items', () => {
  it('are all in the data, in a pool, with nothing locked', () => {
    expect(validateAll(RAW_DATA)).toEqual([]);
    for (const id of NEW) {
      const item = data.items.get(id);
      expect(item, id).toBeDefined();
      expect(Object.keys(item!.pools).length, id).toBeGreaterThan(0);
      expect(item!.unlock, id).toBeNull();
    }
    expect(data.items.size).toBe(89);
  });

  it('every set now has more items than a transformation needs', () => {
    const need = data.tuning.transformations.need;
    for (const t of data.transformations) {
      const n = [...data.items.values()].filter((i) => i.sets.includes(t.set)).length;
      expect(n, t.set).toBeGreaterThan(need + 1);
    }
  });

  it('the three weapon items change the weapon', () => {
    expect(arena(['mortar_cup']).loadout.weapon).toBe('lob');
    expect(arena(['halo_ring']).loadout.weapon).toBe('orbit');
    expect(arena(['candle_knife']).loadout.weapon).toBe('blade');
  });

  it('each weapon item can kill what is in front of Wick', () => {
    for (const id of ['mortar_cup', 'halo_ring', 'candle_knife']) {
      const w = arena([id]);
      const e = dummy(w, 64, 0, 30);
      shoot(w, RIGHT, 600);
      expect(e.active && e.dying < 0, id).toBe(false);
    }
  });

  it('a blade breaks the urn it passes through, and carries on to the enemy behind it', () => {
    const w = arena(['candle_knife']);
    const urn = urnAt(w, 2);
    const e = dummy(w, 64, 0);
    shoot(w, RIGHT, 60);
    expect(w.room.tiles[urn]).toBe(TILE_FLOOR);
    expect(damageTaken(e)).toBeGreaterThan(0);
  });

  it('a lobbed shot is stopped by an urn in front of Wick, and its blast breaks it', () => {
    const w = arena(['mortar_cup']);
    const urn = urnAt(w, 2);
    shoot(w, RIGHT, 90);
    expect(w.room.tiles[urn]).toBe(TILE_FLOOR);
  });

  it('a circling orbit shot breaks the urn right beside Wick, which its launch point is already past', () => {
    const w = arena(['halo_ring']);
    const urn = urnAt(w, 1);
    shoot(w, RIGHT, 90);
    expect(w.room.tiles[urn]).toBe(TILE_FLOOR);
  });

  it('shot items give the loadout their behaviour', () => {
    expect(arena(['splinter_wax']).loadout.mods.split?.count).toBe(2);
    expect(arena(['storm_coil']).loadout.mods.chain?.count).toBe(2);
    expect(arena(['returning_ember']).loadout.mods.boomerang).toBe(true);
    expect(arena(['wisp_oil']).loadout.mods.spectral).toBe(true);
    expect(arena(['quick_fuse']).loadout.mods.accel).toBeGreaterThan(0);
    expect(arena(['tidal_charm']).loadout.mods.pierce).toBe(1);
    expect(arena(['tar_brand']).loadout.mods.status.map((s) => s.effect)).toEqual(['burn']);
    expect(arena(['warning_bell']).loadout.mods.status.map((s) => s.effect)).toEqual(['fear']);
    expect(arena(['honeyed_wick']).loadout.mods.status.map((s) => s.effect)).toEqual(['charm']);
  });

  it('Storm Coil arcs on to a second enemy', () => {
    const w = arena(['storm_coil']);
    const near = dummy(w, 48, 0);
    const far = dummy(w, 48, 40);
    shoot(w, RIGHT, 60);
    expect(damageTaken(near)).toBeGreaterThan(0);
    expect(damageTaken(far)).toBeGreaterThan(0);
    expect(damageTaken(far)).toBeLessThan(damageTaken(near));
  });

  it('Proud Flame: more damage until Wick is hurt in the room, and again in the next room', () => {
    const w = arena(['proud_flame']);
    const plain = arena().stats.damage;
    expect(w.stats.damage).toBeCloseTo(plain * 1.3);
    w.god = false;
    expect(w.hurtPlayer(1, 'Test', 0, 0)).toBe(true);
    expect(w.stats.damage).toBeCloseTo(plain);
    w.debugGoto(w.roomIndex);
    expect(w.stats.damage).toBeCloseTo(plain * 1.3);
  });

  it('Grudge Coal: being hurt blasts the enemies near Wick', () => {
    const w = arena(['grudge_coal']);
    const near = dummy(w, 24, 0);
    const far = dummy(w, 100, 0);
    w.god = false;
    w.hurtPlayer(1, 'Test', 0, 0);
    expect(damageTaken(near)).toBeCloseTo(30 * w.fixedDamageScale);
    expect(damageTaken(far)).toBe(0);
  });

  it('Death Knell: a kill stuns the enemies beside it, not the ones far off', () => {
    const w = arena(['death_knell']);
    const victim = dummy(w, 40, 0, 1);
    const beside = dummy(w, 56, 0);
    const away = dummy(w, 40, 70);
    shoot(w, RIGHT, 40);
    expect(victim.active && victim.dying < 0).toBe(false);
    expect(beside.stun).toBeGreaterThan(0);
    expect(away.stun).toBe(0);
  });

  it('Kindling Purse and Moth Lamp: kills sometimes pay out', () => {
    const w = arena(['kindling_purse', 'moth_lamp']);
    for (let i = 0; i < 120; i++) {
      dummy(w, 40, 0, 1);
      shoot(w, RIGHT, 30);
    }
    const gears =
      w.pickups.items.filter((p) => p.active && p.def.id === 'gear_copper').length + w.inventory.gears;
    expect(gears).toBeGreaterThan(0);
    expect(gears).toBeLessThan(40);
    const moths = w.familiars.filter((f) => f.kind === 'moth').length;
    expect(moths).toBeGreaterThan(0);
    expect(moths).toBeLessThanOrEqual(w.tuning.familiars.moth.max);
  });

  it('Burning Soles: running past enemies leaves fire that hurts them; standing still leaves none', () => {
    const w = arena(['burning_soles']);
    dummy(w, 0, 80);
    step(w, 120);
    expect(w.areas.length).toBe(0);
    step(w, 90, { ...emptyFrame(), moveX: 1 });
    expect(w.areas.length).toBeGreaterThan(0);
    const patch = w.areas[w.areas.length - 1]!;
    const e = dummy(w, patch.x - w.player.x, patch.y - w.player.y);
    step(w, 30);
    expect(damageTaken(e)).toBeGreaterThan(0);
  });

  it('Flare Pouch gives 3 flares; Ember Jar and Forge Heart give ember hearts', () => {
    const before = arena().inventory.flares;
    expect(arena(['flare_pouch']).inventory.flares).toBe(before + 3);
    const ember = arena().player.health.emberHalves;
    expect(arena(['ember_jar']).player.health.emberHalves).toBe(ember + 6);
    expect(arena(['forge_heart']).player.health.emberHalves).toBe(ember + 2);
  });

  it('Wax Ladle mends a wax heart, and refuses when nothing is missing', () => {
    const w = arena(['wax_ladle']);
    expect(useActive(w)).toBe(false);
    w.god = false;
    w.hurtPlayer(2, 'Test', 0, 0);
    const hurt = w.player.health.waxHalves;
    w.inventory.active!.charge = w.inventory.active!.item.active!.max;
    expect(useActive(w)).toBe(true);
    expect(w.player.health.waxHalves).toBe(hurt + 2);
    expect(w.inventory.active!.charge).toBe(0);
  });

  it('Tinderbox drops a flare that costs none', () => {
    const w = arena(['tinderbox']);
    const flares = w.inventory.flares;
    expect(useActive(w)).toBe(true);
    expect(w.flares.length).toBe(1);
    expect(w.inventory.flares).toBe(flares);
  });

  it('Thunder Sheet stuns and hurts every enemy', () => {
    const w = arena(['thunder_sheet']);
    const a = dummy(w, 60, 0);
    const b = dummy(w, -90, 30);
    expect(useActive(w)).toBe(true);
    for (const e of [a, b]) {
      expect(damageTaken(e)).toBeCloseTo(25 * w.fixedDamageScale);
      expect(e.stun).toBeGreaterThan(0);
    }
  });
});

describe('fixes from the review of the new items', () => {
  it('set damage grows by floor with enemy health: a flare does more on floor 8 than on floor 1', () => {
    const t = data.tuning;
    const one = new World({ seed: 'FIXEDDMG', data, floor: 1 });
    const eight = new World({ seed: 'FIXEDDMG', data, floor: 8 });
    expect(one.fixedDamageScale).toBe(t.floorScaling.fixedDamage[0]);
    expect(eight.fixedDamageScale).toBe(t.floorScaling.fixedDamage[7]);
    // Against enemy health, set damage is worth what it was before the retune (old scaling 1.0 to 2.3).
    const old = [1, 1.1, 1.25, 1.4, 1.6, 1.8, 2, 2.3];
    t.floorScaling.fixedDamage.forEach((f, i) => {
      const now = f / t.floorScaling.enemyHp[i]!;
      expect(Math.abs(now - 1 / old[i]!) / (1 / old[i]!)).toBeLessThan(0.1);
    });
    const w = arena();
    const e = dummy(w, 20, 0, 1000);
    w.explode(e.x, e.y);
    expect(damageTaken(e)).toBeCloseTo(t.flares.damage * w.fixedDamageScale);
  });

  it('Burning Soles leaves an unbroken trail, however fast Wick runs', () => {
    const w = arena(['burning_soles']);
    dummy(w, 0, 80);
    const T = w.room.tile;
    w.player.x = w.player.px = 2.5 * T;
    step(w, 60, { ...emptyFrame(), moveX: 1 });
    const patches = w.areas.filter((a) => a.kind === 'embers').sort((a, b) => a.x - b.x);
    expect(patches.length).toBeGreaterThan(3);
    for (let i = 1; i < patches.length; i++)
      expect(patches[i]!.x - patches[i - 1]!.x).toBeLessThanOrEqual(2 * patches[i]!.radius);
  });

  it('Grudge Coal, Sooty Lungs and Cinder Tithe answer only hits that land', () => {
    const w = arena(['grudge_coal', 'cinder_tithe', 'sooty_lungs', 'votive_glass']);
    w.god = false;
    w.inventory.add('gears', 10);
    const e = dummy(w, 20, 0, 1000);
    w.roomShield = 1;
    expect(w.hurtPlayer(1, 'Test', 0, 0)).toBe(false);
    expect(damageTaken(e)).toBe(0);
    expect(w.inventory.gears).toBe(10);
    expect(w.areas.some((a) => a.kind === 'soot')).toBe(false);
    w.player.invuln = 0;
    expect(w.hurtPlayer(1, 'Test', 0, 0)).toBe(true);
    expect(damageTaken(e)).toBeGreaterThan(0);
    expect(w.inventory.gears).toBe(7);
    expect(w.areas.some((a) => a.kind === 'soot')).toBe(true);
  });

  it('Wax Ladle heals like wax (Tallow double); flames without wax get their own kind of heart', () => {
    const gained = (character: string): number => {
      const x = new World({ seed: 'LADLE', data, character, testRoom: 'special_empty' });
      x.start();
      x.debugGive('wax_ladle');
      x.player.invuln = 0;
      x.hurtPlayer(1, 'Test', 0, 0);
      const before = x.player.health.totalHalves;
      x.inventory.active!.charge = x.inventory.active!.item.active!.max;
      expect(useActive(x)).toBe(true);
      return x.player.health.totalHalves - before;
    };
    expect(gained('wick')).toBe(1);
    expect(gained('tallow')).toBe(1);
    expect(gained('spark')).toBe(2);
    expect(gained('soot')).toBe(2);
    expect(gained('ghostlight')).toBe(1);
  });

  it('Wax Ladle mends 2 halves for Wick and 4 for Tallow when that much is missing', () => {
    for (const [character, want] of [
      ['wick', 2],
      ['tallow', 4],
    ] as const) {
      const x = new World({ seed: 'LADLE', data, character, testRoom: 'special_empty' });
      x.start();
      x.debugGive('wax_ladle');
      x.player.health.damage(5);
      const before = x.player.health.totalHalves;
      x.inventory.active!.charge = x.inventory.active!.item.active!.max;
      useActive(x);
      expect(x.player.health.totalHalves - before).toBe(want);
    }
  });

  it('with Wisp Oil, a lobbed shot sails over a crate to the enemy behind it', () => {
    for (const items of [['mortar_cup'], ['mortar_cup', 'wisp_oil']]) {
      const w = arena(items);
      const T = w.room.tile;
      const crate = Math.floor(w.player.y / T) * w.room.cols + Math.floor(w.player.x / T) + 2;
      w.room.tiles[crate] = TILE_CRATE;
      const e = dummy(w, 4 * T, 0);
      shoot(w, RIGHT, 40);
      if (items.length === 1) expect(damageTaken(e)).toBe(0);
      else expect(damageTaken(e)).toBeGreaterThan(0);
    }
  });
});
