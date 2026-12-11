import type { Enemy } from '../../entities/enemy';
import type { HopDef } from '../../schema/types';
import { enemyMask } from '../roomLoader';
import type { AiWorld } from './types';

// Slot layout (relative to the behavior's base slot).
const TIMER = 0;
const PHASE = 1;
const SX = 2;
const SY = 3;
const TX = 4;
const TY = 5;
const AIR = 6;
const IDLE = 0;
const TELL = 1;
const AIRBORNE = 2;

/** Peak height of a hop in pixels (visual). */
const HOP_HEIGHT = 14;

export function hopInit(e: Enemy, d: HopDef, s: number, w: AiWorld): void {
  e.ai[s + TIMER] = w.aiRng.int(20, Math.max(20, d.interval));
  e.ai[s + PHASE] = IDLE;
}

/** Returns true on the step it lands. */
export function hopUpdate(e: Enemy, d: HopDef, s: number, w: AiWorld): boolean {
  const a = e.ai;
  const phase = a[s + PHASE];
  if (phase === IDLE) {
    e.state = 'hop:idle';
    if ((a[s + TIMER] as number) > 0) a[s + TIMER]! -= 1;
    // Wait while another behavior's attack is under way, so two never overlap.
    if ((a[s + TIMER] as number) <= 0 && w.targetOf(e).alive && e.busy === 0) {
      e.busy = s + 1;
      a[s + PHASE] = TELL;
      a[s + TIMER] = d.tell.steps;
      e.tell = d.tell.kind;
      e.tellProgress = 0;
      w.emitTell(e, d.tell.kind);
    }
    return false;
  }
  if (phase === TELL) {
    e.state = 'hop:tell';
    a[s + TIMER]! -= 1;
    e.tellProgress = 1 - (a[s + TIMER] as number) / d.tell.steps;
    if ((a[s + TIMER] as number) <= 0) {
      const p = w.targetOf(e);
      let dx = p.x - e.x;
      let dy = p.y - e.y;
      const len = Math.hypot(dx, dy);
      const max = d.range * w.room.tile;
      if (len > max && len > 0) {
        dx = (dx / len) * max;
        dy = (dy / len) * max;
      }
      const t = w.room.tile;
      const minX = t + e.radius;
      const minY = t + e.radius;
      const maxX = w.room.width - t - e.radius;
      const maxY = w.room.height - t - e.radius;
      a[s + SX] = e.x;
      a[s + SY] = e.y;
      const fx = Math.min(maxX, Math.max(minX, e.x + dx));
      const fy = Math.min(maxY, Math.max(minY, e.y + dy));
      let tx = fx;
      let ty = fy;
      // Never land on a rock: pull the landing spot back toward the take-off point until it's clear.
      for (let k = 9; k >= 0 && w.room.circleHits(tx, ty, e.radius, enemyMask(e.def)); k--) {
        tx = e.x + (fx - e.x) * (k / 10);
        ty = e.y + (fy - e.y) * (k / 10);
      }
      a[s + TX] = tx;
      a[s + TY] = ty;
      a[s + AIR] = 0;
      a[s + PHASE] = AIRBORNE;
      e.airborne = true;
      e.hasMark = true;
      e.markX = a[s + TX] as number;
      e.markY = a[s + TY] as number;
      e.tell = '';
      e.tellProgress = 0;
      if (len > 0) {
        e.aimX = dx / Math.hypot(dx, dy) || 0;
        e.aimY = dy / Math.hypot(dx, dy) || 0;
      }
      w.emitAttack(e, 'hop');
    }
    return false;
  }
  // Airborne
  e.state = 'hop:air';
  a[s + AIR]! += 1;
  const t = Math.min(1, (a[s + AIR] as number) / d.airSteps);
  const sx = a[s + SX] as number;
  const sy = a[s + SY] as number;
  e.x = sx + ((a[s + TX] as number) - sx) * t;
  e.y = sy + ((a[s + TY] as number) - sy) * t;
  e.z = Math.sin(Math.PI * t) * HOP_HEIGHT;
  if (t >= 1) {
    e.airborne = false;
    e.hasMark = false;
    e.z = 0;
    e.busy = 0;
    a[s + PHASE] = IDLE;
    a[s + TIMER] = Math.max(1, d.interval - d.tell.steps - d.airSteps);
    // Settle out of any obstacle before the landing attack fires, so its shots start in open air.
    w.room.resolveCircle(e, e.radius, enemyMask(e.def));
    return true;
  }
  return false;
}
