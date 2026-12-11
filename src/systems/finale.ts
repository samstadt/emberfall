/**
 * The finale (§19, the Undertow in the Great Lantern): water hands, whirlpools, the water rising over the
 * arena's edges, the foam that marks a wave's gap, and the Great Lantern Wick lights. The Undertow's
 * behaviours (ai/boss/undertow.ts) start these; this file runs them every step. Every room has one (empty
 * outside the finale), so the boss also works in a test arena.
 */
import type { LanternRiteDef, Side } from '../schema/types';
import { MASK_ENEMY, MASK_PLAYER, TILE_DEEP } from './roomLoader';
import type { World } from './world';

export interface WaterHand {
  x: number;
  y: number;
  /** Steps of ripple left (the tell), then steps up. */
  ripple: number;
  rippleTotal: number;
  up: number;
  r: number;
}

export interface Whirlpool {
  x: number;
  y: number;
  life: number;
  total: number;
  r: number;
  pull: number;
}

/** The foam over a wave's gap: drawn only, it moves with the wave. */
export interface Foam {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Half the gap's width, across the wave's travel. */
  half: number;
  life: number;
}

/** A wave about to come: its edge and gap, shown during the Undertow's tell. */
export interface WaveWarning {
  side: Side;
  /** Gap centre along the edge (px) and half its width. */
  at: number;
  half: number;
  steps: number;
  total: number;
}

export class Finale {
  /** The Great Lantern's middle (px), if this room has one. */
  lantern: { x: number; y: number } | null = null;
  /** Steps Wick has stood on it, toward the goal. */
  progress = 0;
  goal = 0;
  lit = false;
  /** The rite under way, and the boss it shields until the Lantern burns. */
  rite: { def: LanternRiteDef; boss: number } | null = null;
  hands: WaterHand[] = [];
  whirls: Whirlpool[] = [];
  foam: Foam[] = [];
  wave: WaveWarning | null = null;
  /** An edge about to flood: ripples along it. */
  riseWarning: { side: Side; steps: number; total: number } | null = null;
  /** Tiles the water took, with what they were. */
  readonly risen = new Map<number, number>();

  reset(lantern: { x: number; y: number } | null): void {
    this.lantern = lantern;
    this.progress = this.goal = 0;
    this.lit = false;
    this.rite = null;
    this.hands.length = 0;
    this.whirls.length = 0;
    this.foam.length = 0;
    this.wave = null;
    this.riseWarning = null;
    this.risen.clear();
  }

  /** True while the rite shields this enemy: it can't be hurt until the Lantern burns. */
  shields(id: number): boolean {
    return this.rite !== null && this.rite.boss === id && !this.lit;
  }

  /** The water goes back down: every tile it took is what it was. */
  recede(tiles: Uint8Array): void {
    for (const [i, code] of this.risen) tiles[i] = code;
    this.risen.clear();
    this.riseWarning = null;
  }
}

/** The open floor of the first line in from that side's wall that the water hasn't taken yet. */
export function edgeTiles(w: World, side: Side): number[] {
  const room = w.room;
  const out: number[] = [];
  const keep = (tx: number, ty: number): void => {
    if (room.isOpenFloor(tx, ty)) out.push(ty * room.cols + tx);
  };
  if (side === 'N' || side === 'S') {
    // The first row in from that wall that still has floor.
    for (let k = 1; k < room.rows - 1; k++) {
      const ty = side === 'N' ? k : room.rows - 1 - k;
      for (let tx = 1; tx < room.cols - 1; tx++) keep(tx, ty);
      if (out.length) break;
    }
  } else {
    for (let k = 1; k < room.cols - 1; k++) {
      const tx = side === 'W' ? k : room.cols - 1 - k;
      for (let ty = 1; ty < room.rows - 1; ty++) keep(tx, ty);
      if (out.length) break;
    }
  }
  return out;
}

/** The water takes an edge of the arena: Wick and walking enemies standing there are pushed inward. */
export function floodEdge(w: World, side: Side): void {
  const room = w.room;
  const T = room.tile;
  const f = w.finale;
  const tiles = edgeTiles(w, side);
  if (!tiles.length) return;
  for (const i of tiles) {
    f.risen.set(i, room.tiles[i]!);
    room.tiles[i] = TILE_DEEP;
  }
  const inward = (o: { x: number; y: number }, r: number, mask: number): void => {
    if (!room.circleHits(o.x, o.y, r - 0.5, mask)) return;
    const dx = side === 'W' ? 1 : side === 'E' ? -1 : 0;
    const dy = side === 'N' ? 1 : side === 'S' ? -1 : 0;
    for (let k = 0; k < 4 && room.circleHits(o.x, o.y, r - 0.5, mask); k++) {
      o.x += dx * T * 0.5;
      o.y += dy * T * 0.5;
    }
    room.resolveCircle(o, r, mask);
  };
  inward(w.player, w.player.radius, MASK_PLAYER);
  for (const e of w.enemies.items)
    if (e.active && !e.def.flying && !e.def.ghost && e.dying < 0) inward(e, e.radius, MASK_ENEMY);
  w.bus.emit('waterRose', { side });
}

/** The Lantern burns: the water goes back down and the whirlpools go. */
export function lightGreatLantern(w: World): void {
  const f = w.finale;
  if (f.lit) return;
  f.lit = true;
  f.progress = f.goal;
  f.recede(w.room.tiles);
  f.whirls.length = 0;
  const boss = f.rite && w.enemies.items.find((e) => e.active && e.id === f.rite!.boss);
  if (boss) boss.takenMult = f.rite!.def.damageMult;
  const at = f.lantern ?? { x: w.room.width / 2, y: w.room.height / 2 };
  w.bus.emit('greatLanternLit', { x: at.x, y: at.y });
}

/** One step of the finale's effects. Runs after enemies move. */
export function updateFinale(w: World): void {
  const f = w.finale;
  const p = w.player;
  const T = w.room.tile;
  const flying = w.canFly || p.dash > 0;
  // The wave and rise warnings follow the Undertow's own tells (ai/boss/undertow.ts), so a stun or a phase
  // change can't leave one showing for an attack that never comes, or end one early.

  // The rite runs here, not in the boss's AI, so stunning or scaring the Undertow can't pause or skip it.
  // It starts when the phase-change pause is over, as the Undertow's attacks do.
  const riteBoss = f.rite && !f.lit ? w.enemies.items.find((e) => e.active && e.id === f.rite!.boss) : null;
  if (f.rite && !f.lit && !(riteBoss && riteBoss.invuln > 0)) {
    const d = f.rite.def;
    const at = f.lantern ?? { x: w.room.width / 2, y: w.room.height / 2 };
    const on = p.state === 'alive' && Math.hypot(p.x - at.x, p.y - at.y) < d.radiusTiles * T;
    f.progress = on ? f.progress + 1 : Math.max(0, f.progress - d.decay);
    if (f.progress >= d.standSteps) lightGreatLantern(w);
  }

  for (let i = f.hands.length - 1; i >= 0; i--) {
    const h = f.hands[i]!;
    if (h.ripple > 0) {
      if (--h.ripple === 0) w.bus.emit('handRose', { x: h.x, y: h.y });
      continue;
    }
    if (p.state === 'alive' && Math.hypot(p.x - h.x, p.y - h.y) < h.r + p.radius - 1)
      w.hurtPlayer(w.contactHalves, 'the Undertow', h.x, h.y);
    if (--h.up <= 0) f.hands.splice(i, 1);
  }

  const eye = w.tuning.finale.eyeTiles * T;
  for (let i = f.whirls.length - 1; i >= 0; i--) {
    const wp = f.whirls[i]!;
    if (--wp.life <= 0) {
      f.whirls.splice(i, 1);
      continue;
    }
    // Checked again for each one: a hand may have just put Wick down.
    if (p.state !== 'alive' || flying) continue;
    const dx = wp.x - p.x;
    const dy = wp.y - p.y;
    const d = Math.hypot(dx, dy);
    if (d < wp.r && d > 0.5) {
      // Stronger near the middle.
      const pull = (wp.pull * (1 - d / wp.r)) / w.hz;
      p.x += (dx / d) * Math.min(pull, d);
      p.y += (dy / d) * Math.min(pull, d);
      w.room.resolveCircle(p, p.radius, MASK_PLAYER);
    }
    if (d < eye + p.radius - 2) w.hurtPlayer(w.contactHalves, 'a whirlpool', wp.x, wp.y);
  }

  for (let i = f.foam.length - 1; i >= 0; i--) {
    const fm = f.foam[i]!;
    fm.x += fm.vx / w.hz;
    fm.y += fm.vy / w.hz;
    if (--fm.life <= 0) f.foam.splice(i, 1);
  }
}
