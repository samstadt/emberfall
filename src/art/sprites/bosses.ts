/**
 * The bosses, their helpers and the three finales (§19). Same frame names as the ordinary enemies (they are
 * enemies), in the `bosses` atlas, with a 10-frame death:
 *
 *   enemy_<id>, enemy_<id>.idle_<0-1>, .move_<0-1>, .tell, .attack, .death_<0-9>
 */
import type { EnemyDef, FlameColors } from '../../schema/types';
import { PALETTE } from '../palette';
import { hash2, mix, mul, Pix } from '../pix';
import { drawFlame, type FlamePose } from './characters';
import { cog, deathFrames, lookColor, taper, type Pose, type SpriteSpec } from './enemies';

const INK: number = PALETTE.ink;
const WHITE: number = PALETTE.white;

export const BOSS_DEATH_FRAMES = 10;

const SPECS: Record<string, SpriteSpec> = {
  // The bell-ringer who never stopped ringing.
  sexton: {
    size: 40,
    draw(p, s, base) {
      const sh = mul(base, 0.66);
      const b = s.step;
      const swing = s.attack ? 9 : s.tell ? -6 : b ? 2 : -2;
      // Robe: a tall hooded cone with a ragged hem.
      taper(p, 18, 3 + b, 16, 8, base, 0, 0.6);
      p.fill(
        (x, y) => y >= 14 && y <= 36 && Math.abs(x - 18) <= 7 + (y - 14) * 0.22,
        (x) => (x > 22 ? sh : base),
      );
      for (let i = 0; i < 8; i++) p.rect(7 + i * 3, 36, 2, 1 + ((i + b) % 2) * 2, i > 5 ? sh : base);
      p.rect(17, 17, 2, 18, sh);
      // The face in the hood: a pale mask with hollow eyes.
      p.ellipse(18, 12 + b, 5.4, 5.6, INK);
      p.blob(18, 12.5 + b, 3.6, 4, PALETTE.wax, mul(PALETTE.wax, 0.75));
      const glow = s.tell || s.attack ? PALETTE.cyan : INK;
      p.rect(15, 11 + b, 2, 3, glow).rect(19, 11 + b, 2, 3, glow);
      p.rect(17, 15 + b, 3, 1, INK);
      // Arm and the bell on its chain.
      p.line(24, 19, 29, 16, sh, 3);
      const bx = 30 + swing * 0.6;
      const by = 25 - Math.abs(swing) * 0.4;
      p.line(30, 16, bx, by - 4, PALETTE.silver);
      taper(p, bx, by - 4, by + 4, 4.2, PALETTE.brass, 0, 0.5);
      p.rect(Math.round(bx) - 4, Math.round(by) + 3, 9, 1, mul(PALETTE.brass, 1.25));
      p.rect(Math.round(bx), Math.round(by) + 4, 2, 2, PALETTE.wax);
    },
  },
  // The foreman. He is mostly boiler now.
  foreman_rivet: {
    size: 40,
    draw(p, s, base) {
      const sh = mul(base, 0.64);
      const b = s.moving ? s.step : 0;
      const slam = s.attack ? 4 : 0;
      const lift = s.tell ? -6 : 0;
      p.rect(11 - b, 34, 6, 4, INK).rect(23 + b, 34, 6, 4, INK);
      // Barrel body with bands and rivets
      p.blob(20, 23, 12, 12, base, sh, PALETTE.amber);
      p.rect(9, 20, 22, 2, sh).rect(9, 28, 22, 2, sh);
      for (let i = 0; i < 5; i++) p.set(11 + i * 4, 20, PALETTE.silver).set(11 + i * 4, 28, PALETTE.silver);
      // Hard hat
      p.blob(20, 11, 8, 5, PALETTE.brass, mul(PALETTE.brass, 0.7), PALETTE.yellow);
      p.rect(10, 13, 20, 2, mul(PALETTE.brass, 0.7));
      // Furnace-grille face
      p.rect(13, 15, 14, 4, INK);
      const hot = s.tell || s.attack ? PALETTE.yellow : PALETTE.orange;
      p.rect(14, 16, 3, 2, hot).rect(23, 16, 3, 2, hot);
      p.rect(15, 23, 10, 4, INK);
      for (let i = 0; i < 5; i++) p.rect(15 + i * 2, 23, 1, 4, PALETTE.silver);
      // Fists like pistons
      p.blob(5, 26 + lift + slam, 4.5, 4.5, PALETTE.slate, mul(PALETTE.slate, 0.7), PALETTE.silver);
      p.blob(35, 26 + lift + slam, 4.5, 4.5, PALETTE.slate, mul(PALETTE.slate, 0.7), PALETTE.silver);
      p.line(9, 22, 7, 24 + lift + slam, sh, 3).line(31, 22, 33, 24 + lift + slam, sh, 3);
    },
  },
  // The Chandlery's mini-boss: the oldest snuffer, the size of a bell, black with the soot of every flame it has
  // put out. Smoke curls from under its rim.
  old_snuff: {
    size: 40,
    draw(p, s, base) {
      const sh = mul(base, 0.62);
      const b = s.moving ? s.step : 0;
      const lift = s.tell ? -4 : 0;
      const slam = s.attack ? 2 : 0;
      p.rect(12 - b, 35, 5, 3, INK).rect(23 + b, 35, 5, 3, INK);
      // The long hooked handle.
      p.line(26, 13 + lift, 36, 3 + lift, PALETTE.brass, 3);
      p.line(36, 3 + lift, 37, 8 + lift, PALETTE.brass, 2);
      // The cone.
      p.fill(
        (x, y) => {
          if (y < 4 + lift + slam || y > 33) return false;
          const t = (y - 4 - lift - slam) / (29 - lift - slam);
          return Math.abs(x - 20) <= 2.5 + t * 12 + (t > 0.9 ? 2 : 0);
        },
        (x, y) => (x + y * 0.35 > 30 ? sh : base),
      );
      p.rect(5, 32, 30, 2, mul(base, 1.3));
      for (let i = 0; i < 6; i++) p.rect(8 + i * 4, 27 + (i % 2), 3, 2, PALETTE.soot);
      p.ellipse(20, 6 + lift + slam, 2, 1.5, mul(base, 1.4));
      // Eyes: pale until it means it.
      const glow = s.tell || s.attack ? PALETTE.cyan : PALETTE.wax;
      p.ellipse(15, 18 + lift / 2, 2.6, 2.2, INK).ellipse(25, 18 + lift / 2, 2.6, 2.2, INK);
      p.rect(14, 17 + lift / 2, 2, 2, glow).rect(24, 17 + lift / 2, 2, 2, glow);
      // A mouth full of smoke.
      p.rect(15, 24, 10, 2, INK);
      for (let i = 0; i < 4; i++) p.set(16 + i * 3, 23 - ((i + s.step) % 2), PALETTE.silver, 0.5);
    },
  },
  // The Chandler: the woman who dipped every candle in Emberfall, gone to wax herself. A crown of cold-lit
  // tapers, an apron stiff with tallow, a dipping ladle she won't put down. She melts as she walks.
  the_chandler: {
    size: 48,
    splat: PALETTE.wax,
    draw(p, s, base) {
      const sh = mul(base, 0.7);
      const b = s.step;
      const raise = s.tell ? -3 : s.attack ? 2 : 0;
      // Her skirt runs into a puddle.
      p.ellipse(24, 44, 18 + b, 3, sh);
      p.fill(
        (x, y) => y >= 22 && y <= 44 && Math.abs(x - 24) <= 8 + (y - 22) * 0.42,
        (x, y) => (x > 29 || y > 41 ? sh : base),
      );
      for (let i = 0; i < 6; i++) p.rect(9 + i * 6, 40 + ((i + b) % 2), 3, 3, base);
      // Apron.
      p.rect(19, 25, 10, 15, PALETTE.rust).rect(19, 25, 10, 1, mul(PALETTE.rust, 1.25));
      p.rect(27, 26, 2, 14, mul(PALETTE.rust, 0.7));
      for (let i = 0; i < 3; i++) p.rect(20 + i * 3, 30 + i * 3, 2, 1, PALETTE.wax);
      // Body and head.
      p.blob(24, 21, 8, 6, base, sh, PALETTE.cream);
      p.blob(24, 13 + b, 7, 7, base, sh, PALETTE.cream);
      // Wax running off her face.
      p.rect(18, 15 + b, 1, 5, base).rect(29, 14 + b, 1, 6, sh);
      // The crown of tapers, lit with someone else's cold fire.
      const hot = s.tell || s.attack;
      for (const [x, h] of [
        [18, 5],
        [22, 7],
        [26, 7],
        [30, 5],
      ] as const) {
        const top = 6 + b - h + (x === 22 || x === 26 ? 0 : 2);
        p.rect(x - 1, top, 2, h, PALETTE.wax).rect(x, top, 1, h, mul(PALETTE.wax, 0.82));
        taper(p, x, top - 4, top, hot ? 1.8 : 1.3, hot ? PALETTE.shotWhite : PALETTE.cyan);
      }
      // Hollow eyes and a thin mouth.
      p.ellipse(21, 13 + b, 2, 2.4, INK).ellipse(27, 13 + b, 2, 2.4, INK);
      const eyes = hot ? PALETTE.cyan : PALETTE.violetGray;
      p.set(21, 13 + b, eyes).set(27, 13 + b, eyes);
      p.rect(22, 17 + b, 4, 1, INK);
      // Arms: one holds the ladle, the other drips.
      p.line(16, 21, 8, 26 + raise, sh, 3);
      p.line(8, 26 + raise, 6, 14 + raise, PALETTE.slate, 2);
      p.ellipse(6, 12 + raise, 3.2, 2.2, PALETTE.slate).ellipse(6, 11 + raise, 2.2, 1, PALETTE.wax);
      p.line(32, 21, 38, 28, sh, 3);
      p.rect(38, 28, 1, 4 + b, base);
    },
  },
  // A stone water tank with a face, slowly leaking.
  matron_cistern: {
    size: 48,
    draw(p, s, base) {
      const stone = PALETTE.stoneLight;
      const sh = mul(stone, 0.68);
      const bulge = s.tell ? 1.5 : 0;
      // Squat stone tank
      p.fill(
        (x, y) =>
          y >= 10 &&
          y <= 44 &&
          Math.abs(x - 24) <= 17 + bulge - Math.max(0, 14 - y) * 1.2 - Math.max(0, y - 41),
        (x, y) => (x + y * 0.35 > 46 ? sh : stone),
      );
      // Iron bands
      p.rect(7, 16, 34, 2, PALETTE.slate).rect(7, 36, 34, 2, PALETTE.slate);
      for (let i = 0; i < 7; i++) p.set(9 + i * 5, 16, PALETTE.silver).set(9 + i * 5, 36, PALETTE.silver);
      // Water showing over the brim
      p.ellipse(24, 10, 15 + bulge, 3.5, base).ellipse(22, 9, 8, 1.5, mul(base, 1.3));
      // Face
      p.ellipse(17, 24, 3.6, 4, INK).ellipse(31, 24, 3.6, 4, INK);
      p.rect(16, 23 + s.step, 3, 3, base).rect(30, 23 + s.step, 3, 3, base);
      p.set(16, 23 + s.step, WHITE).set(30, 23 + s.step, WHITE);
      if (s.attack) {
        p.ellipse(24, 31.5, 6, 3.5, INK);
        p.ellipse(24, 32, 4, 2, base);
      } else {
        p.rect(18, 31, 13, 2, INK).set(17, 30, INK).set(31, 30, INK);
      }
      // Cracks and leaks
      p.line(36, 19, 33, 25, INK).line(33, 25, 35, 29, INK).line(10, 28, 13, 33, INK);
      p.rect(35, 29, 1, 5 + s.step * 2, base).rect(13, 33, 1, 4 - s.step, base);
      // Moss
      for (let i = 0; i < 10; i++)
        p.set(8 + Math.floor(hash2(i, 2) * 32), 40 + Math.floor(hash2(i, 9) * 4), PALETTE.moss);
    },
  },
  // A clockwork engineer on a moving platform.
  gearwright: {
    size: 48,
    draw(p, s, base) {
      const sh = mul(base, 0.66);
      const turn = s.step ? 0.4 : 0;
      const arm = s.attack ? 8 : s.tell ? -8 : 0;
      // Platform on two cogs
      cog(p, 12, 40, 5, PALETTE.slate, turn);
      cog(p, 36, 40, 5, PALETTE.slate, -turn);
      p.rect(6, 34, 36, 4, PALETTE.stoneLight)
        .rect(6, 37, 36, 1, PALETTE.stone)
        .rect(6, 34, 36, 1, PALETTE.silver);
      // Thin body in a long coat
      p.fill(
        (x, y) => y >= 17 && y <= 34 && Math.abs(x - 24) <= 5 + (y - 17) * 0.25,
        (x) => (x > 27 ? sh : base),
      );
      p.rect(23, 19, 2, 14, PALETTE.rust);
      cog(p, 24, 24, 2.6, PALETTE.silver, turn * 2, 6);
      // Head: a brass dome with goggles
      p.blob(24, 11, 7, 6.5, base, sh, PALETTE.yellow);
      p.rect(17, 9, 14, 4, INK);
      const lens = s.tell || s.attack ? PALETTE.hurtRed : PALETTE.cyan;
      p.ellipse(20.5, 11, 2.4, 2.4, lens).ellipse(27.5, 11, 2.4, 2.4, lens);
      p.set(20, 10, WHITE).set(27, 10, WHITE);
      p.rect(21, 15, 6, 1, INK);
      p.rect(23, 2, 2, 4, PALETTE.silver).ellipse(24, 2.5, 1.6, 1.6, lens);
      // Wrench arm
      p.line(29, 20, 36, 18 + arm * 0.5, sh, 3);
      p.line(36, 18 + arm * 0.5, 41, 10 + arm, PALETTE.silver, 2.4);
      p.rect(39, Math.round(7 + arm), 5, 4, PALETTE.silver).rect(41, Math.round(7 + arm), 1, 2, INK);
      p.line(19, 20, 13, 26, sh, 3);
    },
  },
  // One of the Sexton's bells, left ringing.
  sexton_bell: {
    size: 16,
    draw(p, s, base) {
      const tilt = s.step ? 1 : -1;
      p.rect(7, 1, 2, 2, PALETTE.silver);
      p.fill(
        (x, y) =>
          y >= 3 && y <= 12 && Math.abs(x - 8 - tilt * (y > 9 ? 0.6 : 0)) <= 2.4 + ((y - 3) / 9) * 3.4,
        (x) => (x > 9 ? mul(base, 0.7) : base),
      );
      p.rect(2, 12, 12, 1, mul(base, 1.3)).set(6, 5, WHITE);
      p.rect(7 + tilt, 13, 2, 2, s.tell || s.attack ? PALETTE.cyan : PALETTE.wax);
    },
  },
  // A mine the Gearwright leaves behind.
  gear_mine: {
    size: 16,
    draw(p, s, base) {
      cog(p, 8, 9, 4.6, base, s.step ? 0.4 : 0, 8);
      p.ellipse(8, 9, 2, 2, s.step || s.tell || s.attack ? PALETTE.flareRed : PALETTE.hurtRed);
      p.set(7, 8, WHITE);
    },
  },
  margin_wraith: { size: 28, draw: page },
  margin_page: { size: 28, draw: page },
  // A ghost chained to the book she was reading when the water came.
  bound_librarian: {
    size: 40,
    draw(p, s, base) {
      const sh = mul(base, 0.72);
      const b = s.step;
      const cast = s.tell || s.attack;
      // Long hair and a trailing robe, no feet.
      p.blob(20, 10 + b, 7, 7, PALETTE.slate, mul(PALETTE.slate, 0.7));
      p.fill(
        (x, y) =>
          y >= 12 + b && y <= 32 && Math.abs(x - 20) <= 6 + (y - 12) * 0.2 - Math.max(0, y - 27) * 0.9,
        (x) => (x > 23 ? sh : base),
      );
      taper(p, 22, 38, 30, 3, base, 4, 1);
      p.rect(13, 8 + b, 3, 14, PALETTE.slate).rect(25, 8 + b, 3, 12, PALETTE.slate);
      // Face
      p.blob(20, 11 + b, 4.4, 4.6, PALETTE.shotWhite, mul(PALETTE.shotWhite, 0.8));
      const glow = cast ? PALETTE.violet : INK;
      p.rect(17, 10 + b, 2, 3, glow).rect(21, 10 + b, 2, 3, glow);
      if (cast) p.ellipse(20, 14.5 + b, 1.4, 1.6, INK);
      else p.rect(19, 14 + b, 3, 1, INK);
      // The book, floating open in front of her, and the chains.
      const by = 25 - b + (cast ? -3 : 0);
      p.rect(11, by, 9, 7, PALETTE.wax)
        .rect(21, by, 9, 7, PALETTE.wax)
        .rect(20, by - 1, 1, 9, PALETTE.rust);
      p.rect(10, by + 6, 21, 2, PALETTE.rust);
      for (let i = 0; i < 3; i++)
        p.rect(12, by + 1 + i * 2, 6, 1, PALETTE.stoneLight).rect(
          22,
          by + 1 + i * 2,
          6,
          1,
          PALETTE.stoneLight,
        );
      if (cast) p.ellipse(20, by - 3, 4, 2, PALETTE.violet, 0.8);
      for (let i = 0; i < 5; i++) {
        p.set(9 - i, by + 7 + i * 2, PALETTE.silver).set(31 + i, by + 7 + i * 2, PALETTE.silver);
        p.set(8 - i, by + 8 + i * 2, PALETTE.slate).set(32 + i, by + 8 + i * 2, PALETTE.slate);
      }
      // Sleeves reaching for it
      p.line(15, 18 + b, 12, by, sh, 2.4).line(25, 18 + b, 28, by, sh, 2.4);
    },
  },
  // An angler from the bottom of the well. In the dark you only see the lure.
  glowmaw: {
    size: 48,
    draw(p, s, base) {
      const body = mul(base, 0.55);
      const sh = mul(body, 0.6);
      const open = s.attack ? 7 : s.tell ? 4 : 1 + s.step;
      // Fins
      p.poly(
        [
          [38, 22],
          [47, 14],
          [46, 30],
        ],
        sh,
      );
      p.poly(
        [
          [10, 36],
          [4, 43],
          [16, 41],
        ],
        sh,
      );
      p.blob(24, 28, 17, 14, body, sh, base);
      for (let i = 0; i < 12; i++)
        p.set(12 + Math.floor(hash2(i, 4) * 26), 18 + Math.floor(hash2(i, 8) * 20), mul(body, 1.4));
      // The jaw: far too many teeth.
      const my = 32;
      p.ellipse(22, my, 12, 2 + open, INK);
      for (let i = 0; i < 10; i++) {
        const x = 11 + i * 2.3;
        const edge = Math.sqrt(Math.max(0, 1 - ((x - 22) / 12) ** 2)) * (2 + open);
        p.rect(Math.round(x), Math.round(my - edge), 1, 2 + (i % 2), WHITE);
        p.rect(Math.round(x + 1), Math.round(my + edge - 2 - (i % 2)), 1, 2 + (i % 2), WHITE);
      }
      // Small mean eyes
      p.ellipse(14, 21, 2.6, 2.6, WHITE).rect(14, 21, 2, 2, INK);
      p.ellipse(29, 20, 2.2, 2.2, WHITE).rect(29, 20, 2, 2, INK);
      // Lure on its stalk
      const lx = 20 + (s.step ? 2 : -1);
      p.line(26, 15, 30, 7, sh, 1.6)
        .line(30, 7, lx + 2, 3, sh, 1.6)
        .line(lx + 2, 3, lx, 7, sh);
      p.ellipse(lx, 9, 3.4, 3.4, PALETTE.yellow, 0.5);
      p.ellipse(lx, 9, 2.2, 2.2, PALETTE.yellow).set(lx - 1, 8, WHITE);
    },
  },
  // The flood itself, given a shape.
  undertow: {
    size: 72,
    draw(p, s, base) {
      const deep = PALETTE.waterLight;
      const dark = PALETTE.waterDeep;
      const b = s.step;
      const rear = s.tell ? 5 : s.attack ? -3 : 0;
      // A wave that rears up and curls over.
      const top = 12 - rear + b;
      p.fill(
        (x, y) => {
          if (y > 68 || y < top) return false;
          const t = (y - top) / (68 - top);
          const mid = 36 - (1 - t) * 8;
          const half = 14 + t * 20 + Math.sin(y * 0.5 + b) * 1.2;
          return Math.abs(x - mid) <= half;
        },
        (x, y) => (x + y * 0.5 > 78 ? dark : y < top + 8 ? base : deep),
      );
      // The curl of the crest, and its foam
      p.blob(22, top + 6, 13, 8, base, deep);
      p.ellipse(18, top + 9, 6, 4, dark);
      for (let i = 0; i < 14; i++) {
        const fx = 10 + i * 3 + Math.floor(hash2(i, b + 1) * 2);
        p.ellipse(fx, top + 1 + Math.sin(i * 1.3) * 2 + (i > 9 ? (i - 9) * 1.5 : 0), 2.2, 2, WHITE);
      }
      // Hollow eyes and a drowned mouth
      const ey = 34 - rear * 0.5 + b;
      p.ellipse(27, ey, 5, 6, INK).ellipse(45, ey, 5, 6, INK);
      const glow = s.tell || s.attack ? WHITE : base;
      p.ellipse(27, ey + 1, 2, 2.4, glow).ellipse(45, ey + 1, 2, 2.4, glow);
      p.ellipse(36, ey + 15, s.attack ? 9 : 7, s.attack ? 7 : s.tell ? 4 : 2.4, INK);
      if (s.attack) p.ellipse(36, ey + 17, 5, 3, dark);
      // Streaks and spray
      for (let i = 0; i < 9; i++) {
        const x = 12 + Math.floor(hash2(i, 11) * 48);
        const y = 46 + Math.floor(hash2(i, 13) * 18);
        p.rect(x, y, 1, 3, mix(deep, WHITE, 0.4));
      }
      p.ellipse(36, 67, 30, 3, dark);
      p.ellipse(8, 62 - b * 2, 2, 2, WHITE).ellipse(64, 60 + b * 2, 2, 2, WHITE);
    },
  },
  // A calm, huge clock automaton. It has all the time there is.
  keeper_of_hours: {
    size: 64,
    draw(p, s, base) {
      const sh = mul(base, 0.64);
      const tick = s.step;
      // Feet and pendulum
      p.rect(18, 57, 9, 5, sh).rect(37, 57, 9, 5, sh);
      const pend = tick ? 4 : -4;
      p.line(32, 50, 32 + pend, 58, PALETTE.silver).ellipse(32 + pend, 59, 3, 3, base);
      // Case: a round clock with a brass rim and a crown
      p.blob(32, 30, 25, 25, base, sh, PALETTE.yellow);
      p.poly(
        [
          [22, 9],
          [26, 1],
          [32, 6],
          [38, 1],
          [42, 9],
        ],
        base,
      );
      p.ellipse(32, 30, 20, 20, PALETTE.wax);
      p.ellipse(34, 32, 18, 18, mul(PALETTE.wax, 0.93));
      p.ellipse(32, 30, 18.5, 18.5, PALETTE.wax);
      // Hour marks
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        p.rect(
          Math.round(32 + Math.cos(a) * 16.5 - 0.5),
          Math.round(30 + Math.sin(a) * 16.5 - 0.5),
          2,
          2,
          i % 3 ? PALETTE.stoneLight : INK,
        );
      }
      // Half-closed eyes and a small level mouth: it is not in a hurry.
      const wake = s.tell || s.attack;
      p.rect(22, 25, 6, wake ? 5 : 2, INK).rect(36, 25, 6, wake ? 5 : 2, INK);
      if (wake) p.rect(24, 26, 2, 3, PALETTE.cyan).rect(38, 26, 2, 3, PALETTE.cyan);
      p.rect(27, 40, 10, 2, INK);
      // Hands: they jump back when it rewinds its shots.
      const ha = s.attack ? -2.4 : s.tell ? -1.2 : tick ? 0.5 : 0.3;
      p.line(32, 30, 32 + Math.cos(ha) * 13, 30 + Math.sin(ha) * 13, INK, 2);
      p.line(32, 30, 32 + Math.cos(ha * 3 - 1.5) * 8, 30 + Math.sin(ha * 3 - 1.5) * 8, PALETTE.hurtRed, 2);
      p.ellipse(32, 30, 2, 2, base);
      // Arms folded behind: only the hands show
      p.blob(5, 34, 4, 5, sh, mul(sh, 0.8)).blob(59, 34, 4, 5, sh, mul(sh, 0.8));
    },
  },
};

/** The Margin Wraith and its pages look the same on purpose: you have to watch which one fires. */
function page(p: Pix, s: Pose, base: number): void {
  const sh = mul(base, 0.78);
  const b = s.step;
  const flap = s.tell ? 2 : 0;
  // A torn sheet, curling at one corner
  p.fill(
    (x, y) => {
      if (y < 3 + b || y > 23 + b) return false;
      const wob = Math.sin((y + b * 2) * 0.9) * (1 + flap * 0.5);
      return x >= 6 + wob && x <= 22 + wob * 0.6;
    },
    (x, y) => (x > 19 || y > 21 + b ? sh : base),
  );
  for (let i = 0; i < 8; i++) p.rect(7 + i * 2, 24 + b, 1, 1 + (i % 3), base);
  p.poly(
    [
      [18, 3 + b],
      [23, 3 + b],
      [23, 8 + b],
    ],
    PALETTE.stoneLight,
  );
  // Lines of writing
  for (let i = 0; i < 3; i++) p.rect(9, 16 + i * 2 + b, 10 - i * 2, 1, PALETTE.stoneLight);
  // A face scratched on in ink
  const angry = s.tell || s.attack;
  p.rect(9, 8 + b, 3, 3, INK).rect(15, 8 + b, 3, 3, INK);
  p.set(10, 9 + b, angry ? PALETTE.violet : WHITE).set(16, 9 + b, angry ? PALETTE.violet : WHITE);
  p.line(8, 6 + b + (angry ? 0 : 1), 12, 7 + b, INK).line(19, 6 + b + (angry ? 0 : 1), 15, 7 + b, INK);
  if (s.attack) p.rect(11, 12 + b, 5, 3, INK);
  else p.line(10, 13 + b, 16, 13 + b, INK);
  p.set(21, 12 + b, INK).set(22, 14 + b, INK);
}

/** The two flame bosses are drawn with the characters' own flame, gone wrong. */
const FLAMES: Record<string, { size: number; colors: FlameColors; width: number; height: number }> = {
  wickless: {
    size: 24,
    colors: { outer: 'soot', rim: 'ink', mid: 'stoneDark', core: 'violetGray' },
    width: 1,
    height: 1,
  },
  hollow_wick: {
    size: 32,
    colors: { outer: 'violetGray', rim: 'ink', mid: 'violet', core: 'shotWhite' },
    width: 1.05,
    height: 1.1,
  },
};

const FLAME_POSES: readonly (readonly [string, Partial<FlamePose>])[] = [
  ['idle_0', {}],
  ['idle_1', { lean: 1.4, tall: 1.05 }],
  ['move_0', { lean: -1.6, bob: 1, tall: 0.95 }],
  ['move_1', { lean: 1.6, tall: 0.95 }],
  ['tell', { tall: 1.2, wide: 0.92, eyes: 'wide' }],
  ['attack', { tall: 0.85, wide: 1.12, eyes: 'wide', mouth: true }],
];

const POSES: readonly (readonly [string, Partial<Pose>])[] = [
  ['idle_0', {}],
  ['idle_1', { step: 1 }],
  ['move_0', { moving: true }],
  ['move_1', { moving: true, step: 1 }],
  ['tell', { tell: true }],
  ['attack', { attack: true }],
];

/** All frames for the bosses drawn here. */
export function bossFrames(defs: Iterable<EnemyDef>): Map<string, Pix> {
  const out = new Map<string, Pix>();
  for (const def of defs) {
    const key = `enemy_${def.id}`;
    const flame = FLAMES[def.id];
    const spec = SPECS[def.id];
    if (!flame && !spec) continue;
    let splat = mul(lookColor(def), 0.6);
    if (flame) {
      for (const [name, pose] of FLAME_POSES)
        out.set(
          `${key}.${name}`,
          drawFlame(flame.colors, flame.width, flame.height, { ...pose, canvas: flame.size, hollow: true }),
        );
      splat = PALETTE[flame.colors.rim];
    } else if (spec) {
      for (const [name, over] of POSES) {
        const p = new Pix(spec.size, spec.size);
        spec.draw(p, { step: 0, moving: false, tell: false, attack: false, ...over }, lookColor(def));
        out.set(`${key}.${name}`, p.shadeEdges().outline(PALETTE.outline, true));
      }
      splat = spec.splat ?? splat;
    }
    const idle = out.get(`${key}.idle_0`)!;
    out.set(key, idle.clone());
    const big = idle.w >= 32;
    deathFrames(idle, splat, big ? BOSS_DEATH_FRAMES : 5, def.id.length).forEach((f, i) =>
      out.set(`${key}.death_${i}`, f),
    );
  }
  return out;
}

export const BOSS_IDS: readonly string[] = [...Object.keys(SPECS), ...Object.keys(FLAMES)];
