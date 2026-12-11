/**
 * Active items (§11–§12): one slot, charges by type, and the ten effects.
 *
 * Charge is kept in "units": room charges for room items, steps for timed items. `chargeActive(n)` adds n room
 * charges, or n seconds for a timed item. Overcharge is lost.
 */
import { DIR_X, DIR_Y } from '../../core/input';
import type { ActiveEffect, ItemDef } from '../../schema/types';
import { OWNER_ENEMY } from '../../entities/projectile';
import type { Health, Heart } from '../health';
import type { World } from '../world';
import { throwFlask } from './shots';
import { changeConsumable } from '../consumables';

export interface ActiveSlot {
  item: ItemDef;
  /** Room charges, or steps for timed items. */
  charge: number;
}

/** Hearts and resources when Wick entered a room (Pocket Sundial). */
export interface RoomSnapshot {
  index: number;
  hearts: Heart[];
  /** The Pair's second flame's hearts (missing for everyone else, and in saves from before it). */
  twinHearts?: Heart[];
}

/**
 * Pocket Sundial: health lost since `then` comes back, but rewinding never takes anything away. Containers,
 * ember and soot that items gave since are kept, gilded rims stay as they are now (a burst rim doesn't come
 * back to burst again), and extras that would pass the heart cap are what's left out, never wax.
 */
export function rewindHearts(h: Health, then: readonly Heart[]): void {
  const sum = (kind: Heart['kind']): number => then.reduce((a, x) => a + (x.kind === kind ? x.halves : 0), 0);
  const wax = sum('wax');
  const ember = sum('ember');
  const soot = sum('soot');
  if (wax > h.waxHalves) h.heal(wax - h.waxHalves);
  if (ember > h.emberHalves) h.addEmber(ember - h.emberHalves);
  if (soot > h.sootHalves) h.addSoot(soot - h.sootHalves);
}

export function activeCapacity(w: World, item: ItemDef): number {
  const a = item.active!;
  if (a.charge === 'timed') return Math.round(a.max * w.hz);
  if (a.charge === 'room' || a.charge === 'single') return a.max;
  return 0;
}

export function isReady(w: World, slot: ActiveSlot): boolean {
  const a = slot.item.active!;
  return a.charge === 'none' || slot.charge >= activeCapacity(w, slot.item);
}

/** 0–1 for the HUD. */
export function chargeFraction(w: World, slot: ActiveSlot): number {
  const cap = activeCapacity(w, slot.item);
  return cap <= 0 ? 1 : Math.min(1, slot.charge / cap);
}

/** Can more charge go in (oil pickups are left on the floor otherwise)? */
export function canCharge(w: World): boolean {
  const s = w.inventory.active;
  if (!s) return false;
  const a = s.item.active!;
  if (a.charge === 'none' || a.charge === 'single') return false;
  return s.charge < activeCapacity(w, s.item);
}

export function addCharge(w: World, n: number): number {
  const s = w.inventory.active;
  if (!s) return 0;
  const a = s.item.active!;
  if (a.charge === 'none' || a.charge === 'single') return 0;
  const units = a.charge === 'timed' ? Math.round(n * w.hz) : n;
  const cap = activeCapacity(w, s.item);
  const before = s.charge;
  s.charge = Math.min(cap, s.charge + units);
  if (s.charge !== before) w.bus.emit('activeCharged', { charge: s.charge, max: cap, full: s.charge >= cap });
  return s.charge - before;
}

/** Timed items refill on their own. */
export function tickActive(w: World): void {
  const s = w.inventory.active;
  if (!s || s.item.active!.charge !== 'timed') return;
  const cap = activeCapacity(w, s.item);
  if (s.charge < cap && ++s.charge === cap)
    w.bus.emit('activeCharged', { charge: cap, max: cap, full: true });
}

/** Presses the active button. Returns true if the item did something (and spent its charge). */
export function useActive(w: World): boolean {
  const s = w.inventory.active;
  if (!s) return false;
  if (!isReady(w, s)) {
    w.bus.emit('activeFailed', { reason: 'charging' });
    return false;
  }
  const a = s.item.active!;
  const result = EFFECTS[a.effect](w, a.params);
  if (result !== true) {
    w.bus.emit('activeFailed', { reason: result || 'nothing happened' });
    return false;
  }
  if (a.charge !== 'single' && a.charge !== 'none') s.charge = 0;
  w.bus.emit('activeUsed', { id: s.item.id, effect: a.effect });
  w.hooks.run('onActiveUse', { itemId: s.item.id });
  if (a.charge === 'single') {
    // Used up: its hooks, stats and set count go with it (after its own onActiveUse has run).
    w.inventory.active = null;
    w.afterItemChange();
  }
  return true;
}

/** Gear Reroller and the Pendulum card: every item pedestal here draws again from its pool. Returns how many. */
export function rerollPedestals(w: World): number {
  let n = 0;
  const held = w.inventory.heldIds();
  for (const pd of w.pedestals) {
    if (!pd.itemId) continue;
    // Like a shop roll: nothing already held, and no relic. With nothing left to draw, keep what's there.
    const next = w.itemPools.draw(pd.pool ?? 'treasure', { exclude: held, allowRelic: false });
    if (!next) continue;
    pd.itemId = next;
    pd.charge = -1; // A rerolled active starts full, not with the old item's charge.
    if (pd.price > 0) pd.price = w.shopItemPrice(w.data.items.get(next)!);
    n++;
    w.bus.emit('pedestalSpawned', { x: pd.x, y: pd.y, itemId: next });
  }
  return n;
}

/** true, or why it couldn't be used. */
type ActiveFn = (w: World, p: Record<string, number>) => true | string;

const EFFECTS: Record<ActiveEffect, ActiveFn> = {
  rewind(w) {
    if (!w.roomState.cleared) return 'not while enemies are here';
    const h = w.roomHistory;
    if (h.length < 2) return 'nowhere to go back to';
    h.pop();
    const prev = h.pop()!;
    w.teleportTo(prev.index);
    // enterRoom pushed a fresh snapshot of the room; put back the one from the first time.
    w.roomHistory[w.roomHistory.length - 1] = prev;
    // Gears, flares and keys stay as they are: what they bought is kept, so giving them back would make it free.
    rewindHearts(w.player.health, prev.hearts);
    if (w.twin && prev.twinHearts) rewindHearts(w.twin.health, prev.twinHearts);
    w.recalcStats();
    w.bus.emit('rewound', { to: prev.index });
    return true;
  },
  stunAll(w, p) {
    const steps = Math.round(p['seconds']! * w.hz);
    for (const e of w.enemies.items) {
      // Charmed enemies are on Wick's side for now.
      if (!e.active || e.dying >= 0 || e.hidden || e.charm > 0) continue;
      e.stun = Math.max(e.stun, e.def.boss ? Math.round(steps * w.tuning.status.bossDurationMult) : steps);
      w.dealDamage(e, p['damage']! * w.fixedDamageScale, 0, 0, 0);
    }
    w.bus.emit('bellRung', { x: w.player.x, y: w.player.y });
    return true;
  },
  reroll(w) {
    return rerollPedestals(w) > 0 ? true : 'no items here';
  },
  oilFlask(w, p) {
    const pl = w.player;
    const dir = pl.shooting || pl.facing;
    const a = Math.atan2(DIR_Y[dir] ?? 1, DIR_X[dir] ?? 0);
    return throwFlask(w, a, p['rangeTiles']! * w.tuning.tileSize, p) ? true : 'too many shots';
  },
  snuff(w, p) {
    const th = p['threshold']!;
    for (const e of w.enemies.items) {
      if (!e.active || e.dying >= 0 || e.hidden || e.charm > 0) continue;
      if (e.def.boss) w.dealDamage(e, p['bossDamage']! * w.fixedDamageScale, 0, 0, 0);
      else if (e.hp <= e.maxHp * th) w.dealDamage(e, e.hp, 0, 0, 0);
    }
    w.bus.emit('snuffed', { x: w.player.x, y: w.player.y });
    return true;
  },
  blueprint(w) {
    return changeConsumable(w) ? true : 'nothing to change';
  },
  tallowPact(w, p) {
    if (!w.player.health.spendWax(p['halves']!)) return 'needs wax';
    w.tempStats.push({ damagePoints: p['damagePoints']! });
    w.recalcStats();
    w.bus.emit('playerHurt', {
      x: w.player.x,
      y: w.player.y,
      halves: p['halves']!,
      hpHalves: w.player.health.totalHalves,
      source: 'Tallow Pact',
    });
    if (w.player.health.isDead) w.killPlayer('Tallow Pact');
    return true;
  },
  dash(w, p) {
    const pl = w.player;
    let dx = pl.vx;
    let dy = pl.vy;
    let len = Math.hypot(dx, dy);
    if (len < 1) {
      dx = DIR_X[pl.facing] ?? 0;
      dy = DIR_Y[pl.facing] ?? 1;
      len = Math.hypot(dx, dy) || 1;
    }
    const steps = Math.max(1, p['steps']!);
    const speed = (p['tiles']! * w.tuning.tileSize * w.hz) / steps;
    pl.dash = steps;
    pl.dashVx = (dx / len) * speed;
    pl.dashVy = (dy / len) * speed;
    pl.invuln = Math.max(pl.invuln, steps + w.tuning.actives.dashInvulnExtraSteps);
    w.bus.emit('dashed', { x: pl.x, y: pl.y });
    return true;
  },
  jar(w, p) {
    let n = 0;
    for (const s of w.shots.items) {
      if (!s.active || s.owner !== OWNER_ENEMY) continue;
      w.bus.emit('shotBlocked', { x: s.x, y: s.y });
      w.shots.release(s);
      n++;
    }
    const per = Math.max(1, p['perGear']!);
    w.jarShots += n;
    const gears = Math.floor(w.jarShots / per);
    w.jarShots -= gears * per;
    if (gears > 0) w.inventory.add('gears', gears);
    w.bus.emit('jarCaptured', { shots: n, gears });
    return true;
  },
  ferry(w) {
    if (w.tuning.actives.teleportNeedsCleared && !w.roomState.cleared) return 'not while enemies are here';
    const here = w.currentRoom;
    let best = -1;
    let bd = Infinity;
    for (const r of w.layout.rooms) {
      if (r.index === here.index || r.type === 'ordinary' || r.type === 'start') continue;
      if (w.roomStates[r.index]!.visited) continue;
      // Hidden rooms count only once their wall is open.
      if (r.hidden && !w.isRevealed(r.index)) continue;
      const d = Math.abs(r.cx - here.cx) + Math.abs(r.cy - here.cy);
      if (d < bd) {
        bd = d;
        best = r.index;
      }
    }
    if (best < 0) return 'no unvisited special rooms';
    const from = here.index;
    w.teleportTo(best);
    w.bus.emit('teleported', { from, to: best });
    return true;
  },
  /** Wax Ladle: mends wax hearts as a wax pickup would; flames without wax get their own kind of heart. */
  heal(w, p) {
    return w.mend(p['halves']!) > 0 ? true : 'nothing to mend';
  },
  /** Tinderbox: a flare at Wick's feet that costs nothing. */
  freeFlare(w) {
    w.dropFlare();
    return true;
  },
};
