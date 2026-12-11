/**
 * The six flames (§22, §27): 24 × 24, drawn from one pose function so every animation frame comes from the
 * same shape. Frame names (the `player` atlas):
 *
 *   char_<id>                      the portrait (same as idle_d_0)
 *   char_<id>.idle_<dir>_<0-3>     flicker
 *   char_<id>.walk_<dir>_<0-3>
 *   char_<id>.shoot_<dir>_<0-1>
 *   char_<id>.hurt_<0-1>
 *   char_<id>.death_<0-7>          shrinks to a wisp of smoke
 *   char_<id>.hold                 holding an item overhead
 *
 * `<dir>` is d, u, l or r. `char_<id>_alt` has the same frames in the character's other colours, and
 * `char_<id>_locked` is a single dark silhouette.
 */
import type { CharacterDef, FlameColors } from '../../schema/types';
import { PALETTE } from '../palette';
import { mul, Pix } from '../pix';

export const CHAR_SIZE = 24;
export const DIRS = ['d', 'u', 'l', 'r'] as const;
export type Dir = (typeof DIRS)[number];

type Eyes = 'open' | 'blink' | 'hurt' | 'happy' | 'wide';

export interface FlamePose {
  dir: Dir;
  /** How far the tip leans sideways, in pixels (positive: right). */
  lean: number;
  /** Lifted off the ground by this many pixels. */
  bob: number;
  /** Tip height: 1 normal, less when squashed. */
  tall: number;
  /** Body width: 1 normal. */
  wide: number;
  eyes: Eyes;
  mouth: boolean;
  /** Whole flame size (death): 1 normal. */
  size: number;
  /** Smoke puffs (death): 0 none, to 1. */
  smoke: number;
  /** Canvas size in pixels (24 for the characters; bigger for the flame bosses). */
  canvas: number;
  /** 'hollow': empty white eyes (the dark mirrors of Wick). */
  hollow: boolean;
}

const POSE: FlamePose = {
  dir: 'd',
  lean: 0,
  bob: 0,
  tall: 1,
  wide: 1,
  eyes: 'open',
  mouth: false,
  size: 1,
  smoke: 0,
  canvas: CHAR_SIZE,
  hollow: false,
};

/** One flame layer: a round body with a tapering tip. `s` scales it about its foot. */
function flameShape(p: FlamePose, width: number, height: number, s: number, lift: number) {
  const u = p.canvas / CHAR_SIZE;
  const CX = p.canvas / 2;
  const k = s * p.size * u;
  const base = p.canvas - 2 - p.bob - lift * p.size * u;
  const rx = 6.6 * width * p.wide * k;
  const ry = 6 * k;
  const cy = base - ry;
  const top = base - 19.5 * height * p.tall * k;
  const lean = p.lean * k;
  return (x: number, y: number): boolean => {
    if (y > base) return false;
    if (y >= cy) return ((x - CX) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
    if (y < top) return false;
    const t = (y - top) / (cy - top);
    const half = rx * Math.pow(t, 0.72);
    const mid = CX + lean * Math.pow(1 - t, 1.3);
    return Math.abs(x - mid) <= half;
  };
}

function drawEyes(p: Pix, pose: FlamePose, width: number, ink: number, glint: number): void {
  if (pose.dir === 'u' || pose.size < 0.55) return;
  const u = pose.canvas / CHAR_SIZE;
  const CX = pose.canvas / 2;
  const BASE = pose.canvas - 2;
  const y = Math.round(BASE - pose.bob - 7 * pose.size * u);
  const shift = Math.round((pose.dir === 'l' ? -2 : pose.dir === 'r' ? 2 : 0) * u);
  const gap = Math.max(2, Math.round(2.2 * width * pose.wide * u));
  if (pose.hollow) {
    // Empty sockets, each a little too tall.
    const e = Math.max(3, Math.round(3 * u));
    for (const x of [CX - gap - e + 1 + shift, CX + gap - 1 + shift]) {
      p.rect(x, y - 1, e, e + 1, glint);
      if (pose.eyes === 'wide') p.rect(x + 1, y, e - 2, e - 1, PALETTE.flareRed);
    }
    if (pose.mouth) p.rect(CX - 2 + shift, y + e + 1, 4, 2, glint);
    return;
  }
  // Big eyes, wide apart: the cute half of creepy-cute.
  const xs = [CX - gap - 2 + shift, CX + gap - 1 + shift];
  xs.forEach((x, i) => {
    switch (pose.eyes) {
      case 'blink':
        p.rect(x, y + 1, 3, 1, ink);
        break;
      case 'hurt':
        // > <
        p.set(x + (i === 0 ? 0 : 2), y, ink).set(x + 1, y + 1, ink);
        p.set(x + (i === 0 ? 0 : 2), y + 2, ink);
        break;
      case 'happy':
        // ^ ^
        p.set(x, y + 1, ink)
          .set(x + 1, y, ink)
          .set(x + 2, y + 1, ink);
        break;
      case 'wide':
        p.rect(x, y - 1, 3, 4, PALETTE.white).rect(x + 1, y, 1, 2, PALETTE.ink);
        break;
      default:
        p.rect(x, y, 3, 3, ink).set(x, y, glint);
    }
  });
  if (pose.mouth) {
    const mx = CX - 1 + shift;
    p.rect(mx, y + 3, 2, 2, ink);
  }
}

/** One frame of a flame. */
export function drawFlame(c: FlameColors, width: number, height: number, over: Partial<FlamePose> = {}): Pix {
  const pose = { ...POSE, ...over };
  const p = new Pix(pose.canvas, pose.canvas);
  const u = pose.canvas / CHAR_SIZE;
  const CX = pose.canvas / 2;
  const BASE = pose.canvas - 2;
  if (pose.smoke > 0) {
    // Smoke: grey puffs drifting up as the flame goes out.
    const n = Math.ceil(pose.smoke * 4);
    for (let i = 0; i < n; i++) {
      const up = (pose.smoke * 14 + i * 3.2) * u;
      const x = CX + Math.sin(i * 2.1 + pose.smoke * 5) * 2.5 * u;
      const r = Math.max(0.8, 2.6 - i * 0.5 - Math.max(0, pose.smoke - 0.7) * 5) * u;
      p.ellipse(x, BASE - 5 * u - up, r, r, i % 2 ? PALETTE.stoneLight : PALETTE.silver, 0.9);
    }
  }
  if (pose.size > 0.12) {
    const outer = PALETTE[c.outer];
    const rim = PALETTE[c.rim];
    const body = flameShape(pose, width, height, 1, 0);
    // The rim colour hugs the lower right edge: the one shade of the "flat colour with one shade" look.
    const inner = flameShape({ ...pose, lean: pose.lean - 1 }, width * 0.86, height * 0.94, 1, 1.2);
    p.fill(body, (x, y) => (inner(x + 1.3, y + 0.5) ? outer : rim));
    // The inner flame burns above the face.
    p.fill(flameShape(pose, width * 0.9, height, 0.56, 6.4), PALETTE[c.mid]);
    p.fill(flameShape(pose, width * 0.9, height, 0.28, 7.6), PALETTE[c.core]);
    if (pose.dir === 'u') {
      // From behind: no face, a darker swirl down the back.
      const y0 = Math.round(BASE - pose.bob - 9 * pose.size * u);
      p.rect(CX - 1, y0, 2, 3, rim).set(CX + 1, y0 + 3, rim);
    } else {
      // Highlight
      const hy = Math.round(BASE - pose.bob - 10.5 * pose.size * pose.tall * u);
      const hx = Math.round(CX - 3.2 * width * pose.size * u);
      p.set(hx, hy, PALETTE.white).set(hx, hy + 1, PALETTE.cream);
    }
    // Dark flames (Soot) get pale eyes.
    const luma = ((outer >> 16) & 255) * 0.3 + ((outer >> 8) & 255) * 0.6 + (outer & 255) * 0.1;
    if (luma < 90) drawEyes(p, pose, width, PALETTE.cream, PALETTE.white);
    else drawEyes(p, pose, width, PALETTE.ink, PALETTE.white);
  }
  return p.outline(PALETTE.outline, true);
}

const LEAN: Record<Dir, number> = { d: 0, u: 0, l: 2.4, r: -2.4 };

/** Every frame of one character in one set of colours, by frame name. */
export function flameFrames(prefix: string, c: FlameColors, width: number, height: number): Map<string, Pix> {
  const out = new Map<string, Pix>();
  const f = (name: string, pose: Partial<FlamePose>): void => {
    out.set(`${prefix}.${name}`, drawFlame(c, width, height, pose));
  };
  for (const dir of DIRS) {
    // Idle: the tip sways and the flame breathes.
    const sway = [0, 1.1, 0, -1.1];
    const tall = [1, 1.04, 0.97, 1.04];
    for (let i = 0; i < 4; i++) f(`idle_${dir}_${i}`, { dir, lean: sway[i]!, tall: tall[i]! });
    // Walk: the tip trails behind and the body bounces.
    for (let i = 0; i < 4; i++) {
      const bounce = i % 2 === 0 ? 0 : 1;
      const side = dir === 'd' || dir === 'u' ? (i < 2 ? 1.3 : -1.3) : LEAN[dir] + (i % 2 ? 0.6 : -0.3);
      f(`walk_${dir}_${i}`, {
        dir,
        lean: side,
        bob: bounce,
        tall: dir === 'd' || dir === 'u' ? 0.93 + bounce * 0.07 : 0.96,
        wide: 1 + (1 - bounce) * 0.05,
      });
    }
    // Shoot: a quick squash with the mouth open, then back.
    f(`shoot_${dir}_0`, { dir, lean: LEAN[dir] * 0.6, tall: 0.82, wide: 1.1, mouth: true, eyes: 'wide' });
    f(`shoot_${dir}_1`, { dir, lean: LEAN[dir] * 0.3, tall: 1.08, wide: 0.96, mouth: true });
  }
  f('hurt_0', { eyes: 'hurt', tall: 0.7, wide: 1.15, lean: 2 });
  f('hurt_1', { eyes: 'hurt', tall: 0.85, wide: 1.05, lean: -2 });
  for (let i = 0; i < 8; i++) {
    const t = i / 7;
    f(`death_${i}`, {
      eyes: i < 2 ? 'hurt' : 'blink',
      size: Math.max(0, 1 - t * 1.25),
      lean: Math.sin(i * 1.7) * 2,
      smoke: Math.max(0, (i - 1) / 6),
    });
  }
  f('hold', { eyes: 'happy', tall: 1.1, bob: 1 });
  out.set(prefix, out.get(`${prefix}.idle_d_0`)!.clone());
  return out;
}

/** Every character's frames, their other colours, and a dark silhouette for locked ones. */
export function characterFrames(characters: Iterable<CharacterDef>): Map<string, Pix> {
  const out = new Map<string, Pix>();
  for (const ch of characters) {
    const l = ch.look;
    for (const [k, v] of flameFrames(`char_${ch.id}`, l, l.width, l.height)) out.set(k, v);
    for (const [k, v] of flameFrames(`char_${ch.id}_alt`, l.alt, l.width, l.height)) out.set(k, v);
    // The Pair's second flame, in its own colours.
    if (l.twin)
      for (const [k, v] of flameFrames(`char_${ch.id}_twin`, l.twin, l.width, l.height)) out.set(k, v);
    if (l.twinAlt)
      for (const [k, v] of flameFrames(`char_${ch.id}_twin_alt`, l.twinAlt, l.width, l.height)) out.set(k, v);
    const dark = drawFlame(l, l.width, l.height).recolor((c) =>
      c === PALETTE.outline ? c : mul(PALETTE.stoneDark, 0.9 + ((c >> 8) & 255) / 1200),
    );
    out.set(`char_${ch.id}_locked`, dark);
  }
  return out;
}
