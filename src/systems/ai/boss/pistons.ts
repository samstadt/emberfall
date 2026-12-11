/**
 * The Gearwright's floor pistons (§19, phase 2): a grid of pistons rises in the arena, and every interval a
 * pattern of them (rows, columns, a checkerboard) lights up for 0.75 s and slams. The lit tiles are the tell.
 */
import type { Enemy } from '../../../entities/enemy';
import type { PistonPatternDef } from '../../../schema/types';
import type { Hazard } from '../../terrain';
import type { AiWorld } from '../types';

const TIMER = 0;
const NEXT = 1;
const MADE = 2;
const PATTERNS = 6;

/** Is the piston at grid cell (i, j) in pattern `p`? */
function inPattern(p: number, i: number, j: number): boolean {
  switch (p % PATTERNS) {
    case 0:
      return j % 2 === 0;
    case 1:
      return i % 2 === 0;
    case 2:
      return (i + j) % 2 === 0;
    case 3:
      return j % 2 === 1;
    case 4:
      return i % 2 === 1;
    default:
      return (i + j) % 2 === 1;
  }
}

export function pistonPatternUpdate(e: Enemy, d: PistonPatternDef, s: number, w: AiWorld): void {
  const a = e.ai;
  const room = w.room;
  const pistons: Hazard[] = [];
  if (a[s + MADE] === 0) {
    a[s + MADE] = 1;
    a[s + TIMER] = 30;
    // A grid of pistons on open floor, clear of the walls.
    for (let ty = 2; ty < room.rows - 2; ty += d.spacingTiles)
      for (let tx = 2; tx < room.cols - 2; tx += d.spacingTiles)
        if (room.isOpenFloor(tx, ty)) w.addBossPiston(tx, ty);
  }
  for (const h of w.hazards) if (h.manual) pistons.push(h);
  if ((a[s + TIMER] as number) > 0) {
    a[s + TIMER]! -= 1;
    return;
  }
  const p = a[s + NEXT] as number;
  for (const h of pistons) {
    const i = Math.round((h.tx - 2) / d.spacingTiles);
    const j = Math.round((h.ty - 2) / d.spacingTiles);
    if (inPattern(p, i, j)) w.cuePiston(h);
  }
  w.emitAttack(e, 'pistons');
  a[s + NEXT] = p + 1;
  a[s + TIMER] = d.interval;
}
