/**
 * The ordinary enemies (§18, §27): creatures of water, rust, ink, moths and clockwork, drawn creepy-cute with
 * big eyes and a chunky outline. Frame names (the `enemies` atlas):
 *
 *   enemy_<id>              the portrait (same as idle_0)
 *   enemy_<id>.idle_<0-1>
 *   enemy_<id>.move_<0-1>
 *   enemy_<id>.tell         winding up an attack
 *   enemy_<id>.attack       the attack itself
 *   enemy_<id>.death_<0-4>  bursts and leaves a puddle of its own stuff
 *
 * Every sprite stands on the bottom of its canvas (one row is left for the outline), with its body about as wide
 * as its collider, so nothing about a fight changes with the art.
 */
import type { EnemyDef } from '../../schema/types';
import { isPaletteKey, PALETTE } from '../palette';
import { hash2, mul, Pix } from '../pix';

export interface Pose {
  /** 0 or 1: the two beats of an idle or a walk. */
  step: number;
  moving: boolean;
  tell: boolean;
  attack: boolean;
}

export type SpriteDraw = (p: Pix, s: Pose, base: number) => void;

export interface SpriteSpec {
  size: number;
  draw: SpriteDraw;
  /** What it leaves behind when it bursts (default: its own colour, darker). */
  splat?: number;
}

const INK: number = PALETTE.ink;
const WHITE: number = PALETTE.white;

/** A white eye with a dark pupil. `look`: where the pupil sits (-1 left, 0 middle, 1 right). */
export function eye(p: Pix, x: number, y: number, w: number, h: number, look = 0, pupil = INK): void {
  p.rect(x, y, w, h, WHITE);
  const px = x + Math.max(0, Math.min(w - 1, Math.round((w - 1) / 2 + look * 0.6 + 0.01)));
  p.rect(px, y + Math.floor(h / 2), 1, Math.max(1, Math.ceil(h / 2)), pupil);
}

/** A shape that narrows from `half` wide at `yBot` to a point at `yTop` (flame tips, drops, hoods). */
export function taper(
  p: Pix,
  cx: number,
  yTop: number,
  yBot: number,
  half: number,
  color: number,
  lean = 0,
  power = 0.8,
): void {
  p.fill((x, y) => {
    if (y < yTop || y > yBot) return false;
    const t = (y - yTop) / Math.max(0.001, yBot - yTop);
    return Math.abs(x - (cx + lean * (1 - t))) <= half * Math.pow(t, power);
  }, color);
}

/** A row of teeth along the top or bottom of a mouth. */
function teeth(p: Pix, x: number, y: number, w: number, down = true): void {
  for (let i = 0; i < w; i += 2)
    p.set(x + i, y, WHITE).set(x + i, y + (down ? 1 : -1), i % 4 === 0 ? WHITE : INK);
}

/** A cog: a disc with square teeth and a hole. */
export function cog(p: Pix, cx: number, cy: number, r: number, color: number, turn = 0, n = 8): void {
  for (let i = 0; i < n; i++) {
    const a = turn + (i / n) * Math.PI * 2;
    p.ellipse(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 1.3, 1.3, color);
  }
  p.blob(cx, cy, r, r, color, mul(color, 0.7));
  p.ellipse(cx, cy, Math.max(0.8, r * 0.3), Math.max(0.8, r * 0.3), mul(color, 0.4));
}

const SPECS: Record<string, SpriteSpec> = {
  // A fat drop of tower water on two stubby feet, always drooling.
  drip: {
    size: 24,
    draw(p, s, base) {
      const b = s.step;
      const sh = mul(base, 0.7);
      p.rect(8 - (s.moving && b ? 1 : 0), 20, 3, 3, sh).rect(13 + (s.moving && !b ? 1 : 0), 20, 3, 3, sh);
      taper(p, 12, 3 + b, 12 + b, 5.5, base, s.moving ? -1.5 : 0);
      p.blob(12, 14.5 + b, 6.6, 6 - b * 0.4, base, sh, PALETTE.shotWhite);
      eye(p, 7, 12 + b, 3, 3, 1);
      eye(p, 14, 12 + b, 3, 3, -1);
      if (s.tell || s.attack) {
        p.rect(9, 17 + b, 6, 3, INK);
        teeth(p, 9, 17 + b, 6);
      } else {
        p.rect(10, 17 + b, 4, 1, INK);
        p.rect(13, 18 + b, 1, 2 + b, PALETTE.shotWhite);
      }
    },
  },
  // What a Drip splits into.
  droplet: {
    size: 16,
    draw(p, s, base) {
      const b = s.step;
      taper(p, 8, 3 + b, 9 + b, 3.4, base);
      p.blob(8, 10 + b, 4.2, 4 - b * 0.4, base, mul(base, 0.72), WHITE);
      p.rect(5, 9 + b, 2, 2, INK).rect(9, 9 + b, 2, 2, INK);
      p.set(5, 9 + b, WHITE).set(9, 9 + b, WHITE);
    },
  },
  // A puddle with a frog's legs and far too wide a mouth.
  puddlejumper: {
    size: 24,
    draw(p, s, base) {
      const sh = mul(base, 0.68);
      const squat = s.tell ? 2 : 0;
      const up = s.attack ? 3 : s.step;
      // Legs: folded at rest, flat when crouched, stretched in the air.
      const ly = 22 - (s.attack ? 0 : 1);
      p.rect(4 - (s.attack ? 1 : 0), ly - 1, 4, 2, sh).rect(16 + (s.attack ? 1 : 0), ly - 1, 4, 2, sh);
      if (s.attack) p.rect(5, 17, 2, 4, sh).rect(17, 17, 2, 4, sh);
      p.blob(12, 15 - up + squat, 7.5, 5.5 - squat * 0.6, base, sh, PALETTE.shotWhite);
      // Eyes on top, like a frog.
      p.blob(8, 10 - up + squat, 2.6, 2.6, base, sh).blob(16, 10 - up + squat, 2.6, 2.6, base, sh);
      eye(p, 7, 9 - up + squat, 3, 3, 0);
      eye(p, 15, 9 - up + squat, 3, 3, 0);
      const my = 16 - up + squat;
      if (s.tell || s.attack) p.rect(7, my, 10, 3, INK).rect(9, my + 2, 6, 1, PALETTE.hurtRed);
      else
        p.rect(6, my, 12, 1, INK)
          .set(6, my - 1, INK)
          .set(17, my - 1, INK);
    },
  },
  // A living hand bell on little feet. Its clapper is its tongue.
  bellhop: {
    size: 24,
    draw(p, s, base) {
      const sh = mul(base, 0.68);
      const swing = s.attack ? 2 : s.tell ? -1 : s.step ? 1 : 0;
      p.rect(8, 21, 3, 2, INK).rect(14, 21, 3, 2, INK);
      // Handle
      p.rect(11, 3, 3, 3, PALETTE.brass).rect(12, 4, 1, 1, INK);
      // The bell: a dome that flares at the lip.
      p.fill(
        (x, y) => {
          if (y < 6 || y > 19) return false;
          const t = (y - 6) / 13;
          return Math.abs(x - 12) <= 3.2 + t * 4.2 + (t > 0.85 ? 1.2 : 0);
        },
        (x, y) => (x + y * 0.4 > 20 ? sh : base),
      );
      p.rect(4, 18, 16, 1, PALETTE.brass);
      p.set(8, 8, PALETTE.shotWhite).set(8, 9, PALETTE.shotWhite);
      eye(p, 7, 11, 3, 3, swing > 0 ? 1 : swing < 0 ? -1 : 0);
      eye(p, 14, 11, 3, 3, swing > 0 ? 1 : swing < 0 ? -1 : 0);
      // Mouth and clapper tongue
      p.rect(10, 16, 5, 1, INK);
      p.rect(11 + swing, 20, 3, 3, s.tell || s.attack ? PALETTE.violet : PALETTE.brass);
    },
  },
  // The Chandlery (the Gearworks' other way down). A candle that melted and kept going: slumped, heavy-lidded,
  // its wick long out and still smoking. It leaves soft wax wherever it drags itself.
  waxling: {
    size: 24,
    splat: PALETTE.wax,
    draw(p, s, base) {
      const b = s.step;
      const sh = mul(base, 0.7);
      const sag = s.tell ? 1 : 0;
      p.ellipse(12, 21, 9 + (s.moving ? b : 0), 2, sh);
      p.fill(
        (x, y) => y >= 8 + b + sag && y <= 21 && Math.abs(x - 12) <= 5.2 + (y - 8) * 0.28,
        (x, y) => (x > 14 || y > 19 ? sh : base),
      );
      // Drips down its sides and a lump where it folded over.
      p.rect(6, 13 + b, 1, 5, base)
        .rect(17, 11 + b, 1, 7, sh)
        .rect(5, 17, 2, 2, base);
      p.ellipse(14, 9 + b + sag, 2, 1, mul(base, 1.08));
      // The dead wick, still smoking.
      p.rect(12, 5 + b + sag, 1, 3, PALETTE.soot);
      p.set(13, 3 + b, PALETTE.silver, 0.6).set(12, 1 + b, PALETTE.silver, 0.4);
      eye(p, 8, 12 + b, 3, 3, 1);
      eye(p, 13, 12 + b, 3, 3, -1);
      p.rect(8, 12 + b, 3, 1, sh).rect(13, 12 + b, 3, 1, sh);
      if (s.tell || s.attack) p.rect(10, 16 + b, 4, 2, INK);
      else p.rect(10, 17 + b, 4, 1, INK).set(13, 18 + b, base);
    },
  },
  // A thin taper in a brass dish, burning with a cold blue flame that isn't its own. It spits it.
  taper: {
    size: 16,
    splat: PALETTE.wax,
    draw(p, s, base) {
      const sh = mul(base, 0.74);
      p.ellipse(8, 14, 6, 1.4, PALETTE.brass).rect(3, 14, 11, 1, mul(PALETTE.brass, 0.65));
      p.rect(6, 5, 4, 9, base).rect(9, 5, 1, 9, sh).rect(5, 7, 1, 3, base);
      const hot = s.tell || s.attack;
      taper(p, 8, s.step ? 0 : 1, 4, hot ? 2.4 : 1.8, hot ? PALETTE.shotWhite : PALETTE.cyan);
      p.set(8, 3, PALETTE.white);
      p.rect(6, 8, 1, 2, INK).rect(9, 8, 1, 2, INK);
      if (hot) p.rect(7, 11, 2, 1, INK);
    },
  },
  // A dipping rack that walks: a beam on two legs with half-made candles swinging under it. It hops, and the
  // landing shakes hot wax off in a ring.
  dipper: {
    size: 24,
    splat: PALETTE.wax,
    draw(p, s, base) {
      const sh = mul(base, 0.64);
      const squat = s.tell ? 2 : 0;
      const up = s.attack ? 3 : s.step;
      const y0 = 5 - up + squat;
      // Legs: splayed when crouched, straight in the air.
      const spread = s.tell ? 1 : 0;
      p.line(6, y0 + 5, 5 - spread, 22, sh, 2).line(18, y0 + 5, 19 + spread, 22, sh, 2);
      // Three candles on strings, swinging with the step.
      const swing = s.attack ? 0 : s.step ? 1 : -1;
      for (const [x, len] of [
        [8, 6],
        [12, 8],
        [16, 6],
      ] as const) {
        p.line(x, y0 + 5, x + swing, y0 + 7, PALETTE.soot);
        p.rect(x - 1 + swing, y0 + 7, 3, len, PALETTE.wax).rect(
          x + 1 + swing,
          y0 + 7,
          1,
          len,
          mul(PALETTE.wax, 0.8),
        );
      }
      // The beam, with the face on it.
      p.rect(3, y0, 18, 5, base)
        .rect(3, y0 + 4, 18, 1, sh)
        .rect(3, y0, 18, 1, mul(base, 1.25));
      eye(p, 7, y0 + 1, 3, 3, 0);
      eye(p, 14, y0 + 1, 3, 3, 0);
      p.rect(11, y0 + 2, 2, 1, INK);
    },
  },
  // A candle snuffer that got tired of waiting to be picked up: a sooty cone on a long handle. It lines up
  // with a flame and rushes it.
  snuffer: {
    size: 24,
    draw(p, s, base) {
      const sh = mul(base, 0.66);
      const lift = s.tell ? -2 : 0;
      const b = s.moving ? s.step : 0;
      p.rect(8 - b, 21, 3, 2, INK).rect(14 + b, 21, 3, 2, INK);
      // The handle runs up and back from the cone.
      p.line(16, 9 + lift, 22, 2 + lift, PALETTE.brass, 2);
      p.ellipse(22, 2 + lift, 1.5, 1.5, PALETTE.brass);
      // The cone: narrow on top, flared at the mouth.
      p.fill(
        (x, y) => {
          if (y < 4 + lift || y > 20) return false;
          const t = (y - 4 - lift) / (16 - lift);
          return Math.abs(x - 12) <= 1.5 + t * 6.5 + (t > 0.9 ? 1 : 0);
        },
        (x, y) => (x + y * 0.3 > 17 ? sh : base),
      );
      p.rect(3, 19, 18, 1, mul(base, 1.3));
      // Soot round the mouth, where it has put out a lot of flames.
      p.rect(5, 18, 14, 1, PALETTE.soot);
      const glow = s.tell || s.attack ? PALETTE.cyan : WHITE;
      p.rect(8, 11 + lift, 3, 3, glow).rect(13, 11 + lift, 3, 3, glow);
      p.set(9, 12 + lift, INK).set(14, 12 + lift, INK);
      p.rect(10, 16, 4, 1, INK);
    },
  },
  // A crate that was never a crate.
  mimic: {
    size: 24,
    draw(p, s, base) {
      const sh = mul(base, 0.66);
      const open = s.tell || s.attack || (s.moving && s.step) ? 3 : 1;
      const b = s.moving ? s.step : 0;
      p.rect(6 - b, 21, 3, 2, INK).rect(15 + b, 21, 3, 2, INK);
      // Lower jaw (the box)
      p.rect(4, 13, 16, 8, base).rect(4, 19, 16, 2, sh).rect(18, 13, 2, 8, sh);
      p.rect(5, 15, 14, 1, mul(base, 1.25));
      // Mouth
      p.rect(5, 13 - open, 14, open + 1, INK);
      teeth(p, 5, 13, 14, false);
      // Lid, tipped open
      p.rect(4, 7 - open, 16, 6, base)
        .rect(4, 7 - open, 16, 1, mul(base, 1.3))
        .rect(18, 7 - open, 2, 6, sh);
      teeth(p, 6, 13 - open, 12, true);
      p.rect(11, 9 - open, 2, 3, PALETTE.brass);
      eye(p, 6, 8 - open, 3, 3, 1, PALETTE.hurtRed);
      eye(p, 15, 8 - open, 3, 3, -1, PALETTE.hurtRed);
    },
  },
  // A gnat grown around a tiny gear.
  gnat_gear: {
    size: 16,
    draw(p, s, base) {
      const flap = s.step ? 2 : -1;
      p.ellipse(3.5, 6 - flap, 3, 1.6, PALETTE.shotWhite, 0.85).ellipse(
        12.5,
        6 - flap,
        3,
        1.6,
        PALETTE.shotWhite,
        0.85,
      );
      cog(p, 8, 9, 3.6, base, s.step ? 0.4 : 0, 6);
      p.rect(7, 8, 2, 2, s.tell || s.attack ? PALETTE.hurtRed : WHITE).set(8, 9, INK);
      p.set(8, 13, INK).set(8, 14, s.attack ? PALETTE.silver : INK);
    },
  },
  // A rust-eaten grub that tunnels under the floor.
  rustcrawler: {
    size: 24,
    draw(p, s, base) {
      const sh = mul(base, 0.64);
      const w = s.step;
      // Three plated segments, the head biggest.
      p.blob(17 - w, 18, 3.4, 3.4, sh, mul(sh, 0.8));
      p.blob(14, 16 + w, 4.4, 4.4, mul(base, 0.85), sh);
      p.blob(10, 14, 6, 6, base, sh, PALETTE.amber);
      for (let i = 0; i < 3; i++) p.rect(5 + i * 4 + (w && i % 2 ? 1 : 0), 20, 2, 3, INK);
      p.set(7, 10, mul(base, 1.35)).set(12, 9, mul(base, 1.35)).set(9, 17, sh);
      eye(p, 6, 11, 3, 3, -1);
      eye(p, 11, 11, 3, 3, -1);
      // Mandibles
      const open = s.tell || s.attack ? 2 : 0;
      p.rect(4 - open, 16, 2, 3, PALETTE.silver).rect(8 + open, 17, 2, 3, PALETTE.silver);
      if (s.attack) p.rect(6, 17, 2, 2, INK);
    },
  },
  // A moth that eats candle flames. Guess who it has seen.
  wick_eater_moth: {
    size: 24,
    draw(p, s, base) {
      const sh = mul(base, 0.66);
      const up = s.step ? 3 : 0;
      const dive = s.attack ? 2 : 0;
      for (const side of [-1, 1]) {
        // Upper and lower wing
        p.poly(
          [
            [12 + side * 2, 11],
            [12 + side * 11, 5 + up - dive],
            [12 + side * 10, 13 - up * 0.3],
            [12 + side * 3, 14],
          ],
          base,
        );
        p.poly(
          [
            [12 + side * 2, 13],
            [12 + side * 8, 15 - up * 0.3],
            [12 + side * 6, 19 - up * 0.6],
            [12 + side * 2, 16],
          ],
          sh,
        );
        // An eye-spot on each wing
        p.ellipse(12 + side * 7, 9.5 + up * 0.5 - dive * 0.5, 1.6, 1.6, PALETTE.amber);
        p.set(Math.floor(12 + side * 7), Math.floor(9.5 + up * 0.5 - dive * 0.5), INK);
      }
      p.blob(12, 13, 2.6, 5, PALETTE.wax, mul(PALETTE.wax, 0.7));
      p.rect(10, 9, 2, 2, INK).rect(13, 9, 2, 2, INK);
      p.set(10, 7, sh).set(9, 6, sh).set(14, 7, sh).set(15, 6, sh);
      if (s.tell || s.attack) p.rect(11, 12, 3, 2, INK);
    },
  },
  // A clock in armour. It waits for you to line up, then it comes.
  clock_sentinel: {
    size: 28,
    draw(p, s, base) {
      const sh = mul(base, 0.66);
      const b = s.moving ? s.step : 0;
      const rear = s.tell ? 2 : 0;
      p.rect(7 - b, 25, 4, 2, INK).rect(17 + b, 25, 4, 2, INK);
      // Armoured block with a pointed helm
      p.rect(5, 9 - rear, 18, 16 + rear, base)
        .rect(21, 9 - rear, 2, 16 + rear, sh)
        .rect(5, 23, 18, 2, sh);
      p.poly(
        [
          [5, 9 - rear],
          [14, 3 - rear],
          [23, 9 - rear],
        ],
        mul(base, 1.2),
      );
      p.rect(5, 9 - rear, 18, 1, mul(base, 1.35));
      for (const [x, y] of [
        [6, 11],
        [21, 11],
        [6, 22],
        [21, 22],
      ] as const)
        p.set(x, y - rear, PALETTE.silver);
      // The clock face is its face: two hands for eyebrows.
      p.blob(14, 16 - rear, 6, 6, PALETTE.wax, mul(PALETTE.wax, 0.78));
      const angry = s.tell || s.attack;
      p.rect(11, 14 - rear, 2, 3, angry ? PALETTE.hurtRed : INK).rect(
        16,
        14 - rear,
        2,
        3,
        angry ? PALETTE.hurtRed : INK,
      );
      p.line(10, 12 - rear + (angry ? 0 : 1), 13, 13 - rear, INK).line(
        18,
        12 - rear + (angry ? 0 : 1),
        15,
        13 - rear,
        INK,
      );
      p.rect(12, 19 - rear, 5, 1, INK);
      if (s.attack) p.rect(12, 19 - rear, 5, 2, INK).rect(13, 20 - rear, 3, 1, WHITE);
    },
  },
  // Barnacles grown into one grumpy lump. Drips hatch out of it.
  barnacle_cluster: {
    size: 28,
    draw(p, s, base) {
      const sh = mul(base, 0.62);
      const swell = s.tell ? 1.2 : 0;
      const cone = (cx: number, w: number, h: number, open: number): void => {
        p.poly(
          [
            [cx - w, 26],
            [cx - w * 0.45, 26 - h],
            [cx + w * 0.45, 26 - h],
            [cx + w, 26],
          ],
          base,
        );
        p.poly(
          [
            [cx + w * 0.2, 26],
            [cx + w * 0.3, 26 - h],
            [cx + w * 0.45, 26 - h],
            [cx + w, 26],
          ],
          sh,
        );
        p.ellipse(cx, 26 - h + 0.5, w * 0.45, 1.2 + open, INK);
      };
      cone(7, 5, 9 + s.step, s.attack ? 1 : 0);
      cone(21, 5, 11 - s.step, s.attack ? 1 : 0);
      cone(14, 8 + swell, 17 + swell, 0);
      // One big eye peering out of the middle one
      p.ellipse(14, 12.5 - swell, 3.4, 3, WHITE);
      p.rect(13, 12 - swell, 2, 3, INK);
      if (s.tell || s.attack) p.ellipse(14, 9.5 - swell, 3, 1.4, PALETTE.seafoam);
      for (let i = 0; i < 6; i++)
        p.set(4 + Math.floor(hash2(i, 3) * 20), 20 + Math.floor(hash2(i, 7) * 5), mul(base, 1.3));
    },
  },
  // A boiler on legs, one bad day from bursting.
  pressure_valve: {
    size: 24,
    draw(p, s, base) {
      const hot = s.tell || s.attack;
      const col = hot ? PALETTE.orange : base;
      const sh = mul(col, 0.66);
      const b = s.moving ? s.step : 0;
      const puff = s.tell ? 1 : 0;
      p.rect(7 - b, 20, 3, 3, INK).rect(14 + b, 20, 3, 3, INK);
      p.blob(12, 14, 7 + puff, 6.5 + puff, col, sh, PALETTE.yellow);
      // Wheel on top
      p.rect(11, 3, 2, 5, PALETTE.silver)
        .rect(8, 3 + s.step, 8, 2, PALETTE.silver)
        .rect(8, 3 + s.step, 8, 1, WHITE);
      // Rivets and a gauge for a face
      p.set(6, 14, sh).set(18, 12, sh).set(12, 20, sh);
      eye(p, 7, 11, 3, 3, 0);
      eye(p, 14, 11, 3, 3, 0);
      p.rect(10, 17, 5, 1, INK);
      if (hot) p.rect(10, 16, 5, 3, INK).rect(11, 17, 3, 1, PALETTE.yellow);
      if (s.attack || s.tell)
        p.ellipse(19, 6, 2, 2, PALETTE.shotWhite, 0.8).ellipse(21, 3, 1.4, 1.4, PALETTE.shotWhite, 0.6);
    },
  },
  // A spill of archive ink that learned to walk.
  inkblot: {
    size: 24,
    draw(p, s, base) {
      const dark = mul(base, 0.55);
      const b = s.step;
      // A blobby outline: a few overlapping lumps, and drips underneath.
      p.ellipse(12, 15, 8, 5.5 - b * 0.4, base);
      p.ellipse(8, 12 + b, 4.5, 4.5, base)
        .ellipse(15, 11 - b, 5, 5, base)
        .ellipse(12, 9, 4, 3.5, base);
      p.rect(5 + b, 19, 2, 3, base)
        .rect(11, 19, 2, 4 - b, base)
        .rect(17 - b, 19, 2, 3, base);
      p.ellipse(14, 17, 6, 3, dark);
      p.set(9, 8, PALETTE.violetGray).set(8, 9, PALETTE.violetGray);
      // Pale eyes of different sizes
      p.rect(7, 12, 3, 4, WHITE).rect(8, 14, 1, 2, INK);
      p.rect(13, 11, 4, 4, WHITE).rect(14, 13, 2, 2, INK);
      if (s.tell || s.attack) p.rect(9, 17, 5, 2, PALETTE.violet);
    },
  },
  // A drowned chorister, still holding the note.
  hollow_choir: {
    size: 24,
    draw(p, s, base) {
      const sh = mul(base, 0.72);
      const b = s.step;
      const sing = s.tell || s.attack;
      // Hooded robe with a ragged hem, floating.
      taper(p, 12, 2 + b, 9 + b, 6, base, 0, 0.55);
      p.rect(6, 9 + b, 12, 9, base).rect(16, 9 + b, 2, 9, sh);
      for (let i = 0; i < 6; i++) p.rect(6 + i * 2, 18 + b, 2, 2 + ((i + b) % 2) * 2, i > 4 ? sh : base);
      // The face is a hole
      p.ellipse(12, 10 + b, 4.2, 4.4, INK);
      p.rect(9, 8 + b, 2, 2, PALETTE.cyan).rect(13, 8 + b, 2, 2, PALETTE.cyan);
      p.ellipse(12, 12.5 + b, sing ? 2 : 1, sing ? 2.4 : 0.8, sing ? PALETTE.cyan : PALETTE.stoneLight);
      // Sleeves
      p.rect(3, 12 + b - (sing ? 3 : 0), 3, 4, sh).rect(18, 12 + b - (sing ? 3 : 0), 3, 4, sh);
    },
  },
  // A lamplighter's helper with a lantern for a head and a door for a shield.
  lampjack: {
    size: 26,
    draw(p, s, base) {
      const b = s.moving ? s.step : 0;
      const coat = PALETTE.slate;
      p.rect(8 - b, 22, 4, 3, INK).rect(14 + b, 22, 4, 3, INK);
      // Body
      p.rect(7, 13, 12, 10, coat).rect(17, 13, 2, 10, mul(coat, 0.7)).rect(7, 21, 12, 2, mul(coat, 0.7));
      p.rect(12, 14, 1, 8, PALETTE.brass);
      // Lantern head
      p.rect(10, 1, 5, 2, base).rect(8, 3, 9, 9, base).rect(8, 11, 9, 2, mul(base, 0.7));
      const glow = s.tell || s.attack ? PALETTE.white : PALETTE.yellow;
      p.rect(9, 4, 7, 7, glow);
      p.rect(10, 6, 2, 3, INK).rect(13, 6, 2, 3, INK);
      if (s.attack) p.rect(11, 9, 3, 2, INK);
      // Shield, held in front
      p.rect(1, 9, 7, 13, PALETTE.rust)
        .rect(1, 9, 7, 1, mul(PALETTE.rust, 1.3))
        .rect(6, 9, 2, 13, mul(PALETTE.rust, 0.7));
      p.rect(3, 14, 2, 2, PALETTE.brass);
      p.rect(19, 15, 3, 4, coat);
    },
  },
};

const POSES: readonly (readonly [string, Partial<Pose>])[] = [
  ['idle_0', {}],
  ['idle_1', { step: 1 }],
  ['move_0', { moving: true }],
  ['move_1', { moving: true, step: 1 }],
  ['tell', { tell: true }],
  ['attack', { attack: true }],
];

export const DEATH_FRAMES = 5;

/** The generic death: the sprite sags, bursts into flecks, and leaves a small puddle. */
export function deathFrames(base: Pix, splat: number, n: number, seed = 1): Pix[] {
  const out: Pix[] = [];
  for (let i = 0; i < n; i++) {
    const t = (i + 1) / n;
    const p = new Pix(base.w, base.h);
    const ground = base.h - 2;
    // The puddle grows as the body goes.
    const pr = (base.w / 2 - 2) * Math.min(1, t * 1.3);
    p.ellipse(base.w / 2, ground - 0.5, pr, Math.max(1, pr * 0.28), splat);
    if (t < 0.85) {
      const body = base.squashed(1 + t * 0.5, Math.max(0.12, 1 - t * 1.15));
      p.blit(body, 0, 0);
      // Flash pale at the moment it bursts.
      if (i === 0) p.recolor((c) => (c === PALETTE.outline ? c : mul(c, 1.35)));
    }
    // Flecks thrown outward, falling back.
    const flecks = 5 + Math.floor(base.w / 6);
    for (let k = 0; k < flecks; k++) {
      const a = hash2(k, seed) * Math.PI * 2;
      const d = (0.25 + hash2(k, seed + 5) * 0.3) * base.w * Math.min(1, t * 1.6);
      const arc = Math.sin(Math.min(1, t * 1.2) * Math.PI) * base.h * 0.3;
      const x = base.w / 2 + Math.cos(a) * d;
      const y = Math.min(ground, ground - 2 - Math.abs(Math.sin(a)) * 3 - arc);
      if (t < 1 || k % 2 === 0) p.rect(Math.round(x), Math.round(y), t < 0.6 ? 2 : 1, t < 0.6 ? 2 : 1, splat);
    }
    out.push(p.outline(PALETTE.outline));
  }
  return out;
}

/** Colour of an enemy's body, from its data. */
export function lookColor(def: EnemyDef): number {
  return isPaletteKey(def.look.color) ? PALETTE[def.look.color] : PALETTE.slate;
}

/** All frames for the enemies that have a drawing here. Returns the ids it covered. */
export function enemyFrames(
  defs: Iterable<EnemyDef>,
  specs: Record<string, SpriteSpec> = SPECS,
): Map<string, Pix> {
  const out = new Map<string, Pix>();
  for (const def of defs) {
    const spec = specs[def.id];
    if (!spec) continue;
    const base = lookColor(def);
    const key = `enemy_${def.id}`;
    for (const [name, over] of POSES) {
      const p = new Pix(spec.size, spec.size);
      spec.draw(p, { step: 0, moving: false, tell: false, attack: false, ...over }, base);
      out.set(`${key}.${name}`, p.shadeEdges().outline(PALETTE.outline, true));
    }
    const idle = out.get(`${key}.idle_0`)!;
    out.set(key, idle.clone());
    deathFrames(idle, spec.splat ?? mul(base, 0.6), DEATH_FRAMES, def.id.length).forEach((f, i) =>
      out.set(`${key}.death_${i}`, f),
    );
  }
  return out;
}

export const ENEMY_SPECS = SPECS;
