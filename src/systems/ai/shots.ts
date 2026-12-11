import type { Enemy } from '../../entities/enemy';
import type { BurstShotDef, RingShotDef } from '../../schema/types';
import type { AiWorld } from './types';

/** Fires `count` shots evenly around the enemy. */
export function ringFire(e: Enemy, d: RingShotDef, w: AiWorld, turnDeg = 0): void {
  const offset = (((d.angleOffsetDeg ?? 0) + turnDeg) * Math.PI) / 180;
  for (let i = 0; i < d.count; i++) {
    w.fireEnemyShot(e, offset + (i / d.count) * Math.PI * 2, d.speed, d.color);
  }
  w.emitAttack(e, 'ring');
}

export function ringInit(e: Enemy, d: RingShotDef, s: number, w: AiWorld): void {
  if (d.on === 'interval') e.ai[s] = w.aiRng.int(30, Math.max(30, d.interval ?? 60));
}

/** The ring's interval now: with `hasteTo`, it shrinks as the enemy's HP runs out. */
function ringInterval(e: Enemy, d: RingShotDef): number {
  const base = d.interval ?? 60;
  if (!d.hasteTo) return base;
  const left = Math.max(0, Math.min(1, e.hp / e.maxHp));
  return Math.max(1, Math.round(base * (d.hasteTo + (1 - d.hasteTo) * left)));
}

/** Fires an interval ring; spiralling rings turn a little more each time. */
function fireInterval(e: Enemy, d: RingShotDef, s: number, w: AiWorld): void {
  const n = e.ai[s + 2] as number;
  ringFire(e, d, w, (d.spinDeg ?? 0) * n);
  e.ai[s + 2] = n + 1;
}

/** Interval rings. With a tell, the enemy shows it first. Either way it waits while another attack is under way. */
export function ringUpdate(e: Enemy, d: RingShotDef, s: number, w: AiWorld): void {
  if (d.on !== 'interval') return;
  const a = e.ai;
  if (!d.tell) {
    if ((a[s] as number) > 0) a[s]! -= 1;
    if ((a[s] as number) <= 0 && e.busy === 0) {
      fireInterval(e, d, s, w);
      a[s] = ringInterval(e, d);
    }
    return;
  }
  if (a[s + 1] === 0) {
    if ((a[s] as number) > 0) a[s]! -= 1;
    // Wait while another behavior is warning or mid-attack, so attacks never overlap.
    if ((a[s] as number) <= 0 && e.busy === 0 && w.targetOf(e).alive) {
      e.busy = s + 1;
      a[s + 1] = 1;
      a[s] = d.tell.steps;
      e.tell = d.tell.kind;
      e.tellProgress = 0;
      w.emitTell(e, d.tell.kind);
    }
    return;
  }
  e.state = 'ring:tell';
  a[s]! -= 1;
  e.tellProgress = 1 - (a[s] as number) / d.tell.steps;
  if ((a[s] as number) <= 0) {
    e.tell = '';
    e.tellProgress = 0;
    fireInterval(e, d, s, w);
    e.busy = 0;
    a[s + 1] = 0;
    a[s] = Math.max(1, ringInterval(e, d) - d.tell.steps);
  }
}

const TIMER = 0;
const PHASE = 1;
const LEFT = 2;
const AIM = 3;
const GAP = 4;
const IDLE = 0;
const TELL = 1;
const FIRING = 2;

export function burstInit(e: Enemy, d: BurstShotDef, s: number, w: AiWorld): void {
  e.ai[s + TIMER] = w.aiRng.int(40, Math.max(40, d.interval));
  e.ai[s + PHASE] = IDLE;
}

/** Glow (tell) → lock aim → fire `count` aimed shots `spacing` steps apart. */
export function burstUpdate(e: Enemy, d: BurstShotDef, s: number, w: AiWorld): void {
  const a = e.ai;
  const p = w.targetOf(e);
  const dx = p.x - e.x;
  const dy = p.y - e.y;
  const len = Math.hypot(dx, dy) || 1;
  const phase = a[s + PHASE];
  if (phase === IDLE) {
    if (e.busy === s + 1) e.busy = 0;
    e.state = 'burst:idle';
    e.aimX = dx / len;
    e.aimY = dy / len;
    if ((a[s + TIMER] as number) > 0) a[s + TIMER]! -= 1;
    // Wait while another behavior's attack is under way, so two never overlap.
    if ((a[s + TIMER] as number) <= 0 && p.alive && e.busy === 0) {
      e.busy = s + 1;
      a[s + PHASE] = TELL;
      a[s + TIMER] = d.tell.steps;
      e.tell = d.tell.kind;
      e.tellProgress = 0;
      w.emitTell(e, d.tell.kind);
    }
  } else if (phase === TELL) {
    e.state = 'burst:tell';
    e.aimX = dx / len;
    e.aimY = dy / len;
    a[s + TIMER]! -= 1;
    e.tellProgress = 1 - (a[s + TIMER] as number) / d.tell.steps;
    if ((a[s + TIMER] as number) <= 0) {
      a[s + PHASE] = FIRING;
      a[s + AIM] = Math.atan2(dy, dx);
      a[s + LEFT] = d.count;
      a[s + GAP] = 0;
      e.state = 'burst:fire';
      e.tell = '';
      e.tellProgress = 0;
      w.emitAttack(e, 'burst');
    }
  } else {
    e.state = 'burst:fire';
    a[s + GAP]! -= 1;
    if ((a[s + GAP] as number) <= 0) {
      w.fireEnemyShot(e, a[s + AIM] as number, d.speed, d.color);
      a[s + LEFT]! -= 1;
      a[s + GAP] = d.spacing;
      if ((a[s + LEFT] as number) <= 0) {
        // Still busy for the rest of this step: the last shot just left. Released on the next idle step.
        a[s + PHASE] = IDLE;
        a[s + TIMER] = Math.max(1, d.interval - d.tell.steps - d.count * d.spacing);
      }
    }
  }
}
