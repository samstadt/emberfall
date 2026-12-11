/**
 * Room shapes (PROMPT.md §14). A room takes 1×1, 2×1 (wide), 1×2 (tall) or 2×2 map cells. Each cell is a
 * 15 × 9 floor inside a 1-tile wall; a big room drops the walls between its cells, so a 2-wide room is
 * 15 + 2 + 15 = 32 floor tiles across. Every cell edge on the outside of the shape is a door slot, with
 * the door in the middle of that edge (up to 8 in a 2×2 room).
 */
import type { Side } from './types';

export const ROOM_SHAPES = ['1x1', '2x1', '1x2', '2x2'] as const;
export type RoomShape = (typeof ROOM_SHAPES)[number];

/** One cell's floor and wall, in tiles. */
export const CELL_W = 15;
export const CELL_H = 9;

export function shapeCells(shape: RoomShape): { cw: number; ch: number } {
  switch (shape) {
    case '2x1':
      return { cw: 2, ch: 1 };
    case '1x2':
      return { cw: 1, ch: 2 };
    case '2x2':
      return { cw: 2, ch: 2 };
    default:
      return { cw: 1, ch: 1 };
  }
}

export function shapeOf(cw: number, ch: number): RoomShape {
  return `${cw}x${ch}` as RoomShape;
}

/** Template floor size in tiles (inside the outer wall). */
export function templateSize(shape: RoomShape): { w: number; h: number } {
  const { cw, ch } = shapeCells(shape);
  return { w: CELL_W * cw + 2 * (cw - 1), h: CELL_H * ch + 2 * (ch - 1) };
}

/** A door slot: which side of the room, and which cell of the shape it belongs to. */
export interface DoorSlot {
  side: Side;
  /** Cell inside the shape (0-based). */
  dx: number;
  dy: number;
}

const slotCache = new Map<RoomShape, DoorSlot[]>();

/** Every door slot of a shape, in a fixed order: N cells left to right, E top to bottom, S, W. */
export function doorSlots(shape: RoomShape): readonly DoorSlot[] {
  const hit = slotCache.get(shape);
  if (hit) return hit;
  const { cw, ch } = shapeCells(shape);
  const out: DoorSlot[] = [];
  for (let x = 0; x < cw; x++) out.push({ side: 'N', dx: x, dy: 0 });
  for (let y = 0; y < ch; y++) out.push({ side: 'E', dx: cw - 1, dy: y });
  for (let x = 0; x < cw; x++) out.push({ side: 'S', dx: x, dy: ch - 1 });
  for (let y = 0; y < ch; y++) out.push({ side: 'W', dx: 0, dy: y });
  slotCache.set(shape, out);
  return out;
}

/** The slot index on `side` of cell (dx, dy), or -1. */
export function slotIndex(shape: RoomShape, side: Side, dx: number, dy: number): number {
  return doorSlots(shape).findIndex((s) => s.side === side && s.dx === dx && s.dy === dy);
}

/** The wall tile of a door slot, in room tiles (the template floor starts at 1, 1). */
export function slotWallTile(shape: RoomShape, slot: DoorSlot): { tx: number; ty: number } {
  const { w, h } = templateSize(shape);
  const mx = slot.dx * (CELL_W + 2) + (CELL_W - 1) / 2 + 1;
  const my = slot.dy * (CELL_H + 2) + (CELL_H - 1) / 2 + 1;
  switch (slot.side) {
    case 'N':
      return { tx: mx, ty: 0 };
    case 'S':
      return { tx: mx, ty: h + 1 };
    case 'W':
      return { tx: 0, ty: my };
    case 'E':
      return { tx: w + 1, ty: my };
  }
}

/** The two template tiles in front of a door slot that must stay clear (nearest the door first). */
export function slotClearZone(shape: RoomShape, slot: DoorSlot): [number, number][] {
  const t = slotWallTile(shape, slot);
  const x = t.tx - 1;
  const y = t.ty - 1;
  switch (slot.side) {
    case 'N':
      return [
        [x, 0],
        [x, 1],
      ];
    case 'S':
      return [
        [x, y - 1],
        [x, y - 2],
      ];
    case 'W':
      return [
        [0, y],
        [1, y],
      ];
    case 'E':
      return [
        [x - 1, y],
        [x - 2, y],
      ];
  }
}
