/**
 * The Undertow's attacks (§19, the finale): waves with a foam-marked gap, water hands under Wick, whirlpools,
 * the water rising over the arena's edges, and the Great Lantern rite. The effects themselves run in
 * systems/finale.ts.
 */
import type { Enemy } from '../../../entities/enemy';
import type {
  HandsDef,
  LanternRiteDef,
  RiseWaterDef,
  Side,
  WaveDef,
  WhirlpoolDef,
} from '../../../schema/types';
import { beginTell, tickTell } from '../movers';
import type { AiWorld } from '../types';

const TIMER = 0;
const PHASE = 1;
const SIDE = 2;
const AT = 3;
const COUNT = 4;
const SIDES: readonly Side[] = ['N', 'E', 'S', 'W'];

export function finaleIntervalInit(e: Enemy, s: number, interval: number, w: AiWorld): void {
  e.ai[s + TIMER] = w.aiRng.int(Math.min(40, interval), interval);
  e.ai[s + PHASE] = 0;
  e.ai[s + COUNT] = 0;
}

function waiting(e: Enemy, s: number, w: AiWorld): boolean {
  const a = e.ai;
  if ((a[s + TIMER] as number) > 0) a[s + TIMER]! -= 1;
  return (a[s + TIMER] as number) > 0 || e.busy !== 0 || !w.targetOf(e).alive;
}

// ---------------------------------------------------------------- wave

/** The edge a wave starts from: the side and the span along it (px). */
function edgeSpan(w: AiWorld, side: Side): { from: number; to: number } {
  const room = w.room;
  const T = room.tile;
  const along = side === 'N' || side === 'S' ? room.width : room.height;
  return { from: T * 1.25, to: along - T * 1.25 };
}

export function waveUpdate(e: Enemy, d: WaveDef, s: number, w: AiWorld): void {
  const a = e.ai;
  const T = w.room.tile;
  if (a[s + PHASE] === 0) {
    if (waiting(e, s, w)) return;
    // Pick the side and the gap now, so the warning can show where the gap will be.
    const side = w.aiRng.int(0, 3);
    const span = edgeSpan(w, SIDES[side]!);
    const half = (d.gapTiles * T) / 2;
    const at = w.aiRng.range(span.from + half, span.to - half);
    a[s + SIDE] = side;
    a[s + AT] = at;
    a[s + PHASE] = 1;
    beginTell(e, s, d.tell, w);
    w.finale.wave = { side: SIDES[side]!, at, half, steps: d.tell.steps, total: d.tell.steps };
    return;
  }
  e.state = 'wave:tell';
  const done = tickTell(e, s, d.tell);
  const warning = w.finale.wave;
  if (warning) warning.steps = a[s + TIMER] as number;
  if (!done) return;
  w.finale.wave = null;
  const room = w.room;
  const side = SIDES[a[s + SIDE] as number]!;
  const at = a[s + AT] as number;
  const half = (d.gapTiles * T) / 2;
  const span = edgeSpan(w, side);
  const horizontal = side === 'W' || side === 'E';
  // The wave starts just inside its wall and travels to the far wall.
  const start = side === 'W' || side === 'N' ? T * 1.5 : (horizontal ? room.width : room.height) - T * 1.5;
  const dir = side === 'W' || side === 'N' ? 1 : -1;
  const vx = horizontal ? dir * d.speed : 0;
  const vy = horizontal ? 0 : dir * d.speed;
  const travel = (horizontal ? room.width : room.height) - T * 3;
  const life = Math.ceil((travel / d.speed) * w.hz);
  for (let k = span.from; k <= span.to + 0.01; k += d.spacingTiles * T) {
    if (Math.abs(k - at) < half) continue;
    const shot = w.fireEnemyShot(e, Math.atan2(vy, vx), 'slow', d.color);
    if (!shot) break;
    shot.x = shot.px = horizontal ? start : k;
    shot.y = shot.py = horizontal ? k : start;
    shot.vx = vx;
    shot.vy = vy;
    shot.life = shot.maxLife = life;
    shot.blockedByObstacles = false;
    shot.big = true;
  }
  w.finale.foam.push({
    x: horizontal ? start : at,
    y: horizontal ? at : start,
    vx,
    vy,
    half,
    life,
  });
  w.emitAttack(e, 'wave');
  e.busy = 0;
  a[s + PHASE] = 0;
  a[s + TIMER] = Math.max(1, d.interval - d.tell.steps);
}

// ---------------------------------------------------------------- hands

/** Hands one after another, each where Wick is when its ripple starts. Runs beside the other attacks. */
export function handsUpdate(e: Enemy, d: HandsDef, s: number, w: AiWorld): void {
  const a = e.ai;
  if (a[s + PHASE] === 0) {
    if ((a[s + TIMER] as number) > 0) a[s + TIMER]! -= 1;
    if ((a[s + TIMER] as number) > 0 || !w.targetOf(e).alive || e.freeze > 0) return;
    a[s + PHASE] = 1;
    a[s + COUNT] = 0;
    a[s + TIMER] = 0;
  }
  // Between hands: the next ripple starts when the last hand has gone down.
  if ((a[s + TIMER] as number) > 0) {
    a[s + TIMER]! -= 1;
    if (a[s + TIMER] === d.upSteps) w.emitAttack(e, 'hand');
    return;
  }
  if ((a[s + COUNT] as number) >= d.count) {
    a[s + PHASE] = 0;
    a[s + TIMER] = Math.max(1, d.interval - d.count * (d.rippleSteps + d.upSteps));
    return;
  }
  const t = w.targetOf(e);
  w.finale.hands.push({
    x: t.x,
    y: t.y,
    ripple: d.rippleSteps,
    rippleTotal: d.rippleSteps,
    up: d.upSteps,
    r: d.radiusTiles * w.room.tile,
  });
  w.emitTell(e, 'ripple');
  a[s + COUNT]! += 1;
  a[s + TIMER] = d.rippleSteps + d.upSteps;
}

// ---------------------------------------------------------------- whirlpool

export function whirlpoolUpdate(e: Enemy, d: WhirlpoolDef, s: number, w: AiWorld): void {
  const a = e.ai;
  if (a[s + PHASE] === 0) {
    if (waiting(e, s, w)) return;
    if (w.finale.whirls.length >= d.max || w.finale.lit) {
      a[s + TIMER] = 30;
      return;
    }
    a[s + PHASE] = 1;
    beginTell(e, s, d.tell, w);
    return;
  }
  e.state = 'whirl:tell';
  if (!tickTell(e, s, d.tell)) return;
  e.busy = 0;
  a[s + PHASE] = 0;
  a[s + TIMER] = Math.max(1, d.interval - d.tell.steps);
  // The Lantern was lit during the tell: the whirlpools are gone for good.
  if (w.finale.lit) return;
  const room = w.room;
  const T = room.tile;
  const p = w.player;
  // An open tile well away from Wick, so it pulls rather than lands on him, and its pull clear of the Great
  // Lantern, so the rite can always be done. No such tile: no whirlpool this time.
  const lantern = w.finale.lantern;
  const r = d.radiusTiles * T;
  let placed = false;
  for (let tries = 0; tries < 40 && !placed; tries++) {
    const tx = w.aiRng.int(2, room.cols - 3);
    const ty = w.aiRng.int(2, room.rows - 3);
    const cx = (tx + 0.5) * T;
    const cy = (ty + 0.5) * T;
    if (!room.isOpenFloor(tx, ty) || Math.hypot(cx - p.x, cy - p.y) < 3 * T) continue;
    if (lantern && Math.hypot(cx - lantern.x, cy - lantern.y) < r + 1.5 * T) continue;
    if (w.finale.whirls.some((o) => Math.hypot(o.x - cx, o.y - cy) < r)) continue;
    w.finale.whirls.push({ x: cx, y: cy, life: d.lifeSteps, total: d.lifeSteps, r, pull: d.pull });
    placed = true;
  }
  if (placed) w.emitAttack(e, 'whirlpool');
}

// ---------------------------------------------------------------- riseWater

export function riseWaterInit(e: Enemy, s: number): void {
  e.ai[s + COUNT] = 0;
  e.ai[s + TIMER] = 0;
}

/** Each edge in turn: ripples along it (the tell), then the water takes it. */
export function riseWaterUpdate(e: Enemy, d: RiseWaterDef, s: number, w: AiWorld): void {
  const a = e.ai;
  const k = a[s + COUNT] as number;
  if (w.finale.lit || k >= d.sides.length * 2 || e.freeze > 0) return;
  if ((a[s + TIMER] as number) > 0) {
    a[s + TIMER]! -= 1;
    // The ripples last exactly as long as this warning, paused when the Undertow is.
    if (w.finale.riseWarning && (k & 1) === 1) w.finale.riseWarning.steps = a[s + TIMER] as number;
    return;
  }
  const side = d.sides[k >> 1]!;
  if ((k & 1) === 0) {
    w.finale.riseWarning = { side, steps: d.warnSteps, total: d.warnSteps };
    w.emitTell(e, 'rise');
    a[s + TIMER] = d.warnSteps;
  } else {
    w.finale.riseWarning = null;
    w.floodEdge(side);
    w.emitAttack(e, 'rise');
    a[s + TIMER] = 20;
  }
  a[s + COUNT] = k + 1;
}

// ---------------------------------------------------------------- lanternRite

/**
 * The scripted moment: until Wick has stood on the Great Lantern long enough, the Undertow can't be hurt.
 * Then the Lantern burns, the water goes back, and the Undertow takes extra damage.
 */
export function lanternRiteInit(e: Enemy, d: LanternRiteDef, w: AiWorld): void {
  const f = w.finale;
  f.rite = { def: d, boss: e.id };
  f.goal = d.standSteps;
  // A later phase that keeps the rite: once the Lantern burns, the extra damage stays.
  if (f.lit) e.takenMult = d.damageMult;
}
