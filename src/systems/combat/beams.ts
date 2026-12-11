/**
 * The beam weapon (Smolder). Hold to charge (1.2 s × 2.7 / Fire Rate), release to fire. A beam lasts
 * tuning.weapons.beam.lifeSteps and deals Damage × 3 every tickSteps to everything along it. Walls stop it
 * (rocks too, unless spectral). Homing bends it toward the nearest enemy; split branches smaller beams off
 * the first enemy each beam hits; multiplicity fires several beams across the spread.
 */
import { BEAM_MAX_POINTS, type Beam } from '../../entities/beam';
import type { Enemy } from '../../entities/enemy';
import { shieldBehavior } from '../ai';
import { shieldBlocks } from '../ai/archive';
import { MASK_SHOT, MASK_SPECTRAL, SHOT_INTERACT } from '../roomLoader';
import { shotHitsObstacle } from '../terrain';
import type { World } from '../world';
import type { ShotSpec } from './hooks';
import { applyOnHitStatus, shotBlast } from './shots';

export const MAX_BEAMS = 32;

/** Steps of charge a full beam needs at the current Fire Rate. */
export function beamChargeSteps(w: World): number {
  const b = w.tuning.weapons.beam;
  return Math.max(1, Math.round(b.chargeSeconds * w.hz * (w.character.stats.fireRate / w.stats.fireRate)));
}

function makeBeam(
  w: World,
  angle: number,
  offset: number,
  damage: number,
  length: number,
  big: boolean,
): Beam {
  const bt = w.tuning.weapons.beam;
  return {
    angle,
    offset,
    branch: false,
    ox: 0,
    oy: 0,
    length,
    damage,
    width: bt.widthPx * (big ? bt.bigWidthMult : 1),
    steps: bt.lifeSteps,
    total: bt.lifeSteps,
    tick: 0,
    pts: new Float32Array(BEAM_MAX_POINTS * 2),
    n: 0,
    branched: new Set(),
    endDone: false,
    color: w.loadout.color,
    big,
    blockTile: -1,
  };
}

export function fireBeams(w: World, specs: readonly ShotSpec[]): void {
  const bt = w.tuning.weapons.beam;
  const length = (w.stats.range + w.loadout.rangeBonus) * w.tuning.tileSize;
  for (const sp of specs) {
    if (w.beams.length >= MAX_BEAMS) break;
    w.beams.push(makeBeam(w, sp.angle, sp.offset, sp.damage * bt.damageMult, length, sp.big));
  }
  w.bus.emit('beamFired', { x: w.player.x, y: w.player.y, count: specs.length });
}

function nearest(w: World, x: number, y: number, range: number): Enemy | null {
  let best: Enemy | null = null;
  let bd = range;
  for (const e of w.enemies.items) {
    if (!e.active || e.dying >= 0 || e.hidden || e.charm > 0) continue;
    const d = Math.hypot(e.x - x, e.y - y);
    if (d < bd) {
      bd = d;
      best = e;
    }
  }
  return best;
}

/** Recomputes the beam's path: straight, or bending toward the nearest enemy, until a wall or its length. */
function trace(w: World, b: Beam): void {
  const bt = w.tuning.weapons.beam;
  const m = w.loadout.mods;
  const p = w.player;
  let x: number;
  let y: number;
  if (b.branch) {
    x = b.ox;
    y = b.oy;
  } else {
    // Parallel beams start side by side.
    x = p.x - Math.sin(b.angle) * b.offset + Math.cos(b.angle) * w.tuning.shots.spawnOffset;
    y = p.y + Math.cos(b.angle) * b.offset + Math.sin(b.angle) * w.tuning.shots.spawnOffset;
  }
  let a = b.angle;
  const seg = bt.segmentPx;
  const turn = (bt.homingTurnDeg * Math.PI) / 180;
  const mask = m.spectral ? MASK_SPECTRAL : MASK_SHOT;
  const maxPts = Math.min(BEAM_MAX_POINTS, Math.ceil(b.length / seg) + 1);
  b.pts[0] = x;
  b.pts[1] = y;
  b.n = 1;
  b.blockTile = -1;
  let travelled = 0;
  while (b.n < maxPts && travelled < b.length) {
    if (m.homing) {
      const e = nearest(w, x, y, m.homing.range);
      if (e) {
        let d = Math.atan2(e.y - y, e.x - x) - a;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        a += Math.max(-turn, Math.min(turn, d));
      }
    }
    const step = Math.min(seg, b.length - travelled);
    // (x, y) is the beam's centre line; a corkscrew draws each point off it but never moves the line itself.
    const nx = x + Math.cos(a) * step;
    const ny = y + Math.sin(a) * step;
    let px = nx;
    let py = ny;
    if (m.spiral) {
      const k = (Math.PI * 2 * (travelled + step)) / (m.spiral.period * bt.spiralPeriodMult);
      const off = m.spiral.amp * bt.spiralAmpMult * Math.sin(k);
      px += -Math.sin(a) * off;
      py += Math.cos(a) * off;
    }
    if (w.room.circleHits(px, py, 1, mask)) {
      b.blockTile = w.room.firstTileHit(px, py, 1, mask & SHOT_INTERACT);
      break;
    }
    x = nx;
    y = ny;
    travelled += step;
    b.pts[b.n * 2] = px;
    b.pts[b.n * 2 + 1] = py;
    b.n++;
  }
}

/** Distance from (px, py) to segment (ax, ay)–(bx, by). */
function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

export function beamTouches(b: Beam, x: number, y: number, r: number): boolean {
  for (let i = 0; i + 1 < b.n; i++) {
    if (
      segDist(x, y, b.pts[i * 2]!, b.pts[i * 2 + 1]!, b.pts[i * 2 + 2]!, b.pts[i * 2 + 3]!) <
      r + b.width / 2
    )
      return true;
  }
  return false;
}

export function updateBeams(w: World): void {
  if (w.beams.length === 0) return;
  const bt = w.tuning.weapons.beam;
  const m = w.loadout.mods;
  const keep: Beam[] = [];
  // Iterate over a copy: branches added this step start next step.
  const list = w.beams.slice();
  for (const b of list) {
    trace(w, b);
    if (--b.tick <= 0) {
      b.tick = bt.tickSteps;
      if (b.blockTile >= 0) shotHitsObstacle(w, b.blockTile);
      let firstHit: Enemy | null = null;
      for (const e of w.enemies.items) {
        if (!e.active || e.dying >= 0 || e.hidden || e.charm > 0) continue;
        // A branch starts inside the enemy it split from; that enemy already took the parent beam.
        if (b.branch && b.branched.has(e.id)) continue;
        if (!beamTouches(b, e.x, e.y - e.z * 0.5, e.radius)) continue;
        // Lampjack's shield soaks a beam from the front.
        const shield = shieldBehavior(e);
        if (shield && shieldBlocks(e, shield, Math.cos(b.angle), Math.sin(b.angle))) {
          w.bus.emit('shieldBlock', { x: e.x, y: e.y });
          continue;
        }
        firstHit ??= e;
        const ctx = w.hooks.run('onShotHit', { shot: null, enemy: e, damage: b.damage });
        applyOnHitStatus(w, m, e, b.damage);
        const dx = Math.cos(b.angle);
        const dy = Math.sin(b.angle);
        w.bus.emit('shotHit', { x: e.x, y: e.y, damage: ctx.damage, owner: 'player' });
        w.dealDamage(e, ctx.damage, dx, dy, w.tuning.shots.knockback * bt.knockbackMult);
        // Split: smaller beams branch off the first time this beam touches an enemy.
        if (m.split && !b.branch && !b.branched.has(e.id) && w.beams.length < MAX_BEAMS) {
          b.branched.add(e.id);
          const spread = (bt.splitAngleDeg * Math.PI) / 180;
          const n = Math.max(m.split.count, bt.splitCount);
          for (let i = 0; i < n && w.beams.length < MAX_BEAMS; i++) {
            const f = n > 1 ? i / (n - 1) - 0.5 : 0.5;
            const br = makeBeam(
              w,
              b.angle + spread * f * 2,
              0,
              b.damage * bt.splitDamageMult,
              b.length * bt.splitLengthMult,
              false,
            );
            br.branch = true;
            br.ox = e.x;
            br.oy = e.y;
            br.steps = br.total = Math.max(1, b.steps);
            br.branched.add(e.id);
            w.beams.push(br);
          }
        }
      }
      // End-point effects happen once per beam, on its first tick.
      if (!b.endDone && !b.branch) {
        b.endDone = true;
        const ex = b.pts[(b.n - 1) * 2]!;
        const ey = b.pts[(b.n - 1) * 2 + 1]!;
        if (m.explode)
          shotBlast(
            w,
            null,
            ex,
            ey,
            m.explode.radius,
            b.damage * m.explode.mult,
            w.tuning.shotFx.explodeKnockback,
          );
        if (m.puddle)
          w.addArea(
            'fire',
            ex,
            ey,
            m.puddle.radius,
            m.puddle.steps,
            b.damage * m.puddle.mult,
            m.puddle.tick,
            0,
          );
        if (m.chain && firstHit) {
          let at = firstHit;
          const seen = new Set([at.id]);
          for (let k = 0; k < m.chain.count; k++) {
            let best: Enemy | null = null;
            let bd = m.chain.range;
            for (const e of w.enemies.items) {
              if (!e.active || e.dying >= 0 || e.hidden || e.charm > 0 || seen.has(e.id)) continue;
              const d = Math.hypot(e.x - at.x, e.y - at.y);
              if (d < bd) {
                bd = d;
                best = e;
              }
            }
            if (!best) break;
            seen.add(best.id);
            w.bus.emit('chainZap', { x1: at.x, y1: at.y, x2: best.x, y2: best.y });
            w.dealDamage(best, b.damage * m.chain.mult, 0, 0, 0);
            at = best;
          }
        }
      }
    }
    if (--b.steps > 0) keep.push(b);
  }
  // Keep beams branched this step too.
  for (const b of w.beams) if (!list.includes(b)) keep.push(b);
  w.beams = keep;
}
