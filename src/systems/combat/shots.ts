/**
 * What shots do every step (PROMPT.md §11): weapon motion (spark, lob, orbit, blade), movement behaviours
 * (homing → spiral → acceleration → boomerang), collision behaviours (pierce, bounce, spectral) and the
 * on-hit / on-expire effects (explode, split, puddle, chain, status). Beams live in beams.ts.
 */
import { DIR_X, DIR_Y } from '../../core/input';
import type { Enemy } from '../../entities/enemy';
import {
  OWNER_CHARMED,
  OWNER_ENEMY,
  OWNER_PLAYER,
  PHASE_A,
  PHASE_B,
  Projectile,
  SHOT_TINT_PLAYER,
} from '../../entities/projectile';
import type { WeaponKind } from '../../schema/types';
import { shieldBehavior } from '../ai';
import { shieldBlocks } from '../ai/archive';
import { sweptCircleHits } from '../collision';
import { MASK_SHOT, MASK_SPECTRAL, SHOT_BREAKABLE, SHOT_INTERACT } from '../roomLoader';
import { shotHitsObstacle } from '../terrain';
import type { World } from '../world';
import type { ShotSpec } from './hooks';
import { applyStatus } from './status';
import { NO_MODS, type ShotMods } from './volley';

const TAU = Math.PI * 2;
const queryBuf = new Int32Array(64);

// ------------------------------------------------------------------ spawning

/** Creates one player shot of the given weapon from a volley spec. Returns null if the pool is full. */
export function spawnPlayerShot(
  w: World,
  spec: ShotSpec,
  weapon: WeaponKind,
  mods: ShotMods,
  color: number,
  index: number,
  count: number,
): Projectile | null {
  const s = w.shots.acquire();
  if (!s) return null;
  const p = w.player;
  const t = w.tuning;
  const ts = t.shots;
  const T = t.tileSize;
  const cx = Math.cos(spec.angle);
  const cy = Math.sin(spec.angle);
  // Parallel offset is sideways to the line of fire.
  const ox = -cy * spec.offset;
  const oy = cx * spec.offset;
  const speed = ts.baseSpeed * w.stats.shotSpeed;
  const range = (w.stats.range + w.loadout.rangeBonus) * T;
  resetShot(s);
  s.owner = OWNER_PLAYER;
  s.weapon = weapon;
  s.mods = mods;
  s.color = color;
  s.big = spec.big;
  s.damage = spec.damage;
  s.radius = ts.baseRadius * spec.sizeMult * w.shotSizeMult;
  s.knockback = ts.knockback * spec.sizeMult;
  s.speed = speed;
  s.pierceLeft = mods.pierce;
  s.bounceLeft = mods.bounce;
  s.source = 'Wick';
  s.fromTwin = w.twinPhase;
  s.x = s.bx = p.x + cx * ts.spawnOffset + ox;
  s.y = s.by = p.y + cy * ts.spawnOffset + oy;
  // The first step's sweep starts at Wick's centre (see collideShots).
  s.px = p.x;
  s.py = p.y;
  const inherit = t.player.shotInheritance;
  s.vx = cx * speed + p.vx * inherit;
  s.vy = cy * speed + p.vy * inherit;
  s.maxLife = s.life = Math.max(1, Math.round((range / speed) * w.hz));
  s.z = ts.flightHeight;
  s.blockedByObstacles = !mods.spectral;
  switch (weapon) {
    case 'lob':
      startLob(w, s, s.x, s.y, cx, cy, range, t.weapons.lob.peakHeightPx);
      s.blast =
        Math.max(t.weapons.lob.explodeRadiusTiles * T, mods.explode?.radius ?? 0) * w.loadout.blastMult;
      break;
    case 'orbit':
      s.phase = PHASE_A;
      s.a = spec.angle + (count > 1 ? (index / count) * TAU : 0);
      s.life = s.maxLife = t.weapons.orbit.steps;
      placeOrbit(w, s);
      s.px = s.x;
      s.py = s.y;
      break;
    case 'blade':
      s.phase = PHASE_A;
      s.vx = cx * speed;
      s.vy = cy * speed;
      break;
  }
  return s;
}

function resetShot(s: Projectile): void {
  s.fromTwin = false;
  s.tint = SHOT_TINT_PLAYER;
  s.color = -1;
  s.age = 0;
  s.depth = 0;
  s.hitN = 0;
  s.phase = PHASE_A;
  s.a = s.ox = s.oy = s.tx = s.ty = 0;
  s.arc = 0;
  s.big = false;
  s.blast = 0;
  s.flask = false;
  s.flaskPool = null;
  s.trailTimer = 0;
  s.retarget = 0;
  s.target = 0;
  s.shooter = 0;
  s.mods = NO_MODS;
  s.pierceLeft = s.bounceLeft = 0;
}

/** A plain spark that copies nothing (familiar shots, ice shards). */
export function spawnPlainShot(
  w: World,
  x: number,
  y: number,
  angle: number,
  speed: number,
  damage: number,
  rangePx: number,
  opts: { depth?: number; mods?: ShotMods; color?: number; skip?: number; radius?: number } = {},
): Projectile | null {
  const s = w.shots.acquire();
  if (!s) return null;
  resetShot(s);
  const ts = w.tuning.shots;
  const size = Math.min(ts.maxSizeMult, Math.sqrt(Math.max(0.1, damage) / ts.sizeDamageRef));
  s.owner = OWNER_PLAYER;
  s.weapon = 'spark';
  s.mods = opts.mods ?? NO_MODS;
  s.color = opts.color ?? -1;
  s.depth = opts.depth ?? 0;
  s.x = s.px = s.bx = x;
  s.y = s.py = s.by = y;
  s.vx = Math.cos(angle) * speed;
  s.vy = Math.sin(angle) * speed;
  s.speed = speed;
  s.damage = damage;
  s.radius = opts.radius ?? ts.baseRadius * size;
  s.knockback = ts.knockback * size;
  s.maxLife = s.life = Math.max(1, Math.round((rangePx / Math.max(1, speed)) * w.hz));
  s.z = ts.flightHeight;
  s.blockedByObstacles = !s.mods.spectral;
  s.pierceLeft = s.mods.pierce;
  s.bounceLeft = s.mods.bounce;
  s.source = 'Wick';
  if (opts.skip) remember(s, opts.skip, w.runSteps);
  return s;
}

/** Starts (or restarts, for a bounce) a lob's arc from (x, y) along (dx, dy) for `dist` px. */
function startLob(
  w: World,
  s: Projectile,
  x: number,
  y: number,
  dx: number,
  dy: number,
  dist: number,
  peak: number,
): void {
  s.ox = x;
  s.oy = y;
  s.tx = x + dx * dist;
  s.ty = y + dy * dist;
  s.arc = Math.max(w.tuning.weapons.lob.minArcSteps, Math.round((dist / Math.max(1, s.speed)) * w.hz));
  s.life = s.maxLife = s.arc;
  s.a = peak;
  s.z = 0;
}

/** Oil Flask: a lob that leaves a fire pool where it lands. */
export function throwFlask(
  w: World,
  angle: number,
  distPx: number,
  pool: Readonly<Record<string, number>>,
): Projectile | null {
  const s = w.shots.acquire();
  if (!s) return null;
  resetShot(s);
  const p = w.player;
  s.owner = OWNER_PLAYER;
  s.weapon = 'lob';
  s.flask = true;
  // The fire pool's numbers travel with the flask, so swapping actives mid-throw can't change them.
  s.flaskPool = pool;
  s.damage = 0;
  s.radius = w.tuning.weapons.lob.flaskRadiusPx;
  s.knockback = 0;
  s.speed = w.tuning.shots.baseSpeed * w.tuning.weapons.lob.flaskSpeedMult;
  s.x = s.px = s.bx = p.x;
  s.y = s.py = s.by = p.y;
  s.source = 'Wick';
  startLob(w, s, p.x, p.y, Math.cos(angle), Math.sin(angle), distPx, w.tuning.weapons.lob.peakHeightPx);
  return s;
}

function placeOrbit(w: World, s: Projectile): void {
  const r = w.tuning.weapons.orbit.radiusTiles * w.tuning.tileSize;
  s.x = s.bx = w.player.x + Math.cos(s.a) * r;
  s.y = s.by = w.player.y + Math.sin(s.a) * r;
}

// ------------------------------------------------------------------ per-step update

/** Moves every shot one step. */
export function updateShots(w: World): void {
  const t = w.tuning;
  const fall = t.shots.fallSteps;
  const height = t.shots.flightHeight;
  const slowR = w.timeSlowActive ? t.transformations.timeSlow.radiusTiles * t.tileSize : 0;
  const factor = t.transformations.timeSlow.factor;
  const p = w.player;
  for (const s of w.shots.items) {
    if (!s.active) continue;
    if (s.owner === OWNER_ENEMY && w.timeStop > 0) {
      // The Stopped Clock: enemy shots hang in the air.
      s.px = s.x;
      s.py = s.y;
      continue;
    }
    if (s.owner !== OWNER_PLAYER) {
      // Enemy shots: straight lines. Clockheart's bubble slows them down.
      const f = slowR > 0 && Math.hypot(s.x - p.x, s.y - p.y) < slowR ? factor : 1;
      s.life--;
      if (s.ringR > 0) {
        // The Librarian's pages: a ring that turns and tightens, passing over everything.
        s.a += s.ringW * f;
        s.ringR -= s.ringDR * f;
        s.x = s.ox + Math.cos(s.a) * s.ringR;
        s.y = s.oy + Math.sin(s.a) * s.ringR;
        if (s.ringR <= s.radius || s.life <= 0) w.expireShot(s, false);
        continue;
      }
      if (s.homing > 0 && p.state === 'alive') {
        // Turns toward Wick, a little each step, keeping its speed.
        const want = Math.atan2(p.y - s.y, p.x - s.x);
        const now = Math.atan2(s.vy, s.vx);
        let d = want - now;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        const turn = Math.max(-s.homing, Math.min(s.homing, d));
        const sp = Math.hypot(s.vx, s.vy);
        s.vx = Math.cos(now + turn) * sp;
        s.vy = Math.sin(now + turn) * sp;
      }
      if (s.inks) w.room.stain(s.x, s.y, w.tuning.terrain.inkWaveSteps);
      if (s.rewind !== 0 && stepRewind(s, factor)) continue;
      const ox = s.x;
      const oy = s.y;
      s.x += (s.vx * f) / w.hz;
      s.y += (s.vy * f) / w.hz;
      const mask = s.blockedByObstacles ? MASK_SHOT : MASK_SPECTRAL;
      const r = Math.max(1, s.radius - 1);
      if (w.room.circleHits(s.x, s.y, r, mask)) {
        if (s.bounceLeft > 0) {
          // Gears bounce off walls, then roll to a stop.
          const hitX = w.room.circleHits(s.x, oy, r, mask);
          const hitY = w.room.circleHits(ox, s.y, r, mask);
          s.x = ox;
          s.y = oy;
          if (hitX || !hitY) s.vx = -s.vx;
          if (hitY || !hitX) s.vy = -s.vy;
          s.bounceLeft--;
        } else if (s.roll > 0) {
          s.x = ox;
          s.y = oy;
          s.vx = s.vy = 0;
        } else if (s.rewind === 1) {
          // A Keeper's shot that meets a wall stops there, and runs back early.
          s.x = ox;
          s.y = oy;
          holdRewind(s, factor);
        } else w.expireShot(s, true);
      } else if (s.life <= 0) w.expireShot(s, false);
      if (s.active && s.roll > 0 && s.bounceLeft === 0) {
        s.vx *= s.roll;
        s.vy *= s.roll;
      }
      if (s.active && s.rewind === 1) {
        // Counted in full-speed steps, so it runs back exactly as far, slowed or not.
        s.rewindTravel += f;
        if (--s.rewindLeft <= 0) holdRewind(s, factor);
      } else if (s.active && s.rewind === 3) {
        s.rewindTravel -= f;
        if (s.rewindTravel <= 1e-6) w.expireShot(s, false);
      }
      if (s.active && s.life <= 0) w.expireShot(s, false);
      continue;
    }
    s.age++;
    if (w.hooks.has('onShotUpdate')) w.hooks.run('onShotUpdate', { shot: s });
    if (!s.active) continue;
    switch (s.weapon) {
      case 'lob':
        updateLob(w, s);
        break;
      case 'orbit':
        if (s.phase === PHASE_A) updateOrbiting(w, s);
        else updateSpark(w, s, fall, height);
        break;
      case 'blade':
        updateBlade(w, s);
        break;
      default:
        updateSpark(w, s, fall, height);
    }
    if (s.active && s.mods.trail) dropTrail(w, s);
  }
}

/** Steps a shot needs to run back `travel` full-speed steps, however slowed (`slowest`: the smallest factor). */
const backSteps = (travel: number, slowest: number): number =>
  Math.ceil(travel / Math.max(0.05, slowest)) + 2;

/** The Keeper's shot stops and hangs in the air. */
function holdRewind(s: Projectile, slowest: number): void {
  s.rewind = 2;
  s.tx = s.vx;
  s.ty = s.vy;
  s.vx = s.vy = 0;
  s.life = s.rewindHold + backSteps(s.rewindTravel, slowest);
}

/**
 * One step of a Keeper's shot's out-stop-back. True while it holds still (it doesn't move this step). Running
 * back, it covers exactly the distance it went out (rewindTravel, in full-speed steps), then it's gone.
 */
function stepRewind(s: Projectile, slowest: number): boolean {
  if (s.rewind === 2) {
    s.px = s.x;
    s.py = s.y;
    if (--s.rewindHold > 0) return true;
    s.rewind = 3;
    s.vx = -s.tx;
    s.vy = -s.ty;
    s.life = backSteps(s.rewindTravel, slowest);
    return true;
  }
  return false;
}

function dropTrail(w: World, s: Projectile): void {
  if (--s.trailTimer > 0) return;
  const tr = w.tuning.transformations.slowTrail;
  s.trailTimer = tr.everySteps;
  w.addArea('trail', s.x, s.y, tr.radiusTiles * w.tuning.tileSize, tr.lifeSteps, 0, 0, tr.slowSeconds);
}

function nearestEnemy(w: World, x: number, y: number, range: number, skip = 0): Enemy | null {
  let best: Enemy | null = null;
  let bd = range;
  for (const e of w.enemies.items) {
    if (!e.active || e.dying >= 0 || e.hidden || e.id === skip || e.charm > 0) continue;
    const d = Math.hypot(e.x - x, e.y - y);
    if (d < bd) {
      bd = d;
      best = e;
    }
  }
  return best;
}

export function findEnemy(w: World, id: number): Enemy | null {
  if (!id) return null;
  for (const e of w.enemies.items) if (e.active && e.id === id && e.dying < 0) return e;
  return null;
}

/** Steers (vx, vy) toward the nearest enemy in range, keeping speed. */
function steerHoming(w: World, s: Projectile): void {
  const h = s.mods.homing;
  if (!h) return;
  if (--s.retarget <= 0) {
    s.retarget = w.tuning.shotFx.homingRetargetSteps;
    s.target = nearestEnemy(w, s.bx, s.by, h.range)?.id ?? 0;
  }
  const e = findEnemy(w, s.target);
  if (!e) return;
  const sp = Math.hypot(s.vx, s.vy) || 1;
  const dx = e.x - s.bx;
  const dy = e.y - s.by;
  const d = Math.hypot(dx, dy) || 1;
  s.vx += ((dx / d) * sp - s.vx) * h.strength;
  s.vy += ((dy / d) * sp - s.vy) * h.strength;
  const n = Math.hypot(s.vx, s.vy) || 1;
  s.vx = (s.vx / n) * sp;
  s.vy = (s.vy / n) * sp;
}

/** Movement behaviours in §11's order, then position (with the corkscrew offset). */
function moveShot(w: World, s: Projectile): void {
  const m = s.mods;
  steerHoming(w, s);
  if (m.accel > 0) {
    const sp = Math.hypot(s.vx, s.vy) || 1;
    const max = s.speed * w.tuning.shotFx.accelMaxMult;
    const next = Math.min(max, sp * (1 + m.accel / w.hz));
    s.vx = (s.vx / sp) * next;
    s.vy = (s.vy / sp) * next;
  }
  if (m.boomerang && s.age >= s.maxLife * w.tuning.shotFx.boomerangTurnFraction) {
    // Coming back: head for Wick (or The Pair's second flame, for its own shots).
    const p = s.fromTwin && w.twin ? w.twin : w.player;
    const dx = p.x - s.bx;
    const dy = p.y - s.by;
    const d = Math.hypot(dx, dy) || 1;
    const sp = Math.hypot(s.vx, s.vy) || s.speed;
    s.vx = (dx / d) * sp;
    s.vy = (dy / d) * sp;
    if (d < p.radius + s.radius) {
      // Caught: ends like any other shot (puddle, onShotExpire).
      expirePlayerShot(w, s, false);
      return;
    }
  }
  s.bx += s.vx / w.hz;
  s.by += s.vy / w.hz;
  if (m.spiral) {
    const sp = Math.hypot(s.vx, s.vy) || 1;
    const off = m.spiral.amp * Math.sin((TAU * s.age) / m.spiral.period);
    s.x = s.bx + (-s.vy / sp) * off;
    s.y = s.by + (s.vx / sp) * off;
  } else {
    s.x = s.bx;
    s.y = s.by;
  }
}

function shotMask(s: Projectile): number {
  return s.blockedByObstacles ? MASK_SHOT : MASK_SPECTRAL;
}

function updateSpark(w: World, s: Projectile, fall: number, height: number): void {
  s.life--;
  if (s.life < fall) s.z = (height * Math.max(0, s.life)) / fall;
  const oldBx = s.bx;
  const oldBy = s.by;
  moveShot(w, s);
  if (!s.active) return;
  const r = Math.max(1, s.radius - 1);
  const mask = shotMask(s);
  if (w.room.circleHits(s.x, s.y, r, mask)) {
    const tile = w.room.firstTileHit(s.x, s.y, r, mask & SHOT_INTERACT);
    if (tile >= 0) shotHitsObstacle(w, tile);
    if (s.bounceLeft > 0) {
      // Reflect on whichever axis is blocked.
      const hitX = w.room.circleHits(s.bx, oldBy, r, mask);
      const hitY = w.room.circleHits(oldBx, s.by, r, mask);
      s.bx = oldBx;
      s.by = oldBy;
      if (hitX || !hitY) s.vx = -s.vx;
      if (hitY || !hitX) s.vy = -s.vy;
      s.x = s.bx;
      s.y = s.by;
      s.bounceLeft--;
      s.hitN = 0;
      w.bus.emit('shotBounced', { x: s.x, y: s.y });
      return;
    }
    expirePlayerShot(w, s, true);
  } else if (s.life <= 0) expirePlayerShot(w, s, false);
}

function updateOrbiting(w: World, s: Projectile): void {
  const o = w.tuning.weapons.orbit;
  s.a += TAU / o.steps;
  placeOrbit(w, s);
  // Circling, it strikes the crates, urns, bells and lanterns it sweeps over, as a blade does.
  sweepCuts(w, s);
  if (--s.life > 0) return;
  // Launch in the direction Wick is shooting (or facing).
  const p = w.player;
  const dir = p.shooting || p.facing;
  const sp = s.speed * o.launchSpeedMult;
  s.vx = (DIR_X[dir] ?? 0) * sp;
  s.vy = (DIR_Y[dir] ?? 1) * sp;
  s.phase = PHASE_B;
  s.age = 0;
  s.hitN = 0;
  s.tx = 0;
  const range = (w.stats.range + w.loadout.rangeBonus) * w.tuning.tileSize;
  s.maxLife = s.life = Math.max(1, Math.round((range / Math.max(1, sp)) * w.hz));
}

function updateBlade(w: World, s: Projectile): void {
  const bt = w.tuning.weapons.blade;
  const p = w.player;
  if (s.age > bt.maxSteps) {
    // On the way back its puddle and burst already happened at the far point; only the hook is left.
    if (s.phase === PHASE_B) endReturnedBlade(w, s);
    else expirePlayerShot(w, s, false);
    return;
  }
  if (s.phase === PHASE_A) {
    s.life--;
    const oldBx = s.bx;
    const oldBy = s.by;
    moveShot(w, s);
    sweepCuts(w, s);
    const wall = w.room.circleHits(s.x, s.y, Math.max(1, s.radius - 1), MASK_SPECTRAL);
    if (wall) {
      s.bx = oldBx;
      s.by = oldBy;
      s.x = oldBx;
      s.y = oldBy;
    }
    if (wall || s.life <= 0) {
      // Farthest point: explode / puddle here, then come back (hitting each enemy again on the way).
      s.phase = PHASE_B;
      s.hitN = 0;
      s.tx = 0;
      farthestPoint(w, s);
    }
    return;
  }
  const dx = p.x - s.x;
  const dy = p.y - s.y;
  const d = Math.hypot(dx, dy) || 1;
  const sp = s.speed * bt.returnSpeedMult;
  s.vx = (dx / d) * sp;
  s.vy = (dy / d) * sp;
  s.x = s.bx = s.x + s.vx / w.hz;
  s.y = s.by = s.y + s.vy / w.hz;
  sweepCuts(w, s);
  if (d < bt.catchRadius + p.radius) {
    w.bus.emit('bladeCaught', { x: p.x, y: p.y });
    endReturnedBlade(w, s);
  }
}

/**
 * A blade flies over rocks and crates alike, but it still strikes what a spark would: a crate takes a hit, an
 * urn breaks, a barrel goes up, a bell rings, a lantern lights. Once for each tile on the way out, and once
 * more on the way back (`tx` holds the last tile struck, plus one). A circling orbit shot does the same.
 */
function sweepCuts(w: World, s: Projectile): void {
  const tile = w.room.firstTileHit(s.x, s.y, Math.max(1, s.radius - 1), SHOT_INTERACT);
  if (tile < 0 || s.tx === tile + 1) return;
  s.tx = tile + 1;
  shotHitsObstacle(w, tile);
}

/** A blade that already turned: its puddle and burst happened at the far point, so only the hook is left. */
function endReturnedBlade(w: World, s: Projectile): void {
  w.hooks.run('onShotExpire', { shot: s, wall: false });
  if (s.active) w.shots.release(s);
}

function farthestPoint(w: World, s: Projectile): void {
  const m = s.mods;
  if (m.explode) shotBlast(w, s, s.x, s.y, m.explode.radius, s.damage * m.explode.mult, 0);
  if (m.puddle) dropPuddle(w, s, s.x, s.y);
}

function updateLob(w: World, s: Projectile): void {
  s.life--;
  const f = 1 - s.life / s.arc;
  const m = s.mods;
  // Homing pulls the landing spot toward the nearest enemy.
  if (m.homing) {
    const e = nearestEnemy(w, s.tx, s.ty, m.homing.range);
    if (e) {
      s.tx += (e.x - s.tx) * m.homing.strength;
      s.ty += (e.y - s.ty) * m.homing.strength;
    }
  }
  let x = s.ox + (s.tx - s.ox) * f;
  let y = s.oy + (s.ty - s.oy) * f;
  if (m.spiral) {
    const dx = s.tx - s.ox;
    const dy = s.ty - s.oy;
    const d = Math.hypot(dx, dy) || 1;
    const off = m.spiral.amp * Math.sin((TAU * s.age) / m.spiral.period);
    x += (-dy / d) * off;
    y += (dx / d) * off;
  }
  // It flies over rocks, pits and enemies. Walls stop it, and so do crates, urns and barrels, which are as tall
  // as Wick: it drops where it hit, and its blast breaks them. Spectral shots (Wisp Oil) sail over those too.
  const breakables = s.flask || s.mods.spectral ? 0 : SHOT_BREAKABLE;
  if (w.room.circleHits(x, y, w.tuning.weapons.lob.wallProbePx, MASK_SPECTRAL | breakables)) {
    s.life = 0;
  } else {
    s.x = s.bx = x;
    s.y = s.by = y;
  }
  s.z = 4 * s.a * f * (1 - f);
  if (s.life > 0) return;
  s.z = 0;
  if (s.flask) {
    const pp = s.flaskPool!;
    w.addArea(
      'oil',
      s.x,
      s.y,
      pp['radiusTiles']! * w.tuning.tileSize,
      Math.round(pp['seconds']! * w.hz),
      pp['damage']! * w.fixedDamageScale,
      pp['tickSteps']!,
      0,
    );
    w.bus.emit('flaskBurst', { x: s.x, y: s.y });
    w.shots.release(s);
    return;
  }
  if (s.phase === PHASE_A && s.bounceLeft > 0) {
    // Bounce once, then explode.
    const lt = w.tuning.weapons.lob;
    const dx = s.tx - s.ox;
    const dy = s.ty - s.oy;
    const d = Math.hypot(dx, dy) || 1;
    s.phase = PHASE_B;
    s.bounceLeft--;
    const dist = d * lt.bounceSpeedMult * (lt.bounceSteps / Math.max(1, s.arc));
    const speed = s.speed;
    s.speed = dist / (lt.bounceSteps / w.hz);
    startLob(w, s, s.x, s.y, dx / d, dy / d, dist, s.a * lt.bounceSpeedMult);
    s.speed = speed;
    w.bus.emit('shotBounced', { x: s.x, y: s.y });
    return;
  }
  lobLand(w, s);
}

/** A lob's blast strikes the crates, urns, barrels, bells and lanterns it reaches, as a spark's hit would. */
function blastTiles(w: World, x: number, y: number, radius: number): void {
  const room = w.room;
  const T = room.tile;
  const reach = Math.max(radius, T * 0.75);
  for (let ty = Math.floor((y - reach) / T); ty <= Math.floor((y + reach) / T); ty++)
    for (let tx = Math.floor((x - reach) / T); tx <= Math.floor((x + reach) / T); tx++) {
      if (!room.blocks(tx, ty, SHOT_INTERACT)) continue;
      if (Math.hypot((tx + 0.5) * T - x, (ty + 0.5) * T - y) > reach + T / 2) continue;
      shotHitsObstacle(w, ty * room.cols + tx);
    }
}

function lobLand(w: World, s: Projectile): void {
  const m = s.mods;
  const lt = w.tuning.weapons.lob;
  const dmg = s.damage * (lt.damageMult + (m.explode?.mult ?? 0));
  const first = shotBlast(w, s, s.x, s.y, s.blast, dmg, w.tuning.shotFx.explodeKnockback, true);
  blastTiles(w, s.x, s.y, s.blast);
  if (m.split && s.depth < w.tuning.shotFx.maxSplitDepth) splitShot(w, s, s.x, s.y, 0, true);
  if (m.puddle) dropPuddle(w, s, s.x, s.y);
  if (m.chain && first) chainFrom(w, s, first);
  w.hooks.run('onShotExpire', { shot: s, wall: false });
  w.shots.release(s);
}

// ------------------------------------------------------------------ hits

function remember(
  s: { hitIds: Int32Array; hitAt: Int32Array; hitN: number },
  id: number,
  step: number,
): void {
  const i = s.hitN % s.hitIds.length;
  s.hitIds[i] = id;
  s.hitAt[i] = step;
  s.hitN++;
}

/** Was enemy `id` hit within the last `cooldown` steps? */
export function recentlyHit(
  s: { hitIds: Int32Array; hitAt: Int32Array; hitN: number },
  id: number,
  step: number,
  cooldown: number,
): boolean {
  const n = Math.min(s.hitN, s.hitIds.length);
  for (let i = 0; i < n; i++) if (s.hitIds[i] === id && step - (s.hitAt[i] as number) < cooldown) return true;
  return false;
}

export function markHit(
  s: { hitIds: Int32Array; hitAt: Int32Array; hitN: number },
  id: number,
  step: number,
): void {
  remember(s, id, step);
}

/** Player shots (and charmed enemies' shots) against enemies. */
export function collideShots(w: World): void {
  const hash = w.hash;
  for (const s of w.shots.items) {
    if (!s.active) continue;
    if (s.owner === OWNER_ENEMY) continue;
    // Lobs only hit where they land; flasks never do.
    if (s.weapon === 'lob') continue;
    // Swept from where the shot was a step ago, so a fast shot can't skip past a small enemy and a new
    // one (swept from Wick's centre) hits an enemy pressed up against him.
    const mx = (s.px + s.x) / 2;
    const my = (s.py + s.y) / 2;
    const n = hash.query(mx, my, s.radius + Math.hypot(s.x - s.px, s.y - s.py) / 2, queryBuf);
    for (let i = 0; i < n; i++) {
      const e = w.enemies.items[queryBuf[i] as number];
      if (!e || !e.active || e.dying >= 0 || e.hidden) continue;
      if (s.owner === OWNER_CHARMED) {
        if (e.id === s.shooter || e.charm > 0) continue;
      } else if (e.charm > 0) continue;
      if (!sweptCircleHits(s.px, s.py, s.x, s.y, s.radius, e.x, e.y - e.z * 0.5, e.radius)) continue;
      if (s.owner === OWNER_CHARMED) {
        w.dealDamage(e, w.tuning.status.charm.contactDamage * w.fixedDamageScale, s.vx, s.vy, 0);
        w.shots.release(s);
        break;
      }
      const cd =
        s.weapon === 'blade'
          ? w.tuning.weapons.blade.hitCooldownSteps
          : w.tuning.shotFx.pierceHitCooldownSteps;
      if (recentlyHit(s, e.id, w.runSteps, cd)) continue;
      // Lampjack's lantern shield stops shots from the front.
      const shield = shieldBehavior(e);
      if (shield && shieldBlocks(e, shield, s.vx, s.vy)) {
        w.bus.emit('shieldBlock', { x: s.x, y: s.y });
        w.expireShot(s, true);
        break;
      }
      if (!shotHitEnemy(w, s, e)) break;
    }
  }
}

/** One shot hits one enemy. Returns true if the shot carries on (pierce, blades, orbit with pierce). */
export function shotHitEnemy(w: World, s: Projectile, e: Enemy): boolean {
  const ctx = w.hooks.run('onShotHit', { shot: s, enemy: e, damage: s.damage });
  const m = s.mods;
  markHit(s, e.id, w.runSteps);
  w.bus.emit('shotHit', { x: s.x, y: s.y, damage: ctx.damage, owner: 'player' });
  applyOnHitStatus(w, m, e, s.damage);
  w.dealDamage(e, ctx.damage, s.vx, s.vy, s.knockback);
  // Blades explode only at their farthest point.
  if (m.explode && s.weapon !== 'blade')
    shotBlast(
      w,
      s,
      s.x,
      s.y,
      m.explode.radius,
      s.damage * m.explode.mult,
      w.tuning.shotFx.explodeKnockback,
      false,
      e.id,
    );
  if (m.split && s.depth < w.tuning.shotFx.maxSplitDepth) splitShot(w, s, s.x, s.y, e.id, false);
  if (m.chain) chainFrom(w, s, e);
  if (!s.active) return false;
  if (s.weapon === 'blade') return true;
  if (s.pierceLeft > 0) {
    s.pierceLeft--;
    return true;
  }
  if (m.puddle) dropPuddle(w, s, s.x, s.y);
  w.hooks.run('onShotExpire', { shot: s, wall: false });
  w.shots.release(s);
  return false;
}

/** Status effects from the loadout, rolled per hit. */
export function applyOnHitStatus(w: World, m: ShotMods, e: Enemy, damage: number): void {
  if (m.status.length === 0 || e.dying >= 0) return;
  const rng = w.combatRng;
  for (const st of m.status) {
    const chance = Math.min(1, st.chance + st.perLuck * Math.max(0, w.stats.luck));
    if (!rng.chance(chance)) continue;
    if (applyStatus(w, e, st.effect, st.seconds, { shardDamage: damage * st.shardDamageMult }))
      w.bus.emit('statusApplied', { id: e.id, effect: st.effect, x: e.x, y: e.y });
  }
}

/**
 * A shot's explosion: damages every enemy in range (never Wick), applies on-hit statuses.
 * Returns the first enemy hit (for chains).
 */
export function shotBlast(
  w: World,
  s: Projectile | null,
  x: number,
  y: number,
  radius: number,
  damage: number,
  knock: number,
  status = false,
  skip = 0,
): Enemy | null {
  if (radius <= 0) return null;
  w.bus.emit('shotExploded', { x, y, radius });
  let first: Enemy | null = null;
  for (const e of w.enemies.items) {
    if (!e.active || e.dying >= 0 || e.hidden || e.id === skip || e.charm > 0) continue;
    if (Math.hypot(e.x - x, e.y - y) >= radius + e.radius) continue;
    first ??= e;
    if (status && s) applyOnHitStatus(w, s.mods, e, s.damage);
    w.dealDamage(e, damage, e.x - x, e.y - y, knock);
  }
  return first;
}

/** Splits into `count` smaller sparks fanned around the shot's direction (or all round, for a landing lob). */
function splitShot(w: World, s: Projectile, x: number, y: number, skip: number, around: boolean): void {
  const sp = s.mods.split!;
  const fx = w.tuning.shotFx;
  const base = around ? 0 : Math.atan2(s.vy, s.vx);
  const spread = (fx.splitAngleDeg * Math.PI) / 180;
  const range = (w.stats.range + w.loadout.rangeBonus) * w.tuning.tileSize * fx.splitLifeMult;
  for (let i = 0; i < sp.count; i++) {
    const a = around
      ? (i / sp.count) * TAU
      : base + (sp.count > 1 ? spread * (i / (sp.count - 1) - 0.5) * 2 : spread);
    spawnPlainShot(w, x, y, a, s.speed || w.tuning.shots.baseSpeed, s.damage * sp.mult, range, {
      depth: s.depth + 1,
      mods: { ...s.mods, split: null },
      color: s.color,
      skip,
    });
  }
}

/** Chain: zaps from enemy to the nearest enemy not yet zapped, `count` times. */
function chainFrom(w: World, s: Projectile, from: Enemy): void {
  const c = s.mods.chain!;
  const seen = new Set<number>([from.id]);
  let at = from;
  for (let k = 0; k < c.count; k++) {
    let best: Enemy | null = null;
    let bd = c.range;
    for (const e of w.enemies.items) {
      if (!e.active || e.dying >= 0 || e.hidden || seen.has(e.id) || e.charm > 0) continue;
      const d = Math.hypot(e.x - at.x, e.y - at.y);
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    if (!best) return;
    seen.add(best.id);
    w.bus.emit('chainZap', { x1: at.x, y1: at.y, x2: best.x, y2: best.y });
    w.dealDamage(best, s.damage * c.mult, best.x - at.x, best.y - at.y, 0);
    at = best;
  }
}

function dropPuddle(w: World, s: Projectile, x: number, y: number): void {
  const pu = s.mods.puddle!;
  w.addArea('fire', x, y, pu.radius, pu.steps, s.damage * pu.mult, pu.tick, 0);
}

/** A player shot hits a wall or reaches the end of its range. */
export function expirePlayerShot(w: World, s: Projectile, wall: boolean): void {
  const m = s.mods;
  if (wall && m.explode)
    shotBlast(w, s, s.x, s.y, m.explode.radius, s.damage * m.explode.mult, w.tuning.shotFx.explodeKnockback);
  if (m.puddle) dropPuddle(w, s, s.x, s.y);
  w.hooks.run('onShotExpire', { shot: s, wall });
  if (s.active) w.expireShot(s, wall);
}
