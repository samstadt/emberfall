/** Helpers for the Milestone 4 combat tests: a quiet empty room, test dummies, and firing. */
import { emptyFrame, type InputFrame, type ShootDir } from '../src/core/input';
import type { Enemy } from '../src/entities/enemy';
import { loadGameData, type GameData } from '../src/schema';
import type { EnemyDef, ItemDef, WeaponKind } from '../src/schema/types';
import { World } from '../src/systems/world';

const base = loadGameData();

/** A target that never moves or attacks. */
export const DUMMY: EnemyDef = {
  ...(base.enemies.get('bellhop') as EnemyDef),
  id: 'dummy',
  name: 'Dummy',
  hp: 1000,
  behaviors: [],
  anchored: true,
  drops: 'none',
};

export const data: GameData = { ...base, enemies: new Map([...base.enemies, ['dummy', DUMMY]]) };

export const UP: ShootDir = 1;
export const RIGHT: ShootDir = 2;
export const DOWN: ShootDir = 3;
export const LEFT: ShootDir = 4;

/** A world in the empty room with Wick in the middle, god mode on, holding `items`. */
export function arena(items: string[] = [], weapon: WeaponKind | null = null, d: GameData = data): World {
  const w = new World({ seed: 'COMBOTEST', data: d, testRoom: 'special_empty' });
  w.start();
  w.god = true;
  for (const id of items) w.debugGive(id);
  if (weapon) w.debugWeapon(weapon);
  return w;
}

/** A dummy at an offset from Wick (px). */
export function dummy(w: World, dx: number, dy: number, hp = 1000, id = 'dummy'): Enemy {
  const e = w.spawnEnemy(id, w.player.x + dx, w.player.y + dy, 0)!;
  e.hp = e.maxHp = hp;
  return e;
}

export function step(w: World, n: number, f: InputFrame = emptyFrame()): void {
  for (let i = 0; i < n; i++) w.update(f);
}

export function shoot(w: World, dir: ShootDir, steps: number): void {
  step(w, steps, { ...emptyFrame(), shoot: dir });
}

/** Beam: hold to charge, then let go. */
export function fireBeam(w: World, dir: ShootDir, extra = 0): void {
  shoot(w, dir, Math.ceil(w.tuning.weapons.beam.chargeSeconds * w.hz * 2) + extra);
  step(w, 1);
}

/** A made-up item for behaviours no §12 item has yet (split, chain, accelerate…). */
export function testItem(id: string, shot: ItemDef['shot']): ItemDef {
  const it: ItemDef = {
    ...(base.items.get('glass_bead') as ItemDef),
    id,
    name: id,
    pools: {},
    sets: [],
  };
  if (shot) it.shot = shot;
  else delete it.shot;
  return it;
}

export function withItems(...items: ItemDef[]): GameData {
  return { ...data, items: new Map([...data.items, ...items.map((i): [string, ItemDef] => [i.id, i])]) };
}

export function damageTaken(e: Enemy): number {
  return e.maxHp - e.hp;
}
