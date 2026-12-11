import { describe, expect, it } from 'vitest';
import { atlasFor, manifestNames } from '../src/art/atlasNames';
import { Pix } from '../src/art/pix';
import { BOSS_DEATH_FRAMES, bossFrames } from '../src/art/sprites/bosses';
import { CHAR_SIZE, characterFrames } from '../src/art/sprites/characters';
import { costumeFrames } from '../src/art/sprites/costumes';
import { effectFrames } from '../src/art/sprites/effects';
import { DEATH_FRAMES, enemyFrames } from '../src/art/sprites/enemies';
import { itemFrames } from '../src/art/sprites/items';
import { loadGameData } from '../src/schema';

const data = loadGameData();

/** How many pixels of a frame are drawn. */
function inked(p: Pix): number {
  let n = 0;
  for (let i = 3; i < p.data.length; i += 4) if (p.data[i]! > 0) n++;
  return n;
}

describe('drawn art (§27)', () => {
  it('gives every character each animation at 24 px', () => {
    const frames = characterFrames(data.characters.values());
    for (const c of data.characters.values()) {
      for (const set of [`char_${c.id}`, `char_${c.id}_alt`]) {
        const names = [set, `${set}.hold`, `${set}.hurt_0`, `${set}.hurt_1`];
        for (const d of 'durl') {
          for (let i = 0; i < 4; i++) names.push(`${set}.idle_${d}_${i}`, `${set}.walk_${d}_${i}`);
          names.push(`${set}.shoot_${d}_0`, `${set}.shoot_${d}_1`);
        }
        for (let i = 0; i < 8; i++) names.push(`${set}.death_${i}`);
        for (const n of names) {
          const p = frames.get(n);
          expect(p, n).toBeDefined();
          expect([p!.w, p!.h], n).toEqual([CHAR_SIZE, CHAR_SIZE]);
        }
        expect(inked(frames.get(`${set}.idle_d_0`)!)).toBeGreaterThan(80);
      }
      expect(frames.has(`char_${c.id}_locked`)).toBe(true);
    }
  });

  it('draws every enemy and boss in the data, with a tell and a death', () => {
    const frames = new Map([...enemyFrames(data.enemies.values()), ...bossFrames(data.enemies.values())]);
    const noTell: string[] = [];
    for (const e of data.enemies.values()) {
      const key = `enemy_${e.id}`;
      const base = frames.get(key);
      expect(base, key).toBeDefined();
      for (const n of ['idle_0', 'idle_1', 'move_0', 'move_1', 'tell', 'attack'])
        expect(frames.has(`${key}.${n}`), `${key}.${n}`).toBe(true);
      const deaths = frames.has(`${key}.death_${BOSS_DEATH_FRAMES - 1}`) ? BOSS_DEATH_FRAMES : DEATH_FRAMES;
      for (let i = 0; i < deaths; i++)
        expect(frames.has(`${key}.death_${i}`), `${key}.death_${i}`).toBe(true);
      // The sprite covers its collider, and the tell isn't the idle frame again.
      expect(base!.w, key).toBeGreaterThanOrEqual(e.radius * 2);
      const same = frames
        .get(`${key}.tell`)!
        .data.every((v, i) => v === frames.get(`${key}.idle_0`)!.data[i]);
      if (same) noTell.push(e.id);
    }
    // Only things that never telegraph may reuse the idle frame.
    expect(noTell).toEqual(['droplet']);
  });

  it('has an icon for every item, a costume for every transformation, and the shots', () => {
    const items = itemFrames(data.items.values());
    expect(items.missing).toEqual([]);
    for (const i of data.items.values())
      expect(inked(items.frames.get(`item_${i.id}`)!), i.id).toBeGreaterThan(20);
    const costumes = costumeFrames(data.transformations);
    for (const t of data.transformations)
      expect(inked(costumes.get(`costume_${t.id}`)!), t.id).toBeGreaterThan(4);
    const fx = effectFrames();
    for (const n of [
      'spark',
      'spark_b',
      'eshot_cyan',
      'eshot_violet_b',
      'eshot_white_thick',
      'pop_3',
      'splat_2',
      'scorch',
    ])
      expect(fx.has(n), n).toBe(true);
  });

  it('draws the same pixels every time', () => {
    const a = enemyFrames(data.enemies.values());
    const b = enemyFrames(data.enemies.values());
    for (const [name, p] of a) expect(b.get(name)!.data, name).toEqual(p.data);
  });
});

describe('atlas files', () => {
  it('reads atlas names from the manifest and drops anything else', () => {
    expect(manifestNames({ atlases: ['player', 'items'] })).toEqual(['player', 'items']);
    expect(manifestNames({ atlases: ['../x', 'a/b', 7, 'ui'] })).toEqual(['ui']);
    expect(manifestNames(undefined)).toEqual([]);
    expect(manifestNames({})).toEqual([]);
  });

  it('sorts lone textures into the exported atlases', () => {
    expect(atlasFor('item_bellows')).toBe('items');
    expect(atlasFor('costume_mothkin')).toBe('player');
    expect(atlasFor('pickup_gear_copper')).toBe('pickups');
    expect(atlasFor('tile_rock')).toBe('tiles');
    expect(atlasFor('door_boss')).toBe('tiles');
    expect(atlasFor('heart_wax_full')).toBe('ui');
    expect(atlasFor('spark')).toBe('effects');
    // Not art to swap: sheets, rooms, the font, lighting.
    for (const k of ['player', 'room_ABC_1_0', 'font', 'darkness', 'light_warm', 'atlas_player'])
      expect(atlasFor(k), k).toBeUndefined();
  });
});
