/**
 * The alternate finales (§19, Milestone 7): the Keeper of Hours' shots that fly out, stop and run back along
 * their path, and the Hollow Wick's copies of Wick's own volley.
 */
import type { Enemy } from '../../../entities/enemy';
import type { MirrorVolleyDef, RewindShotDef } from '../../../schema/types';
import { beginTell, tickTell } from '../movers';
import type { AiWorld } from '../types';

const TIMER = 0;
const PHASE = 1;
const TURN = 2;
const LEFT = 3;
const DEG = Math.PI / 180;

export function finaleBossInit(e: Enemy, s: number, interval: number, w: AiWorld): void {
  e.ai[s + TIMER] = w.aiRng.int(Math.min(40, interval), interval);
  e.ai[s + PHASE] = 0;
  e.ai[s + TURN] = 0;
  e.ai[s + LEFT] = 0;
}

// ---------------------------------------------------------------- rewindShot

export function rewindShotUpdate(e: Enemy, d: RewindShotDef, s: number, w: AiWorld): void {
  const a = e.ai;
  if (a[s + PHASE] === 0) {
    if ((a[s + TIMER] as number) > 0) a[s + TIMER]! -= 1;
    if ((a[s + TIMER] as number) > 0 || e.busy !== 0 || !w.targetOf(e).alive) return;
    a[s + PHASE] = 1;
    beginTell(e, s, d.tell, w);
    return;
  }
  e.state = 'rewind:tell';
  if (!tickTell(e, s, d.tell)) return;
  const t = w.targetOf(e);
  const turn = (a[s + TURN] as number) * DEG;
  const n = d.count;
  for (let i = 0; i < n; i++) {
    let angle: number;
    if (d.pattern === 'ring') angle = turn + (i / n) * Math.PI * 2;
    else {
      const arc = (d.arcDeg ?? 0) * DEG;
      angle = Math.atan2(t.y - e.y, t.x - e.x) + (n > 1 ? arc * (i / (n - 1) - 0.5) : 0);
    }
    const shot = w.fireEnemyShot(e, angle, d.speed, d.color);
    if (!shot) break;
    w.rewindShot(shot, d.outSteps, d.holdSteps);
  }
  a[s + TURN] = ((a[s + TURN] as number) + (d.spinDeg ?? 0)) % 360;
  w.emitAttack(e, 'rewind');
  e.busy = 0;
  a[s + PHASE] = 0;
  a[s + TIMER] = Math.max(1, d.interval - d.tell.steps);
}

// ---------------------------------------------------------------- mirrorVolley

/**
 * Wick's own volley, aimed back at him: a burst of volleys as fast as Wick fires (times `rateMult`), then a
 * rest. Runs beside the boss's other attacks, but never during one of their warnings.
 */
export function mirrorVolleyUpdate(e: Enemy, d: MirrorVolleyDef, s: number, w: AiWorld): void {
  const a = e.ai;
  if ((a[s + TIMER] as number) > 0) a[s + TIMER]! -= 1;
  if ((a[s + TIMER] as number) > 0 || e.busy !== 0 || e.freeze > 0) return;
  const t = w.targetOf(e);
  if (!t.alive) return;
  if ((a[s + LEFT] as number) <= 0) a[s + LEFT] = d.burst;
  e.state = 'mirror:fire';
  w.fireMirrorVolley(e, Math.atan2(t.y - e.y, t.x - e.x), d.speedMult, d.color);
  w.emitAttack(e, 'mirrorVolley');
  a[s + LEFT]! -= 1;
  const period = Math.max(1, Math.round(w.playerFirePeriod() * d.rateMult));
  a[s + TIMER] = (a[s + LEFT] as number) > 0 ? period : period + d.restSteps;
}
