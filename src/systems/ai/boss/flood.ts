/**
 * Matron Cistern's flood (§19): ripples mark a third of the floor, then it floods (slow water) for a while.
 * The third is the one Wick stands in when she starts, so it's never random and always readable.
 */
import type { Enemy } from '../../../entities/enemy';
import type { FloodDef } from '../../../schema/types';
import { beginTell, tickTell } from '../movers';
import type { AiWorld } from '../types';

const TIMER = 0;
const PHASE = 1;
const X0 = 2;
const X1 = 3;

export function floodUpdate(e: Enemy, d: FloodDef, s: number, w: AiWorld): void {
  const a = e.ai;
  if (a[s + PHASE] === 0) {
    if ((a[s + TIMER] as number) > 0) a[s + TIMER]! -= 1;
    if ((a[s + TIMER] as number) > 0 || e.busy !== 0 || !w.targetOf(e).alive) return;
    const room = w.room;
    const third = (room.width - 2 * room.tile) / 3;
    const band = Math.max(0, Math.min(2, Math.floor((w.targetOf(e).x - room.tile) / third)));
    a[s + X0] = room.tile + band * third;
    a[s + X1] = room.tile + (band + 1) * third;
    a[s + PHASE] = 1;
    beginTell(e, s, d.tell, w);
    w.setFloodWarning(a[s + X0] as number, a[s + X1] as number, d.tell.steps);
    return;
  }
  e.state = 'flood:tell';
  const done = tickTell(e, s, d.tell);
  // The ripples last exactly as long as the tell, paused when Matron is (stunned, scared, time-slowed).
  if (!done) {
    w.setFloodWarning(a[s + X0] as number, a[s + X1] as number, a[s + TIMER] as number, d.tell.steps);
    return;
  }
  w.flood(a[s + X0] as number, a[s + X1] as number, d.wetSteps);
  w.emitAttack(e, 'flood');
  e.busy = 0;
  a[s + PHASE] = 0;
  a[s + TIMER] = Math.max(1, d.interval - d.tell.steps);
}
