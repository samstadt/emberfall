/** Ground patches (fire puddles, soot clouds, the oil fire pool, slowing trails, burning ground). Friendly: never hurt Wick. */
import type { Area, AreaKind } from '../../entities/area';
import type { World } from '../world';
import { applyStatus } from './status';

export function addArea(
  w: World,
  kind: AreaKind,
  x: number,
  y: number,
  radius: number,
  steps: number,
  damage: number,
  tick: number,
  slowSeconds: number,
): Area | null {
  // Shot puddles have their own, smaller limit: a new one replaces the oldest.
  if (kind === 'fire') {
    const max = w.tuning.shotFx.puddleMax;
    if (max <= 0) return null;
    let n = 0;
    for (const a of w.areas) if (a.kind === 'fire') n++;
    if (n >= max)
      w.areas.splice(
        w.areas.findIndex((a) => a.kind === 'fire'),
        1,
      );
  }
  if (w.areas.length >= w.tuning.areas.max) {
    // Full: trails just don't appear. Anything else replaces the oldest trail, or failing that the patch
    // closest to running out, so an Oil Flask pool or Sootborn embers never silently vanish.
    if (kind === 'trail') return null;
    let i = w.areas.findIndex((a) => a.kind === 'trail');
    if (i < 0) {
      i = 0;
      for (let j = 1; j < w.areas.length; j++) if (w.areas[j]!.steps < w.areas[i]!.steps) i = j;
    }
    w.areas.splice(i, 1);
  }
  const a: Area = { kind, x, y, radius, steps, total: steps, damage, tick, timer: tick, slowSeconds };
  w.areas.push(a);
  return a;
}

export function updateAreas(w: World): void {
  if (w.areas.length === 0) return;
  const keep: Area[] = [];
  for (const a of w.areas) {
    const hurt = a.damage > 0 && a.tick > 0 && --a.timer <= 0;
    if (hurt) a.timer = a.tick;
    if (hurt || a.slowSeconds > 0) {
      for (const e of w.enemies.items) {
        if (!e.active || e.dying >= 0 || e.hidden || e.airborne || e.charm > 0) continue;
        if (Math.hypot(e.x - a.x, e.y - a.y) >= a.radius + e.radius) continue;
        if (a.slowSeconds > 0) applyStatus(w, e, 'slow', a.slowSeconds);
        if (hurt) w.dealDamage(e, a.damage, 0, 0, 0);
      }
    }
    if (--a.steps > 0) keep.push(a);
  }
  w.areas = keep;
}
