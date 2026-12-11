/**
 * The item icons (§10, §27): 16 × 16, one per item (`item_<id>`), each a small picture of the thing itself.
 * An item with no picture here falls back to a lettered card, so new items in items.json always show up.
 */
import type { ItemDef } from '../../schema/types';
import { isPaletteKey, PALETTE } from '../palette';
import { mul, Pix } from '../pix';
import { cog, taper } from './enemies';

const INK: number = PALETTE.ink;
const WHITE: number = PALETTE.white;
const P = PALETTE;

type Icon = (p: Pix, c: number) => void;

function flame(p: Pix, x: number, y: number, h = 5, outer: number = P.amber, core: number = P.yellow): void {
  taper(p, x, y - h, y, 2.2, outer, 0, 0.6);
  taper(p, x, y - h + 2, y, 1.1, core, 0, 0.6);
}

function candle(p: Pix, wax: number, x = 8, top = 7, w = 4, lit: number | null = P.amber): void {
  p.rect(x - w / 2, top, w, 14 - top, wax).rect(x + w / 2 - 1, top, 1, 14 - top, mul(wax, 0.75));
  p.rect(x - w / 2 - 1, 13, w + 2, 2, mul(wax, 0.85));
  p.set(x - w / 2, top + 2, mul(wax, 1.15)).set(x - 1, top - 1, INK);
  if (lit !== null) flame(p, x - 0.5, top - 1, 5, lit);
}

function bell(p: Pix, c: number, x = 8, y = 3, s = 1): void {
  p.rect(x - 1, y - 1, 2, 2, mul(c, 0.7));
  p.fill(
    (px, py) =>
      py >= y + 1 && py <= y + 9 * s && Math.abs(px - x) <= 1.6 + ((py - y - 1) / (8 * s)) * 4.2 * s,
    (px) => (px > x + 1 ? mul(c, 0.72) : c),
  );
  p.rect(Math.round(x - 5.5 * s), Math.round(y + 9 * s), Math.round(11 * s), 1, mul(c, 1.25));
  p.rect(x - 1, Math.round(y + 10 * s), 2, 2, P.wax).set(x - 2, y + 3, WHITE);
}

function bottle(p: Pix, glass: number, liquid: number, cork: number = P.rust): void {
  p.rect(7, 2, 2, 2, cork).rect(7, 4, 2, 3, glass);
  p.blob(8, 10, 4.4, 4, glass, mul(glass, 0.75));
  p.ellipse(8, 11, 3.2, 2.6, liquid).set(6, 8, WHITE);
}

function ring(p: Pix, c: number, cx = 8, cy = 8, r = 5, t = 2): void {
  p.blob(cx, cy, r, r, c, mul(c, 0.7)).hole(cx, cy, r - t, r - t);
}

function spring(p: Pix, c: number, x = 8, top = 3, bottom = 13): void {
  for (let y = top; y < bottom; y += 2) {
    p.rect(x - 3, y, 6, 1, c).set(x + 3, y + 1, mul(c, 0.7));
    p.set(x - 3, y + 1, mul(c, 0.7));
  }
  p.rect(x - 4, bottom, 8, 1, mul(c, 0.7));
}

function lantern(p: Pix, frame: number, glow: number): void {
  ring(p, frame, 8, 3.5, 2.2, 1);
  p.rect(5, 5, 6, 1, frame).rect(4, 6, 8, 7, frame).rect(5, 7, 6, 5, glow).rect(4, 13, 8, 1, mul(frame, 0.7));
  p.rect(7, 7, 2, 5, mul(glow, 1.2)).rect(7, 6, 1, 7, frame);
}

function ember(p: Pix, c: number): void {
  p.blob(8, 9, 4.6, 4.2, c, mul(c, 0.65), P.yellow);
  p.ellipse(8, 9, 2, 1.8, P.yellow).set(8, 9, WHITE);
  p.set(4, 4, P.amber).set(11, 3, P.amber).set(12, 6, P.orange);
}

const ICONS: Record<string, Icon> = {
  tallow_core: (p, c) => {
    p.rect(3, 6, 10, 8, c).rect(11, 6, 2, 8, mul(c, 0.78)).rect(3, 6, 10, 1, WHITE);
    p.rect(5, 4, 3, 2, c).rect(9, 5, 2, 1, c).rect(6, 14, 1, 1, c);
    p.ellipse(8, 10, 2, 2, P.ember).set(8, 10, P.amber);
  },
  bellows: (p, c) => {
    p.poly(
      [
        [2, 5],
        [11, 3],
        [11, 13],
        [2, 11],
      ],
      P.rust,
    );
    for (let i = 0; i < 4; i++) p.rect(4 + i * 2, 4, 1, 9, mul(P.rust, 0.6));
    p.rect(11, 7, 4, 2, P.silver).set(14, 6, c).set(15, 8, c).set(14, 10, c);
  },
  flint_shard: (p, c) => {
    p.poly(
      [
        [4, 13],
        [6, 3],
        [10, 2],
        [12, 9],
        [9, 14],
      ],
      c,
    );
    p.poly(
      [
        [9, 14],
        [10, 2],
        [12, 9],
      ],
      mul(c, 0.7),
    );
    p.set(7, 5, WHITE).set(13, 3, P.yellow).set(14, 5, P.amber).set(12, 2, P.amber);
  },
  long_wick: (p, c) => {
    candle(p, P.wax, 8, 10, 4, null);
    p.line(8, 9, 6, 6, P.rust).line(6, 6, 9, 4, P.rust).line(9, 4, 8, 2, P.rust);
    p.set(8, 1, c).set(7, 1, P.yellow).set(8, 0, P.yellow);
  },
  quickstep_gear: (p, c) => {
    cog(p, 7, 9, 4, c);
    p.rect(11, 3, 3, 1, WHITE).rect(12, 5, 3, 1, WHITE).rect(11, 7, 2, 1, WHITE);
  },
  lamplighters_hat: (p, c) => {
    p.rect(5, 3, 6, 8, c).rect(9, 3, 2, 8, mul(c, 0.72)).rect(2, 11, 12, 2, c).rect(5, 9, 6, 1, P.brass);
    p.set(6, 4, WHITE);
  },
  brass_compass: (p, c) => {
    p.blob(8, 8, 6, 6, c, mul(c, 0.7));
    p.ellipse(8, 8, 4.4, 4.4, P.wax);
    p.line(8, 8, 10, 4, P.hurtRed).line(8, 8, 6, 11, INK).set(8, 8, INK);
  },
  wax_mold: (p, c) => {
    p.rect(2, 7, 12, 6, P.slate).rect(2, 12, 12, 1, mul(P.slate, 0.7));
    p.rect(4, 6, 8, 5, c).rect(4, 6, 8, 1, P.orange).rect(6, 3, 1, 3, c).set(6, 2, P.orange);
  },
  lucky_cog: (p, c) => {
    cog(p, 8, 8, 4.6, c);
    p.set(8, 7, WHITE).set(7, 8, WHITE).set(9, 8, WHITE).set(8, 9, WHITE);
    p.set(13, 3, P.yellow).set(3, 12, P.yellow);
  },
  rusted_ring: (p, c) => {
    ring(p, c, 7, 6, 4.4, 1.6);
    for (const [x, h] of [
      [5, 4],
      [8, 5],
      [11, 3],
    ] as const)
      p.rect(x, 10, 1, h, P.silver).set(x + 1, 10 + h - 1, P.silver);
  },
  prism_lens: (p, c) => {
    p.poly(
      [
        [8, 2],
        [14, 13],
        [2, 13],
      ],
      c,
    );
    p.poly(
      [
        [8, 2],
        [14, 13],
        [9, 13],
      ],
      mul(c, 0.75),
    );
    p.set(7, 6, WHITE).rect(3, 14, 3, 1, P.flareRed).rect(6, 14, 3, 1, P.yellow).rect(9, 14, 3, 1, P.violet);
  },
  twin_flame: (p, c) => {
    p.rect(3, 9, 10, 5, P.wax).rect(11, 9, 2, 5, mul(P.wax, 0.75)).rect(2, 13, 12, 2, mul(P.wax, 0.85));
    flame(p, 5.5, 8, 5, c);
    flame(p, 10.5, 8, 5, c);
  },
  lodestone: (p, c) => {
    ring(p, c, 8, 7, 5.5, 2.4);
    p.hole(8, 13, 6, 3.6);
    p.rect(3, 9, 3, 3, P.silver).rect(10, 9, 3, 3, P.silver).set(7, 14, P.amber).set(9, 13, P.amber);
  },
  glass_bead: (p, c) => {
    p.blob(8, 8, 5, 5, c, mul(c, 0.75));
    p.ellipse(8, 8, 2, 2, P.shotWhite).set(6, 5, WHITE).set(5, 6, WHITE);
  },
  rubber_seal: (p, c) => {
    ring(p, c, 8, 8, 6, 2.6);
    p.set(5, 4, P.seafoam).set(4, 5, P.seafoam);
  },
  pitch_pot: (p, c) => {
    p.blob(8, 10, 5.5, 4.4, c, mul(c, 0.6), P.stoneLight);
    p.rect(4, 5, 8, 2, P.stoneLight).ellipse(8, 6, 3, 1, INK);
    flame(p, 8, 5, 4, P.orange);
  },
  frost_candle: (p, c) => candle(p, P.shotWhite, 8, 7, 4, c),
  smolder: (p, c) => {
    p.ellipse(8, 11, 5, 2.6, P.soot).ellipse(8, 10, 3, 1.4, c);
    p.ellipse(7, 6, 2, 2, P.stoneLight, 0.8).ellipse(10, 3, 1.6, 1.6, P.stoneLight, 0.6);
  },
  cinder_core: (p, c) => ember(p, c),
  clockwork_orbit: (p, c) => {
    ring(p, P.stoneLight, 8, 8, 6, 1);
    cog(p, 8, 8, 2.4, c, 0, 6);
    p.ellipse(13.5, 8, 1.4, 1.4, P.amber).ellipse(3, 5, 1.2, 1.2, P.amber);
  },
  moth_swarm: (p, c) => {
    for (const [x, y] of [
      [4, 5],
      [11, 4],
      [8, 11],
    ] as const) {
      p.rect(x - 2, y - 1, 2, 3, c)
        .rect(x + 1, y - 1, 2, 3, c)
        .rect(x, y, 1, 2, P.wax);
    }
  },
  oil_reservoir: (p, c) => {
    p.rect(4, 4, 8, 10, P.slate).rect(10, 4, 2, 10, mul(P.slate, 0.7)).rect(5, 8, 6, 5, c);
    p.rect(6, 2, 4, 2, P.silver).rect(12, 6, 2, 1, P.silver).set(13, 7, c).set(13, 9, c);
  },
  sooty_lungs: (p, c) => {
    p.blob(5, 9, 3, 4.4, P.violetGray, c).blob(11, 9, 3, 4.4, P.violetGray, c);
    p.rect(7, 2, 2, 6, P.stoneLight).set(5, 9, c).set(11, 10, c).set(4, 11, c);
  },
  melting_point: (p, c) => {
    p.rect(5, 9, 6, 4, P.wax).ellipse(8, 13, 6, 1.6, P.wax).rect(3, 12, 2, 2, P.wax);
    flame(p, 8, 9, 7, c, P.yellow);
  },
  spiral_spring: (p, c) => spring(p, c),
  echo_chime: (p, c) => {
    p.rect(3, 2, 10, 1, P.rust);
    for (const [x, h] of [
      [4, 7],
      [7, 10],
      [10, 5],
    ] as const)
      p.rect(x, 3, 2, h, c).rect(x + 1, 3, 1, h, mul(c, 0.75));
    p.set(13, 8, WHITE).set(14, 10, WHITE);
  },
  alcove_seal: (p, c) => {
    p.blob(8, 8, 6, 6, P.hurtRed, mul(P.hurtRed, 0.7));
    p.rect(6, 5, 4, 6, c).rect(7, 4, 2, 1, c).set(9, 8, P.yellow);
  },
  lantern_ghost: (p, c) => {
    taper(p, 8, 2, 7, 4.5, c, 0, 0.5);
    p.rect(4, 7, 9, 5, c).rect(4, 12, 2, 2, c).rect(7, 12, 2, 2, c).rect(11, 12, 2, 2, c);
    p.rect(6, 6, 2, 3, INK).rect(9, 6, 2, 3, INK).set(6, 6, P.amber).set(9, 6, P.amber);
  },
  fuse_chain: (p, c) => {
    p.rect(2, 8, 4, 6, c).rect(7, 8, 4, 6, c).rect(5, 9, 1, 5, mul(c, 0.7)).rect(10, 9, 1, 5, mul(c, 0.7));
    p.line(4, 7, 6, 4, INK).line(6, 4, 9, 7, INK).line(9, 7, 12, 4, INK);
    p.set(13, 3, P.yellow).set(12, 2, P.amber).set(14, 4, P.amber);
  },
  wet_wick: (p, c) => {
    candle(p, P.wax, 8, 8, 4, P.cyan);
    p.set(3, 6, c).set(3, 7, c).set(13, 9, c).set(13, 10, c).set(12, 4, c);
  },
  pocket_sundial: (p, c) => {
    p.blob(8, 9, 6, 5, P.stoneLight, mul(P.stoneLight, 0.75));
    p.ellipse(8, 9, 4.4, 3.4, P.wax);
    p.poly(
      [
        [8, 3],
        [8, 9],
        [11, 9],
      ],
      c,
    );
    p.line(8, 9, 4, 11, INK);
  },
  bell_of_waking: (p, c) => {
    bell(p, c);
    p.set(2, 5, WHITE).set(13, 5, WHITE).set(1, 8, WHITE).set(14, 8, WHITE);
  },
  gear_reroller: (p, c) => {
    cog(p, 6, 10, 3.6, c);
    p.rect(9, 2, 6, 6, P.wax)
      .rect(13, 2, 2, 6, mul(P.wax, 0.78))
      .set(10, 3, INK)
      .set(12, 5, INK)
      .set(10, 6, INK);
  },
  oil_flask: (p, c) => bottle(p, P.silver, c),
  candle_snuffer: (p, c) => {
    p.line(3, 13, 9, 6, P.rust, 1.6);
    taper(p, 11, 2, 8, 3.4, c, 0, 0.6);
    p.rect(8, 8, 7, 1, mul(c, 0.7));
  },
  blueprint: (p, c) => {
    p.rect(2, 3, 12, 10, c).rect(2, 3, 2, 10, P.wax).rect(12, 3, 2, 10, mul(c, 0.75));
    p.rect(5, 5, 6, 1, WHITE).rect(5, 5, 1, 5, WHITE).rect(5, 9, 4, 1, WHITE).rect(8, 7, 3, 1, WHITE);
  },
  tallow_pact: (p, c) => {
    p.rect(3, 2, 10, 12, P.wax).rect(11, 2, 2, 12, mul(P.wax, 0.78));
    for (let i = 0; i < 3; i++) p.rect(5, 4 + i * 2, 6, 1, P.stoneLight);
    p.ellipse(8, 11.5, 2.2, 2.2, c).set(8, 11, P.orange);
  },
  spare_spring: (p, c) => {
    spring(p, c, 8, 6, 13);
    p.rect(4, 3, 8, 3, P.flareRed).rect(4, 3, 8, 1, WHITE);
  },
  glass_jar: (p, c) => {
    p.rect(4, 2, 8, 2, P.rust).rect(3, 4, 10, 10, c, 0.55).rect(3, 4, 1, 10, c).rect(12, 4, 1, 10, c);
    p.rect(3, 13, 10, 1, c).set(5, 6, WHITE).set(5, 7, WHITE).set(8, 10, P.cyan).set(9, 8, P.violet);
  },
  ferry_bell: (p, c) => {
    p.rect(2, 2, 2, 12, P.rust).rect(4, 3, 6, 1, P.rust);
    bell(p, c, 10, 5, 0.8);
  },
  second_wick: (p, c) => {
    candle(p, c, 5, 8, 3, P.amber);
    candle(p, c, 11, 9, 3, null);
  },
  spare_ember: (p, c) => {
    ember(p, c);
    p.rect(2, 13, 12, 2, P.soot);
  },
  ash_crown: (p, c) => {
    p.poly(
      [
        [2, 12],
        [2, 5],
        [5, 8],
        [8, 3],
        [11, 8],
        [14, 5],
        [14, 12],
      ],
      P.stoneLight,
    );
    p.rect(2, 11, 12, 2, c).set(8, 9, P.hurtRed).set(4, 9, P.violet).set(12, 9, P.violet);
  },
  bitter_wick: (p, c) => {
    candle(p, P.violetGray, 8, 10, 4, c);
    p.set(8, 3, P.yellow);
  },
  hungry_flame: (p, c) => {
    taper(p, 8, 1, 9, 5.5, c, 0, 0.6);
    p.blob(8, 10, 5.4, 4.4, c, mul(c, 0.7));
    p.rect(5, 10, 6, 3, INK);
    for (let i = 0; i < 3; i++) p.set(5 + i * 2, 10, WHITE).set(6 + i * 2, 12, WHITE);
    p.rect(5, 7, 2, 2, WHITE).rect(9, 7, 2, 2, WHITE);
  },
  cinder_tithe: (p, c) => {
    p.rect(3, 6, 10, 8, c).rect(11, 6, 2, 8, mul(c, 0.7)).rect(5, 8, 6, 1, INK);
    cog(p, 8, 4, 2.4, P.brass, 0, 6);
  },
  grave_lantern: (p, c) => lantern(p, c, P.seafoam),
  black_tallow: (p, c) => {
    candle(p, mul(P.stoneDark, 1.2), 8, 7, 4, P.violet);
    p.set(5, 10, c).set(11, 12, P.stone);
  },
  mended_wick: (p, c) => {
    candle(p, c, 8, 7, 4, P.amber);
    p.rect(5, 10, 6, 2, P.seafoam).set(7, 10, WHITE).set(9, 11, WHITE);
  },
  votive_glass: (p, c) => {
    p.rect(3, 5, 10, 9, c, 0.5).rect(3, 5, 1, 9, c).rect(12, 5, 1, 9, c).rect(3, 13, 10, 1, c);
    p.rect(6, 10, 4, 3, P.wax);
    flame(p, 8, 10, 4);
  },
  hearth_bell: (p, c) => {
    bell(p, c);
    p.set(3, 13, P.orange).set(12, 13, P.orange).set(2, 12, P.ember);
  },
  kind_ember: (p, c) => {
    ember(p, c);
    p.rect(6, 8, 1, 2, INK).rect(9, 8, 1, 2, INK).rect(7, 11, 2, 1, INK);
  },
  patient_flame: (p, c) => {
    p.rect(4, 2, 8, 1, P.brass).rect(4, 13, 8, 1, P.brass);
    p.poly(
      [
        [5, 3],
        [11, 3],
        [8, 8],
      ],
      c,
    );
    p.poly(
      [
        [8, 8],
        [11, 13],
        [5, 13],
      ],
      mul(c, 0.8),
    );
    p.rect(7, 10, 2, 3, P.amber).set(8, 9, P.amber);
  },
  guiding_light: (p, c) => {
    p.ellipse(8, 7, 3, 3, c);
    for (const [dx, dy] of [
      [0, -6],
      [0, 6],
      [-6, 0],
      [6, 0],
    ] as const)
      p.line(8 + dx * 0.6, 7 + dy * 0.6, 8 + dx, 7 + dy, P.yellow);
    p.set(4, 3, P.amber).set(12, 3, P.amber).set(4, 11, P.amber).set(12, 11, P.amber).set(8, 7, WHITE);
  },
  hollow_relic: (p, c) => {
    p.blob(8, 9, 5.5, 5, P.stoneLight, c);
    p.hole(8, 9, 2.4, 2.6);
    p.line(4, 4, 7, 7, INK).line(11, 13, 9, 11, INK);
  },
};

/** A lettered card for an item with no picture yet. */
function card(item: ItemDef, color: number): Pix {
  const p = new Pix(16, 16);
  p.fill(
    (x, y) => Math.abs(x - 8) + Math.abs(y - 8) < 7.2,
    (x, y) => (x + y < 14 ? mul(color, 1.25) : color),
  );
  return p;
}

/** Every item's icon by texture key. `missing` lists the ids that fell back to a card. */
export function itemFrames(items: Iterable<ItemDef>): { frames: Map<string, Pix>; missing: string[] } {
  const frames = new Map<string, Pix>();
  const missing: string[] = [];
  for (const item of items) {
    const color = isPaletteKey(item.look.color) ? PALETTE[item.look.color] : PALETTE.stone;
    const draw = ICONS[item.id];
    let p: Pix;
    if (draw) {
      p = new Pix(16, 16);
      draw(p, color);
    } else {
      p = card(item, color);
      missing.push(item.id);
    }
    frames.set(`item_${item.id}`, p.outline(PALETTE.outline, true));
  }
  return { frames, missing };
}
