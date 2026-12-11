/**
 * Room fixtures (§15, §21): beggars, machines and the sacrifice altar. They sit in a room's state like pedestals,
 * so they're still there (or gone, or broken) when Wick comes back.
 *
 * Wick uses one by walking into it. Beggars and machines take their cost each time he bumps them (with a short
 * cooldown); the altar needs a step off and back on. Fixtures aren't solid, so one can never block a doorway.
 * Every payout roll uses the run's own `npcs` stream.
 */
import type { Rng } from '../core/rng';
import type { NpcDef, NpcPayout } from '../schema/types';
import type { World } from './world';

/** Shell Swap's cup game. Cups keep their index; `slot` says where each one sits (0 left, 1 middle, 2 right). */
export interface CupGame {
  /** The cup with the spark under it. */
  ball: number;
  slot: [number, number, number];
  /** Slot pairs swapped, in order. */
  swaps: [number, number][];
  phase: 'show' | 'shuffle' | 'pick' | 'reveal';
  /** Steps left in this phase (in 'shuffle': in this swap). */
  t: number;
  /** The swap being played. */
  swap: number;
  /** The cup Wick touched (-1 until then). */
  picked: number;
}

export interface Fixture {
  kind: 'npc' | 'altar';
  /** npcs.json id, or 'altar'. */
  id: string;
  x: number;
  y: number;
  /** false: a beggar who left or was killed. */
  alive: boolean;
  /** A machine blown up by a flare: still there, but dead. */
  broken: boolean;
  touching: boolean;
  cooldown: number;
  /** false while Wick arrived standing on it (a teleport, a debug jump): he has to step off first. */
  armed: boolean;
  /** Times used (the altar's touches decide its reward). */
  uses: number;
  game: CupGame | null;
}

export function makeFixture(kind: Fixture['kind'], id: string, x: number, y: number): Fixture {
  return {
    kind,
    id,
    x,
    y,
    alive: true,
    broken: false,
    touching: false,
    armed: true,
    cooldown: 0,
    uses: 0,
    game: null,
  };
}

/** A random npc id of a kind (beggar or machine), or the id itself. */
export function resolveNpc(w: World, idOrKind: string, rng: Rng): string | null {
  if (idOrKind !== 'beggar' && idOrKind !== 'machine') return w.data.npcs.has(idOrKind) ? idOrKind : null;
  const list = [...w.data.npcs.values()].filter((n) => n.kind === idOrKind);
  return list.length ? list[rng.int(0, list.length - 1)]!.id : null;
}

/** Where cup `i` sits (or is moving, mid-swap) under a Shell Swap machine. */
export function cupPosition(w: World, f: Fixture, i: number, out: { x: number; y: number }): void {
  const n = w.tuning.npcs;
  const T = w.tuning.tileSize;
  const g = f.game;
  const slotX = (s: number): number => f.x + (s - 1) * n.cupSpacingTiles * T;
  out.y = f.y + n.cupOffsetTiles * T;
  if (!g) {
    out.x = slotX(i);
    return;
  }
  const s = g.slot[i]!;
  out.x = slotX(s);
  if (g.phase !== 'shuffle') return;
  const pair = g.swaps[g.swap];
  if (!pair || (pair[0] !== s && pair[1] !== s)) return;
  // Mid-swap: slide to the other slot along a shallow arc (one cup in front, one behind).
  const other = pair[0] === s ? pair[1] : pair[0];
  const k = 1 - g.t / n.cupSwapSteps;
  const e = k * k * (3 - 2 * k);
  out.x = slotX(s) + (slotX(other) - slotX(s)) * e;
  out.y += Math.sin(Math.PI * e) * (s < other ? -6 : 6);
}

/** Per step: cooldowns, cup games, and Wick bumping into things. */
export function updateFixtures(w: World): void {
  const p = w.player;
  const reach = p.radius + w.tuning.npcs.radius;
  for (const f of w.fixtures) {
    if (f.cooldown > 0) f.cooldown--;
    if (f.game) updateCups(w, f);
    if (!f.alive || f.broken) {
      f.touching = false;
      continue;
    }
    const touching = p.state === 'alive' && Math.hypot(p.x - f.x, p.y - f.y) < reach;
    const entering = touching && !f.touching;
    f.touching = touching;
    if (!touching) {
      f.armed = true;
      continue;
    }
    if (!f.armed) continue;
    if (f.kind === 'altar') {
      if (entering) sacrifice(w, f);
      continue;
    }
    if (f.cooldown > 0 || f.game) continue;
    f.cooldown = w.tuning.npcs.useCooldownSteps;
    useNpc(w, f);
  }
}

function useNpc(w: World, f: Fixture): void {
  const def = w.data.npcs.get(f.id);
  if (!def) return;
  if (!payCost(w, def)) {
    w.bus.emit('npcRefused', { id: def.id, x: f.x, y: f.y });
    return;
  }
  f.uses++;
  const rng = w.npcRng;
  if (!rng.chance(def.payChance)) {
    w.bus.emit('npcUsed', { id: def.id, x: f.x, y: f.y, paid: false });
    return;
  }
  const out = pick(rng, def.payouts);
  const paid = payOut(w, f, def, out);
  w.bus.emit('npcUsed', { id: def.id, x: f.x, y: f.y, paid });
}

/** Takes the cost. Wax never takes Wick's last half heart. */
function payCost(w: World, def: NpcDef): boolean {
  const g = def.cost.gears ?? 0;
  const wax = def.cost.waxHalves ?? 0;
  if (g > 0) {
    if (!w.inventory.spend('gears', g)) return false;
    w.bus.emit('gearsPaid', { gears: g });
    return true;
  }
  const h = w.player.health;
  if (h.waxHalves < wax || h.totalHalves <= wax) return false;
  return h.spendWax(wax);
}

function pick(rng: Rng, list: readonly NpcPayout[]): NpcPayout {
  let total = 0;
  for (const o of list) total += o.weight;
  let r = rng.next() * total;
  for (const o of list) {
    r -= o.weight;
    if (r < 0) return o;
  }
  return list[list.length - 1]!;
}

/** Hands out one payout. Returns false if it was nothing. */
function payOut(w: World, f: Fixture, def: NpcDef, out: NpcPayout): boolean {
  const rng = w.npcRng;
  const T = w.tuning.tileSize;
  const n = rng.int(out.min ?? 1, out.max ?? 1);
  if (out.nothing) return false;
  if (out.pickup) {
    for (let i = 0; i < n; i++) w.spawnPickup(out.pickup, f.x, f.y);
    return true;
  }
  if (out.table) {
    for (let i = 0; i < n; i++) w.spawnPickup(w.dropper.roll(rng, out.table), f.x, f.y);
    return true;
  }
  if (out.spawn) {
    w.spawnNear(out.spawn, n, f.x, f.y);
    return true;
  }
  if (out.hint) {
    w.bus.emit('fortune', { text: fortune(w, rng), x: f.x, y: f.y });
    return true;
  }
  if (out.cups) {
    startCups(w, f);
    return true;
  }
  let itemId: string | null = null;
  let pool = '';
  if (out.item) {
    pool = out.item;
    itemId = w.itemPools.draw(out.item);
  } else if (out.itemId) {
    const id = out.itemId;
    if (!w.itemPools.seen.has(id) && !w.inventory.has(id)) {
      w.itemPools.seen.add(id);
      itemId = id;
    } else {
      // Already seen this run: the beggar's usual payout instead.
      const fallback = def.payouts.find((o) => o.pickup || o.table);
      return fallback ? payOut(w, f, def, fallback) : false;
    }
  }
  if (!itemId) return false;
  // A beggar hands it over and leaves; a machine drops it in front of itself.
  if (def.kind === 'beggar') {
    f.alive = false;
    // Wick is standing right there: he has to step off and back on to take it.
    w.addPedestal(f.x, f.y, itemId, 0, pool).touching = true;
    w.bus.emit('npcLeft', { id: def.id, x: f.x, y: f.y });
  } else {
    w.addPedestal(f.x, f.y + T * 1.5, itemId, 0, pool);
  }
  return true;
}

/** The Fortune Clock: which way the secret room lies, or a whisper. */
function fortune(w: World, rng: Rng): string {
  const here = w.layout.rooms[w.roomIndex]!;
  const secret = w.layout.rooms.find((r) => r.type === 'secret' && !w.isRevealed(r.index));
  if (secret && rng.chance(w.tuning.npcs.fortuneHintChance)) {
    const dx = secret.cx + secret.cw / 2 - (here.cx + here.cw / 2);
    const dy = secret.cy + secret.ch / 2 - (here.cy + here.ch / 2);
    const ns = dy < -0.5 ? 'north' : dy > 0.5 ? 'south' : '';
    const ew = dx < -0.5 ? 'west' : dx > 0.5 ? 'east' : '';
    const dir = ns && ew ? `${ns}-${ew}` : ns || ew;
    return dir ? `A hollow wall lies to the ${dir}.` : 'A hollow wall is very close.';
  }
  const lines = w.data.whispers;
  return lines[rng.int(0, lines.length - 1)] ?? '';
}

function startCups(w: World, f: Fixture): void {
  const n = w.tuning.npcs;
  const rng = w.npcRng;
  const swaps: [number, number][] = [];
  for (let i = 0; i < n.cupSwaps; i++) {
    const a = rng.int(0, 2);
    const b = (a + rng.int(1, 2)) % 3;
    swaps.push([Math.min(a, b), Math.max(a, b)]);
  }
  f.game = {
    ball: rng.int(0, 2),
    slot: [0, 1, 2],
    swaps,
    phase: 'show',
    t: n.cupShowSteps,
    swap: 0,
    picked: -1,
  };
  w.bus.emit('cupsStarted', { x: f.x, y: f.y });
}

const tmp = { x: 0, y: 0 };

function updateCups(w: World, f: Fixture): void {
  const g = f.game!;
  const n = w.tuning.npcs;
  if (f.broken) {
    f.game = null;
    return;
  }
  if (g.phase === 'pick') {
    const p = w.player;
    for (let i = 0; i < 3; i++) {
      cupPosition(w, f, i, tmp);
      if (Math.hypot(p.x - tmp.x, p.y - tmp.y) >= p.radius + n.cupRadius) continue;
      g.picked = i;
      g.phase = 'reveal';
      g.t = n.cupRevealSteps;
      const won = i === g.ball;
      if (won) {
        const def = w.data.npcs.get(f.id);
        if (def?.prizes?.length) {
          const save = { x: f.x, y: f.y };
          // The prize pops out of the cup.
          f.x = tmp.x;
          f.y = tmp.y;
          payOut(w, f, def, pick(w.npcRng, def.prizes));
          f.x = save.x;
          f.y = save.y;
        }
      }
      w.bus.emit('cupsResult', { won, x: tmp.x, y: tmp.y });
      return;
    }
    return;
  }
  if (--g.t > 0) return;
  if (g.phase === 'show') {
    g.phase = 'shuffle';
    g.swap = 0;
    g.t = n.cupSwapSteps;
  } else if (g.phase === 'shuffle') {
    const [a, b] = g.swaps[g.swap]!;
    for (let i = 0; i < 3; i++) {
      if (g.slot[i] === a) g.slot[i] = b;
      else if (g.slot[i] === b) g.slot[i] = a;
    }
    g.swap++;
    if (g.swap >= g.swaps.length) g.phase = 'pick';
    else g.t = n.cupSwapSteps;
  } else if (g.phase === 'reveal') {
    f.game = null;
  }
}

/** The sacrifice altar (§15): half a heart a touch, and the rewards climb. It never takes the last half heart. */
function sacrifice(w: World, f: Fixture): void {
  const h = w.player.health;
  const sr = w.tuning.specialRooms;
  if (h.totalHalves <= 1) {
    w.bus.emit('npcRefused', { id: 'altar', x: f.x, y: f.y });
    return;
  }
  h.damage(1);
  f.uses++;
  const n = f.uses;
  const rng = w.npcRng;
  const T = w.tuning.tileSize;
  w.bus.emit('altarUsed', { uses: n, x: f.x, y: f.y, hpHalves: h.totalHalves });
  const pedestal = (): void => {
    // Rewards line up under the altar, each on a free spot.
    const pool = w.data.altar.itemPool;
    const id = w.itemPools.draw(pool);
    if (!id) return;
    const at = w.pedestalSpot({ x: f.x, y: f.y + T * 2 });
    w.addPedestal(at.x, at.y, id, 0, pool);
  };
  if (n <= sr.sacrificeLowUntil) {
    w.spawnPickup(w.dropper.roll(rng, w.data.altar.lowTable), f.x, f.y + T);
  } else if (n <= sr.sacrificeChestUntil) {
    w.spawnPickup(w.data.altar.chestPickup, f.x, f.y + T);
    if (rng.chance(sr.sacrificeItemChance)) pedestal();
  } else if (n === sr.sacrificeItemAt) {
    pedestal();
  } else if (n >= sr.sacrificeTeleportFrom && rng.chance(sr.sacrificeTeleportChance)) {
    const to = w.layout.bossIndex;
    if (to !== w.roomIndex) {
      const from = w.roomIndex;
      w.teleportTo(to);
      w.bus.emit('teleported', { from, to });
    }
  } else {
    w.spawnPickup(w.dropper.roll(rng, w.data.altar.lowTable), f.x, f.y + T);
  }
}

/** A flare goes off: beggars in reach die (and cost Alcove chance), machines break and spill a little. */
export function flareFixtures(w: World, x: number, y: number, R: number): void {
  for (const f of w.fixtures) {
    if (f.kind !== 'npc' || !f.alive || f.broken) continue;
    if (Math.hypot(f.x - x, f.y - y) >= R + w.tuning.npcs.radius) continue;
    const def = w.data.npcs.get(f.id);
    if (!def) continue;
    if (def.kind === 'beggar') {
      f.alive = false;
      w.alcovePenalty += w.tuning.npcs.flareAlcovePenalty;
      w.bus.emit('npcKilled', { id: def.id, x: f.x, y: f.y });
    } else {
      f.broken = true;
      f.game = null;
      if (def.broken) {
        const n = w.npcRng.int(def.broken.min, def.broken.max);
        for (let i = 0; i < n; i++) w.spawnPickup(def.broken.pickup, f.x, f.y);
      }
      w.bus.emit('machineBroken', { id: def.id, x: f.x, y: f.y });
    }
  }
}
