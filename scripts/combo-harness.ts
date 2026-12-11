/**
 * The random-combination stress run (PROMPT.md §30, Milestone 4): pick 5 random items (and sometimes a forced
 * weapon type, since lob, orbit and blade have no items yet), then fire for 10 simulated seconds in an empty
 * room, with a few dummy enemies to hit, pressing the active item and dropping flares along the way.
 * Milestone 6: each run also holds a random charm and drinks or plays a random tincture or card every 2.5 s.
 * Shared by `npm run combo-check` (2,000 runs) and the quick version in `npm test`.
 */
import {
  PRESS_ACTIVE,
  PRESS_CONSUMABLE,
  PRESS_FLARE,
  type InputFrame,
  type ShootDir,
} from '../src/core/input';
import { Rng } from '../src/core/rng';
import type { GameData } from '../src/schema';
import { WEAPON_KINDS, type WeaponKind } from '../src/schema/types';
import { World } from '../src/systems/world';

export interface ComboResult {
  items: string[];
  /** The charm and every consumable used, in order. */
  consumables: string[];
  weapon: WeaponKind | null;
  error: string | null;
  maxShots: number;
  ms: number;
}

export const COMBO_ROOM = 'special_empty';

export function runCombo(data: GameData, index: number, steps = 600): ComboResult {
  const r = Rng.fromString(`combo-check|${index}`);
  const ids = [...data.items.keys()];
  const items: string[] = [];
  while (items.length < 5) {
    const id = ids[r.int(0, ids.length - 1)]!;
    if (!items.includes(id)) items.push(id);
  }
  const weapon = r.chance(0.35) ? WEAPON_KINDS[r.int(0, WEAPON_KINDS.length - 1)]! : null;
  const charms = data.consumables.charms;
  const slot = [
    ...data.consumables.tinctures.map((t) => ['tincture', t.id] as const),
    ...data.consumables.cards.map((c) => ['card', c.id] as const),
  ];
  const consumables = [`charm ${charms[r.int(0, charms.length - 1)]!.id}`];
  const t0 = performance.now();
  let maxShots = 0;
  try {
    // Every character takes turns, so their rules meet every item too.
    const chars = [...data.characters.keys()];
    const w = new World({
      seed: `COMBO${index}`,
      data,
      testRoom: COMBO_ROOM,
      character: chars[index % chars.length]!,
    });
    w.start();
    w.god = true;
    for (const id of items) w.debugGive(id);
    if (weapon) w.debugWeapon(weapon);
    w.debugConsumable('charm', consumables[0]!.slice(6));
    const f: InputFrame = { moveX: 0, moveY: 0, shoot: 0, pressed: 0 };
    for (let i = 0; i < steps; i++) {
      // Keep a few targets around.
      if (i % 60 === 0 && w.enemies.inUse < 4) w.debugSpawn('drip', 2);
      const dir = (1 + (Math.floor(i / 90) % 4)) as ShootDir;
      // Beams fire on release: let go now and then.
      f.shoot = i % 100 < 85 ? dir : 0;
      f.moveX = Math.sin(i / 40);
      f.moveY = Math.cos(i / 53);
      f.pressed = (i % 120 === 30 ? PRESS_ACTIVE : 0) | (i % 200 === 100 ? PRESS_FLARE : 0);
      if (i % 150 === 74) {
        const [kind, id] = slot[r.int(0, slot.length - 1)]!;
        w.debugConsumable(kind, id);
        consumables.push(`${kind} ${id}`);
      }
      if (i % 150 === 75) f.pressed |= PRESS_CONSUMABLE;
      w.update(f);
      maxShots = Math.max(maxShots, w.shots.inUse + w.beams.length);
      if (w.hooks.errors.length) throw new Error(w.hooks.errors.join('; '));
    }
    if (!Number.isFinite(w.player.x) || !Number.isFinite(w.player.y)) throw new Error('Wick left the world');
    for (const s of w.shots.items)
      if (s.active && (!Number.isFinite(s.x) || !Number.isFinite(s.y)))
        throw new Error('a shot has no position');
    for (const e of w.enemies.items)
      if (e.active && (!Number.isFinite(e.x) || !Number.isFinite(e.hp))) throw new Error('an enemy broke');
  } catch (err) {
    return {
      items,
      consumables,
      weapon,
      error: err instanceof Error ? (err.stack ?? err.message) : String(err),
      maxShots,
      ms: performance.now() - t0,
    };
  }
  return { items, consumables, weapon, error: null, maxShots, ms: performance.now() - t0 };
}
