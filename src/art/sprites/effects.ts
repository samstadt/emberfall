/**
 * Shots and their bursts (§27): big, round and readable. Wick's are warm with a pale core; enemy shots are cool
 * and bright with a dark outline, never warm. Each has a second frame (`_b`) for a 2-frame shimmer, and there
 * is a 4-frame burst (`pop_0` to `pop_3`, tinted to the shot's colour when it's shown).
 */
import { PALETTE } from '../palette';
import { hash2, mul, Pix } from '../pix';

function playerShot(b: boolean): Pix {
  const p = new Pix(12, 12);
  p.ellipse(6, 6, 4.6, 4.6, PALETTE.orange);
  p.ellipse(5.6, 5.6, 3.6, 3.6, PALETTE.yellow);
  p.ellipse(b ? 5.2 : 5.8, b ? 5.8 : 5.2, 1.7, 1.7, PALETTE.cream);
  p.set(b ? 4 : 5, b ? 5 : 4, PALETTE.white);
  return p.outline(mul(PALETTE.ember, 0.55), true);
}

function enemyShot(color: number, b: boolean, thick: boolean): Pix {
  const size = thick ? 12 : 10;
  const c = size / 2;
  const p = new Pix(size, size);
  if (thick) p.ellipse(c, c, 5.6, 5.6, PALETTE.outline);
  p.ellipse(c, c, 3.7, 3.7, color);
  p.ellipse(c, c, 3.7, 3.7, mul(color, 0.72));
  p.ellipse(c - 0.4, c - 0.4, 3, 3, color);
  p.ellipse(b ? c - 0.2 : c - 0.8, b ? c - 0.8 : c - 0.2, 1.5, 1.5, PALETTE.white);
  return p.outline(PALETTE.outline, true);
}

function pop(i: number): Pix {
  const p = new Pix(14, 14);
  const r = 2 + i * 1.5;
  const a = 1 - i * 0.2;
  // A ring that opens, with four sparks flying off the corners.
  p.ellipse(7, 7, r, r, PALETTE.white, a);
  if (i > 0)
    for (let y = 0; y < 14; y++)
      for (let x = 0; x < 14; x++)
        if ((x + 0.5 - 7) ** 2 + (y + 0.5 - 7) ** 2 < (r - 1.4) ** 2) p.erase(x, y);
  const d = 1.5 + i * 1.4;
  for (const [sx, sy] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ] as const)
    p.set(Math.round(6.5 + sx * d), Math.round(6.5 + sy * d), PALETTE.white, a);
  return p;
}

/** A splash left on the floor where something died; white, tinted to the enemy's colour when shown. */
function splat(i: number): Pix {
  const p = new Pix(12, 8);
  const spots: readonly (readonly [number, number, number, number])[][] = [
    [
      [5.5, 4, 3.6, 2.2],
      [9.5, 5.5, 1.4, 1],
      [1.5, 2.5, 1, 0.8],
    ],
    [
      [6.5, 4.5, 3, 2.6],
      [2.5, 5.5, 1.6, 1],
      [10.5, 2, 0.8, 0.8],
      [4.5, 1, 0.8, 0.6],
    ],
    [
      [4.5, 3.5, 2.6, 1.8],
      [8.5, 5, 2.2, 1.6],
      [10.5, 1.5, 0.8, 0.6],
    ],
  ];
  for (const [x, y, rx, ry] of spots[i % spots.length]!) p.ellipse(x, y, rx, ry, PALETTE.white);
  return p;
}

/** The burn a blast leaves: a dark patch, darkest in a broken ring. */
function scorch(): Pix {
  const p = new Pix(28, 18);
  for (let y = 0; y < 18; y++)
    for (let x = 0; x < 28; x++) {
      const d = Math.hypot((x + 0.5 - 14) / 13, (y + 0.5 - 9) / 8);
      if (d >= 1) continue;
      const ring = 1 - Math.abs(d - 0.62) * 2.6;
      const a = Math.max(0.45, Math.min(1, ring * 1.1)) * (hash2(x, y, 77) < 0.82 ? 1 : 0.6);
      if (d > 0.86 && hash2(x, y, 5) < 0.45) continue;
      // Soot, with a few embers still glowing in the ring.
      const ember = ring > 0.55 && hash2(x, y, 31) < 0.08;
      p.set(x, y, ember ? mul(PALETTE.ember, 0.7) : 0x050408, a);
    }
  return p;
}

export const SPLATS = 3;

/** Shot and burst textures, by texture key. */
export function effectFrames(): Map<string, Pix> {
  const out = new Map<string, Pix>();
  out.set('spark', playerShot(false));
  out.set('spark_b', playerShot(true));
  for (const [name, color] of [
    ['cyan', PALETTE.cyan],
    ['violet', PALETTE.violet],
    ['white', PALETTE.shotWhite],
  ] as const) {
    out.set(`eshot_${name}`, enemyShot(color, false, false));
    out.set(`eshot_${name}_b`, enemyShot(color, true, false));
    // Settings → Thick enemy-shot outlines: the same shots with a two-pixel dark edge.
    out.set(`eshot_${name}_thick`, enemyShot(color, false, true));
    out.set(`eshot_${name}_thick_b`, enemyShot(color, true, true));
  }
  for (let i = 0; i < 4; i++) out.set(`pop_${i}`, pop(i));
  for (let i = 0; i < SPLATS; i++) out.set(`splat_${i}`, splat(i));
  out.set('scorch', scorch());
  return out;
}
