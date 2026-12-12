/**
 * Template → live room. A room is the template floor plus a 1-tile wall border (17 × 11 tiles for one
 * cell; big rooms are bigger), with a door gap in the middle of each cell edge that has a neighbour.
 */
import type { DoorStyle, EnemyDef, RoomTemplate, Side, TileKind } from '../schema/types';
import { doorSlots, slotIndex, slotWallTile, type DoorSlot, type RoomShape } from '../schema/shapes';
import { ROOM_H, ROOM_W } from '../schema/validate';
import { pushCircleOutOfBox, circleOverlapsBox, type Push } from './collision';

export const TILE_WALL = 0;
export const TILE_FLOOR = 1;
export const TILE_ROCK = 2;
export const TILE_WATER = 3;
export const TILE_PIT = 4;
export const TILE_DOOR_OPEN = 5;
export const TILE_DOOR_CLOSED = 6;
export const TILE_MARKED = 7;
export const TILE_CRATE = 8;
export const TILE_URN = 9;
export const TILE_BARREL = 10;
export const TILE_SHELF = 11;
export const TILE_BELL = 12;
export const TILE_SPIKES = 13;
export const TILE_INK = 14;
export const TILE_CONV_N = 15;
export const TILE_CONV_E = 16;
export const TILE_CONV_S = 17;
export const TILE_CONV_W = 18;
/** Lantern Well: hangs from a chain, solid; a shot lights it for the rest of the room. */
export const TILE_LANTERN = 19;
/** Lantern Well: glowing fungus on the floor (walkable; a little light). */
export const TILE_FUNGUS = 20;
/** The finale: the floodwater risen over the arena's edge (never in a template; the Undertow raises it). */
export const TILE_DEEP = 21;

const KIND_CODE: Record<TileKind, number> = {
  floor: TILE_FLOOR,
  rock: TILE_ROCK,
  water: TILE_WATER,
  pit: TILE_PIT,
  marked_rock: TILE_MARKED,
  crate: TILE_CRATE,
  urn: TILE_URN,
  barrel: TILE_BARREL,
  bookshelf: TILE_SHELF,
  bell: TILE_BELL,
  spikes: TILE_SPIKES,
  ink: TILE_INK,
  conveyor_n: TILE_CONV_N,
  conveyor_e: TILE_CONV_E,
  conveyor_s: TILE_CONV_S,
  conveyor_w: TILE_CONV_W,
  lantern: TILE_LANTERN,
  fungus: TILE_FUNGUS,
};

/** Conveyor push direction per tile code (x, y), or undefined. */
export const CONVEYOR_DIR: Partial<Record<number, readonly [number, number]>> = {
  [TILE_CONV_N]: [0, -1],
  [TILE_CONV_E]: [1, 0],
  [TILE_CONV_S]: [0, 1],
  [TILE_CONV_W]: [-1, 0],
};

/** Collision masks: bit n set means tile code n blocks. */
const bit = (...codes: number[]): number => codes.reduce((m, c) => m | (1 << c), 0);
/** Obstacles: solid to everything that walks, flies or is shot. */
const OBSTACLES = bit(
  TILE_ROCK,
  TILE_MARKED,
  TILE_CRATE,
  TILE_URN,
  TILE_BARREL,
  TILE_SHELF,
  TILE_BELL,
  TILE_LANTERN,
);
/** Wick: walls, obstacles, pits, risen floodwater and closed doors. Open doors are how you leave. */
export const MASK_PLAYER = OBSTACLES | bit(TILE_WALL, TILE_PIT, TILE_DOOR_CLOSED, TILE_DEEP);
/** Wick flying (Mothkin) or dashing (Spare Spring): pits don't stop him. */
export const MASK_PLAYER_FLYING = OBSTACLES | bit(TILE_WALL, TILE_DOOR_CLOSED);
/** Walking enemies never leave their room. */
export const MASK_ENEMY = OBSTACLES | bit(TILE_WALL, TILE_PIT, TILE_DOOR_OPEN, TILE_DOOR_CLOSED, TILE_DEEP);
/** Flying enemies cross pits. */
export const MASK_FLYER = OBSTACLES | bit(TILE_WALL, TILE_DOOR_OPEN, TILE_DOOR_CLOSED);
/** Shots fly over pits and water; doorways stop them like walls. */
export const MASK_SHOT = OBSTACLES | bit(TILE_WALL, TILE_DOOR_OPEN, TILE_DOOR_CLOSED);
/** Spectral shots: only walls. */
export const MASK_SPECTRAL = bit(TILE_WALL, TILE_DOOR_OPEN, TILE_DOOR_CLOSED);
/** Obstacles a shot can break: crates, urns and oil barrels. */
export const SHOT_BREAKABLE = bit(TILE_CRATE, TILE_URN, TILE_BARREL);
/** Obstacles a player shot does something to: the breakables, and bells (they ring). */
export const SHOT_INTERACT = SHOT_BREAKABLE | bit(TILE_BELL, TILE_LANTERN);
/** Obstacles a flare breaks. */
export const FLARE_BREAKABLE = bit(TILE_ROCK, TILE_MARKED, TILE_CRATE, TILE_URN, TILE_BARREL, TILE_SHELF);

/** Ghosts pass through obstacles; only walls and doorways stop them. */
export const MASK_GHOST = bit(TILE_WALL, TILE_DOOR_OPEN, TILE_DOOR_CLOSED);

export function enemyMask(def: EnemyDef): number {
  return def.ghost ? MASK_GHOST : def.flying ? MASK_FLYER : MASK_ENEMY;
}

/** Door wall tile per side of a one-cell room, in room tiles. */
export const DOOR_TILE: Record<Side, { tx: number; ty: number }> = {
  N: { tx: (ROOM_W - 1) / 2, ty: 0 },
  S: { tx: (ROOM_W - 1) / 2, ty: ROOM_H - 1 },
  W: { tx: 0, ty: (ROOM_H - 1) / 2 },
  E: { tx: ROOM_W - 1, ty: (ROOM_H - 1) / 2 },
};

/** Slot index of each side of a one-cell room. */
export function sideSlot(side: Side): number {
  return slotIndex('1x1', side, 0, 0);
}

export interface DoorSpec {
  /** Door slot of the room's shape (see shapes.ts). */
  slot: number;
  side: Side;
  style: DoorStyle;
  /** Needs a key from this side (opens for good once unlocked). */
  locked?: boolean;
}

export class Room {
  readonly id: string;
  readonly shape: RoomShape;
  readonly cols: number;
  readonly rows: number;
  readonly tile: number;
  readonly width: number;
  readonly height: number;
  readonly tiles: Uint8Array;
  readonly template: RoomTemplate;
  readonly slots: readonly DoorSlot[];
  readonly doors: readonly DoorSpec[];
  /** Door slots hiding a secret room behind a cracked wall (a flare opens them). */
  readonly cracked: readonly number[];
  /** Trapdoor tile (room tiles), if the template has one. */
  readonly trapdoor: { tx: number; ty: number } | null;
  /** Shots each breakable obstacle still takes (tile index → hits left). */
  readonly obstacleHp = new Map<number, number>();
  /** Steps of water left on each tile a leak has wet (0: dry). */
  readonly wet: Uint16Array;
  /** Steps of ink left on each tile an Inkblot or an ink wave has crossed (0: clean). */
  readonly inked: Uint16Array;
  /** Lit lanterns (tile indices). */
  readonly lit = new Set<number>();
  /** The Glowmaw swallowed the lanterns: none can be lit again in this room. */
  doused = false;
  /** Lectern spots (room tiles) for the Bound Librarian. */
  readonly lecterns: readonly { tx: number; ty: number }[];
  /** A bell rang here: cracked walls show clearly. */
  revealed = false;
  /** Chalk Nub: cracked walls carry faint chalk marks. */
  chalked = false;
  doorsOpen = true;
  /** The trapdoor (and the hatch, if there is one) is open. */
  trapdoorOpen = false;
  /** The hatch to an alternate path beside the trapdoor (World.findHatch sets it in the boss room). */
  hatch: { tx: number; ty: number; biome: string } | null = null;
  private readonly push: Push = { x: 0, y: 0 };

  constructor(
    template: RoomTemplate,
    doors: readonly DoorSpec[],
    tileSize: number,
    cracked: readonly number[] = [],
  ) {
    this.template = template;
    this.id = template.id;
    this.shape = template.shape;
    this.slots = doorSlots(template.shape);
    this.cols = template.w + 2;
    this.rows = template.h + 2;
    this.doors = doors.map((d) => ({ ...d }));
    this.cracked = cracked;
    this.tile = tileSize;
    this.width = this.cols * tileSize;
    this.height = this.rows * tileSize;
    this.tiles = new Uint8Array(this.cols * this.rows).fill(TILE_WALL);
    this.wet = new Uint16Array(this.cols * this.rows);
    this.inked = new Uint16Array(this.cols * this.rows);
    this.lecterns = template.objects
      .filter((o) => o.type === 'lectern')
      .map((o) => ({ tx: o.tx + 1, ty: o.ty + 1 }));
    for (let i = 0; i < template.collision.length; i++) {
      const tx = (i % template.w) + 1;
      const ty = Math.floor(i / template.w) + 1;
      this.tiles[ty * this.cols + tx] = KIND_CODE[template.collision[i] ?? 'floor'];
    }
    const trap = template.objects.find((o) => o.type === 'trapdoor');
    this.trapdoor = trap ? { tx: trap.tx + 1, ty: trap.ty + 1 } : null;
    this.setDoorsOpen(true);
  }

  /** The wall tile of a door slot. */
  slotTile(slot: number): { tx: number; ty: number } {
    return slotWallTile(this.shape, this.slots[slot]!);
  }

  setDoorsOpen(open: boolean): void {
    this.doorsOpen = open;
    for (const d of this.doors) {
      const t = this.slotTile(d.slot);
      this.tiles[t.ty * this.cols + t.tx] = open && !d.locked ? TILE_DOOR_OPEN : TILE_DOOR_CLOSED;
    }
  }

  hasDoor(slot: number): boolean {
    return this.doors.some((d) => d.slot === slot);
  }

  door(slot: number): DoorSpec | undefined {
    return this.doors.find((d) => d.slot === slot);
  }

  /** Open and walkable right now: the room is clear and the door isn't locked. */
  isDoorOpen(slot: number): boolean {
    const d = this.door(slot);
    return !!d && this.doorsOpen && !d.locked;
  }

  /** A key was used: the door stays open from now on. */
  unlockDoor(slot: number): void {
    const d = this.doors.find((x) => x.slot === slot) as DoorSpec | undefined;
    if (!d) return;
    d.locked = false;
    this.setDoorsOpen(this.doorsOpen);
  }

  /** An obstacle broke (shot, flare or explosion): the tile becomes floor. */
  breakTile(tx: number, ty: number): boolean {
    const t = this.at(tx, ty);
    if (!(FLARE_BREAKABLE & (1 << t))) return false;
    this.tiles[ty * this.cols + tx] = TILE_FLOOR;
    this.obstacleHp.delete(ty * this.cols + tx);
    return true;
  }

  at(tx: number, ty: number): number {
    if (tx < 0 || ty < 0 || tx >= this.cols || ty >= this.rows) return TILE_WALL;
    return this.tiles[ty * this.cols + tx] as number;
  }

  blocks(tx: number, ty: number, mask: number): boolean {
    return (mask & (1 << this.at(tx, ty))) !== 0;
  }

  /** Solid for Wick (debug overlay). */
  isSolid(tx: number, ty: number): boolean {
    return this.blocks(tx, ty, MASK_PLAYER);
  }

  /** Somewhere a walking thing can stand safely: floor, water, ink or a conveyor (not spikes). */
  isOpenFloor(tx: number, ty: number): boolean {
    const t = this.at(tx, ty);
    return (
      t === TILE_FLOOR ||
      t === TILE_WATER ||
      t === TILE_INK ||
      t === TILE_FUNGUS ||
      CONVEYOR_DIR[t] !== undefined
    );
  }

  /** Ink: ink pools, and floor an Inkblot or an ink wave has stained. */
  isInk(x: number, y: number): boolean {
    const tx = Math.floor(x / this.tile);
    const ty = Math.floor(y / this.tile);
    const t = this.at(tx, ty);
    return t === TILE_INK || (this.inked[ty * this.cols + tx] ?? 0) > 0;
  }

  /** Stains a floor tile with ink for `steps` (Inkblot trails, ink waves). */
  stain(x: number, y: number, steps: number): void {
    const tx = Math.floor(x / this.tile);
    const ty = Math.floor(y / this.tile);
    const t = this.at(tx, ty);
    if (t !== TILE_FLOOR && t !== TILE_FUNGUS) return;
    const i = ty * this.cols + tx;
    if ((this.inked[i] as number) < steps) this.inked[i] = steps;
  }

  /** Water: water tiles, and floor a leak has wet. */
  isWater(x: number, y: number): boolean {
    const tx = Math.floor(x / this.tile);
    const ty = Math.floor(y / this.tile);
    const t = this.at(tx, ty);
    return t === TILE_WATER || (t === TILE_FLOOR && (this.wet[ty * this.cols + tx] ?? 0) > 0);
  }

  tileAtPoint(x: number, y: number): number {
    return this.at(Math.floor(x / this.tile), Math.floor(y / this.tile));
  }

  /**
   * The first tile in `mask & only` a circle touches, as a tile index (or -1). Used to find which
   * obstacle a shot hit.
   */
  firstTileHit(x: number, y: number, r: number, mask: number): number {
    const s = this.tile;
    const x0 = Math.floor((x - r) / s);
    const x1 = Math.floor((x + r) / s);
    const y0 = Math.floor((y - r) / s);
    const y1 = Math.floor((y + r) / s);
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        if (this.blocks(tx, ty, mask) && circleOverlapsBox(x, y, r, tx * s, ty * s, s, s))
          return ty * this.cols + tx;
      }
    }
    return -1;
  }

  /** Does a circle touch any tile the mask blocks? */
  circleHits(x: number, y: number, r: number, mask: number): boolean {
    const s = this.tile;
    const x0 = Math.floor((x - r) / s);
    const x1 = Math.floor((x + r) / s);
    const y0 = Math.floor((y - r) / s);
    const y1 = Math.floor((y + r) / s);
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        if (this.blocks(tx, ty, mask) && circleOverlapsBox(x, y, r, tx * s, ty * s, s, s)) return true;
      }
    }
    return false;
  }

  /** Moves a circle out of every tile the mask blocks. Returns true if it was touching anything. */
  resolveCircle(pos: { x: number; y: number }, r: number, mask: number): boolean {
    const s = this.tile;
    let hit = false;
    for (let iter = 0; iter < 3; iter++) {
      let moved = false;
      const x0 = Math.floor((pos.x - r) / s);
      const x1 = Math.floor((pos.x + r) / s);
      const y0 = Math.floor((pos.y - r) / s);
      const y1 = Math.floor((pos.y + r) / s);
      for (let ty = y0; ty <= y1; ty++) {
        for (let tx = x0; tx <= x1; tx++) {
          if (!this.blocks(tx, ty, mask)) continue;
          if (pushCircleOutOfBox(pos.x, pos.y, r, tx * s, ty * s, s, s, this.push)) {
            pos.x += this.push.x;
            pos.y += this.push.y;
            moved = true;
            hit = true;
          }
        }
      }
      if (!moved) break;
    }
    // Last resort: never leave anything inside the walls or outside the room.
    const min = s + r;
    if (pos.x < min && !this.inAnyDoorLane(pos, 'W')) pos.x = min;
    if (pos.y < min && !this.inAnyDoorLane(pos, 'N')) pos.y = min;
    if (pos.x > this.width - min && !this.inAnyDoorLane(pos, 'E')) pos.x = this.width - min;
    if (pos.y > this.height - min && !this.inAnyDoorLane(pos, 'S')) pos.y = this.height - min;
    return hit;
  }

  private inAnyDoorLane(pos: { x: number; y: number }, side: Side): boolean {
    for (const d of this.doors) if (d.side === side && this.inDoorLane(pos, d.slot)) return true;
    return false;
  }

  /** Is the point lined up with an open door slot (within the door tile's span)? */
  inDoorLane(pos: { x: number; y: number }, slot: number): boolean {
    if (!this.isDoorOpen(slot)) return false;
    const t = this.slotTile(slot);
    const s = this.tile;
    const side = this.slots[slot]!.side;
    if (side === 'N' || side === 'S') return Math.abs(pos.x - (t.tx + 0.5) * s) < s / 2;
    return Math.abs(pos.y - (t.ty + 0.5) * s) < s / 2;
  }

  /** Centre of a tile in pixels. */
  tileCenter(tx: number, ty: number, out: { x: number; y: number }): void {
    out.x = (tx + 0.5) * this.tile;
    out.y = (ty + 0.5) * this.tile;
  }
}
