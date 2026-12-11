/**
 * Champions (PROMPT.md §18): a normal enemy with one trait, a tint and a faint aura. Every champion drops
 * one extra pickup. Traits are rolled with the floor (floorGen), so the same seed has the same champions.
 */
import type { Enemy } from '../entities/enemy';
import type { ChampionTrait } from '../schema/types';
import { enemyMask } from './roomLoader';
import type { World } from './world';

/** Turns a freshly spawned enemy into a champion. */
export function makeChampion(w: World, e: Enemy, trait: ChampionTrait): void {
  const c = w.tuning.champions;
  e.champion = trait;
  if (trait === 'hardened') {
    e.maxHp *= c.hardenedHpMult;
    e.hp = e.maxHp;
    e.speedMult = c.hardenedSpeedMult;
  } else if (trait === 'swift') e.speedMult = c.swiftSpeedMult;
}

/** One step of a champion's trait (enemies that aren't champions return at once). */
export function tickChampion(w: World, e: Enemy): void {
  if (e.invuln > 0) e.invuln--;
  if (!e.champion) return;
  const c = w.tuning.champions;
  if (e.champion === 'shrouded') {
    e.shroudT = (e.shroudT + 1) % c.shroudPeriodSteps;
  } else if (e.champion === 'leeching' && ++e.leechT >= c.leechStepsPerHp) {
    // Heals the other enemies around it, 1 HP a second.
    e.leechT = 0;
    const r = c.leechRadiusTiles * w.tuning.tileSize;
    for (const o of w.enemies.items) {
      if (o === e || !o.active || o.dying >= 0 || o.hidden || o.hp >= o.maxHp) continue;
      if (Math.hypot(o.x - e.x, o.y - e.y) > r) continue;
      o.hp = Math.min(o.maxHp, o.hp + 1);
      w.bus.emit('enemyHealed', { id: o.id, x: o.x, y: o.y });
    }
  }
}

/** Is a shrouded champion in its invisible part of the cycle? */
export function isShrouded(w: World, e: Enemy): boolean {
  if (e.champion !== 'shrouded') return false;
  const c = w.tuning.champions;
  return e.shroudT >= c.shroudPeriodSteps - c.shroudSteps;
}

/** A hit landed: shielded champions can't be hurt again for a moment. */
export function championHit(w: World, e: Enemy): void {
  if (e.champion === 'shielded') e.invuln = w.tuning.champions.shieldedSteps;
}

/** What a champion leaves behind when it dies. */
export function championDeath(w: World, e: Enemy): void {
  const trait = e.champion;
  if (!trait) return;
  const c = w.tuning.champions;
  // Every champion drops one extra pickup.
  if (e.def.drops in w.data.dropTables) w.dropFromTable(e.def.drops, e.x, e.y);
  if (trait === 'gilded') {
    const n = w.dropRng.int(c.gildedGearsMin, c.gildedGearsMax);
    for (let i = 0; i < n; i++) w.dropFromTable('gilded_burst', e.x, e.y);
  } else if (trait === 'volatile') {
    w.explode(e.x, e.y, false);
  } else if (trait === 'splitting') {
    const base = w.aiRng.range(0, Math.PI * 2);
    for (let i = 0; i < c.splitCount; i++) {
      const a = base + (i / c.splitCount) * Math.PI * 2;
      const k = w.spawnEnemy(
        e.def.id,
        e.x + Math.cos(a) * e.radius,
        e.y + Math.sin(a) * e.radius,
        w.tuning.combat.splitSpawnFreezeSteps,
      );
      if (!k) continue;
      k.maxHp = k.hp = Math.max(1, e.maxHp * c.splitHpMult);
      k.radius = Math.max(3, e.radius * c.splitRadiusMult);
      w.room.resolveCircle(k, k.radius, enemyMask(k.def));
    }
  }
}
