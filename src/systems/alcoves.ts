/**
 * Alcoves (§16): after a floor's boss, a chance of a door to a small chapel off the boss room. Inside, a Bargain
 * item that costs max health and a free Grace item; taking one makes the other crumble.
 *
 * The chance is worked out live (the HUD shows it) from the run's state, so the number on screen is the number
 * rolled when the boss falls.
 */
import type { Pedestal } from '../entities/pickup';
import type { ItemDef } from '../schema/types';
import { slotSide, type FloorRoom } from './floorGen';
import { doorSlots } from '../schema/shapes';
import type { World } from './world';
import type { Health } from './health';

const SIDE_STEP: Record<string, [number, number]> = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };

/** The Alcove chance if the boss fell now (0 where no Alcove can come). */
export function alcoveChance(w: World): number {
  const t = w.tuning.alcoves;
  if (w.floor < t.fromFloor || w.floor > t.toFloor || w.alcoveRolled) return 0;
  let c = (w.hard ? w.tuning.modes.hardAlcoveBase : t.base) + t.perMissedFloor * w.alcoveMisses;
  if (!w.bossHit) c += t.hitlessBoss;
  if (w.floorHits === 0) c += t.hitlessFloor;
  c += w.inventory.alcoveChance();
  c -= w.alcovePenalty;
  return Math.max(0, Math.min(t.cap, c));
}

/** The boss is beaten (once per floor): roll, and open the Alcove door if it comes up. */
export function rollAlcove(w: World): boolean {
  const t = w.tuning.alcoves;
  if (w.floor < t.fromFloor || w.floor > t.toFloor || w.alcoveRolled) return false;
  const chance = alcoveChance(w);
  w.alcoveRolled = true;
  if (!w.dropRng.chance(chance) || !addAlcoveRoom(w)) {
    w.alcoveMisses++;
    w.bus.emit('alcoveRolled', { chance, opened: false });
    return false;
  }
  w.alcoveMisses = 0;
  w.bus.emit('alcoveRolled', { chance, opened: true });
  return true;
}

/** Adds the Alcove to the floor, through a free side of the boss room. Returns false if every side is taken. */
export function addAlcoveRoom(w: World): boolean {
  const l = w.layout;
  const boss = l.rooms[l.bossIndex]!;
  if (boss.shape !== '1x1') return false;
  const type = w.data.roomTypes.find((r) => r.placement === 'alcove');
  if (!type) return false;
  for (let slot = 0; slot < boss.links.length; slot++) {
    if (boss.links[slot]! >= 0) continue;
    const side = slotSide(boss, slot);
    const [dx, dy] = SIDE_STEP[side]!;
    const cx = boss.cx + dx;
    const cy = boss.cy + dy;
    if (cx < 0 || cy < 0 || cx >= l.width || cy >= l.height || l.grid[cy * l.width + cx]! >= 0) continue;
    const index = l.rooms.length;
    const back = doorSlots('1x1').findIndex((s) => s.side === OPPOSITE[side]);
    const links = doorSlots('1x1').map(() => -1);
    links[back] = l.bossIndex;
    const room: FloorRoom = {
      index,
      cx,
      cy,
      shape: '1x1',
      cw: 1,
      ch: 1,
      type: type.id,
      door: type.door,
      hidden: false,
      templateId: type.template,
      distance: boss.distance + 1,
      links,
      spawns: [],
    };
    l.rooms.push(room);
    l.grid[cy * l.width + cx] = index;
    boss.links[slot] = index;
    w.addRoomState();
    w.rebuildLiveRoom();
    return true;
  }
  return false;
}

const OPPOSITE: Record<string, string> = { N: 'S', S: 'N', E: 'W', W: 'E' };

/** The chapel's two pedestals: Bargain on the left, Grace on the right. */
export function fillAlcove(w: World, x: number, y: number): void {
  const t = w.tuning.alcoves;
  const T = w.tuning.tileSize;
  const gap = t.pedestalGapTiles * T;
  const group = ++w.pedestalGroups;
  const bargain = w.itemPools.draw('bargain');
  const grace = w.itemPools.draw('grace');
  const b = w.addPedestal(x - gap, y, bargain, 0, 'bargain');
  b.alcove = 'bargain';
  b.group = group;
  const g = w.addPedestal(x + gap, y, grace, 0, 'grace');
  g.alcove = 'grace';
  g.group = group;
  g.lightHits = 0;
}

/** Wax containers a Bargain item costs (§16): 1 for Quality 0–2, 2 for 3–4. */
export function bargainContainers(w: World, item: ItemDef): number {
  return item.quality >= w.tuning.alcoves.twoContainersFrom ? 2 : 1;
}

/** The Bargain's price as Wick would pay it now: wax containers first, the rest in ember hearts. */
export function bargainLabel(w: World, item: ItemDef): string {
  const n = bargainContainers(w, item);
  const gears = gildaGears(w, n);
  if (gears > 0) return `-${gears} GEARS`;
  const fromWax = Math.min(n, w.player.health.waxContainers);
  const ember = ((n - fromWax) * w.tuning.alcoves.emberHalvesPerContainer) / 2;
  const parts: string[] = [];
  if (fromWax > 0) parts.push(`-${fromWax} HEART${fromWax > 1 ? 'S' : ''}`);
  if (ember > 0) parts.push(`-${ember} EMBER`);
  // The Pair: both flames pay (each out of its own hearts).
  if (w.twin && parts.length) parts.push('EACH');
  return parts.join(' ');
}

/** A Bargain price in hearts. `twin`: what The Pair's second flame pays as well, out of its own hearts. */
export interface BargainPrice {
  containers: number;
  emberHalves: number;
  gears?: number;
  twin?: { containers: number; emberHalves: number };
}

/** What the Bargain will take, or null if Wick can't pay (it never takes the last of his health). */
export function bargainPrice(w: World, item: ItemDef): BargainPrice | null {
  const n = bargainContainers(w, item);
  // Gilda pays in gears when she has them.
  const gears = gildaGears(w, n);
  if (gears > 0) return { containers: 0, emberHalves: 0, gears };
  const own = heartPrice(w, w.player.health, n);
  if (!own) return null;
  // The Pair: both flames pay, each out of its own hearts, and both must be able to.
  if (!w.twin) return own;
  const twin = heartPrice(w, w.twin.health, n);
  return twin ? { ...own, twin } : null;
}

/** The price of `n` containers out of one flame's hearts, or null if it can't pay. */
function heartPrice(w: World, h: Health, n: number): { containers: number; emberHalves: number } | null {
  // Wax containers first; the rest in ember hearts (3 per container).
  const fromWax = Math.min(n, h.waxContainers);
  const emberHalves = (n - fromWax) * w.tuning.alcoves.emberHalvesPerContainer;
  if (h.emberHalves < emberHalves) return null;
  // Whatever's left after paying must still hold something.
  let left = h.totalHalves - emberHalves;
  const wax = h.hearts.filter((x) => x.kind === 'wax');
  for (let i = 0; i < fromWax; i++) left -= wax[wax.length - 1 - i]!.halves;
  if (left <= 0) return null;
  return { containers: fromWax, emberHalves };
}

/** Gilda's Bargain price in gears (§22), or 0 if she can't pay it (then she pays in hearts like anyone). */
function gildaGears(w: World, containers: number): number {
  if (!w.rules.has('bargainInGears')) return 0;
  const g = containers * w.tuning.alcoves.gearsPerContainer;
  return w.inventory.gears >= g ? g : 0;
}

export function payBargain(w: World, price: BargainPrice): void {
  if (price.gears) {
    w.inventory.spend('gears', price.gears);
    w.bus.emit('gearsPaid', { gears: price.gears });
    return;
  }
  const h = w.player.health;
  for (let i = 0; i < price.containers; i++) h.removeContainer();
  h.spendEmber(price.emberHalves);
  if (price.twin && w.twin) {
    const th = w.twin.health;
    for (let i = 0; i < price.twin.containers; i++) th.removeContainer();
    th.spendEmber(price.twin.emberHalves);
  }
}

/** Taking one pedestal of a pair: the other crumbles, and Debt or Grace goes up. */
export function tookAlcovePedestal(w: World, pd: Pedestal): void {
  if (pd.alcove === 'bargain') w.debt++;
  else if (pd.alcove === 'grace') w.grace++;
  for (const o of w.pedestals) {
    if (o === pd || o.group !== pd.group || !o.itemId) continue;
    o.itemId = null;
    w.bus.emit('pedestalCrumbled', { x: o.x, y: o.y });
  }
  w.bus.emit('alcoveChoice', { kind: pd.alcove ?? 'grace', debt: w.debt, grace: w.grace });
  delete pd.alcove;
  delete pd.group;
}

/** Where the Grace pedestal's light hangs (shoot it twice: a 1% chance of a secret item instead). */
export function graceLight(w: World, pd: Pedestal): { x: number; y: number } {
  return { x: pd.x, y: pd.y - w.tuning.alcoves.lightHeightTiles * w.tuning.tileSize };
}

/** Per step in an Alcove: Wick's shots that reach the Grace light. */
export function updateGraceLight(w: World, hit: (x: number, y: number, r: number) => boolean): void {
  const t = w.tuning.alcoves;
  for (const pd of w.pedestals) {
    if (pd.alcove !== 'grace' || pd.lightHits === undefined || pd.lightHits >= t.graceLightHits || !pd.itemId)
      continue;
    const l = graceLight(w, pd);
    if (!hit(l.x, l.y, t.graceLightRadius)) continue;
    pd.lightHits++;
    w.bus.emit('graceLightHit', { x: l.x, y: l.y, hits: pd.lightHits });
    if (pd.lightHits < t.graceLightHits || !w.dropRng.chance(t.graceSecretChance)) continue;
    const id = w.itemPools.draw('secret');
    if (id) {
      pd.itemId = id;
      w.bus.emit('pedestalSpawned', { x: pd.x, y: pd.y, itemId: id });
    }
  }
}
