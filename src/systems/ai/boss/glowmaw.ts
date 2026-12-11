/**
 * The Glowmaw's attacks (§19): a lure that drifts toward Wick (the only light it gives off), lunges from the
 * dark along the lure's line after the jaw outline flashes, and swallowing the lanterns in the last phase.
 */
import type { Enemy } from '../../../entities/enemy';
import type { LungeDef, LureDef } from '../../../schema/types';
import { enemyMask } from '../../roomLoader';
import { beginTell, tickTell } from '../movers';
import type { AiWorld } from '../types';

const TIMER = 0;
const PHASE = 1;
const DX = 2;
const DY = 3;
const LEFT = 4;

/** The lure drifts toward the target, never farther than `reachTiles` from the body; the body follows it. */
export function lureUpdate(e: Enemy, d: LureDef, w: AiWorld): void {
  const T = w.room.tile;
  if (e.lureR === 0) {
    e.lureX = e.x;
    e.lureY = e.y + T;
    e.lureR = 1;
    e.lureA = w.aiRng.range(0, Math.PI * 2);
  }
  const t = w.targetOf(e);
  if (t.alive) {
    // It drifts around Wick, close enough that a lunge along it still threatens him.
    e.lureA += (d.orbitDegPerSec * Math.PI) / 180 / w.hz;
    const dx = t.x + Math.cos(e.lureA) * d.orbitTiles * T - e.lureX;
    const dy = t.y + Math.sin(e.lureA) * d.orbitTiles * T - e.lureY;
    const len = Math.hypot(dx, dy);
    if (len > 1) {
      const sp = Math.min(len, d.speed / w.hz);
      e.lureX += (dx / len) * sp;
      e.lureY += (dy / len) * sp;
    }
  }
  const reach = d.reachTiles * T;
  const bx = e.lureX - e.x;
  const by = e.lureY - e.y;
  const bl = Math.hypot(bx, by);
  if (bl > reach) {
    e.lureX = e.x + (bx / bl) * reach;
    e.lureY = e.y + (by / bl) * reach;
  }
  // The body creeps after its lure, staying back in the dark.
  if (e.busy === 0 && bl > reach * 0.7) {
    e.vx += (bx / bl) * e.def.speed;
    e.vy += (by / bl) * e.def.speed;
  }
  e.aimX = bl > 0 ? bx / bl : 0;
  e.aimY = bl > 0 ? by / bl : 1;
}

export function lungeInit(e: Enemy, d: LungeDef, s: number, w: AiWorld): void {
  e.ai[s + TIMER] = w.aiRng.int(Math.min(60, d.interval), d.interval);
  e.ai[s + PHASE] = 0;
}

/** Jaw flashes (the tell), then a straight lunge where the lure points, stopping at a wall. */
export function lungeUpdate(e: Enemy, d: LungeDef, s: number, w: AiWorld): void {
  const a = e.ai;
  const phase = a[s + PHASE];
  if (phase === 0) {
    if ((a[s + TIMER] as number) > 0) a[s + TIMER]! -= 1;
    if ((a[s + TIMER] as number) > 0 || e.busy !== 0 || !w.targetOf(e).alive) return;
    // Aim along the lure's line (at the target if it has no lure).
    const t = w.targetOf(e);
    const tx = e.lureR > 0 ? e.lureX : t.x;
    const ty = e.lureR > 0 ? e.lureY : t.y;
    const len = Math.hypot(tx - e.x, ty - e.y) || 1;
    a[s + DX] = (tx - e.x) / len;
    a[s + DY] = (ty - e.y) / len;
    e.aimX = a[s + DX] as number;
    e.aimY = a[s + DY] as number;
    a[s + PHASE] = 1;
    beginTell(e, s, d.tell, w);
    return;
  }
  if (phase === 1) {
    e.state = 'lunge:tell';
    if (!tickTell(e, s, d.tell)) return;
    a[s + PHASE] = 2;
    a[s + LEFT] = d.steps;
    w.emitAttack(e, 'lunge');
    return;
  }
  e.state = 'lunge';
  const dx = a[s + DX] as number;
  const dy = a[s + DY] as number;
  const ahead = e.radius + (d.speed / w.hz) * 1.5;
  if (
    (a[s + LEFT]! -= 1) <= 0 ||
    w.room.circleHits(e.x + dx * ahead, e.y + dy * ahead, e.radius, enemyMask(e.def))
  ) {
    e.busy = 0;
    a[s + PHASE] = 0;
    a[s + TIMER] = Math.max(1, d.interval - d.tell.steps - d.steps);
    return;
  }
  e.vx += dx * d.speed;
  e.vy += dy * d.speed;
}
