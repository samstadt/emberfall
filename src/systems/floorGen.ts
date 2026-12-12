/**
 * Floor generation (PROMPT.md §14). Pure and deterministic: the same seed and floor number always give
 * the same layout (floorGen stream) and the same templates and enemies (roomContents stream).
 */
import type { Rng, RngStreams } from '../core/rng';
import type { GameData } from '../schema';
import {
  CHAMPION_TRAITS,
  type BiomeDef,
  type ChampionTrait,
  type DoorStyle,
  type EnemyDef,
  type RoomTemplate,
  type RoomTypeDef,
  type Side,
} from '../schema/types';
import { doorSlots, shapeCells, shapeOf, slotIndex, type RoomShape } from '../schema/shapes';
import { templateSlots } from '../schema/validate';

export const SIDE_LIST: readonly Side[] = ['N', 'E', 'S', 'W'];
export const SIDE_DX: Record<Side, number> = { N: 0, E: 1, S: 0, W: -1 };
export const SIDE_DY: Record<Side, number> = { N: -1, E: 0, S: 1, W: 0 };
export const OPPOSITE: Record<Side, Side> = { N: 'S', E: 'W', S: 'N', W: 'E' };

export interface Spawn {
  enemy: string;
  /** Template (floor) tile coordinates. */
  tx: number;
  ty: number;
  /** A champion (§18), rolled with the floor. */
  champion?: ChampionTrait;
}

export interface FloorRoom {
  index: number;
  /** Top-left map cell. */
  cx: number;
  cy: number;
  /** Map cells taken: 1x1, or a big room (2x1, 1x2, 2x2) from floor 2. */
  shape: RoomShape;
  cw: number;
  ch: number;
  type: string;
  door: DoorStyle;
  /** Hidden rooms (secret, deep secret) aren't shown or entered until their wall is opened (flares, Milestone 3). */
  hidden: boolean;
  templateId: string;
  /** Path distance from the start room. */
  distance: number;
  /** Neighbouring room index per door slot of the shape (see shapes.ts), or -1. */
  links: number[];
  spawns: Spawn[];
  /** Challenge rooms: the enemies of each wave, placed when the wave starts. */
  waves?: string[][];
}

export interface FloorLayout {
  seed: string;
  floor: number;
  biome: string;
  width: number;
  height: number;
  /** Cell → room index, or -1. */
  grid: Int16Array;
  rooms: FloorRoom[];
  startIndex: number;
  bossIndex: number;
  /** Layout attempts it took (for gen-check stats). */
  attempts: number;
}

/**
 * The biome a floor belongs to. `branches` are the alternate biomes this run went down (World.branches): one
 * that covers the floor wins over the main biome there.
 */
export function biomeForFloor(data: GameData, floor: number, branches: readonly string[] = []): BiomeDef {
  const alt = branches.length
    ? data.biomes.find((x) => x.branchOf !== undefined && branches.includes(x.id) && x.floors.includes(floor))
    : undefined;
  if (alt) return alt;
  const b = data.biomes.find((x) => x.branchOf === undefined && x.floors.includes(floor));
  if (!b) throw new Error(`No biome covers floor ${floor}`);
  return b;
}

function typeByPlacement(data: GameData, placement: RoomTypeDef['placement']): RoomTypeDef {
  const t = data.roomTypes.find((r) => r.placement === placement);
  if (!t) throw new Error(`roomTypes.json has no "${placement}" room`);
  return t;
}

function weightedPick<T>(rng: Rng, items: readonly T[], weight: (t: T) => number): T | undefined {
  let total = 0;
  for (const it of items) total += weight(it);
  if (items.length === 0 || total <= 0) return undefined;
  let r = rng.next() * total;
  for (const it of items) {
    r -= weight(it);
    if (r < 0) return it;
  }
  return items[items.length - 1];
}

/** How hard a run is: Easy and Hard are chosen on the character screen; everything else plays Normal. */
export type Difficulty = 'easy' | 'normal' | 'hard';

/** Generate a floor. `streams` must already be reseeded for this floor (RngStreams.reseedFloor). */
/** Chances that change during a run (the Observatory's), by room type id. */
export type ChanceOverrides = Readonly<Record<string, number>>;

export function generateFloor(
  streams: RngStreams,
  floor: number,
  data: GameData,
  chances: ChanceOverrides = {},
  /** Doubled Floor (§17): about this many times the rooms. */
  roomsMult = 1,
  /** Easy: fewer enemies, no champions. Hard (§24): more enemies, more champions. */
  difficulty: Difficulty = 'normal',
  /** The alternate paths this run took (biomeForFloor). */
  branches: readonly string[] = [],
): FloorLayout {
  const fg = data.tuning.floorGen;
  const W = fg.gridWidth;
  const H = fg.gridHeight;
  const rng = streams.get('floorGen');
  const biome = biomeForFloor(data, floor, branches);
  if (biome.finale) return finaleLayout(streams.seed, floor, data, biome);
  let target = Math.min(
    Math.round(fg.maxRooms * roomsMult),
    Math.round(
      (Math.floor(fg.roomsPerFloor * floor) + rng.int(fg.extraRoomsMin, fg.extraRoomsMax)) * roomsMult,
    ),
  );

  // Special rooms for this floor: required ones, then optional ones rolled by chance.
  const specials: RoomTypeDef[] = [];
  for (const t of data.roomTypes) {
    if (floor < t.minFloor || floor > t.maxFloor) continue;
    if (t.placement === 'required') specials.push(t);
  }
  for (const t of data.roomTypes) {
    if (floor < t.minFloor || floor > t.maxFloor) continue;
    if (t.placement === 'optional' && rng.chance(chances[t.id] ?? t.chance)) specials.push(t);
  }

  // grid: cell → room id (several cells for a big room), or -1. owner[id] = the room's cells.
  const grid = new Int16Array(W * H);
  const cells: number[] = [];
  const owner: number[][] = [];
  const queue: number[] = [];
  const start = Math.floor(H / 2) * W + Math.floor(W / 2);
  const dirs = [0, 1, 2, 3];
  const stepCell = (cell: number, d: number): number => {
    const x = cell % W;
    const y = (cell - x) / W;
    const side = SIDE_LIST[d]!;
    const nx = x + SIDE_DX[side];
    const ny = y + SIDE_DY[side];
    return nx < 0 || ny < 0 || nx >= W || ny >= H ? -1 : ny * W + nx;
  };
  /** Distinct rooms next to a cell (its own room left out). */
  const roomsTouching = (cell: number, out: number[]): number[] => {
    out.length = 0;
    const self = grid[cell]!;
    for (let d = 0; d < 4; d++) {
      const n = stepCell(cell, d);
      const id = n >= 0 ? grid[n]! : -1;
      if (id >= 0 && id !== self && !out.includes(id)) out.push(id);
    }
    return out;
  };
  const tmp: number[] = [];
  const neighborCount = (cell: number): number => roomsTouching(cell, tmp).length;
  /** Distinct rooms next to a room. */
  const roomNeighbors = (id: number): number[] => {
    const out: number[] = [];
    for (const c of owner[id]!) for (const n of roomsTouching(c, tmp)) if (!out.includes(n)) out.push(n);
    return out;
  };

  let attempts = 0;
  let shrinks = 0;
  let deadEnds: number[] = [];
  let dist: number[] = [];
  let bossId = -1;
  let secretCell = -1;
  let deepCell = -1;
  while (true) {
    attempts++;
    if (attempts > fg.maxAttempts * (shrinks + 1)) {
      // Very rare (about one Doubled Floor 5 in 2,500 packs too many rooms to fit): one room fewer and try
      // again, rather than fail the run. Floors that fit never get here, so they come out as before.
      if (shrinks >= fg.maxShrinks)
        throw new Error(`Floor ${floor}: no valid layout after ${attempts - 1} attempts`);
      shrinks++;
      target--;
    }
    // 1–3. Breadth-first growth from the centre.
    grid.fill(-1);
    cells.length = 0;
    owner.length = 0;
    queue.length = 0;
    grid[start] = 0;
    cells.push(start);
    owner.push([start]);
    queue.push(start);
    while (cells.length < target && queue.length) {
      const cell = queue.shift()!;
      rng.shuffle(dirs);
      for (const d of dirs) {
        if (cells.length >= target) break;
        const n = stepCell(cell, d);
        if (n < 0 || grid[n]! >= 0) continue;
        if (neighborCount(n) > 1) continue;
        if (!rng.chance(fg.branchChance)) continue;
        grid[n] = cells.length;
        owner.push([n]);
        cells.push(n);
        queue.push(n);
      }
    }
    if (cells.length < target) continue; // queue ran dry: try again (the stream has advanced)

    // Big rooms (§14, from Milestone 5): a room that isn't the start or a dead end grows over empty
    // cells into a 2×1, 1×2 or 2×2 rectangle. The new cells touch nothing else, so the map stays a tree.
    if (floor >= fg.bigRoomFromFloor) {
      let made = 0;
      for (let tries = 0; tries < fg.bigRoomTries && made < fg.bigRoomsMax; tries++) {
        const id = rng.int(1, owner.length - 1);
        if (owner[id]!.length > 1 || roomNeighbors(id).length < 2) continue;
        const shape = rng.pick(BIG_SHAPES);
        const { cw, ch } = shapeCells(shape);
        const cell = owner[id]![0]!;
        const x = cell % W;
        const y = (cell - x) / W;
        // Where the room's cell sits inside the rectangle.
        const ox = rng.int(0, cw - 1);
        const oy = rng.int(0, ch - 1);
        const x0 = x - ox;
        const y0 = y - oy;
        if (x0 < 0 || y0 < 0 || x0 + cw > W || y0 + ch > H) continue;
        const rect: number[] = [];
        for (let yy = y0; yy < y0 + ch; yy++) for (let xx = x0; xx < x0 + cw; xx++) rect.push(yy * W + xx);
        const fits = rect.every((c) => {
          if (c === cell) return true;
          if (grid[c]! >= 0) return false;
          for (let d = 0; d < 4; d++) {
            const n = stepCell(c, d);
            if (n >= 0 && grid[n]! >= 0 && !rect.includes(n)) return false;
          }
          return true;
        });
        if (!fits) continue;
        for (const c of rect) grid[c] = id;
        owner[id] = rect;
        made++;
      }
    }

    // Distances from the start (in rooms).
    dist = new Array<number>(owner.length).fill(-1);
    dist[0] = 0;
    const bfs = [0];
    for (let i = 0; i < bfs.length; i++) {
      const r = bfs[i]!;
      for (const n of roomNeighbors(r)) {
        if (dist[n]! < 0) {
          dist[n] = dist[r]! + 1;
          bfs.push(n);
        }
      }
    }

    // 4. Dead ends (one-cell rooms only: special rooms have one-cell templates).
    deadEnds = [];
    for (let id = 1; id < owner.length; id++)
      if (owner[id]!.length === 1 && roomNeighbors(id).length === 1) deadEnds.push(id);
    if (deadEnds.length < specials.length + 1) continue;

    // 5. Boss: the farthest dead end; ties broken by RNG.
    let far = -1;
    for (const r of deadEnds) far = Math.max(far, dist[r]!);
    bossId = rng.pick(deadEnds.filter((r) => dist[r] === far));
    const bossCell = owner[bossId]![0]!;

    // 7. Secret: the empty cell touching the most rooms (4 beats 3; 2 only if none has 3), not touching the boss.
    const touchesBoss = (cell: number): boolean => {
      for (let d = 0; d < 4; d++) if (stepCell(cell, d) === bossCell) return true;
      return false;
    };
    let best = 0;
    let secretCands: number[] = [];
    for (let c = 0; c < W * H; c++) {
      if (grid[c]! >= 0 || touchesBoss(c)) continue;
      const n = neighborCount(c);
      if (n < 2) continue;
      if (n > best) {
        best = n;
        secretCands = [c];
      } else if (n === best) secretCands.push(c);
    }
    if (!secretCands.length) continue;
    secretCell = rng.pick(secretCands);

    // 8. Deep secret: empty cell touching exactly one room, an ordinary one (decided below: not the start,
    // not the boss, not a dead end that will become a special room).
    const specialRooms = new Set<number>([bossId, 0]);
    const remaining = deadEnds.filter((r) => r !== bossId);
    rng.shuffle(remaining);
    for (let i = 0; i < specials.length; i++) specialRooms.add(remaining[i]!);
    const deepCands: number[] = [];
    for (let c = 0; c < W * H; c++) {
      if (grid[c]! >= 0 || c === secretCell) continue;
      const touching = roomsTouching(c, tmp);
      if (touching.length !== 1) continue;
      // The same room on two sides of the cell would mean two doors: not a deep secret.
      let edges = 0;
      for (let d = 0; d < 4; d++) {
        const n = stepCell(c, d);
        if (n >= 0 && grid[n]! >= 0) edges++;
      }
      if (edges !== 1 || specialRooms.has(touching[0]!) || touchesBoss(c)) continue;
      let touchesSecret = false;
      for (let d = 0; d < 4; d++) if (stepCell(c, d) === secretCell) touchesSecret = true;
      if (touchesSecret) continue;
      deepCands.push(c);
    }
    if (!deepCands.length) continue;
    deepCell = rng.pick(deepCands);
    deadEnds = remaining;
    break;
  }

  // Build rooms.
  const startType = typeByPlacement(data, 'start');
  const ordinary = typeByPlacement(data, 'ordinary');
  const bossType = typeByPlacement(data, 'boss');
  const secretType = typeByPlacement(data, 'secret');
  const deepType = typeByPlacement(data, 'deepSecret');
  const typeOf = new Map<number, RoomTypeDef>();
  typeOf.set(0, startType);
  typeOf.set(bossId, bossType);
  specials.forEach((t, i) => typeOf.set(deadEnds[i]!, t));
  const secretId = owner.length;
  owner.push([secretCell]);
  owner.push([deepCell]);
  grid[secretCell] = secretId;
  grid[deepCell] = secretId + 1;
  typeOf.set(secretId, secretType);
  typeOf.set(secretId + 1, deepType);
  dist.push(0, 0);

  const rooms: FloorRoom[] = owner.map((list, index) => {
    const t = typeOf.get(index) ?? ordinary;
    const template = t.placement === 'boss' && biome.bossTemplate ? biome.bossTemplate : t.template;
    let x0 = W;
    let y0 = H;
    let x1 = 0;
    let y1 = 0;
    for (const c of list) {
      const x = c % W;
      const y = (c - x) / W;
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
    const shape = shapeOf(x1 - x0 + 1, y1 - y0 + 1);
    const links = doorSlots(shape).map((sl) => {
      const nx = x0 + sl.dx + SIDE_DX[sl.side];
      const ny = y0 + sl.dy + SIDE_DY[sl.side];
      return nx < 0 || ny < 0 || nx >= W || ny >= H ? -1 : grid[ny * W + nx]!;
    });
    return {
      index,
      cx: x0,
      cy: y0,
      shape,
      cw: x1 - x0 + 1,
      ch: y1 - y0 + 1,
      type: t.id,
      door: t.door,
      hidden: t.placement === 'secret' || t.placement === 'deepSecret',
      templateId: template,
      distance: Math.max(0, dist[index] ?? 0),
      links,
      spawns: [],
    };
  });
  // Links to hidden rooms stay in `links` (a cracked wall until a flare opens it, Milestone 3);
  // visibleDoors() below leaves them out.

  assignContents(streams, floor, data, biome, rooms, difficulty);
  return {
    seed: streams.seed,
    floor,
    biome: biome.id,
    width: W,
    height: H,
    grid,
    rooms,
    startIndex: 0,
    bossIndex: bossId,
    attempts,
  };
}

/** The finale is one room: Wick drops straight into the Great Lantern's arena with the Undertow. */
function finaleLayout(seed: string, floor: number, data: GameData, biome: BiomeDef): FloorLayout {
  const W = data.tuning.floorGen.gridWidth;
  const H = data.tuning.floorGen.gridHeight;
  const tpl = data.templates.get(biome.bossTemplate!)!;
  const cx = Math.floor(W / 2);
  const cy = Math.floor(H / 2);
  const grid = new Int16Array(W * H).fill(-1);
  grid[cy * W + cx] = 0;
  const boss = biome.bosses[0]!;
  const room: FloorRoom = {
    index: 0,
    cx,
    cy,
    shape: '1x1',
    cw: 1,
    ch: 1,
    type: typeByPlacement(data, 'boss').id,
    door: 'boss',
    hidden: false,
    templateId: tpl.id,
    distance: 0,
    links: doorSlots('1x1').map(() => -1),
    spawns: tpl.objects.filter((o) => o.type === 'boss').map((o) => ({ enemy: boss, tx: o.tx, ty: o.ty })),
  };
  return {
    seed,
    floor,
    biome: biome.id,
    width: W,
    height: H,
    grid,
    rooms: [room],
    startIndex: 0,
    bossIndex: 0,
    attempts: 0,
  };
}

/**
 * The tutorial floor (tutorial.json): its rooms in a row from west to east. Room i is rooms[i]; the last one
 * holds the trapdoor that ends it.
 */
export function tutorialLayout(seed: string, data: GameData): FloorLayout {
  const def = data.tutorial;
  const W = data.tuning.floorGen.gridWidth;
  const H = data.tuning.floorGen.gridHeight;
  const n = def.rooms.length;
  if (n > W) throw new Error(`The tutorial has ${n} rooms; the map is ${W} wide`);
  const x0 = Math.floor((W - n) / 2);
  const cy = Math.floor(H / 2);
  const grid = new Int16Array(W * H).fill(-1);
  const slots = doorSlots('1x1');
  const east = slots.findIndex((s) => s.side === 'E');
  const west = slots.findIndex((s) => s.side === 'W');
  const rooms = def.rooms.map((r, i): FloorRoom => {
    const tpl = data.templates.get(r.template)!;
    grid[cy * W + x0 + i] = i;
    const links = slots.map(() => -1);
    if (i > 0) links[west] = i - 1;
    if (i < n - 1) links[east] = i + 1;
    return {
      index: i,
      cx: x0 + i,
      cy,
      shape: '1x1',
      cw: 1,
      ch: 1,
      type: typeByPlacement(data, i === 0 ? 'start' : 'ordinary').id,
      door: r.locked ? 'locked' : 'normal',
      hidden: false,
      templateId: tpl.id,
      distance: i,
      links,
      spawns: tpl.objects.flatMap((o) => (o.enemy ? [{ enemy: o.enemy, tx: o.tx, ty: o.ty }] : [])),
    };
  });
  return {
    seed,
    floor: 1,
    biome: def.biome,
    width: W,
    height: H,
    grid,
    rooms,
    startIndex: 0,
    bossIndex: n - 1,
    attempts: 0,
  };
}

const BIG_SHAPES: readonly RoomShape[] = ['2x1', '1x2', '2x2'];

/** Every door slot with a neighbouring room, hidden ones included. */
export function linkSlots(room: FloorRoom): number[] {
  const out: number[] = [];
  room.links.forEach((n, i) => {
    if (n >= 0) out.push(i);
  });
  return out;
}

/** Rooms next to this one (each once). */
export function neighborRooms(room: FloorRoom): number[] {
  return [...new Set(room.links.filter((n) => n >= 0))];
}

/** The side of a door slot. */
export function slotSide(room: FloorRoom, slot: number): Side {
  return doorSlots(room.shape)[slot]!.side;
}

/** A one-cell room's neighbour on a side (-1 for none). */
export function neighborOn(room: FloorRoom, side: Side): number {
  const i = slotIndex(room.shape, side, 0, 0);
  return i < 0 ? -1 : (room.links[i] ?? -1);
}

/** The slot of `to` that leads back through `from`'s door slot `slot`. */
export function entrySlot(layout: FloorLayout, from: FloorRoom, slot: number, to: FloorRoom): number {
  const sl = doorSlots(from.shape)[slot]!;
  const nx = from.cx + sl.dx + SIDE_DX[sl.side];
  const ny = from.cy + sl.dy + SIDE_DY[sl.side];
  return slotIndex(to.shape, OPPOSITE[sl.side], nx - to.cx, ny - to.cy);
}

/** The slot of `room` whose link leads to `to` (rooms share at most one edge), or -1. */
export function slotTo(room: FloorRoom, to: number): number {
  return room.links.indexOf(to);
}

/** Key for the link between two rooms (either order). */
export function linkKey(a: number, b: number): string {
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}

export interface VisibleDoor {
  slot: number;
  side: Side;
  style: DoorStyle;
}

/**
 * Door slots with a visible door. A link to or from a hidden room is a cracked wall until a flare opens
 * it (`opened` holds those links); then it's a door from both sides.
 */
export function visibleDoors(
  layout: FloorLayout,
  room: FloorRoom,
  opened: ReadonlySet<string> = new Set(),
): VisibleDoor[] {
  const out: VisibleDoor[] = [];
  room.links.forEach((to, slot) => {
    const n = layout.rooms[to];
    if (!n) return;
    if ((n.hidden || room.hidden) && !opened.has(linkKey(room.index, n.index))) return;
    // A door between two rooms takes the look of the special one (a boss door from both sides).
    out.push({ slot, side: slotSide(room, slot), style: n.door !== 'normal' ? n.door : room.door });
  });
  return out;
}

/** Door slots where a hidden link is still a cracked wall. */
export function crackedWalls(layout: FloorLayout, room: FloorRoom, opened: ReadonlySet<string>): number[] {
  const out: number[] = [];
  room.links.forEach((to, slot) => {
    const n = layout.rooms[to];
    if (n && (n.hidden || room.hidden) && !opened.has(linkKey(room.index, n.index))) out.push(slot);
  });
  return out;
}

/** Templates and enemies, from the roomContents stream. */
function assignContents(
  streams: RngStreams,
  floor: number,
  data: GameData,
  biome: BiomeDef,
  rooms: FloorRoom[],
  difficulty: Difficulty,
): void {
  const rng = streams.get('roomContents');
  const fs = data.tuning.floorScaling;
  const at = (list: readonly number[]): number => list[Math.min(floor, list.length) - 1] ?? 0;
  const budgetMult =
    (at(fs.roomBudget) || 1) *
    (difficulty === 'hard' ? fs.hardBudgetMult : difficulty === 'easy' ? fs.easyBudgetMult : 1);
  const championChance =
    difficulty === 'hard'
      ? at(fs.championChance) + fs.hardChampionBonus
      : at(fs.championChance) * (difficulty === 'easy' ? fs.easyChampionMult : 1);
  /** Champions are rolled per spawn, after the room's enemies are bought. */
  const champion = (id: string): ChampionTrait | undefined => {
    const def = data.enemies.get(id);
    if (!def?.championAllowed || def.boss || championChance <= 0) return undefined;
    return rng.chance(championChance) ? rng.pick(CHAMPION_TRAITS) : undefined;
  };
  // Pool points name a biome; buy from that biome's pool (the floor's own biome if it has none).
  const pools = new Map<string, EnemyDef[]>();
  for (const b of data.biomes)
    pools.set(
      b.id,
      b.enemyPool.map((id) => data.enemies.get(id)!).filter((e) => e && e.budgetCost > 0),
    );
  const biomeTemplates = [...data.templates.values()].filter((t) => t.folder === biome.templateFolder);
  let maxDist = 1;
  for (const r of rooms) if (!r.hidden) maxDist = Math.max(maxDist, r.distance);

  const sr = data.tuning.specialRooms;
  for (const r of rooms) {
    if (r.type === 'challenge') {
      // Each wave buys from the floor's pool like a hard ordinary room.
      const n = at(sr.challengeWaves);
      const all = pools.get(biome.id) ?? [];
      r.waves = [];
      for (let w = 0; w < n; w++) {
        let budget =
          (biome.budgetByDifficulty[sr.challengeWaveDifficulty - 1] ?? 3) *
          budgetMult *
          sr.challengeWaveBudgetMult;
        const wave: string[] = [];
        for (;;) {
          const affordable = all.filter((e) => e.budgetCost <= budget);
          if (!affordable.length) break;
          const e = rng.pick(affordable);
          budget -= e.budgetCost;
          const k = e.group ? rng.int(e.group[0], e.group[1]) : 1;
          for (let i = 0; i < k; i++) wave.push(e.id);
        }
        if (wave.length) r.waves.push(wave);
      }
      continue;
    }
    if (r.type !== 'ordinary') {
      const tpl = data.templates.get(r.templateId);
      if (tpl && r.type === 'boss') {
        const bosses = floor % 2 === 0 ? biome.bosses : biome.miniBosses;
        const boss = rng.pick(bosses);
        for (const ob of tpl.objects)
          if (ob.type === 'boss') r.spawns.push({ enemy: boss, tx: ob.tx, ty: ob.ty });
      }
      continue;
    }
    const need = linkSlots(r);
    const fits = biomeTemplates.filter(
      (t) =>
        t.shape === r.shape &&
        need.every((s) => templateSlots(t).includes(doorSlots(t.shape)[s]!)) &&
        !t.tags.includes('no-enemies'),
    );
    // A gentler start (Steve, after M8): floor 1's rooms near the start get easy templates and fewer enemies.
    const gs = fs.gentleStart;
    const gentle = difficulty !== 'hard' && floor === gs.floor && r.distance <= gs.distance;
    const usual = Math.min(5, Math.max(1, 1 + Math.round((r.distance / maxDist) * 4)));
    const want = gentle ? Math.max(1, usual - 1) : usual;
    const near = fits.filter((t) => Math.abs(t.difficulty - want) <= 1);
    const tpl: RoomTemplate | undefined = weightedPick(rng, near.length ? near : fits, (t) => t.weight);
    if (!tpl) continue; // left without a template: validateFloor reports it
    r.templateId = tpl.id;
    const poolPoints: { tx: number; ty: number; pool: string }[] = [];
    for (const ob of tpl.objects) {
      if (ob.type !== 'enemy') continue;
      if (ob.enemy) r.spawns.push({ enemy: ob.enemy, tx: ob.tx, ty: ob.ty });
      else poolPoints.push({ tx: ob.tx, ty: ob.ty, pool: ob.pool ?? biome.id });
    }
    // Buy enemies from the biome pool until the budget runs out.
    let budget = (biome.budgetByDifficulty[tpl.difficulty - 1] ?? 3) * budgetMult;
    // Smaller, but never so small that a room is left with nobody in it.
    if (gentle) budget = Math.max(gs.minBudget, budget * gs.budgetMult);
    // Easy's smaller budgets get the same floor, so its rooms are never empty either.
    else if (difficulty === 'easy') budget = Math.max(gs.minBudget, budget);
    rng.shuffle(poolPoints);
    for (const pt of poolPoints) {
      const affordable = (pools.get(pt.pool) ?? []).filter((e) => e.budgetCost <= budget);
      if (!affordable.length) continue;
      const e = rng.pick(affordable);
      budget -= e.budgetCost;
      const n = e.group ? rng.int(e.group[0], e.group[1]) : 1;
      for (let i = 0; i < n; i++) r.spawns.push({ enemy: e.id, tx: pt.tx, ty: pt.ty });
    }
    for (const sp of r.spawns) {
      const c = champion(sp.enemy);
      if (c) sp.champion = c;
    }
  }
}

/** Validity rules from §14. Returns human-readable problems; empty means valid. */
export function validateFloor(layout: FloorLayout, data: GameData): string[] {
  const errors: string[] = [];
  const rooms = layout.rooms;
  const count = (type: string): number => rooms.filter((r) => r.type === type).length;
  if (count('boss') !== 1) errors.push(`expected 1 boss room, found ${count('boss')}`);
  for (const r of rooms)
    if (r.type === 'challenge' && (!r.waves?.length || r.waves.some((w) => !w.length)))
      errors.push(`challenge room ${r.index} has no waves, or an empty one`);
  if (layout.floor <= 7) {
    if (count('treasure') !== 1) errors.push(`expected 1 treasure room, found ${count('treasure')}`);
    if (count('shop') !== 1) errors.push(`expected 1 shop, found ${count('shop')}`);
  }
  // Reachability: every visible room from the start, without walking through locked rooms.
  const lockedDoors = new Set<DoorStyle>(['locked', 'treasure', 'shop', 'secret']);
  const seen = new Set<number>([layout.startIndex]);
  const todo = [layout.startIndex];
  while (todo.length) {
    const r = rooms[todo.pop()!]!;
    for (const n of neighborRooms(r)) {
      if (seen.has(n)) continue;
      const nr = rooms[n]!;
      if (nr.hidden) continue;
      seen.add(n);
      if (!lockedDoors.has(nr.door) || layout.floor === 1) todo.push(n);
    }
  }
  for (const r of rooms)
    if (!r.hidden && !seen.has(r.index)) errors.push(`room ${r.index} (${r.type}) is unreachable`);
  for (const r of rooms) {
    const n = linkSlots(r).length;
    const near = neighborRooms(r);
    if (r.type === 'secret' && n < 2) errors.push(`secret room touches ${n} rooms (needs 2+)`);
    if (r.type === 'deepSecret' && n !== 1)
      errors.push(`deep secret room touches ${n} rooms (needs exactly 1)`);
    if (r.type === 'deepSecret' && near.some((i) => rooms[i]!.type !== 'ordinary'))
      errors.push('deep secret room must touch only an ordinary room');
    if (r.type === 'secret' && near.some((i) => rooms[i]!.type === 'boss'))
      errors.push('secret room touches the boss room');
    if (near.length !== n) errors.push(`room ${r.index} has two doors to the same room`);
    if (r.type !== 'ordinary' && r.shape !== '1x1') errors.push(`room ${r.index} (${r.type}) must be 1x1`);
    for (const slot of linkSlots(r)) {
      const to = rooms[r.links[slot]!]!;
      if (to.links[entrySlot(layout, r, slot, to)] !== r.index)
        errors.push(`room ${r.index}: door slot ${slot} has no matching door back`);
    }
    const tpl = data.templates.get(r.templateId);
    if (!tpl) errors.push(`room ${r.index} (${r.type}) has no template`);
    else if (tpl.shape !== r.shape)
      errors.push(`room ${r.index}: template ${tpl.id} is ${tpl.shape}, the room is ${r.shape}`);
    else if (
      r.type === 'ordinary' &&
      !linkSlots(r).every((s) => templateSlots(tpl).includes(doorSlots(tpl.shape)[s]!))
    )
      errors.push(`room ${r.index}: template ${tpl.id} has no door slot for every neighbour`);
    for (const sp of r.spawns)
      if (!data.enemies.has(sp.enemy)) errors.push(`room ${r.index}: unknown enemy ${sp.enemy}`);
  }
  if (rooms[layout.bossIndex]?.spawns.length !== 1) errors.push('the boss room needs exactly one boss');
  return errors;
}

/** Alternate biomes that begin on the floor after `floor` (their hatch opens in `floor`'s boss room). */
export function branchesAfter(data: GameData, floor: number): BiomeDef[] {
  return data.biomes.filter((b) => b.branchOf !== undefined && b.floors[0] === floor + 1);
}
