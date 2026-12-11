/**
 * Attacks added for Milestone 5 bosses (and reused by later enemies): fanShot, sweep, bounceShot,
 * selfDestruct and rail. Each keeps its state in its own block of AI slots and owns `busy` while it warns
 * and fires, so attacks never overlap.
 */
import type { Enemy } from '../../entities/enemy';
import type {
  BounceShotDef,
  FanShotDef,
  RailDef,
  SelfDestructDef,
  SweepDef,
  TellDef,
} from '../../schema/types';
import { beginTell, tickTell } from './movers';
import type { AiWorld } from './types';

const TIMER = 0;
const PHASE = 1;
const A = 2;
const B = 3;
const C = 4;
const DEG = Math.PI / 180;

function aimAt(e: Enemy, w: AiWorld): number {
  const t = w.targetOf(e);
  return Math.atan2(t.y - e.y, t.x - e.x);
}

/** Waits out the interval, then starts the tell when the enemy is free. True when the tell began. */
function ready(e: Enemy, s: number, w: AiWorld, d: { tell: TellDef }): boolean {
  const a = e.ai;
  if ((a[s + TIMER] as number) > 0) a[s + TIMER]! -= 1;
  if ((a[s + TIMER] as number) > 0 || e.busy !== 0 || !w.targetOf(e).alive) return false;
  a[s + PHASE] = 1;
  beginTell(e, s, d.tell, w);
  return true;
}

export function intervalInit(e: Enemy, s: number, interval: number, w: AiWorld): void {
  e.ai[s + TIMER] = w.aiRng.int(Math.min(40, interval), interval);
  e.ai[s + PHASE] = 0;
}

// ---------------------------------------------------------------- fanShot

export function fanShotUpdate(e: Enemy, d: FanShotDef, s: number, w: AiWorld): void {
  const a = e.ai;
  if (a[s + PHASE] === 0) {
    ready(e, s, w, d);
    return;
  }
  e.state = 'fan:tell';
  if (!tickTell(e, s, d.tell)) return;
  const aim = d.fromFacing ? e.face : aimAt(e, w);
  const arc = d.arcDeg * DEG;
  for (let i = 0; i < d.count; i++) {
    const t = d.count === 1 ? 0 : i / (d.count - 1) - 0.5;
    const shot = w.fireEnemyShot(e, aim + t * arc, d.speed, d.color);
    if (shot && d.inks) shot.inks = true;
    if (shot && d.rangeTiles) {
      const sp = Math.hypot(shot.vx, shot.vy) || 1;
      shot.life = shot.maxLife = Math.max(1, Math.round(((d.rangeTiles * w.room.tile) / sp) * w.hz));
    }
  }
  w.emitAttack(e, 'fan');
  e.busy = 0;
  a[s + PHASE] = 0;
  a[s + TIMER] = Math.max(1, d.interval - d.tell.steps);
}

// ---------------------------------------------------------------- sweep

/** Tell, then a stream of shots turning from one side of the target to the other. */
export function sweepUpdate(e: Enemy, d: SweepDef, s: number, w: AiWorld): void {
  const a = e.ai;
  const phase = a[s + PHASE];
  if (phase === 0) {
    ready(e, s, w, d);
    return;
  }
  if (phase === 1) {
    e.state = 'sweep:tell';
    if (!tickTell(e, s, d.tell)) return;
    a[s + PHASE] = 2;
    a[s + A] = 0;
    // Start at one end of the arc (either side) and turn through the target to the other end.
    const dir = w.aiRng.chance(0.5) ? 1 : -1;
    a[s + B] = aimAt(e, w) - (dir * d.arcDeg * DEG) / 2;
    a[s + C] = dir;
    w.emitAttack(e, 'sweep');
    return;
  }
  e.state = 'sweep:fire';
  const k = (a[s + A] as number) + 1;
  a[s + A] = k;
  if (k % d.every === 0) {
    const start = a[s + B] as number;
    const dir = a[s + C] as number;
    w.fireEnemyShot(e, start + dir * (k / d.steps) * d.arcDeg * DEG, d.speed, d.color);
  }
  if (k >= d.steps) {
    e.busy = 0;
    a[s + PHASE] = 0;
    a[s + TIMER] = Math.max(1, d.interval - d.tell.steps - d.steps);
  }
}

// ---------------------------------------------------------------- bounceShot

export function bounceShotUpdate(e: Enemy, d: BounceShotDef, s: number, w: AiWorld): void {
  const a = e.ai;
  if (a[s + PHASE] === 0) {
    ready(e, s, w, d);
    return;
  }
  e.state = 'bounce:tell';
  if (!tickTell(e, s, d.tell)) return;
  const aim = aimAt(e, w);
  for (let i = 0; i < d.count; i++) {
    const t = d.count === 1 ? 0 : i / (d.count - 1) - 0.5;
    const shot = w.fireEnemyShot(e, aim + t * d.spreadDeg * DEG, d.speed, d.color);
    if (!shot) continue;
    shot.bounceLeft = d.bounces;
    shot.roll = d.drag;
    shot.radius += 2; // gears are bigger than shots
    shot.life = shot.maxLife = d.lifeSteps;
    shot.big = true;
  }
  w.emitAttack(e, 'bounce');
  e.busy = 0;
  a[s + PHASE] = 0;
  a[s + TIMER] = Math.max(1, d.interval - d.tell.steps);
}

// ---------------------------------------------------------------- selfDestruct

export function selfDestructInit(e: Enemy, d: SelfDestructDef, s: number): void {
  e.ai[s + TIMER] = d.afterSteps;
  e.ai[s + PHASE] = 0;
}

/** Counts down, shows its tell, then dies (its death effects, like a ring of shots, go off). */
export function selfDestructUpdate(e: Enemy, d: SelfDestructDef, s: number, w: AiWorld): void {
  const a = e.ai;
  if (a[s + PHASE] === 0) {
    a[s + TIMER]! -= 1;
    if ((a[s + TIMER] as number) > d.tell.steps) return;
    a[s + PHASE] = 1;
    // It takes over: whatever else it was doing stops.
    beginTell(e, s, d.tell, w);
    return;
  }
  e.state = 'fuse';
  if (tickTell(e, s, d.tell)) w.killEnemy(e);
}

// ---------------------------------------------------------------- rail

export function railInit(e: Enemy, s: number): void {
  e.ai[s + A] = -1; // distance along the rail, set on the first step
}

/** Moves around a rectangle `insetTiles` in from the walls, clockwise, ignoring everything inside. */
export function railUpdate(e: Enemy, d: RailDef, s: number, w: AiWorld): void {
  const room = w.room;
  const T = room.tile;
  const x0 = T + d.insetTiles * T;
  const y0 = T + d.insetTiles * T;
  const x1 = room.width - T - d.insetTiles * T;
  const y1 = room.height - T - d.insetTiles * T;
  const wd = x1 - x0;
  const ht = y1 - y0;
  const per = 2 * (wd + ht);
  const a = e.ai;
  if ((a[s + A] as number) < 0) {
    // Join the rail at the nearest point of the top edge.
    a[s + A] = Math.max(0, Math.min(wd, e.x - x0));
  }
  let t = ((a[s + A] as number) + d.speed / w.hz) % per;
  a[s + A] = t;
  let x: number;
  let y: number;
  if (t < wd) {
    x = x0 + t;
    y = y0;
  } else if ((t -= wd) < ht) {
    x = x1;
    y = y0 + t;
  } else if ((t -= ht) < wd) {
    x = x1 - t;
    y = y1;
  } else {
    t -= wd;
    x = x0;
    y = y1 - t;
  }
  // Moves by velocity so knockback and interpolation keep working.
  e.vx += (x - e.x) * w.hz;
  e.vy += (y - e.y) * w.hz;
  e.state = 'rail';
}
