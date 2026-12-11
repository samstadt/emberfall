/**
 * Obstacles and hazards (PROMPT.md §2, §14). Obstacles are collision tiles: crates and urns break to
 * shots, oil barrels explode, marked rocks and bookshelves need a flare, bells ring. Hazards are template
 * points with a fixed cycle (so they're readable and replays stay exact): pistons, steam vents and leaks.
 * Floor tiles: spikes (half a heart), conveyors (push) and ink (slow). Flight ignores spikes, conveyors
 * and ink (§6).
 */
import type { HazardKind } from '../schema/types';
import type { World } from './world';
import {
  CONVEYOR_DIR,
  MASK_ENEMY,
  MASK_PLAYER,
  SHOT_BREAKABLE,
  TILE_BARREL,
  TILE_BELL,
  TILE_CRATE,
  TILE_LANTERN,
  TILE_FLOOR,
  TILE_MARKED,
  TILE_ROCK,
  TILE_SPIKES,
  TILE_URN,
  enemyMask,
} from './roomLoader';
import { circleOverlapsBox } from './collision';

export interface Hazard {
  kind: HazardKind;
  /** Room tile. */
  tx: number;
  ty: number;
  x: number;
  y: number;
  /** Steps into its cycle (offset by the template's `offset`). */
  t: number;
  period: number;
  /** A boss drives it (the Gearwright's pistons): it only fires when told to. */
  manual: boolean;
  /** Manual pistons: steps left of the hiss, then of the slam. */
  cue: number;
}

export type HazardPhase = 'idle' | 'tell' | 'active';

/** Builds the live room's hazards from its template. */
export function buildHazards(w: World): Hazard[] {
  const out: Hazard[] = [];
  const T = w.room.tile;
  const hz = w.tuning.hazards;
  for (const ob of w.room.template.objects) {
    if (ob.type !== 'hazard' || !ob.hazard) continue;
    const period =
      ob.hazard === 'piston'
        ? hz.piston.periodSteps
        : ob.hazard === 'steam_vent'
          ? hz.steamVent.periodSteps
          : hz.leak.periodSteps;
    out.push({
      kind: ob.hazard,
      tx: ob.tx + 1,
      ty: ob.ty + 1,
      x: (ob.tx + 1.5) * T,
      y: (ob.ty + 1.5) * T,
      t: Math.floor((ob.offset ?? 0) * period),
      period,
      manual: false,
      cue: 0,
    });
  }
  return out;
}

/** Where a hazard is in its cycle. */
export function hazardPhase(w: World, h: Hazard): HazardPhase {
  const hz = w.tuning.hazards;
  if (h.kind === 'piston') {
    const p = hz.piston;
    if (h.manual) return h.cue > p.upSteps ? 'tell' : h.cue > 0 ? 'active' : 'idle';
    const t = h.t % h.period;
    if (t >= h.period - p.upSteps) return 'active';
    if (t >= h.period - p.upSteps - p.hissSteps) return 'tell';
    return 'idle';
  }
  if (h.kind === 'steam_vent') {
    const v = hz.steamVent;
    const t = h.t % h.period;
    if (t >= h.period - v.burstSteps) return 'active';
    if (t >= h.period - v.burstSteps - v.tellSteps) return 'tell';
    return 'idle';
  }
  const l = hz.leak;
  const t = h.t % h.period;
  return t >= h.period - l.dripSteps ? 'tell' : 'idle';
}

/** A boss fires a piston: hiss, then slam. */
export function cuePiston(w: World, h: Hazard): void {
  const p = w.tuning.hazards.piston;
  h.manual = true;
  h.cue = p.hissSteps + p.upSteps;
}

/** One step of every hazard and floor tile. Runs after enemies move. */
/**
 * The Pair's second flame against the room's ground: active pistons, steam, spikes and conveyors. World runs it
 * with that flame in `player` (asTwin); the first flame meets the same things inside updateTerrain.
 */
export function hazardsHurt(w: World): void {
  const room = w.room;
  const T = room.tile;
  const tz = w.tuning;
  const p = w.player;
  if (p.state !== 'alive') return;
  for (const h of w.hazards) {
    if (hazardPhase(w, h) !== 'active') continue;
    if (h.kind === 'piston' && circleOverlapsBox(p.x, p.y, p.radius - 1, h.tx * T, h.ty * T, T, T))
      w.hurtPlayer(tz.hazards.piston.halves, 'a piston', h.x, h.y);
    else if (
      h.kind === 'steam_vent' &&
      Math.hypot(p.x - h.x, p.y - h.y) < tz.hazards.steamVent.radiusTiles * T + p.radius - 2
    )
      w.hurtPlayer(tz.hazards.steamVent.halves, 'steam', h.x, h.y);
  }
  if (w.canFly || p.dash > 0 || p.state !== 'alive') return;
  const tile = room.tileAtPoint(p.x, p.y);
  if (tile === TILE_SPIKES) w.hurtPlayer(tz.terrain.spikeHalves, 'spikes', p.x, p.y);
  const dir = CONVEYOR_DIR[tile];
  if (dir) {
    p.x += (dir[0] * tz.terrain.conveyorSpeed) / w.hz;
    p.y += (dir[1] * tz.terrain.conveyorSpeed) / w.hz;
    room.resolveCircle(p, p.radius, MASK_PLAYER);
  }
}

export function updateTerrain(w: World): void {
  const room = w.room;
  const T = room.tile;
  const tz = w.tuning;
  const p = w.player;
  const alive = p.state === 'alive';
  const flying = w.canFly || p.dash > 0;

  // Leaks dry up.
  const wet = room.wet;
  for (let i = 0; i < wet.length; i++) if (wet[i]! > 0) wet[i]!--;
  // Ink trails fade.
  const inked = room.inked;
  for (let i = 0; i < inked.length; i++) if (inked[i]! > 0) inked[i]!--;

  for (const h of w.hazards) {
    const before = hazardPhase(w, h);
    if (h.manual) {
      if (h.cue > 0) h.cue--;
    } else h.t++;
    const phase = hazardPhase(w, h);
    if (h.kind === 'piston' && phase === 'active') {
      if (before !== 'active') w.bus.emit('pistonSlam', { x: h.x, y: h.y });
      const x0 = h.tx * T;
      const y0 = h.ty * T;
      if (alive && circleOverlapsBox(p.x, p.y, p.radius - 1, x0, y0, T, T))
        w.hurtPlayer(tz.hazards.piston.halves, 'a piston', h.x, h.y);
      if (before !== 'active')
        for (const e of w.enemies.items) {
          if (!e.active || e.dying >= 0 || e.hidden || e.def.flying || e.def.boss) continue;
          if (circleOverlapsBox(e.x, e.y, e.radius - 1, x0, y0, T, T))
            w.dealDamage(e, tz.hazards.piston.enemyDamage, 0, 0, 0);
        }
    } else if (h.kind === 'steam_vent' && phase === 'active') {
      const r = tz.hazards.steamVent.radiusTiles * T;
      if (before !== 'active') w.bus.emit('steamBurst', { x: h.x, y: h.y, radius: r });
      if (alive && Math.hypot(p.x - h.x, p.y - h.y) < r + p.radius - 2)
        w.hurtPlayer(tz.hazards.steamVent.halves, 'steam', h.x, h.y);
    } else if (h.kind === 'leak' && before === 'tell' && phase === 'idle') {
      // The drop lands: a puddle on the floor around the leak.
      const l = tz.hazards.leak;
      const r = l.radiusTiles;
      w.bus.emit('leakDrip', { x: h.x, y: h.y });
      for (let ty = Math.floor(h.ty - r); ty <= Math.ceil(h.ty + r); ty++)
        for (let tx = Math.floor(h.tx - r); tx <= Math.ceil(h.tx + r); tx++) {
          if (Math.hypot(tx - h.tx, ty - h.ty) > r || room.at(tx, ty) !== TILE_FLOOR) continue;
          wet[ty * room.cols + tx] = l.wetSteps;
        }
    }
  }

  // Spikes and conveyors under Wick.
  if (alive && !flying) {
    const tile = room.tileAtPoint(p.x, p.y);
    if (tile === TILE_SPIKES) w.hurtPlayer(tz.terrain.spikeHalves, 'spikes', p.x, p.y);
    const dir = CONVEYOR_DIR[tile];
    if (dir) {
      p.x += (dir[0] * tz.terrain.conveyorSpeed) / w.hz;
      p.y += (dir[1] * tz.terrain.conveyorSpeed) / w.hz;
      room.resolveCircle(p, p.radius, MASK_PLAYER);
    }
  }
  // Conveyors carry walking enemies and pickups on the ground too.
  for (const e of w.enemies.items) {
    if (!e.active || e.dying >= 0 || e.hidden || e.def.flying || e.def.anchored || e.airborne) continue;
    const dir = CONVEYOR_DIR[room.tileAtPoint(e.x, e.y)];
    if (!dir) continue;
    e.x += (dir[0] * tz.terrain.conveyorSpeed) / w.hz;
    e.y += (dir[1] * tz.terrain.conveyorSpeed) / w.hz;
    room.resolveCircle(e, e.radius, enemyMask(e.def));
  }
  for (const pk of w.pickups.items) {
    if (!pk.active || pk.price > 0 || pk.z > 0) continue;
    const dir = CONVEYOR_DIR[room.tileAtPoint(pk.x, pk.y)];
    if (!dir) continue;
    pk.x += (dir[0] * tz.terrain.conveyorSpeed) / w.hz;
    pk.y += (dir[1] * tz.terrain.conveyorSpeed) / w.hz;
    room.resolveCircle(pk, w.tuning.pickups.radius, MASK_ENEMY);
  }

  // Barrels set off by a blast go off a moment later, so chains read.
  if (w.blasts.length) {
    const due = w.blasts;
    w.blasts = [];
    for (const b of due) {
      if (--b.fuse > 0) w.blasts.push(b);
      else w.explode(b.x, b.y);
    }
  }
}

/**
 * A player shot hit an obstacle tile (room tile index): crates take a hit, urns break, barrels blow up,
 * bells ring. Returns true if something happened.
 */
export function shotHitsObstacle(w: World, index: number): boolean {
  const room = w.room;
  const tx = index % room.cols;
  const ty = Math.floor(index / room.cols);
  const tile = room.at(tx, ty);
  const T = room.tile;
  const cx = (tx + 0.5) * T;
  const cy = (ty + 0.5) * T;
  if (tile === TILE_BELL) {
    if (w.runSteps - w.bellRungAt < w.hz / 2) return false;
    w.bellRungAt = w.runSteps;
    room.revealed = true;
    w.roomState.revealed = true;
    w.bus.emit('bellTileRung', { x: cx, y: cy });
    return true;
  }
  if (tile === TILE_LANTERN) {
    // Lit for the rest of the room (§2); the Glowmaw's last phase puts them out for good.
    if (room.doused || room.lit.has(index)) return false;
    room.lit.add(index);
    w.roomState.lit.push(index);
    w.bus.emit('lanternLit', { x: cx, y: cy });
    return true;
  }
  if (!(SHOT_BREAKABLE & (1 << tile))) return false;
  if (tile === TILE_CRATE) {
    const left = (room.obstacleHp.get(index) ?? w.tuning.obstacles.crateHits) - 1;
    if (left > 0) {
      room.obstacleHp.set(index, left);
      w.bus.emit('obstacleHit', { x: cx, y: cy });
      return true;
    }
  }
  breakObstacle(w, tx, ty);
  return true;
}

/** An obstacle breaks (shot, flare or blast): it becomes floor and may drop something. */
export function breakObstacle(w: World, tx: number, ty: number): void {
  const room = w.room;
  const tile = room.at(tx, ty);
  if (!room.breakTile(tx, ty)) return;
  const T = room.tile;
  const cx = (tx + 0.5) * T;
  const cy = (ty + 0.5) * T;
  w.roomState.brokenTiles.push(ty * room.cols + tx);
  const o = w.tuning.obstacles;
  if (tile === TILE_ROCK) {
    w.bus.emit('rockBroken', { x: cx, y: cy });
    if (w.dropRng.chance(w.tuning.drops.rockPickupChance)) w.dropFromTable('rock', cx, cy);
  } else {
    w.bus.emit('obstacleBroken', { x: cx, y: cy, tile });
    const hidden = w.tutorial?.rooms[w.roomIndex]?.hidden;
    if (tile === TILE_MARKED && hidden) w.spawnPickup(hidden, cx, cy);
    else if (tile === TILE_MARKED) w.dropFromTable('marked_rock', cx, cy);
    else if (tile === TILE_CRATE && w.dropRng.chance(o.crateDropChance)) w.dropFromTable('crate', cx, cy);
    else if (tile === TILE_URN && w.dropRng.chance(o.urnDropChance)) w.dropFromTable('urn', cx, cy);
    else if (tile === TILE_BARREL) w.blasts.push({ x: cx, y: cy, fuse: o.barrelFuseSteps });
  }
  w.bus.emit('roomChanged', { index: w.roomIndex });
}
