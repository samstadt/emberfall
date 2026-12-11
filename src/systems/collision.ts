/** Narrow-phase helpers. Circles for entities, tile-aligned boxes for walls and obstacles. */

export function circlesOverlap(
  ax: number,
  ay: number,
  ar: number,
  bx: number,
  by: number,
  br: number,
): boolean {
  const dx = bx - ax;
  const dy = by - ay;
  const r = ar + br;
  return dx * dx + dy * dy < r * r;
}

/** Does a circle of radius `ar` swept from (x0, y0) to (x1, y1) touch the circle at (bx, by)? */
export function sweptCircleHits(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  ar: number,
  bx: number,
  by: number,
  br: number,
): boolean {
  const sx = x1 - x0;
  const sy = y1 - y0;
  const len2 = sx * sx + sy * sy;
  let t = len2 > 0 ? ((bx - x0) * sx + (by - y0) * sy) / len2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return circlesOverlap(x0 + sx * t, y0 + sy * t, ar, bx, by, br);
}

export function circleOverlapsBox(
  cx: number,
  cy: number,
  r: number,
  bx: number,
  by: number,
  bw: number,
  bh: number,
): boolean {
  const nx = cx < bx ? bx : cx > bx + bw ? bx + bw : cx;
  const ny = cy < by ? by : cy > by + bh ? by + bh : cy;
  const dx = cx - nx;
  const dy = cy - ny;
  return dx * dx + dy * dy < r * r;
}

/** Push result written by pushCircleOutOfBox. */
export interface Push {
  x: number;
  y: number;
}

/**
 * If the circle overlaps the box, writes the displacement that separates them into `out`
 * and returns true.
 */
export function pushCircleOutOfBox(
  cx: number,
  cy: number,
  r: number,
  bx: number,
  by: number,
  bw: number,
  bh: number,
  out: Push,
): boolean {
  const nx = cx < bx ? bx : cx > bx + bw ? bx + bw : cx;
  const ny = cy < by ? by : cy > by + bh ? by + bh : cy;
  let dx = cx - nx;
  let dy = cy - ny;
  const d2 = dx * dx + dy * dy;
  if (d2 >= r * r) return false;
  if (d2 > 1e-9) {
    const d = Math.sqrt(d2);
    const pen = r - d;
    out.x = (dx / d) * pen;
    out.y = (dy / d) * pen;
    return true;
  }
  // Center inside the box: push out along the shallowest axis.
  const left = cx - bx;
  const right = bx + bw - cx;
  const top = cy - by;
  const bottom = by + bh - cy;
  const m = Math.min(left, right, top, bottom);
  dx = 0;
  dy = 0;
  if (m === left) dx = -(left + r);
  else if (m === right) dx = right + r;
  else if (m === top) dy = -(top + r);
  else dy = bottom + r;
  out.x = dx;
  out.y = dy;
  return true;
}
