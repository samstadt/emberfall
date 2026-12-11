/**
 * Behaviours for the Archive and the Lantern Well (Milestone 5b): trail (Inkblot), phase (Hollow Choir),
 * aimedShot, frontShield (Lampjack), decoys (the Margin Wraith) and mirror (Wickless).
 */
import type { Enemy } from '../../entities/enemy';
import type {
  AimedShotDef,
  DecoysDef,
  FrontShieldDef,
  MirrorDef,
  PhaseDef,
  TellDef,
  TrailDef,
} from '../../schema/types';
import { beginTell, tickTell } from './movers';
import type { AiWorld } from './types';

const TIMER = 0;
const PHASE = 1;
const A = 2;
const DEG = Math.PI / 180;

/** Waits out the interval, then starts the tell when the enemy is free and fully visible. */
function ready(e: Enemy, s: number, w: AiWorld, d: { tell: TellDef }): boolean {
  const a = e.ai;
  if ((a[s + TIMER] as number) > 0) a[s + TIMER]! -= 1;
  if ((a[s + TIMER] as number) > 0 || e.busy !== 0 || e.hidden || e.fade < 1) return false;
  if (!w.targetOf(e).alive) return false;
  a[s + PHASE] = 1;
  beginTell(e, s, d.tell, w);
  return true;
}

// ---------------------------------------------------------------- trail (Inkblot)

export function trailUpdate(e: Enemy, d: TrailDef, w: AiWorld): void {
  if (!e.airborne && !e.hidden) w.room.stain(e.x, e.y, d.lifeSteps);
}

// ---------------------------------------------------------------- phase (Hollow Choir)

const SHOWN = 0;
const FADING_OUT = 1;
const GONE = 2;
const FADING_IN = 3;

export function phaseInit(e: Enemy, d: PhaseDef, s: number, w: AiWorld): void {
  e.ai[s + PHASE] = SHOWN;
  e.ai[s + TIMER] = w.aiRng.int(30, d.visibleSteps);
}

/** Drifts toward the target through obstacles while it can be seen; fades out and back in. */
export function phaseUpdate(e: Enemy, d: PhaseDef, s: number, w: AiWorld): void {
  const a = e.ai;
  const phase = a[s + PHASE];
  if (phase !== GONE) {
    const t = w.targetOf(e);
    const dx = t.x - e.x;
    const dy = t.y - e.y;
    const len = Math.hypot(dx, dy);
    if (t.alive && len > 1) {
      const sp = e.def.speed * (d.speedScale ?? 1);
      e.vx += (dx / len) * sp;
      e.vy += (dy / len) * sp;
      e.aimX = dx / len;
      e.aimY = dy / len;
    }
  }
  if (phase === SHOWN) {
    e.fade = 1;
    if ((a[s + TIMER] as number) > 0) a[s + TIMER]! -= 1;
    // Never fades out in the middle of its own attack.
    if ((a[s + TIMER] as number) > 0 || e.busy !== 0) return;
    // Starts fading this very step, so no attack later in this step can begin its tell.
    a[s + PHASE] = FADING_OUT;
    a[s + TIMER] = d.fadeSteps - 1;
    e.fade = (d.fadeSteps - 1) / d.fadeSteps;
  } else if (phase === FADING_OUT) {
    e.state = 'phase:out';
    e.fade = Math.max(0, (a[s + TIMER]! -= 1) / d.fadeSteps);
    if ((a[s + TIMER] as number) > 0) return;
    e.hidden = true;
    e.fade = 0;
    a[s + PHASE] = GONE;
    a[s + TIMER] = d.hiddenSteps;
  } else if (phase === GONE) {
    e.state = 'phase:gone';
    if ((a[s + TIMER]! -= 1) > 0) return;
    e.hidden = false;
    a[s + PHASE] = FADING_IN;
    a[s + TIMER] = d.fadeSteps;
  } else {
    e.state = 'phase:in';
    e.fade = 1 - Math.max(0, (a[s + TIMER]! -= 1) / d.fadeSteps);
    if ((a[s + TIMER] as number) > 0) return;
    e.fade = 1;
    a[s + PHASE] = SHOWN;
    a[s + TIMER] = Math.max(1, d.visibleSteps - 2 * d.fadeSteps);
  }
}

// ---------------------------------------------------------------- aimedShot

export function aimedShotInit(e: Enemy, d: AimedShotDef, s: number, w: AiWorld): void {
  e.ai[s + TIMER] = w.aiRng.int(Math.min(40, d.interval), d.interval);
  e.ai[s + PHASE] = 0;
}

export function aimedShotUpdate(e: Enemy, d: AimedShotDef, s: number, w: AiWorld): void {
  const a = e.ai;
  if (a[s + PHASE] === 0) {
    ready(e, s, w, d);
    return;
  }
  e.state = 'aimed:tell';
  const t = w.targetOf(e);
  const aim = Math.atan2(t.y - e.y, t.x - e.x);
  e.aimX = Math.cos(aim);
  e.aimY = Math.sin(aim);
  if (!tickTell(e, s, d.tell)) return;
  const n = d.count ?? 1;
  const spread = (d.spreadDeg ?? 0) * DEG;
  for (let i = 0; i < n; i++) {
    const k = n === 1 ? 0 : i / (n - 1) - 0.5;
    const shot = w.fireEnemyShot(e, aim + k * spread, d.speed, d.color);
    if (!shot) continue;
    shot.homing = ((d.homingDegPerSec ?? 0) * DEG) / w.hz;
    shot.glow = d.glows ?? false;
    if (d.glows) shot.big = true;
    if (d.lifeSteps) shot.life = shot.maxLife = d.lifeSteps;
  }
  w.emitAttack(e, 'aimed');
  e.busy = 0;
  a[s + PHASE] = 0;
  a[s + TIMER] = Math.max(1, d.interval - d.tell.steps);
}

// ---------------------------------------------------------------- frontShield (Lampjack)

/** Turns its shield toward the target, slowly. The World checks the shield when a shot hits. */
export function frontShieldUpdate(e: Enemy, d: FrontShieldDef, w: AiWorld): void {
  const t = w.targetOf(e);
  if (!t.alive) return;
  const want = Math.atan2(t.y - e.y, t.x - e.x);
  let diff = want - e.face;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const step = (d.turnDegPerSec * DEG) / w.hz;
  e.face += Math.max(-step, Math.min(step, diff));
  e.aimX = Math.cos(e.face);
  e.aimY = Math.sin(e.face);
}

/** Would a shot travelling (vx, vy) hit the front of `e`'s shield? */
export function shieldBlocks(e: Enemy, d: FrontShieldDef, vx: number, vy: number): boolean {
  // A shot hits the front when it comes from the way the enemy faces.
  const from = Math.atan2(-vy, -vx);
  let diff = from - e.face;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return Math.abs(diff) <= (d.arcDeg * DEG) / 2;
}

// ---------------------------------------------------------------- decoys (the Margin Wraith)

const WAIT = 0;
const TELL = 1;
const HOLD = 2;

export function decoysInit(e: Enemy, d: DecoysDef, s: number, w: AiWorld): void {
  e.ai[s + TIMER] = w.aiRng.int(Math.min(60, d.interval), d.interval);
  e.ai[s + PHASE] = WAIT;
}

/** Flutters, then it and `count` look-alikes scatter to different spots; only the real one fires. */
export function decoysUpdate(e: Enemy, d: DecoysDef, s: number, w: AiWorld): void {
  const a = e.ai;
  const phase = a[s + PHASE];
  if (phase === WAIT) {
    ready(e, s, w, d);
    return;
  }
  if (phase === TELL) {
    e.state = 'decoys:tell';
    if (!tickTell(e, s, d.tell)) return;
    const room = w.room;
    const T = room.tile;
    const t = w.targetOf(e);
    // Spots spread over the room, away from Wick and from each other.
    const spots: { x: number; y: number }[] = [];
    for (let tries = 0; spots.length < d.count + 1 && tries < 200; tries++) {
      const x = w.aiRng.range(2.5 * T, room.width - 2.5 * T);
      const y = w.aiRng.range(2.5 * T, room.height - 2.5 * T);
      if (Math.hypot(x - t.x, y - t.y) < 3 * T) continue;
      if (spots.some((p) => Math.hypot(p.x - x, p.y - y) < 3 * T)) continue;
      const f = w.freeSpotNear(x, y, e);
      spots.push({ x: f.x, y: f.y });
    }
    const real = w.aiRng.int(0, spots.length - 1);
    spots.forEach((p, i) => {
      if (i === real) {
        e.x = e.px = p.x;
        e.y = e.py = p.y;
        return;
      }
      const m = w.spawnMinion(e, d.into);
      if (m) {
        m.x = m.px = p.x;
        m.y = m.py = p.y;
      }
    });
    w.emitAttack(e, 'decoys');
    e.busy = 0;
    a[s + PHASE] = HOLD;
    a[s + TIMER] = d.holdSteps;
    return;
  }
  e.state = 'decoys:hold';
  if ((a[s + TIMER]! -= 1) > 0) return;
  w.killMinions(e);
  a[s + PHASE] = WAIT;
  a[s + TIMER] = Math.max(1, d.interval - d.tell.steps - d.holdSteps);
}

// ---------------------------------------------------------------- mirror (Wickless)

const DIR_ANGLE = [0, -Math.PI / 2, 0, Math.PI / 2, Math.PI];

/**
 * Keeps to the spot opposite Wick across the room's middle, and fires back the way Wick shot `delaySteps`
 * ago, mirrored (so shooting at it means being shot at a moment later). While shots are on their way it
 * brightens.
 */
export function mirrorUpdate(e: Enemy, d: MirrorDef, s: number, w: AiWorld): void {
  const a = e.ai;
  const p = w.player;
  const room = w.room;
  let mx = room.width - p.x;
  let my = room.height - p.y;
  // Near the middle of the room the mirror point is on top of Wick: keep a distance instead.
  const keep = d.keepTiles * room.tile;
  const ox = mx - p.x;
  const oy = my - p.y;
  const off = Math.hypot(ox, oy);
  if (off < keep) {
    let ux = off > 1 ? ox / off : e.x - p.x;
    let uy = off > 1 ? oy / off : e.y - p.y;
    const ul = Math.hypot(ux, uy);
    if (ul > 1e-6) {
      ux /= ul;
      uy /= ul;
    } else {
      ux = 1;
      uy = 0;
    }
    const m = room.tile * 1.5;
    mx = Math.min(room.width - m, Math.max(m, p.x + ux * keep));
    my = Math.min(room.height - m, Math.max(m, p.y + uy * keep));
  }
  const dx = mx - e.x;
  const dy = my - e.y;
  const len = Math.hypot(dx, dy);
  if (len > 2) {
    const sp = e.def.speed * Math.min(1, len / (room.tile * 2));
    e.vx += (dx / len) * sp;
    e.vy += (dy / len) * sp;
  }
  if (p.state !== 'alive') return;
  // Anything Wick fired in the last `delaySteps` is still to come: that's the tell.
  let pending = false;
  for (let k = 0; k < d.delaySteps && !pending; k += 4) if (w.pastShootDir(k) !== 0) pending = true;
  if (pending && e.tell === '') {
    e.tell = 'brighten';
    w.emitTell(e, 'brighten');
  } else if (!pending && e.tell === 'brighten') e.tell = '';
  if (e.tell === 'brighten') e.tellProgress = 1;
  if ((a[s + TIMER] as number) > 0) {
    a[s + TIMER]! -= 1;
    return;
  }
  const dir = w.pastShootDir(d.delaySteps);
  if (dir === 0) {
    a[s + A] = 0;
    return;
  }
  // Mirrored: the opposite way.
  const ang = (DIR_ANGLE[dir] as number) + Math.PI;
  e.aimX = Math.cos(ang);
  e.aimY = Math.sin(ang);
  const n = d.count ?? 1;
  for (let i = 0; i < n; i++) {
    const off = (i - (n - 1) / 2) * 7;
    const shot = w.fireEnemyShot(e, ang, d.speed, d.color);
    if (!shot) continue;
    shot.x = shot.px = shot.x - Math.sin(ang) * off;
    shot.y = shot.py = shot.y + Math.cos(ang) * off;
  }
  // One attack event per stretch of firing (each stretch has its tell).
  if (a[s + A] === 0) w.emitAttack(e, 'mirror');
  a[s + A] = 1;
  a[s + TIMER] = d.fireEvery;
  e.state = 'mirror:fire';
}
