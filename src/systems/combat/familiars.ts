/**
 * Familiars (§12): Clockwork Orbit's cogs, moths (Moth Swarm, Mothkin) and the Lantern Ghost. They follow Wick
 * between rooms. Moths from every source share one cap.
 */
import { DIR_X, DIR_Y } from '../../core/input';
import { Familiar } from '../../entities/familiar';
import { OWNER_ENEMY } from '../../entities/projectile';
import type { FamiliarKind } from '../../schema/types';
import type { World } from '../world';
import { findEnemy, markHit, recentlyHit, spawnPlainShot } from './shots';

const TAU = Math.PI * 2;

/** Makes the cog and ghost counts match the held items. Moths are left alone. */
export function syncFamiliars(w: World): void {
  const want: Record<FamiliarKind, number> = { cog: 0, moth: 0, ghost: 0 };
  for (const it of w.inventory.items) for (const f of it.familiars ?? []) want[f.kind] += f.count;
  for (const kind of ['cog', 'ghost'] as const) {
    let have = w.familiars.filter((f) => f.kind === kind).length;
    while (have > want[kind]) {
      const i = w.familiars.findIndex((f) => f.kind === kind);
      w.familiars.splice(i, 1);
      have--;
    }
    while (have < want[kind]) {
      addFamiliar(w, kind);
      have++;
    }
  }
}

export function addFamiliar(w: World, kind: FamiliarKind): Familiar | null {
  if (kind === 'moth' && w.familiars.filter((f) => f.kind === 'moth').length >= w.tuning.familiars.moth.max)
    return null;
  const f = new Familiar(w.tuning.shotFx.maxHitList);
  f.kind = kind;
  f.x = f.px = w.player.x;
  f.y = f.py = w.player.y;
  f.timer = w.tuning.familiars.ghost.fireSteps;
  w.familiars.push(f);
  return f;
}

/** After a room change: everyone appears next to Wick. */
export function regroupFamiliars(w: World): void {
  for (const f of w.familiars) {
    f.x = f.px = w.player.x;
    f.y = f.py = w.player.y;
    f.target = 0;
    f.hitN = 0;
  }
}

export function updateFamiliars(w: World): void {
  if (w.familiars.length === 0) return;
  const tf = w.tuning.familiars;
  const T = w.tuning.tileSize;
  const p = w.player;
  const cogs = w.familiars.filter((f) => f.kind === 'cog');
  w.cogAngle += (TAU * tf.cog.turnsPerSecond) / w.hz;
  for (const f of w.familiars) {
    f.px = f.x;
    f.py = f.y;
    if (f.kind === 'cog') {
      const i = cogs.indexOf(f);
      const a = w.cogAngle + (i / cogs.length) * TAU;
      f.x = p.x + Math.cos(a) * tf.cog.radiusTiles * T;
      f.y = p.y + Math.sin(a) * tf.cog.radiusTiles * T;
      // Cogs block enemy shots.
      for (const s of w.shots.items) {
        if (!s.active || s.owner !== OWNER_ENEMY) continue;
        if (Math.hypot(s.x - f.x, s.y - f.y) < tf.cog.size + s.radius) {
          w.bus.emit('shotBlocked', { x: s.x, y: s.y });
          w.shots.release(s);
        }
      }
      touchEnemies(w, f, tf.cog.size, tf.cog.damage * w.fixedDamageScale, tf.cog.hitCooldownSteps);
    } else if (f.kind === 'moth') {
      let e = findEnemy(w, f.target);
      if (!e || e.charm > 0) {
        e = null;
        let bd = Infinity;
        for (const o of w.enemies.items) {
          if (!o.active || o.dying >= 0 || o.charm > 0) continue;
          const d = Math.hypot(o.x - f.x, o.y - f.y);
          if (d < bd) {
            bd = d;
            e = o;
          }
        }
        f.target = e?.id ?? 0;
      }
      let tx = p.x;
      let ty = p.y;
      let near = tf.moth.followDistance;
      if (e) {
        tx = e.x;
        ty = e.y;
        near = 0;
      }
      const dx = tx - f.x;
      const dy = ty - f.y;
      const d = Math.hypot(dx, dy);
      if (d > near && d > 0.5) {
        const sp = Math.min(d - near, tf.moth.speed / w.hz);
        f.x += (dx / d) * sp;
        f.y += (dy / d) * sp;
      }
      touchEnemies(w, f, tf.moth.size, tf.moth.damage * w.fixedDamageScale, tf.moth.hitCooldownSteps);
    } else {
      // Ghost: trails behind Wick and fires where he's shooting.
      const dir = p.facing;
      const tx = p.x - (DIR_X[dir] ?? 0) * tf.ghost.followDistance;
      const ty = p.y - (DIR_Y[dir] ?? 1) * tf.ghost.followDistance;
      f.x += (tx - f.x) * tf.ghost.followRate;
      f.y += (ty - f.y) * tf.ghost.followRate;
      if (f.timer > 0) f.timer--;
      if (p.shooting !== 0 && f.timer <= 0 && p.state === 'alive') {
        f.timer = tf.ghost.fireSteps;
        const a = Math.atan2(DIR_Y[p.shooting] ?? 0, DIR_X[p.shooting] ?? 0);
        const speed = w.tuning.shots.baseSpeed * w.stats.shotSpeed;
        const s = spawnPlainShot(
          w,
          f.x,
          f.y,
          a,
          speed,
          tf.ghost.damage * w.fixedDamageScale,
          w.stats.range * T,
        );
        if (s)
          w.bus.emit('shotFired', { x: f.x, y: f.y, dirX: Math.cos(a), dirY: Math.sin(a), owner: 'player' });
      }
    }
  }
}

function touchEnemies(w: World, f: Familiar, size: number, damage: number, cooldown: number): void {
  for (const e of w.enemies.items) {
    if (!e.active || e.dying >= 0 || e.hidden || e.charm > 0 || e.airborne) continue;
    if (Math.hypot(e.x - f.x, e.y - f.y) >= size + e.radius) continue;
    if (recentlyHit(f, e.id, w.runSteps, cooldown)) continue;
    markHit(f, e.id, w.runSteps);
    w.dealDamage(e, damage, e.x - f.x, e.y - f.y, 0);
  }
}
