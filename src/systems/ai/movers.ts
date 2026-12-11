/**
 * Movement behaviours added in Milestone 5: wander, dart, burrow, circleDive, charge and summon.
 * Each keeps its state in its own block of AI slots, like hop and burstShot.
 */
import type { Enemy } from '../../entities/enemy';
import type {
  BurrowDef,
  ChargeDef,
  CircleDiveDef,
  DartDef,
  SummonDef,
  TellDef,
  WanderDef,
} from '../../schema/types';
import { enemyMask } from '../roomLoader';
import type { AiWorld } from './types';

const TIMER = 0;
const PHASE = 1;
const A = 2;
const B = 3;
const C = 4;

/** Starts a warning that this behaviour owns; it holds `busy` until the behaviour lets go. */
export function beginTell(e: Enemy, s: number, tell: TellDef, w: AiWorld): void {
  e.busy = s + 1;
  e.ai[s + TIMER] = tell.steps;
  e.tell = tell.kind;
  e.tellProgress = 0;
  w.emitTell(e, tell.kind);
}

/** Counts the tell down; true on the step it ends. */
export function tickTell(e: Enemy, s: number, tell: TellDef): boolean {
  e.ai[s + TIMER]! -= 1;
  e.tellProgress = 1 - (e.ai[s + TIMER] as number) / tell.steps;
  if ((e.ai[s + TIMER] as number) > 0) return false;
  e.tell = '';
  e.tellProgress = 0;
  return true;
}

// ---------------------------------------------------------------- wander

export function wanderInit(e: Enemy, d: WanderDef, s: number, w: AiWorld): void {
  e.ai[s + TIMER] = w.aiRng.int(1, d.turnSteps);
  e.ai[s + A] = w.aiRng.range(0, Math.PI * 2);
}

export function wanderUpdate(e: Enemy, d: WanderDef, s: number, w: AiWorld): void {
  const a = e.ai;
  if (--a[s + TIMER]! <= 0) {
    a[s + TIMER] = d.turnSteps;
    a[s + A] = w.aiRng.range(0, Math.PI * 2);
  }
  // Bumping into something turns it around early.
  const ang = a[s + A] as number;
  const sp = e.def.speed * (d.speedScale ?? 1);
  const ahead = e.radius + 2;
  if (w.room.circleHits(e.x + Math.cos(ang) * ahead, e.y + Math.sin(ang) * ahead, e.radius, enemyMask(e.def)))
    a[s + A] = ang + Math.PI + w.aiRng.range(-0.8, 0.8);
  e.vx += Math.cos(a[s + A] as number) * sp;
  e.vy += Math.sin(a[s + A] as number) * sp;
  if (!e.busy) e.state = 'wander';
}

// ---------------------------------------------------------------- dart (Gnat Gear)

export function dartInit(e: Enemy, d: DartDef, s: number, w: AiWorld): void {
  e.ai[s + TIMER] = w.aiRng.int(1, d.interval);
  e.ai[s + A] = w.aiRng.range(0, Math.PI * 2);
}

export function dartUpdate(e: Enemy, d: DartDef, s: number, w: AiWorld): void {
  const a = e.ai;
  if (--a[s + TIMER]! <= 0) {
    a[s + TIMER] = Math.max(1, Math.round(d.interval * w.aiRng.range(0.6, 1.4)));
    const p = w.targetOf(e);
    if (p.alive && w.aiRng.chance(d.towardChance)) a[s + A] = Math.atan2(p.y - e.y, p.x - e.x);
    else a[s + A] = w.aiRng.range(0, Math.PI * 2);
  }
  e.vx += Math.cos(a[s + A] as number) * e.def.speed;
  e.vy += Math.sin(a[s + A] as number) * e.def.speed;
  e.state = 'dart';
}

// ---------------------------------------------------------------- burrow (Rustcrawler)

const UP = 0;
const UNDER = 1;
const RISING = 2;

export function burrowInit(e: Enemy, d: BurrowDef, s: number, w: AiWorld): void {
  e.ai[s + TIMER] = w.aiRng.int(20, Math.max(20, d.interval));
  e.ai[s + PHASE] = UP;
}

export function burrowUpdate(e: Enemy, d: BurrowDef, s: number, w: AiWorld): void {
  const a = e.ai;
  const phase = a[s + PHASE];
  if (phase === UP) {
    e.state = 'burrow:up';
    if ((a[s + TIMER] as number) > 0) a[s + TIMER]! -= 1;
    if ((a[s + TIMER] as number) <= 0 && e.busy === 0 && w.targetOf(e).alive) {
      e.busy = s + 1;
      e.hidden = true;
      a[s + PHASE] = UNDER;
      a[s + TIMER] = d.underSteps;
      w.emitAttack(e, 'burrow');
    }
    return;
  }
  if (phase === UNDER) {
    e.state = 'burrow:under';
    if (--a[s + TIMER]! > 0) return;
    // Surfaces where Wick stood a moment ago, not where he is: keep moving and it misses.
    const at = w.pastTarget(e, d.lagSteps);
    const spot = w.freeSpotNear(at.x, at.y, e);
    e.x = e.px = spot.x;
    e.y = e.py = spot.y;
    e.hasMark = true;
    e.markX = spot.x;
    e.markY = spot.y;
    a[s + PHASE] = RISING;
    beginTell(e, s, d.tell, w);
    return;
  }
  e.state = 'burrow:rising';
  if (!tickTell(e, s, d.tell)) return;
  e.hidden = false;
  e.hasMark = false;
  e.busy = 0;
  a[s + PHASE] = UP;
  a[s + TIMER] = d.interval;
  w.emitAttack(e, 'bite');
}

// ---------------------------------------------------------------- circleDive (Wick-Eater Moth)

const CIRCLE = 0;
const HOVER = 1;
const DIVE = 2;

export function circleDiveInit(e: Enemy, d: CircleDiveDef, s: number, w: AiWorld): void {
  e.ai[s + TIMER] = w.aiRng.int(30, Math.max(30, d.interval));
  e.ai[s + PHASE] = CIRCLE;
  e.ai[s + C] = w.aiRng.chance(0.5) ? 1 : -1;
}

export function circleDiveUpdate(e: Enemy, d: CircleDiveDef, s: number, w: AiWorld): void {
  const a = e.ai;
  const p = w.targetOf(e);
  const phase = a[s + PHASE];
  if (phase === CIRCLE) {
    e.state = 'moth:circle';
    if (!p.alive) return;
    // Steer toward a point on the circle a little ahead of where it is now.
    const r = d.radiusTiles * w.room.tile;
    const ang = Math.atan2(e.y - p.y, e.x - p.x) + (a[s + C] as number) * 0.5;
    const tx = p.x + Math.cos(ang) * r;
    const ty = p.y + Math.sin(ang) * r;
    const dx = tx - e.x;
    const dy = ty - e.y;
    const len = Math.hypot(dx, dy) || 1;
    e.vx += (dx / len) * e.def.speed;
    e.vy += (dy / len) * e.def.speed;
    if ((a[s + TIMER] as number) > 0) a[s + TIMER]! -= 1;
    if ((a[s + TIMER] as number) <= 0 && e.busy === 0) {
      a[s + PHASE] = HOVER;
      beginTell(e, s, d.tell, w);
    }
    return;
  }
  if (phase === HOVER) {
    e.state = 'moth:hover';
    // Aims while it hovers, so the dive goes where Wick was when the flapping stopped.
    const dx = p.x - e.x;
    const dy = p.y - e.y;
    const len = Math.hypot(dx, dy) || 1;
    e.aimX = dx / len;
    e.aimY = dy / len;
    if (!tickTell(e, s, d.tell)) return;
    a[s + PHASE] = DIVE;
    a[s + TIMER] = d.diveSteps;
    a[s + A] = e.aimX;
    a[s + B] = e.aimY;
    w.emitAttack(e, 'dive');
    return;
  }
  e.state = 'moth:dive';
  e.vx += (a[s + A] as number) * d.diveSpeed;
  e.vy += (a[s + B] as number) * d.diveSpeed;
  const ahead = e.radius + 2;
  const blocked = w.room.circleHits(
    e.x + (a[s + A] as number) * ahead,
    e.y + (a[s + B] as number) * ahead,
    e.radius,
    enemyMask(e.def),
  );
  if (--a[s + TIMER]! <= 0 || blocked) {
    e.busy = 0;
    a[s + PHASE] = CIRCLE;
    a[s + TIMER] = d.interval;
    a[s + C] = -(a[s + C] as number);
  }
}

// ---------------------------------------------------------------- charge (Clock Sentinel)

const WAIT = 0;
const REAR = 1;
const RUSH = 2;
const STUNNED = 3;

export function chargeInit(e: Enemy, d: ChargeDef, s: number, w: AiWorld): void {
  e.ai[s + TIMER] = w.aiRng.int(30, 30 + d.cooldown);
  e.ai[s + PHASE] = WAIT;
}

export function chargeUpdate(e: Enemy, d: ChargeDef, s: number, w: AiWorld): void {
  const a = e.ai;
  const p = w.targetOf(e);
  const phase = a[s + PHASE];
  if (phase === WAIT) {
    e.state = 'sentinel:wait';
    if ((a[s + TIMER] as number) > 0) {
      a[s + TIMER]! -= 1;
      return;
    }
    if (!p.alive || e.busy !== 0) return;
    const dx = p.x - e.x;
    const dy = p.y - e.y;
    let ax = 0;
    let ay = 0;
    if (Math.abs(dy) <= d.alignPx) ax = Math.sign(dx);
    else if (Math.abs(dx) <= d.alignPx) ay = Math.sign(dy);
    if (ax === 0 && ay === 0) return;
    a[s + A] = ax;
    a[s + B] = ay;
    e.aimX = ax;
    e.aimY = ay;
    a[s + PHASE] = REAR;
    beginTell(e, s, d.tell, w);
    return;
  }
  if (phase === REAR) {
    e.state = 'sentinel:rear';
    if (!tickTell(e, s, d.tell)) return;
    a[s + PHASE] = RUSH;
    w.emitAttack(e, 'charge');
    return;
  }
  if (phase === RUSH) {
    e.state = 'sentinel:charge';
    const ax = a[s + A] as number;
    const ay = a[s + B] as number;
    const ahead = e.radius + (d.chargeSpeed / w.hz) * 1.5;
    if (w.room.circleHits(e.x + ax * ahead, e.y + ay * ahead, e.radius, enemyMask(e.def))) {
      a[s + PHASE] = STUNNED;
      a[s + TIMER] = d.stunSteps;
      e.tell = 'wobble';
      w.emitAttack(e, 'slam');
      return;
    }
    e.vx += ax * d.chargeSpeed;
    e.vy += ay * d.chargeSpeed;
    return;
  }
  e.state = 'sentinel:stunned';
  e.tellProgress = 1 - (a[s + TIMER] as number) / Math.max(1, d.stunSteps);
  if (--a[s + TIMER]! > 0) return;
  e.tell = '';
  e.tellProgress = 0;
  e.busy = 0;
  a[s + PHASE] = WAIT;
  a[s + TIMER] = d.cooldown;
}

// ---------------------------------------------------------------- summon (Barnacle Cluster)

export function summonInit(e: Enemy, d: SummonDef, s: number, w: AiWorld): void {
  e.ai[s + TIMER] = w.aiRng.int(30, Math.max(30, d.interval));
  e.ai[s + PHASE] = 0;
}

export function summonUpdate(e: Enemy, d: SummonDef, s: number, w: AiWorld): void {
  const a = e.ai;
  if (a[s + PHASE] === 0) {
    if ((a[s + TIMER] as number) > 0) a[s + TIMER]! -= 1;
    if ((a[s + TIMER] as number) <= 0 && e.busy === 0 && w.minions(e) < d.max) {
      a[s + PHASE] = 1;
      beginTell(e, s, d.tell, w);
    }
    return;
  }
  e.state = 'summon:tell';
  if (!tickTell(e, s, d.tell)) return;
  const n = Math.min(d.count ?? 1, d.max - w.minions(e));
  for (let i = 0; i < Math.max(1, n); i++) w.spawnMinion(e, d.into);
  w.emitAttack(e, 'summon');
  e.busy = 0;
  a[s + PHASE] = 0;
  a[s + TIMER] = Math.max(1, d.interval - d.tell.steps);
}
