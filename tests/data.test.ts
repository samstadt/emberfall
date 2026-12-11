import { describe, expect, it } from 'vitest';
import { loadGameData, RAW_DATA, validateAll } from '../src/schema';
import {
  enemyIdSet,
  parseTemplate,
  validateBiomes,
  validateEnemies,
  validateFloorCoverage,
  validateRoomTypes,
  validateTemplate,
  validateTuning,
} from '../src/schema/validate';
import type { EnemyDef } from '../src/schema/types';

describe('data files', () => {
  it('every data file validates', () => {
    const errors = validateAll();
    if (errors.length) console.error(errors.join('\n'));
    expect(errors).toEqual([]);
  });

  it('every enemy reference points to something that exists', () => {
    const ids = enemyIdSet(RAW_DATA.enemies as EnemyDef[]);
    const file = RAW_DATA.rooms.find((r) => r.id === 'belfry_four_stones')!;
    const t = parseTemplate(file.data, file.id, file.folder).template!;
    t.objects.push({ type: 'enemy', tx: 5, ty: 5, enemy: 'nobody' });
    expect(validateTemplate(t, ids, new Set(['belfry'])).join()).toMatch(/nobody/);
  });

  it('templates must keep the 2 tiles in front of each door clear', () => {
    const ids = enemyIdSet(RAW_DATA.enemies as EnemyDef[]);
    const file = RAW_DATA.rooms.find((r) => r.id === 'belfry_four_stones')!;
    const t = parseTemplate(file.data, file.id, file.folder).template!;
    t.collision[1 * 15 + 7] = 'rock'; // second tile in front of the north door
    expect(validateTemplate(t, ids, new Set(['belfry'])).join()).toMatch(/door N/);
  });

  it('each biome has 40 ordinary templates, some big, and every special room type has a four-door template', () => {
    const data = loadGameData();
    for (const b of data.biomes) {
      if (b.finale) continue;
      const own = [...data.templates.values()].filter((t) => t.folder === b.templateFolder);
      expect(own.length, b.id).toBe(40);
      expect(own.filter((t) => t.shape !== '1x1').length, b.id).toBeGreaterThanOrEqual(6);
      for (const shape of ['2x1', '1x2', '2x2'] as const)
        expect(
          own.some((t) => t.shape === shape),
          `${b.id} ${shape}`,
        ).toBe(true);
    }
    for (const t of data.roomTypes) {
      if (t.placement === 'ordinary') continue;
      const tpl = data.templates.get(t.template);
      expect(tpl, t.id).toBeDefined();
      expect(new Set(tpl!.doors).size, t.id).toBe(4);
    }
  });

  it('the validators catch broken data', () => {
    expect(validateTuning({ sim: { hz: -1 } }).length).toBeGreaterThan(0);
    expect(validateEnemies([{ id: 'x' }]).length).toBeGreaterThan(0);
    const enemies = structuredClone(RAW_DATA.enemies) as { behaviors: { kind: string }[] }[];
    enemies[0]!.behaviors[0]!.kind = 'vanishingAct';
    expect(validateEnemies(enemies).join()).toMatch(/kind/);
  });

  it('rejects a tapFireBonus that would remove the fire-rate limit', () => {
    const tuning = structuredClone(RAW_DATA.tuning) as { player: { tapFireBonus: number } };
    tuning.player.tapFireBonus = 1;
    expect(validateTuning(tuning).join()).toMatch(/tapFireBonus/);
  });

  it('enemy shots never exceed 220 px/s', () => {
    const t = RAW_DATA.tuning as { enemyShots: Record<string, number> };
    for (const k of ['slow', 'normal', 'fast']) expect(t.enemyShots[k]).toBeLessThanOrEqual(220);
  });

  it('room templates need whole-number difficulty and only N/E/S/W doors', () => {
    const file = RAW_DATA.rooms.find((r) => r.id === 'belfry_four_stones')!;
    const bad = structuredClone(file.data) as { properties: { name: string; value: unknown }[] };
    bad.properties.find((p) => p.name === 'difficulty')!.value = 2.5;
    bad.properties.find((p) => p.name === 'doors')!.value = 'NXS';
    const errs = parseTemplate(bad, file.id, file.folder).errors.join();
    expect(errs).toMatch(/difficulty/);
    expect(errs).toMatch(/doors/);
  });

  it('the boss room type needs a template with a boss point and a trapdoor', () => {
    const data = loadGameData();
    const templates = new Map(data.templates);
    const arena = structuredClone(templates.get('special_boss_arena')!);
    arena.objects = arena.objects.filter((o) => o.type !== 'trapdoor');
    arena.tags = [];
    templates.set(arena.id, arena);
    expect(validateRoomTypes(RAW_DATA.roomTypes, templates).join()).toMatch(/trapdoor/);
  });

  it('only interval rings may have a tell', () => {
    const enemies = structuredClone(RAW_DATA.enemies) as {
      id: string;
      behaviors: Record<string, unknown>[];
    }[];
    const pj = enemies.find((e) => e.id === 'puddlejumper')!;
    pj.behaviors.find((b) => b['kind'] === 'ringShot')!['tell'] = { kind: 'crouch', steps: 20 };
    expect(validateEnemies(enemies).join()).toMatch(/tell/);
  });

  it('every floor up to rooms.lastFloor must belong to a biome, and the finale comes right after', () => {
    const tuning = structuredClone(RAW_DATA.tuning) as { rooms: { lastFloor: number; finaleFloor: number } };
    tuning.rooms.lastFloor = 9;
    tuning.rooms.finaleFloor = 10;
    expect(validateFloorCoverage(tuning, RAW_DATA.biomes).join()).toMatch(/finale, on floor 10/);
    tuning.rooms.lastFloor = 8;
    expect(validateFloorCoverage(tuning, RAW_DATA.biomes).join()).toMatch(/finaleFloor/);
    expect(validateFloorCoverage(RAW_DATA.tuning, RAW_DATA.biomes)).toEqual([]);
  });

  it('special room templates need all four door sides, and map icons must exist', () => {
    const data = loadGameData();
    const templates = new Map(data.templates);
    const arena = structuredClone(templates.get('special_boss_arena')!);
    arena.doors = ['N', 'S'];
    templates.set(arena.id, arena);
    expect(validateRoomTypes(RAW_DATA.roomTypes, templates).join()).toMatch(/NESW/);
    const types = structuredClone(RAW_DATA.roomTypes) as { id: string; mapIcon: string }[];
    types.find((t) => t.id === 'boss')!.mapIcon = 'skul';
    expect(validateRoomTypes(types, data.templates).join()).toMatch(/skul/);
  });

  it('attack intervals must leave the enemy free time between attacks', () => {
    const enemies = structuredClone(RAW_DATA.enemies) as Record<string, unknown>[];
    const bellhop = enemies.find((e) => e['id'] === 'bellhop') as { behaviors: Record<string, unknown>[] };
    // A 36-step glow plus 3 shots 7 steps apart: 57 steps busy, so 58 leaves only one free step.
    bellhop.behaviors[0]!['count'] = 3;
    bellhop.behaviors[0]!['interval'] = 58;
    expect(validateEnemies(enemies).join()).toMatch(/bellhop\.behaviors\[0\]\.interval/);
    const jumper = enemies.find((e) => e['id'] === 'puddlejumper') as {
      behaviors: Record<string, unknown>[];
    };
    jumper.behaviors[0]!['interval'] = 50; // 20-step crouch + 30 steps in the air
    expect(validateEnemies(enemies).join()).toMatch(/puddlejumper\.behaviors\[0\]\.interval/);
  });

  it('a boss needs a card line, boss slots need bosses, and pools must not hold them', () => {
    const enemies = structuredClone(RAW_DATA.enemies) as Record<string, unknown>[];
    delete enemies.find((e) => e['id'] === 'sexton')!['introLine'];
    expect(validateEnemies(enemies).join()).toMatch(/introLine/);

    const ids = enemyIdSet(RAW_DATA.enemies as EnemyDef[]);
    const bosses = new Set((RAW_DATA.enemies as EnemyDef[]).filter((e) => e.boss).map((e) => e.id));
    const folders = new Set(RAW_DATA.rooms.map((r) => r.folder));
    expect(validateBiomes(RAW_DATA.biomes, ids, folders, bosses)).toEqual([]);
    const biomes = structuredClone(RAW_DATA.biomes) as { miniBosses: string[]; enemyPool: string[] }[];
    biomes[0]!.miniBosses = ['bellhop'];
    biomes[0]!.enemyPool.push('sexton');
    const errors = validateBiomes(biomes, ids, folders, bosses).join('\n');
    expect(errors).toMatch(/"bellhop" isn't a boss/);
    expect(errors).toMatch(/"sexton" is a boss/);
  });

  it('a room type whose maxFloor is below its minFloor is rejected', () => {
    const data = loadGameData();
    const types = structuredClone(RAW_DATA.roomTypes) as { id: string; minFloor: number; maxFloor: number }[];
    const shop = types.find((t) => t.id === 'shop')!;
    shop.minFloor = 5;
    shop.maxFloor = 2;
    expect(validateRoomTypes(types, data.templates).join()).toMatch(/shop\.maxFloor/);
  });

  it('every door and spawn point in a template must be reachable on foot', () => {
    const ids = enemyIdSet(RAW_DATA.enemies as EnemyDef[]);
    const file = RAW_DATA.rooms.find((r) => r.id === 'belfry_four_stones')!;
    const t = parseTemplate(file.data, file.id, file.folder).template!;
    expect(validateTemplate(t, ids, new Set(['belfry']))).toEqual([]);
    // A wall of pits down column 11 cuts the east door off from the rest of the room.
    for (let y = 0; y < 9; y++) t.collision[y * 15 + 11] = 'pit';
    const errors = validateTemplate(t, ids, new Set(['belfry'])).join('\n');
    expect(errors).toMatch(/door E.*can't be walked to/);
  });
});

describe('milestone 3 data', () => {
  it('catches a deliberately broken item file', () => {
    const items = structuredClone(RAW_DATA.items) as Record<string, unknown>[];
    items[0]!['quality'] = 9; // out of range
    items[1]!['stats'] = { fireRatePoints: 1, jumpHeight: 2 }; // unknown stat
    items[2]!['pools'] = { treasure: 1, nowhere: 1 }; // unknown pool
    delete items[3]!['description']; // missing field
    items[4]!['id'] = items[5]!['id']; // duplicate id
    items[6]!['dropRules'] = [{ fromKind: 'gear', chance: 2, toKind: 'key' }]; // chance over 1
    const errors = validateAll({ ...RAW_DATA, items }).join('\n');
    expect(errors).toMatch(/items\.json.*quality/);
    expect(errors).toMatch(/items\.json.*jumpHeight/);
    expect(errors).toMatch(/items\.json.*nowhere/);
    expect(errors).toMatch(/items\.json.*description/);
    expect(errors).toMatch(/items\.json.*duplicate/i);
    expect(errors).toMatch(/items\.json.*chance/);
    // The game refuses to start on it: loadGameData only takes the shipped data, which is valid.
    expect(() => loadGameData()).not.toThrow();
  });

  it('catches broken pickups, drop tables and room contents that point at nothing', () => {
    const raw = structuredClone(RAW_DATA) as typeof RAW_DATA & Record<string, unknown>;
    (raw.dropTables as Record<string, { pickup?: string; kind?: string; weight: number }[]>)[
      'room_clear'
    ]!.push({
      pickup: 'gear_platinum',
      weight: 1,
    });
    const rt = raw.roomTypes as { id: string; contents: { pedestal?: string; weight: number }[] }[];
    rt.find((r) => r.id === 'treasure')!.contents = [{ pedestal: 'no_such_pool', weight: 1 }];
    const pk = raw.pickups as { id: string; chest?: { mimic: string; mimicChance: number } }[];
    pk.find((p) => p.id === 'chest_trapped')!.chest!.mimic = 'ghost';
    rt.find((r) => r.id === 'shop')!['template' as 'id'] = 'special_secret'; // a shop with no stock points
    const errors = validateAll(raw).join('\n');
    expect(errors).toMatch(/sells things but has no shop_item/);
    expect(errors).toMatch(/gear_platinum/);
    expect(errors).toMatch(/no_such_pool/);
    expect(errors).toMatch(/ghost/);
  });
});
