/**
 * Art drawn in code at boot: rooms, doors, obstacles, pickups, the HUD's icons and the lights. Characters,
 * enemies, bosses, items and shots are drawn in sprites/ (Milestone 8). Any of it can be replaced by a frame of
 * the same name from an atlas file (atlas.ts, ART_GUIDE.md).
 */
import Phaser from 'phaser';
import { Rng } from '../core/rng';
import type {
  ConsumablesDef,
  DoorStyle,
  EnemyDef,
  ItemDef,
  NpcDef,
  OmenDef,
  PickupDef,
  Side,
} from '../schema/types';
import {
  CONVEYOR_DIR,
  TILE_BARREL,
  TILE_BELL,
  TILE_CRATE,
  TILE_DOOR_CLOSED,
  TILE_DOOR_OPEN,
  TILE_FUNGUS,
  TILE_INK,
  TILE_LANTERN,
  TILE_MARKED,
  TILE_PIT,
  TILE_ROCK,
  TILE_SHELF,
  TILE_SPIKES,
  TILE_URN,
  TILE_WALL,
  TILE_WATER,
  type Room,
} from '../systems/roomLoader';
import {
  buildFontCanvas,
  CELL_H,
  CELL_W,
  drawPixelText,
  FONT_CHARS,
  FONT_KEY,
  textWidth,
} from '../ui/pixelFont';
import { MAP_ICONS } from './mapIcons';
import { isPaletteKey, PALETTE, toCss } from './palette';
import { mix } from './pix';

type Ctx = CanvasRenderingContext2D;

function makeCanvas(scene: Phaser.Scene, key: string, w: number, h: number, draw: (ctx: Ctx) => void): void {
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const tex = scene.textures.createCanvas(key, w, h);
  if (!tex) return;
  const ctx = tex.getContext();
  ctx.imageSmoothingEnabled = false;
  draw(ctx);
  tex.refresh();
}

function px(ctx: Ctx, x: number, y: number, color: number, a = 1): void {
  ctx.globalAlpha = a;
  ctx.fillStyle = toCss(color);
  ctx.fillRect(x, y, 1, 1);
  ctx.globalAlpha = 1;
}

/** Fills pixels for which `inside(x+0.5, y+0.5)` holds; outlines them with `outline`. */
function shape(
  ctx: Ctx,
  w: number,
  h: number,
  inside: (x: number, y: number) => boolean,
  fill: (x: number, y: number) => number,
  outline?: number,
): void {
  const mask: boolean[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) mask[y * w + x] = inside(x + 0.5, y + 0.5);
  const at = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < w && y < h && !!mask[y * w + x];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (at(x, y)) {
        const edge = !at(x - 1, y) || !at(x + 1, y) || !at(x, y - 1) || !at(x, y + 1);
        px(ctx, x, y, edge && outline !== undefined ? outline : fill(x, y));
      }
    }
  }
}

function circle(cx: number, cy: number, r: number) {
  return (x: number, y: number): boolean => (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

function shade(c: number, f: number): number {
  const r = Math.min(255, Math.round(((c >> 16) & 255) * f));
  const g = Math.min(255, Math.round(((c >> 8) & 255) * f));
  const b = Math.min(255, Math.round((c & 255) * f));
  return (r << 16) | (g << 8) | b;
}

/** A plain shape with a two-letter label: what an enemy with no drawing of its own gets (see sprites/). */
function drawEnemy(ctx: Ctx, def: EnemyDef): void {
  const { size, color, shape: kind, label } = def.look;
  const base = PALETTE[color];
  const c = size / 2;
  const outline = shade(base, 0.45);
  const fill = (x: number, y: number): number => (x + y < size * 0.75 ? shade(base, 1.2) : base);
  if (kind === 'square') {
    shape(ctx, size, size, (x, y) => x > 1 && y > 1 && x < size - 1 && y < size - 1, fill, outline);
  } else if (kind === 'triangle') {
    shape(
      ctx,
      size,
      size,
      (x, y) => y > 1 && y < size - 1 && Math.abs(x - c) < ((y - 1) / (size - 2)) * c,
      fill,
      outline,
    );
  } else if (kind === 'hexagon') {
    shape(
      ctx,
      size,
      size,
      (x, y) => Math.abs(y - c) < c - 1 && Math.abs(x - c) + Math.abs(y - c) * 0.55 < c - 0.5,
      fill,
      outline,
    );
  } else {
    shape(ctx, size, size, circle(c, c, c - 0.5), fill, outline);
  }
  const w = textWidth(label);
  const tx = Math.round(c - w / 2);
  const ty = Math.round(c - 2.5);
  drawPixelText(ctx, label, tx, ty, toCss(shade(base, 0.3)));
}

/** Fill colours per heart kind: [main, highlight]. */
const HEART_COLORS: Record<string, [number, number]> = {
  wax: [PALETTE.wax, PALETTE.cream],
  ember: [PALETTE.ember, PALETTE.orange],
  soot: [PALETTE.soot, PALETTE.stoneLight],
};

/** A 9 × 8 heart. Each half is filled with its colour or left empty. */
function drawHeartKind(ctx: Ctx, kind: string, fillLeft: boolean, fillRight: boolean): void {
  const rows = [
    '.oo...oo.',
    'oxxo.oxxo',
    'oxxxoxxxo',
    'oxxxxxxxo',
    '.oxxxxxo.',
    '..oxxxo..',
    '...oxo...',
    '....o....',
  ];
  const [main, hi] = HEART_COLORS[kind] ?? HEART_COLORS['wax']!;
  // An empty container gets a light rim so it still reads against the dark wall behind the HUD.
  const empty = !fillLeft && !fillRight;
  for (let y = 0; y < rows.length; y++) {
    const row = rows[y] as string;
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch === 'o') px(ctx, x, y, empty ? PALETTE.violetGray : PALETTE.outline);
      else if (ch === 'x') {
        const filled = x <= 4 ? fillLeft : fillRight;
        px(ctx, x, y, filled ? (y <= 2 && x <= 3 ? hi : main) : empty ? PALETTE.void : PALETTE.stone);
      }
    }
  }
  if (kind === 'soot' && (fillLeft || fillRight)) {
    px(ctx, 6, 2, PALETTE.orange);
    px(ctx, 3, 4, PALETTE.amber);
  }
}

/** Generates every texture the game uses. Call once at boot. */
export function generatePlaceholders(
  scene: Phaser.Scene,
  enemies: Iterable<EnemyDef>,
  pickups: Iterable<PickupDef> = [],
  items: Iterable<ItemDef> = [],
  consumables?: ConsumablesDef,
  npcs: Iterable<NpcDef> = [],
  omens: Iterable<OmenDef> = [],
): void {
  for (const [kind, key] of Object.entries(OBSTACLE_ART))
    makeCanvas(scene, key, 16, 16, (ctx) => drawObstacle(ctx, Number(kind)));
  generateFixtureArt(scene, npcs);
  generateSystemArt(scene, omens);
  // Pixel font.
  if (!scene.textures.exists('font')) {
    scene.textures.addCanvas('font', buildFontCanvas());
    const config = {
      image: 'font',
      width: CELL_W,
      height: CELL_H,
      chars: FONT_CHARS,
      charsPerRow: FONT_CHARS.length,
      spacing: { x: 0, y: 0 },
      offset: { x: 0, y: 0 },
      lineSpacing: 1,
    };
    scene.cache.bitmapFont.add(
      FONT_KEY,
      Phaser.GameObjects.RetroFont.Parse(
        scene,
        config as unknown as Phaser.Types.GameObjects.BitmapText.RetroFontConfig,
      ),
    );
  }

  for (const def of enemies)
    makeCanvas(scene, `enemy_${def.id}`, def.look.size, def.look.size, (ctx) => drawEnemy(ctx, def));
  makeCanvas(scene, 'shadow', 14, 5, (ctx) => {
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    shape(
      ctx,
      14,
      5,
      (x, y) => ((x - 7) / 7) ** 2 + ((y - 2.5) / 2.5) ** 2 <= 1,
      () => PALETTE.outline,
    );
  });
  makeCanvas(scene, 'mark', 16, 8, (ctx) => {
    shape(
      ctx,
      16,
      8,
      (x, y) => {
        const d = ((x - 8) / 8) ** 2 + ((y - 4) / 4) ** 2;
        return d <= 1 && d >= 0.55;
      },
      () => PALETTE.cyan,
    );
  });
  makeCanvas(scene, 'ring', 32, 32, (ctx) => {
    shape(
      ctx,
      32,
      32,
      (x, y) => {
        const d = Math.hypot(x - 16, y - 16);
        return d <= 15.5 && d >= 13.5;
      },
      () => PALETTE.white,
    );
  });
  makeCanvas(scene, 'pixel', 2, 2, (ctx) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 2, 2);
  });
  makeCanvas(scene, 'muzzle', 6, 6, (ctx) => {
    shape(
      ctx,
      6,
      6,
      (x, y) => Math.abs(x - 3) + Math.abs(y - 3) <= 2.6,
      () => PALETTE.cream,
    );
  });
  makeCanvas(scene, 'vignette_red', 136, 88, (ctx) => {
    const g = ctx.createRadialGradient(68, 44, 20, 68, 44, 90);
    g.addColorStop(0, 'rgba(192,24,44,0)');
    g.addColorStop(1, 'rgba(192,24,44,0.85)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 136, 88);
  });
  makeCanvas(scene, 'light_warm', 112, 112, (ctx) => {
    const g = ctx.createRadialGradient(56, 56, 0, 56, 56, 56);
    g.addColorStop(0, 'rgba(255,193,77,0.55)');
    g.addColorStop(0.5, 'rgba(255,138,43,0.18)');
    g.addColorStop(1, 'rgba(255,138,43,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 112, 112);
  });
  // Darkness (§27): a soft white disc, erased out of the dark layer wherever there's light.
  makeCanvas(scene, 'light_mask', 64, 64, (ctx) => {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.85)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  });
  makeCanvas(scene, 'darkness', 136, 88, (ctx) => {
    const g = ctx.createRadialGradient(68, 44, 30, 68, 44, 85);
    g.addColorStop(0, 'rgba(11,10,18,0)');
    g.addColorStop(1, 'rgba(11,10,18,0.55)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 136, 88);
  });
  generateRoomParts(scene);
  generateEconomyArt(scene, pickups, items, consumables);
  generateCombatArt(scene);
}

// ------------------------------------------------------------------ Milestone 3: pickups, items, hearts

const GEAR_COLORS: Record<string, number> = {
  gear_copper: PALETTE.orange,
  gear_brass: PALETTE.brass,
  gear_silver: PALETTE.silver,
  gear_lucky: PALETTE.seafoam,
};

function drawGear(ctx: Ctx, color: number): void {
  shape(
    ctx,
    9,
    9,
    (x, y) => {
      const d = Math.hypot(x - 4.5, y - 4.5);
      const a = Math.atan2(y - 4.5, x - 4.5);
      const tooth = Math.cos(a * 6) > 0.3 ? 4.4 : 3.4;
      return d < tooth && d > 1.3;
    },
    (x, y) => (x + y < 8 ? shade(color, 1.25) : color),
    PALETTE.outline,
  );
}

/** A filled shape with its outline drawn outside it (for thin shapes like a key's shaft). */
function outlined(
  ctx: Ctx,
  x0: number,
  y0: number,
  w: number,
  h: number,
  inside: (x: number, y: number) => boolean,
  color: number,
): void {
  const at = (x: number, y: number): boolean =>
    x >= 0 && y >= 0 && x < w && y < h && inside(x + 0.5, y + 0.5);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (at(x, y)) px(ctx, x0 + x, y0 + y, (x + y) % 5 === 0 ? shade(color, 1.25) : color);
      else if (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1))
        px(ctx, x0 + x, y0 + y, PALETTE.outline);
    }
}

/** A 12 × 8 key: ring bow on the left, shaft and two teeth. */
function drawKey(ctx: Ctx, color: number, ox = 0, oy = 0): void {
  outlined(
    ctx,
    ox,
    oy,
    12,
    8,
    (x, y) => {
      const d = Math.hypot(x - 4, y - 4);
      return (
        (d < 2.6 && d >= 1) ||
        (y > 3.4 && y < 5 && x > 4 && x < 11) ||
        (x > 7 && x < 8.4 && y >= 5 && y < 6.6) ||
        (x > 9.4 && x < 11 && y >= 5 && y < 7)
      );
    },
    color,
  );
}

function drawFlare(ctx: Ctx, color: number, ox = 0): void {
  ctx.fillStyle = toCss(PALETTE.outline);
  ctx.fillRect(ox + 1, 2, 5, 9);
  ctx.fillStyle = toCss(color);
  ctx.fillRect(ox + 2, 3, 3, 7);
  ctx.fillStyle = toCss(shade(color, 1.3));
  ctx.fillRect(ox + 2, 3, 1, 7);
  ctx.fillStyle = toCss(PALETTE.wax);
  ctx.fillRect(ox + 3, 0, 1, 3);
  px(ctx, ox + 3, 0, PALETTE.amber);
}

const CHEST_LOOK: Record<string, { body: number; band: number }> = {
  chest_crate: { body: PALETTE.rust, band: PALETTE.soot },
  chest_locked: { body: PALETTE.brass, band: PALETTE.rust },
  chest_trapped: { body: PALETTE.stoneLight, band: PALETTE.flareRed },
  chest_ember: { body: PALETTE.ember, band: PALETTE.amber },
  chest_coffer: { body: PALETTE.stone, band: PALETTE.stoneLight },
};

function drawChest(ctx: Ctx, id: string): void {
  const look = CHEST_LOOK[id] ?? CHEST_LOOK['chest_crate']!;
  ctx.fillStyle = toCss(PALETTE.outline);
  ctx.fillRect(0, 1, 14, 11);
  ctx.fillStyle = toCss(look.body);
  ctx.fillRect(1, 2, 12, 9);
  ctx.fillStyle = toCss(shade(look.body, 1.3));
  ctx.fillRect(1, 2, 12, 1);
  ctx.fillStyle = toCss(look.band);
  ctx.fillRect(1, 5, 12, 1);
  ctx.fillRect(3, 2, 1, 9);
  ctx.fillRect(10, 2, 1, 9);
  if (id === 'chest_locked') {
    ctx.fillStyle = toCss(PALETTE.outline);
    ctx.fillRect(6, 6, 2, 2);
    ctx.fillRect(6, 8, 1, 2);
  } else if (id === 'chest_trapped') {
    for (let x = 1; x < 14; x += 3) px(ctx, x, 0, PALETTE.silver);
  } else if (id === 'chest_coffer') {
    px(ctx, 6, 7, PALETTE.flareRed);
    px(ctx, 7, 7, PALETTE.flareRed);
  }
}

function drawPickup(ctx: Ctx, def: PickupDef): void {
  switch (def.kind) {
    case 'gear':
      drawGear(ctx, GEAR_COLORS[def.id] ?? PALETTE.orange);
      break;
    case 'key':
      if (def.amount >= 2) {
        drawKey(ctx, PALETTE.brass, 0, 0);
        drawKey(ctx, PALETTE.brass, 2, 4);
      } else
        drawKey(
          ctx,
          def.golden ? PALETTE.yellow : def.id === 'key_charged' ? PALETTE.cyan : PALETTE.brass,
          0,
          2,
        );
      break;
    case 'flare':
      if (def.amount >= 2) {
        drawFlare(ctx, PALETTE.flareRed, 0);
        drawFlare(ctx, PALETTE.flareRed, 4);
      } else drawFlare(ctx, def.golden ? PALETTE.yellow : PALETTE.flareRed, 2);
      break;
    case 'wax':
    case 'ember':
    case 'soot': {
      const full = def.amount >= 2;
      if (def.amount >= 4) {
        drawHeartKind(ctx, def.kind, true, true);
        ctx.save();
        ctx.translate(3, 3);
        drawHeartKind(ctx, def.kind, true, true);
        ctx.restore();
      } else drawHeartKind(ctx, def.kind, true, full);
      break;
    }
    case 'gilded':
      drawHeartKind(ctx, 'wax', true, true);
      ctx.strokeStyle = toCss(PALETTE.yellow);
      ctx.strokeRect(0.5, 0.5, 8, 7);
      break;
    case 'oil': {
      // A drop of lamp oil; the full can is a squat jug.
      const big = def.amount >= 6;
      if (big)
        shape(
          ctx,
          14,
          12,
          (x, y) => (y > 3 && y < 11.5 && x > 2 && x < 11) || (y > 1 && y <= 3.5 && x > 5 && x < 8.5),
          (x, y) => (x < 5 ? PALETTE.amber : y < 6 ? PALETTE.yellow : PALETTE.orange),
          PALETTE.outline,
        );
      else
        shape(
          ctx,
          14,
          12,
          (x, y) => {
            if (y < 2) return false;
            if (y < 6.5) return Math.abs(x - 7) < (y - 2) * 0.75;
            return (x - 7) ** 2 + (y - 7.5) ** 2 <= 11;
          },
          (x, y) => (x < 6 && y < 8 ? PALETTE.yellow : PALETTE.amber),
          PALETTE.outline,
        );
      break;
    }
    case 'chest':
      drawChest(ctx, def.id);
      break;
  }
}

/** A round-bellied bottle with a cork. */
function drawBottle(ctx: Ctx, color: number): void {
  shape(
    ctx,
    14,
    12,
    (x, y) => (x - 7) ** 2 + (y - 7.5) ** 2 <= 12.5 || (y > 1.5 && y <= 4.5 && Math.abs(x - 7) < 1.6),
    (x, y) => (y < 4 ? PALETTE.rust : x < 6 && y < 7 ? shade(color, 1.4) : color),
    PALETTE.outline,
  );
}

/** A clock card: a pale card with a little clock face. */
function drawCard(ctx: Ctx): void {
  shape(
    ctx,
    14,
    12,
    (x, y) => x > 3 && x < 11 && y > 0.5 && y < 11.5,
    () => PALETTE.cream,
    PALETTE.outline,
  );
  shape(ctx, 14, 12, circle(7, 6, 2.2), () => PALETTE.amber, PALETTE.rust);
  px(ctx, 7, 5, PALETTE.outline);
  px(ctx, 8, 6, PALETTE.outline);
}

/** A charm: a small round pendant on a loop. */
function drawCharm(ctx: Ctx, color: number): void {
  shape(
    ctx,
    14,
    12,
    circle(7, 7.5, 3.6),
    (x, y) => (x + y < 13 ? shade(color, 1.3) : color),
    PALETTE.outline,
  );
  px(ctx, 7, 2, PALETTE.silver);
  px(ctx, 6, 3, PALETTE.silver);
  px(ctx, 8, 3, PALETTE.silver);
}

/** A lore note: a curled scrap of paper with a few lines on it. */
function drawNote(ctx: Ctx): void {
  shape(
    ctx,
    14,
    12,
    (x, y) => x > 3 && x < 11 && y > 1 && y < 11 && !(x > 9 && y < 3),
    () => PALETTE.wax,
    PALETTE.outline,
  );
  for (const y of [4, 6, 8]) for (let x = 5; x < (y === 8 ? 8 : 10); x++) px(ctx, x, y, PALETTE.soot);
  px(ctx, 9, 2, PALETTE.stoneLight);
}

/**
 * Beggars, machines, the sacrifice altar and Shell Swap's cups (§21). Beggars are hunched little cloaked things with
 * bright eyes (creepy-cute, ART_GUIDE "Look and feel"); machines are boxes with a glyph. Placeholders until M8.
 */
/** Alcove and omen bits (§16, §17): the HUD lantern, omen badges, a veiled heart, an unknown item, the Grace light. */
function generateSystemArt(scene: Phaser.Scene, omens: Iterable<OmenDef>): void {
  makeCanvas(scene, 'alcove_lantern', 5, 7, (ctx) => {
    for (let x = 1; x < 4; x++) px(ctx, x, 0, PALETTE.stoneLight);
    for (let y = 1; y < 6; y++) {
      px(ctx, 0, y, PALETTE.stoneLight);
      px(ctx, 4, y, PALETTE.stoneLight);
    }
    for (let y = 2; y < 5; y++)
      for (let x = 1; x < 4; x++) px(ctx, x, y, y === 3 && x === 2 ? PALETTE.yellow : PALETTE.violet);
    for (let x = 0; x < 5; x++) px(ctx, x, 6, PALETTE.stoneLight);
  });
  for (const o of omens) {
    const c = isPaletteKey(o.color) ? PALETTE[o.color] : PALETTE.violet;
    makeCanvas(scene, `omen_${o.id}`, 7, 7, (ctx) => {
      shape(ctx, 7, 7, circle(3.5, 3.5, 3.4), () => shade(c, 0.6), c);
      // An eye: omens watch.
      px(ctx, 2, 3, PALETTE.cream);
      px(ctx, 3, 3, PALETTE.void);
      px(ctx, 4, 3, PALETTE.cream);
    });
  }
  makeCanvas(scene, 'heart_veiled', 9, 8, (ctx) => {
    drawHeartKind(ctx, 'wax', false, false);
    for (const [x, y] of [
      [3, 1],
      [4, 1],
      [5, 2],
      [4, 3],
      [4, 5],
    ] as const)
      px(ctx, x, y, PALETTE.wax);
  });
  makeCanvas(scene, 'item_unknown', 14, 14, (ctx) => {
    shape(
      ctx,
      14,
      14,
      (x, y) => x > 1 && x < 13 && y > 1 && y < 13,
      () => PALETTE.stoneDark,
      PALETTE.outline,
    );
    for (const [x, y] of [
      [5, 4],
      [6, 3],
      [7, 3],
      [8, 4],
      [8, 5],
      [7, 6],
      [6, 7],
      [6, 8],
      [6, 10],
    ] as const)
      px(ctx, x, y, PALETTE.wax);
  });
  makeCanvas(scene, 'grace_light', 10, 10, (ctx) => {
    shape(ctx, 10, 10, circle(5, 5, 4.5), (x, y) =>
      (x - 5) ** 2 + (y - 5) ** 2 < 6 ? PALETTE.white : PALETTE.cream,
    );
  });
  makeCanvas(scene, 'bargain_candle', 6, 9, (ctx) => {
    px(ctx, 2, 0, PALETTE.yellow);
    px(ctx, 2, 1, PALETTE.orange);
    px(ctx, 3, 1, PALETTE.ember);
    for (let y = 2; y < 9; y++) {
      px(ctx, 2, y, PALETTE.hurtRed);
      px(ctx, 3, y, shade(PALETTE.hurtRed, 0.7));
    }
  });
}

function generateFixtureArt(scene: Phaser.Scene, npcs: Iterable<NpcDef>): void {
  for (const n of npcs) {
    const accent = isPaletteKey(n.color) ? PALETTE[n.color] : PALETTE.brass;
    if (n.kind === 'beggar') {
      makeCanvas(scene, `npc_${n.id}`, 14, 16, (ctx) => drawBeggar(ctx, accent));
      continue;
    }
    makeCanvas(scene, `npc_${n.id}`, 14, 16, (ctx) => drawMachine(ctx, n.id, accent, false));
    makeCanvas(scene, `npc_${n.id}_broken`, 14, 16, (ctx) => drawMachine(ctx, n.id, accent, true));
  }
  makeCanvas(scene, 'altar', 16, 14, (ctx) => {
    shape(
      ctx,
      16,
      14,
      (x, y) => x > 1 && x < 15 && y > 6 && y < 13,
      (x, y) => (y < 9 ? PALETTE.stoneLight : PALETTE.stone),
      PALETTE.outline,
    );
    // Spikes on top, darkened at the tips.
    for (const sx of [3, 6, 9, 12]) {
      px(ctx, sx, 6, PALETTE.silver);
      px(ctx, sx, 5, PALETTE.silver);
      px(ctx, sx, 4, PALETTE.hurtRed);
    }
    px(ctx, 5, 9, PALETTE.hurtRed);
    px(ctx, 10, 10, PALETTE.hurtRed);
    px(ctx, 11, 10, PALETTE.hurtRed);
  });
  makeCanvas(scene, 'cup', 10, 9, (ctx) => {
    shape(
      ctx,
      10,
      9,
      (x, y) => y > 1 && y < 8 && Math.abs(x - 5) < 2 + y * 0.35,
      (x) => (x < 5 ? PALETTE.rust : shade(PALETTE.rust, 0.8)),
      PALETTE.outline,
    );
    px(ctx, 4, 3, PALETTE.wax);
  });
  makeCanvas(scene, 'cup_spark', 6, 6, (ctx) => {
    shape(ctx, 6, 6, circle(3, 3, 2.2), () => PALETTE.yellow, PALETTE.orange);
  });
}

function drawBeggar(ctx: Ctx, accent: number): void {
  // A hooded lump, wider at the bottom.
  shape(
    ctx,
    14,
    16,
    (x, y) => y > 2 && y < 15 && Math.abs(x - 7) < 2.5 + (y - 2) * 0.35,
    (x, y) => (x + y < 14 ? PALETTE.night : PALETTE.ink),
    PALETTE.outline,
  );
  // The face hole and two bright eyes.
  for (let x = 5; x < 9; x++) px(ctx, x, 6, PALETTE.void);
  for (let x = 5; x < 9; x++) px(ctx, x, 7, PALETTE.void);
  px(ctx, 5, 6, accent);
  px(ctx, 8, 7, accent);
  // A begging hand with something of its trade.
  px(ctx, 10, 11, PALETTE.wax);
  px(ctx, 11, 10, accent);
  px(ctx, 12, 10, accent);
}

function drawMachine(ctx: Ctx, id: string, accent: number, broken: boolean): void {
  const body = broken ? PALETTE.soot : PALETTE.stoneDark;
  shape(
    ctx,
    14,
    16,
    (x, y) => x > 1 && x < 13 && y > 2 && y < 15,
    (x, y) => (y < 5 ? shade(accent, broken ? 0.4 : 0.8) : body),
    PALETTE.outline,
  );
  const glyph = broken ? PALETTE.stone : accent;
  if (id === 'gear_press') {
    shape(ctx, 14, 16, circle(7, 9, 3), () => glyph);
    px(ctx, 7, 9, body);
  } else if (id === 'wax_font') {
    for (let x = 4; x < 11; x++) px(ctx, x, 10, glyph);
    for (let x = 5; x < 10; x++) px(ctx, x, 11, glyph);
    px(ctx, 7, 7, PALETTE.wax);
    px(ctx, 7, 8, PALETTE.wax);
  } else if (id === 'fortune_clock') {
    shape(ctx, 14, 16, circle(7, 9.5, 3.2), () => (broken ? PALETTE.stone : PALETTE.cream));
    px(ctx, 7, 8, PALETTE.ink);
    px(ctx, 7, 9, PALETTE.ink);
    px(ctx, 8, 10, PALETTE.ink);
  } else {
    for (const cx of [4, 7, 10]) {
      px(ctx, cx, 9, glyph);
      px(ctx, cx, 10, glyph);
    }
  }
  if (broken) {
    px(ctx, 4, 6, PALETTE.outline);
    px(ctx, 5, 7, PALETTE.outline);
    px(ctx, 5, 8, PALETTE.outline);
    px(ctx, 6, 9, PALETTE.outline);
    px(ctx, 9, 12, PALETTE.outline);
    px(ctx, 10, 13, PALETTE.outline);
  }
}

function generateEconomyArt(
  scene: Phaser.Scene,
  pickups: Iterable<PickupDef>,
  items: Iterable<ItemDef>,
  consumables?: ConsumablesDef,
): void {
  const charmColor = new Map((consumables?.charms ?? []).map((c) => [c.id, PALETTE[c.color]]));
  for (const def of pickups)
    makeCanvas(scene, `pickup_${def.id}`, 14, 12, (ctx) => {
      if (def.kind === 'tincture') drawBottle(ctx, PALETTE.stoneLight);
      else if (def.kind === 'card') drawCard(ctx);
      else if (def.kind === 'charm') drawCharm(ctx, charmColor.get(def.consumable ?? '') ?? PALETTE.brass);
      else if (def.kind === 'note') drawNote(ctx);
      else drawPickup(ctx, def);
    });
  // Tincture bottles: one per colour (which tincture has which colour changes every run).
  for (const c of consumables?.bottleColors ?? [])
    makeCanvas(scene, `bottle_${c}`, 14, 12, (ctx) => drawBottle(ctx, PALETTE[c]));
  for (const kind of ['wax', 'ember', 'soot']) {
    makeCanvas(scene, `heart_${kind}_full`, 9, 8, (ctx) => drawHeartKind(ctx, kind, true, true));
    makeCanvas(scene, `heart_${kind}_half`, 9, 8, (ctx) => drawHeartKind(ctx, kind, true, false));
  }
  makeCanvas(scene, 'heart_wax_empty', 9, 8, (ctx) => drawHeartKind(ctx, 'wax', false, false));
  makeCanvas(scene, 'heart_cracked', 9, 8, (ctx) => {
    drawHeartKind(ctx, 'wax', false, false);
    px(ctx, 4, 2, PALETTE.stoneLight);
    px(ctx, 3, 3, PALETTE.stoneLight);
    px(ctx, 4, 4, PALETTE.stoneLight);
    px(ctx, 5, 5, PALETTE.stoneLight);
  });
  makeCanvas(scene, 'heart_gilded_rim', 9, 8, (ctx) => {
    for (const [x, y] of [
      [1, 0],
      [2, 0],
      [6, 0],
      [7, 0],
      [0, 1],
      [8, 1],
      [0, 2],
      [8, 2],
      [0, 3],
      [8, 3],
      [1, 4],
      [7, 4],
      [2, 5],
      [6, 5],
      [3, 6],
      [5, 6],
      [4, 7],
    ] as const)
      px(ctx, x, y, PALETTE.yellow);
  });
  makeCanvas(scene, 'res_gear', 9, 9, (ctx) => drawGear(ctx, PALETTE.orange));
  makeCanvas(scene, 'res_key', 12, 9, (ctx) => drawKey(ctx, PALETTE.brass, 0, 1));
  makeCanvas(scene, 'res_flare', 9, 11, (ctx) => drawFlare(ctx, PALETTE.flareRed, 1));
  makeCanvas(scene, 'res_flare_gold', 9, 11, (ctx) => drawFlare(ctx, PALETTE.yellow, 1));
  makeCanvas(scene, 'res_key_gold', 12, 9, (ctx) => drawKey(ctx, PALETTE.yellow, 0, 1));
  makeCanvas(scene, 'pedestal', 16, 10, (ctx) => {
    ctx.fillStyle = toCss(PALETTE.outline);
    ctx.fillRect(1, 0, 14, 10);
    ctx.fillStyle = toCss(PALETTE.stoneLight);
    ctx.fillRect(2, 1, 12, 3);
    ctx.fillStyle = toCss(PALETTE.stone);
    ctx.fillRect(4, 4, 8, 5);
    ctx.fillStyle = toCss(PALETTE.stoneDark);
    ctx.fillRect(4, 8, 8, 1);
  });
  makeCanvas(scene, 'padlock', 8, 9, (ctx) => {
    ctx.fillStyle = toCss(PALETTE.outline);
    ctx.fillRect(1, 0, 6, 5);
    ctx.fillRect(0, 3, 8, 6);
    ctx.fillStyle = toCss(PALETTE.silver);
    ctx.fillRect(2, 1, 4, 1);
    ctx.fillRect(2, 1, 1, 3);
    ctx.fillRect(5, 1, 1, 3);
    ctx.fillStyle = toCss(PALETTE.brass);
    ctx.fillRect(1, 4, 6, 4);
    ctx.fillStyle = toCss(PALETTE.outline);
    ctx.fillRect(3, 5, 2, 2);
  });
  makeCanvas(scene, 'statue', 14, 20, (ctx) => {
    shape(
      ctx,
      14,
      20,
      (x, y) =>
        (y > 14 && x > 1 && x < 13) ||
        (y > 6 && y <= 14 && Math.abs(x - 7) < 4) ||
        Math.hypot(x - 7, y - 4) < 3.4,
      (x) => (x < 6 ? PALETTE.stoneLight : PALETTE.stone),
      PALETTE.outline,
    );
    px(ctx, 6, 4, PALETTE.void);
    px(ctx, 8, 4, PALETTE.void);
    drawGear(ctx, PALETTE.brass);
  });
  makeCanvas(scene, 'blast', 32, 32, (ctx) => {
    const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, 'rgba(255,233,107,1)');
    g.addColorStop(0.5, 'rgba(255,138,43,0.8)');
    g.addColorStop(1, 'rgba(224,69,43,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 32, 32);
  });
}

const DOOR_LOOK: Record<DoorStyle, { frame: number; leaf: number; trim: number }> = {
  normal: { frame: PALETTE.rust, leaf: PALETTE.rust, trim: PALETTE.soot },
  boss: { frame: PALETTE.stoneLight, leaf: PALETTE.slate, trim: PALETTE.brass },
  treasure: { frame: PALETTE.brass, leaf: PALETTE.rust, trim: PALETTE.yellow },
  shop: { frame: PALETTE.rust, leaf: PALETTE.rust, trim: PALETTE.silver },
  locked: { frame: PALETTE.brass, leaf: PALETTE.brass, trim: PALETTE.outline },
  challenge: { frame: PALETTE.flareRed, leaf: PALETTE.rust, trim: PALETTE.flareRed },
  sacrifice: { frame: PALETTE.stoneLight, leaf: PALETTE.soot, trim: PALETTE.silver },
  secret: { frame: PALETTE.stoneDark, leaf: PALETTE.stoneDark, trim: PALETTE.stoneDark },
  alcove: { frame: PALETTE.night, leaf: PALETTE.ink, trim: PALETTE.violet },
};

export const DOOR_STYLES = Object.keys(DOOR_LOOK) as DoorStyle[];

/** Rotation (radians) that turns art drawn for a north door to face the given side. */
export const SIDE_ANGLE: Record<Side, number> = { N: 0, E: Math.PI / 2, S: Math.PI, W: -Math.PI / 2 };

/** The doorway cut into the wall: drawn for a north door around (0, 0), local -y pointing outward. */
function drawDoorway(ctx: Ctx, style: DoorStyle): void {
  const look = DOOR_LOOK[style];
  ctx.fillStyle = toCss(PALETTE.void);
  ctx.fillRect(-8, -8, 16, 16);
  ctx.fillStyle = toCss(PALETTE.ink);
  ctx.fillRect(-8, 2, 16, 6);
  const big = style === 'boss' ? 1 : 0;
  ctx.fillStyle = toCss(PALETTE.outline);
  ctx.fillRect(-12 - big, -8, 4 + big, 16);
  ctx.fillRect(8, -8, 4 + big, 16);
  ctx.fillStyle = toCss(look.frame);
  ctx.fillRect(-11 - big, -8, 3 + big, 15);
  ctx.fillRect(8, -8, 3 + big, 15);
  ctx.fillStyle = toCss(shade(look.frame, 1.3));
  ctx.fillRect(-11 - big, -8, 1, 15);
  ctx.fillRect(8, -8, 1, 15);
  ctx.fillStyle = toCss(look.trim);
  ctx.fillRect(-11 - big, -2, 3 + big, 1);
  ctx.fillRect(8, -2, 3 + big, 1);
  // Threshold.
  ctx.fillStyle = toCss(shade(look.frame, 0.6));
  ctx.fillRect(-8, 6, 16, 2);
}

/** A closed door leaf, 16 × 16, for a north door. */
function drawDoorLeaf(ctx: Ctx, style: DoorStyle): void {
  const look = DOOR_LOOK[style];
  ctx.fillStyle = toCss(look.leaf);
  ctx.fillRect(0, 0, 16, 16);
  ctx.fillStyle = toCss(shade(look.leaf, 0.7));
  for (let x = 3; x < 16; x += 4) ctx.fillRect(x, 0, 1, 16); // planks
  ctx.fillStyle = toCss(shade(look.leaf, 1.25));
  ctx.fillRect(0, 0, 16, 1);
  ctx.fillStyle = toCss(PALETTE.outline);
  ctx.fillRect(0, 15, 16, 1);
  ctx.fillStyle = toCss(look.trim);
  if (style === 'boss') {
    // A clock face with no numbers.
    shapeAt(ctx, 3, 3, 10, 10, circle(5, 5, 4.6), () => PALETTE.wax, PALETTE.brass);
    px(ctx, 8, 5, PALETTE.outline);
    px(ctx, 8, 6, PALETTE.outline);
    px(ctx, 8, 7, PALETTE.outline);
    px(ctx, 9, 8, PALETTE.outline);
    px(ctx, 10, 8, PALETTE.outline);
  } else if (style === 'locked') {
    ctx.fillStyle = toCss(PALETTE.outline);
    ctx.fillRect(7, 6, 2, 2);
    ctx.fillRect(7, 8, 1, 3);
  } else if (style === 'shop') {
    shapeAt(
      ctx,
      4,
      4,
      8,
      8,
      (x, y) => (x - 4) ** 2 + (y - 4) ** 2 <= 12 && (x - 4) ** 2 + (y - 4) ** 2 > 2,
      () => PALETTE.silver,
      PALETTE.outline,
    );
  } else if (style === 'challenge') {
    ctx.fillRect(0, 4, 16, 2);
    ctx.fillRect(0, 10, 16, 2);
  } else if (style === 'sacrifice') {
    for (let x = 1; x < 16; x += 3) {
      px(ctx, x, 13, PALETTE.silver);
      px(ctx, x, 12, PALETTE.silver);
      px(ctx, x, 11, PALETTE.white);
    }
  } else if (style === 'treasure') {
    ctx.fillRect(0, 0, 16, 2);
    ctx.fillRect(0, 7, 16, 1);
  } else {
    ctx.fillRect(2, 4, 12, 1);
    ctx.fillRect(2, 11, 12, 1);
    px(ctx, 11, 8, PALETTE.brass);
  }
}

function shapeAt(
  ctx: Ctx,
  x0: number,
  y0: number,
  w: number,
  h: number,
  inside: (x: number, y: number) => boolean,
  fill: (x: number, y: number) => number,
  outline: number,
): void {
  ctx.save();
  ctx.translate(x0, y0);
  shape(ctx, w, h, inside, fill, outline);
  ctx.restore();
}

type Litter = 'moss' | 'rust' | 'paper' | 'spores' | 'wax';

/** Per-biome colours for walls and floor (templates live in a folder per biome), and what lies about. */
const BIOME_LOOK: Record<
  string,
  {
    wall: number;
    mortar: number;
    floorA: number;
    floorB: number;
    seam: number;
    /** Stains running down the far wall. */
    grime: number;
    litter: Litter;
    litterChance: number;
    /** Ink tiles here are puddles of this colour instead (the Chandlery's wax). */
    puddle?: number;
  }
> = {
  belfry: {
    wall: 0x332b38,
    mortar: 0x1f1a24,
    floorA: 0x29222d,
    floorB: 0x251f29,
    seam: PALETTE.ink,
    grime: PALETTE.moss,
    litter: 'moss',
    litterChance: 0.14,
  },
  gearworks: {
    wall: 0x3a2f2a,
    mortar: 0x221a17,
    floorA: 0x2b2420,
    floorB: 0x272019,
    seam: 0x16110e,
    grime: PALETTE.rust,
    litter: 'rust',
    litterChance: 0.16,
  },
  chandlery: {
    wall: 0x40302a,
    mortar: 0x24190f,
    floorA: 0x30241c,
    floorB: 0x2b2019,
    seam: 0x180f0a,
    grime: 0x8a6a3a,
    litter: 'wax',
    litterChance: 0.18,
    puddle: PALETTE.wax,
  },
  archive: {
    wall: 0x23343a,
    mortar: 0x131d21,
    floorA: 0x1c2a2c,
    floorB: 0x192527,
    seam: 0x0e1617,
    grime: PALETTE.ink,
    litter: 'paper',
    litterChance: 0.14,
  },
  well: {
    wall: 0x262230,
    mortar: 0x14111b,
    floorA: 0x1b1824,
    floorB: 0x181520,
    seam: 0x0c0a11,
    grime: PALETTE.waterDeep,
    litter: 'spores',
    litterChance: 0.1,
  },
};

/** One tile's worth of mess on the floor: moss in the Belfry, rust flakes and bolts in the Gearworks, torn
 * pages in the Archive, pale spores in the Well. Kept dim: the floor stays darker than anything on it. */
function drawLitter(ctx: Ctx, x0: number, y0: number, kind: Litter, rng: Rng): void {
  const x = x0 + rng.int(2, 10);
  const y = y0 + rng.int(2, 10);
  if (kind === 'moss') {
    for (let i = 0; i < 6; i++)
      px(ctx, x + rng.int(0, 4), y + rng.int(0, 3), i % 3 ? PALETTE.moss : PALETTE.teal, 0.45);
  } else if (kind === 'rust') {
    if (rng.chance(0.4)) {
      // A dropped bolt
      px(ctx, x, y, PALETTE.slate);
      px(ctx, x + 1, y, PALETTE.stoneLight);
      px(ctx, x + 1, y + 1, PALETTE.slate);
    } else for (let i = 0; i < 5; i++) px(ctx, x + rng.int(0, 4), y + rng.int(0, 3), PALETTE.rust, 0.4);
  } else if (kind === 'wax') {
    // Drips of old wax and a snipped wick end.
    for (let i = 0; i < 3; i++) {
      const dx = x + rng.int(0, 6);
      const dy = y + rng.int(0, 5);
      px(ctx, dx, dy, PALETTE.wax, 0.35);
      px(ctx, dx + 1, dy, PALETTE.cream, 0.25);
    }
    if (rng.chance(0.3)) px(ctx, x + 2, y + 2, PALETTE.soot, 0.6);
  } else if (kind === 'paper') {
    ctx.globalAlpha = 0.3;
    ctx.fillStyle = toCss(PALETTE.wax);
    ctx.fillRect(x, y, 3, 4);
    ctx.fillStyle = toCss(PALETTE.stoneLight);
    ctx.fillRect(x + 1, y + 1, 1, 1);
    ctx.fillRect(x + 1, y + 3, 1, 1);
    ctx.globalAlpha = 1;
  } else {
    for (let i = 0; i < 3; i++) px(ctx, x + rng.int(0, 5), y + rng.int(0, 4), PALETTE.seafoam, 0.3);
  }
}

function drawObstacle(ctx: Ctx, kind: number): void {
  const o = PALETTE.outline;
  if (kind === TILE_ROCK || kind === TILE_MARKED) {
    // A lumpy boulder (the art pass): three lumps, lit from the top left, a dark underside, a crack and chips.
    const warm = (c: number): number => mix(c, PALETTE.rust, 0.16);
    const lump = (x: number, y: number): boolean =>
      ((x - 8) / 7.2) ** 2 + ((y - 10) / 5.4) ** 2 <= 1 ||
      ((x - 6) / 4.4) ** 2 + ((y - 6.2) / 3.6) ** 2 <= 1 ||
      ((x - 10.8) / 3.8) ** 2 + ((y - 7.4) / 3.4) ** 2 <= 1;
    shape(
      ctx,
      16,
      16,
      lump,
      (x, y) =>
        y > 12.5 || x + y > 21
          ? warm(PALETTE.stoneDark)
          : x + y < 11 || (y < 6 && x < 9)
            ? warm(PALETTE.stoneLight)
            : warm(PALETTE.stone),
      o,
    );
    px(ctx, 5, 5, PALETTE.silver, 0.55);
    px(ctx, 6, 4, PALETTE.silver, 0.35);
    // The crack and a couple of chips.
    for (const [x, y] of [
      [9, 6],
      [9, 7],
      [10, 8],
      [10, 9],
      [11, 10],
    ] as const)
      px(ctx, x, y, PALETTE.outline, 0.75);
    px(ctx, 4, 11, warm(PALETTE.stoneDark));
    px(ctx, 12, 12, PALETTE.outline, 0.6);
    if (kind === TILE_MARKED) {
      // A painted cross: always worth a flare.
      for (let i = -2; i <= 2; i++) {
        px(ctx, 8 + i, 9 + i, PALETTE.amber);
        px(ctx, 8 + i, 9 - i, PALETTE.amber);
      }
    }
  } else if (kind === TILE_CRATE) {
    shape(
      ctx,
      16,
      16,
      (x, y) => x >= 1 && x <= 14 && y >= 2 && y <= 15,
      (x, y) => (y < 4 ? PALETTE.brass : PALETTE.rust),
      o,
    );
    ctx.fillStyle = toCss(PALETTE.outline);
    ctx.fillRect(2, 8, 12, 1);
    for (let i = 0; i < 11; i++) px(ctx, 3 + i, 4 + Math.round(i * 0.9), PALETTE.outline, 0.7);
  } else if (kind === TILE_URN) {
    shape(
      ctx,
      16,
      16,
      (x, y) => (y >= 3 && y <= 4 && x >= 6 && x <= 9) || ((x - 7.5) / 5) ** 2 + ((y - 10) / 5) ** 2 <= 1,
      (x) => (x < 7 ? PALETTE.teal : PALETTE.slate),
      o,
    );
    px(ctx, 5, 9, PALETTE.seafoam, 0.6);
  } else if (kind === TILE_BARREL) {
    shape(
      ctx,
      16,
      16,
      (x, y) => x >= 3 && x <= 12 && y >= 2 && y <= 15,
      (x, y) => (y === 5 || y === 12 ? PALETTE.silver : PALETTE.ember),
      o,
    );
    // A drop of oil: it burns.
    px(ctx, 7, 8, PALETTE.amber);
    px(ctx, 8, 8, PALETTE.amber);
    px(ctx, 7, 9, PALETTE.yellow);
  } else if (kind === TILE_SHELF) {
    shape(
      ctx,
      16,
      16,
      (x, y) => x >= 0 && x <= 15 && y >= 1 && y <= 15,
      () => PALETTE.rust,
      o,
    );
    for (const row of [3, 8, 13]) {
      ctx.fillStyle = toCss(PALETTE.outline);
      ctx.fillRect(1, row + 2, 14, 1);
      for (let x = 2; x < 14; x += 2) px(ctx, x, row, x % 4 === 0 ? PALETTE.slateBlue : PALETTE.moss);
    }
  } else if (kind === TILE_LANTERN) {
    // An old iron lantern on a chain (unlit; its flame is drawn live once a shot lights it).
    ctx.fillStyle = toCss(PALETTE.outline);
    ctx.fillRect(7, 0, 2, 4);
    shape(
      ctx,
      16,
      16,
      (x, y) => (y >= 4 && y <= 5 && x >= 5 && x <= 10) || (y >= 6 && y <= 13 && x >= 4 && x <= 11),
      (x, y) => (y <= 5 || y >= 12 || x === 4 || x === 11 ? PALETTE.slate : PALETTE.soot),
      o,
    );
    ctx.fillStyle = toCss(PALETTE.stoneDark);
    ctx.fillRect(6, 7, 4, 4);
  } else if (kind === TILE_BELL) {
    shape(
      ctx,
      16,
      16,
      (x, y) =>
        (y >= 4 && y <= 13 && Math.abs(x - 7.5) <= 2 + (y - 4) * 0.45) || (y === 14 && Math.abs(x - 7.5) < 2),
      (x) => (x < 7 ? PALETTE.amber : PALETTE.brass),
      o,
    );
    ctx.fillStyle = toCss(PALETTE.outline);
    ctx.fillRect(7, 0, 2, 4);
  }
}

function drawFloorTile(ctx: Ctx, kind: number, rng: Rng, puddle?: number): void {
  if (kind === TILE_SPIKES) {
    for (const [x, y] of [
      [3, 4],
      [11, 4],
      [7, 9],
      [3, 13],
      [11, 13],
    ] as const) {
      px(ctx, x, y - 2, PALETTE.white);
      ctx.fillStyle = toCss(PALETTE.silver);
      ctx.fillRect(x - 1, y - 1, 3, 1);
      ctx.fillStyle = toCss(PALETTE.slate);
      ctx.fillRect(x - 1, y, 3, 1);
    }
  } else if (kind === TILE_INK && puddle !== undefined) {
    // A spill of soft wax: a pale lumpy pool, a darker rim, a skin that catches the light.
    ctx.fillStyle = toCss(shade(puddle, 0.55));
    ctx.fillRect(0, 1, 16, 15);
    ctx.fillStyle = toCss(shade(puddle, 0.8));
    ctx.fillRect(1, 1, 14, 13);
    for (let i = 0; i < 4; i++) px(ctx, rng.int(2, 13), rng.int(2, 12), puddle, 0.8);
    px(ctx, rng.int(3, 6), 3, PALETTE.white, 0.5);
  } else if (kind === TILE_INK) {
    ctx.fillStyle = toCss(PALETTE.ink);
    ctx.fillRect(0, 0, 16, 16);
    for (let i = 0; i < 3; i++) px(ctx, rng.int(2, 13), rng.int(2, 13), PALETTE.violetGray, 0.5);
  } else if (kind === TILE_FUNGUS) {
    // Glowing caps on the floor.
    for (let i = 0; i < 4; i++) {
      const x = rng.int(2, 12);
      const y = rng.int(3, 12);
      px(ctx, x, y + 1, PALETTE.teal);
      px(ctx, x, y, PALETTE.seafoam);
      px(ctx, x + 1, y, PALETTE.seafoam, 0.7);
    }
  } else {
    const dir = CONVEYOR_DIR[kind];
    if (!dir) return;
    ctx.fillStyle = toCss(PALETTE.slate);
    ctx.fillRect(0, 0, 16, 16);
    ctx.save();
    ctx.translate(8, 8);
    ctx.rotate(Math.atan2(dir[1], dir[0]));
    // Chevrons pointing the way it pushes.
    ctx.fillStyle = toCss(PALETTE.brass);
    for (const off of [-4, 3]) {
      for (let i = 0; i < 4; i++) {
        ctx.fillRect(off + i - 2, -i - 1, 1, 1);
        ctx.fillRect(off + i - 2, i, 1, 1);
      }
    }
    ctx.restore();
    ctx.fillStyle = toCss(PALETTE.outline);
    ctx.fillRect(0, 0, 16, 1);
    ctx.fillRect(0, 15, 16, 1);
  }
}

/** Texture names of the obstacle tiles (the `tiles` atlas): rooms are built by stamping these. */
export const OBSTACLE_ART: Readonly<Record<number, string>> = {
  [TILE_ROCK]: 'tile_rock',
  [TILE_MARKED]: 'tile_marked_rock',
  [TILE_CRATE]: 'tile_crate',
  [TILE_URN]: 'tile_urn',
  [TILE_BARREL]: 'tile_barrel',
  [TILE_SHELF]: 'tile_bookshelf',
  [TILE_BELL]: 'tile_bell',
  [TILE_LANTERN]: 'tile_lantern',
};

/** Finds a tile picture by texture name (null if there is none): how rooms pick up art from atlas files. */
type Stamp = (key: string) => CanvasImageSource | null;

interface Slab {
  /** Which floor colour the slab takes (look.floorA or floorB). */
  even: boolean;
  /** A small brightness change per slab, so no two neighbours match. */
  tone: number;
  /** This tile is on the slab's top, left, right or bottom edge. */
  top: boolean;
  left: boolean;
  right: boolean;
  bottom: boolean;
}

/**
 * Lays the floor out as flagstones of mixed sizes (1×1, 2×1, 1×2, 2×2 tiles), so the floor stops reading as
 * a grid. Water and pits aren't paved. Art only: its own stream, nothing about play depends on it.
 */
function floorSlabs(room: Room, rng: Rng): Map<number, Slab> {
  const out = new Map<number, Slab>();
  const paved = (x: number, y: number): boolean => {
    if (x < 1 || y < 1 || x >= room.cols - 1 || y >= room.rows - 1) return false;
    const k = room.at(x, y);
    return (
      k !== TILE_WALL && k !== TILE_DOOR_OPEN && k !== TILE_DOOR_CLOSED && k !== TILE_PIT && k !== TILE_WATER
    );
  };
  const free = (x: number, y: number): boolean => paved(x, y) && !out.has(y * room.cols + x);
  let n = 0;
  for (let y = 1; y < room.rows - 1; y++)
    for (let x = 1; x < room.cols - 1; x++) {
      if (!free(x, y)) continue;
      const r = rng.next();
      let w = 1;
      let h = 1;
      if (r < 0.22 && free(x + 1, y) && free(x, y + 1) && free(x + 1, y + 1)) w = h = 2;
      else if (r < 0.5 && free(x + 1, y)) w = 2;
      else if (r < 0.66 && free(x, y + 1)) h = 2;
      const even = n++ % 2 === 0;
      const tone = 0.93 + rng.next() * 0.14;
      for (let dy = 0; dy < h; dy++)
        for (let dx = 0; dx < w; dx++)
          out.set((y + dy) * room.cols + x + dx, {
            even,
            tone,
            top: dy === 0,
            left: dx === 0,
            right: dx === w - 1,
            bottom: dy === h - 1,
          });
    }
  return out;
}

/** One tile's share of its slab's edges: seams on the right and bottom, light on top and left, chipped corners. */
function drawSlabEdges(ctx: Ctx, x0: number, y0: number, T: number, s: Slab, seam: number, rng: Rng): void {
  ctx.fillStyle = toCss(seam);
  if (s.bottom) ctx.fillRect(x0, y0 + T - 1, T, 1);
  if (s.right) ctx.fillRect(x0 + T - 1, y0, 1, T);
  // A wider, uneven seam here and there, as if the mortar had washed out.
  if (s.bottom && rng.chance(0.3)) ctx.fillRect(x0 + rng.int(1, 9), y0 + T - 2, rng.int(2, 5), 1);
  if (s.right && rng.chance(0.3)) ctx.fillRect(x0 + T - 2, y0 + rng.int(1, 9), 1, rng.int(2, 5));
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  if (s.top) ctx.fillRect(x0, y0, T - (s.right ? 1 : 0), 1);
  if (s.left) ctx.fillRect(x0, y0, 1, T - (s.bottom ? 1 : 0));
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  if (s.bottom) ctx.fillRect(x0, y0 + T - 2, T - 1, 1);
  if (s.right) ctx.fillRect(x0 + T - 2, y0, 1, T - 1);
  if (s.bottom && s.right && rng.chance(0.4)) {
    ctx.fillStyle = toCss(seam);
    ctx.fillRect(x0 + T - 3, y0 + T - 3, 2, 2);
  }
}

function drawRoomBackground(ctx: Ctx, room: Room, hint: string[], biome: string, stamp: Stamp): void {
  const rng = Rng.fromString(`room-art|${room.id}`); // art-only stream, never touches gameplay
  const T = room.tile;
  const biomeId = BIOME_LOOK[biome]
    ? biome
    : BIOME_LOOK[room.template.folder]
      ? room.template.folder
      : 'belfry';
  const look = BIOME_LOOK[biomeId]!;
  // Optional whole-tile pictures from an atlas file: tile_floor_<biome>, tile_wall_<biome> (wall tops) and
  // tile_wallface_<biome> (the far wall's face). Without them the stone is drawn here.
  const floorArt = stamp(`tile_floor_${biomeId}`);
  const wallArt = stamp(`tile_wall_${biomeId}`);
  const faceArt = stamp(`tile_wallface_${biomeId}`);
  const isPit = (x: number, y: number): boolean => room.at(x, y) === TILE_PIT;
  const slabs = floorSlabs(room, rng);
  for (let ty = 0; ty < room.rows; ty++) {
    for (let tx = 0; tx < room.cols; tx++) {
      const kind = room.at(tx, ty);
      const x0 = tx * T;
      const y0 = ty * T;
      if (kind === TILE_WALL || kind === TILE_DOOR_OPEN || kind === TILE_DOOR_CLOSED) {
        // Walls are drawn as a box seen from above: the far wall shows its face, the others their tops.
        const open = (x: number, y: number): boolean => {
          if (x < 0 || y < 0 || x >= room.cols || y >= room.rows) return false;
          const k = room.at(x, y);
          return k !== TILE_WALL && k !== TILE_DOOR_OPEN && k !== TILE_DOOR_CLOSED;
        };
        const face = open(tx, ty + 1);
        const art = face ? faceArt : wallArt;
        if (art) {
          ctx.drawImage(art, x0, y0);
          continue;
        }
        const body = face ? shade(look.wall, 1.18) : shade(look.wall, 0.62);
        ctx.fillStyle = toCss(body);
        ctx.fillRect(x0, y0, T, T);
        ctx.fillStyle = toCss(face ? look.mortar : shade(look.mortar, 0.7));
        for (let by = 0; by < T; by += 5) {
          ctx.fillRect(x0, y0 + by, T, 1);
          const off = (by / 5 + tx) % 2 === 0 ? 4 : 11;
          ctx.fillRect(x0 + off, y0 + by, 1, 5);
        }
        if (face) {
          // A lit course along the top of the face, a damp dark foot, and the odd stain running down.
          ctx.fillStyle = toCss(shade(look.wall, 1.5));
          ctx.fillRect(x0, y0, T, 1);
          ctx.fillStyle = 'rgba(0,0,0,0.3)';
          ctx.fillRect(x0, y0 + T - 3, T, 3);
          if (rng.chance(0.35)) {
            ctx.fillStyle = toCss(look.grime);
            ctx.globalAlpha = 0.45;
            const sx = rng.int(2, 12);
            ctx.fillRect(x0 + sx, y0 + rng.int(2, 6), rng.int(1, 2), rng.int(5, 9));
            ctx.globalAlpha = 1;
          }
        } else {
          // The lip of a wall top, on whichever side meets the floor.
          ctx.fillStyle = toCss(shade(look.wall, 1.1));
          if (open(tx, ty - 1)) ctx.fillRect(x0, y0, T, 2);
          if (open(tx + 1, ty)) ctx.fillRect(x0 + T - 2, y0, 2, T);
          if (open(tx - 1, ty)) ctx.fillRect(x0, y0, 2, T);
        }
        if (rng.chance(0.3))
          px(ctx, x0 + rng.int(1, 14), y0 + rng.int(1, 14), face ? PALETTE.stoneLight : PALETTE.stone);
      } else if (kind === TILE_PIT) {
        ctx.fillStyle = toCss(PALETTE.void);
        ctx.fillRect(x0, y0, T, T);
        // The far lip of the hole, so it reads as depth.
        if (!isPit(tx, ty - 1)) {
          ctx.fillStyle = toCss(PALETTE.stone);
          ctx.fillRect(x0, y0, T, 3);
          ctx.fillStyle = toCss(PALETTE.stoneDark);
          ctx.fillRect(x0, y0 + 3, T, 2);
        }
        ctx.fillStyle = toCss(PALETTE.ink);
        if (!isPit(tx - 1, ty)) ctx.fillRect(x0, y0, 1, T);
        if (!isPit(tx + 1, ty)) ctx.fillRect(x0 + T - 1, y0, 1, T);
        if (!isPit(tx, ty + 1)) ctx.fillRect(x0, y0 + T - 1, T, 1);
      } else {
        const water = kind === TILE_WATER;
        const slab = slabs.get(ty * room.cols + tx);
        ctx.fillStyle = toCss(
          water
            ? PALETTE.waterDeep
            : slab
              ? shade(slab.even ? look.floorA : look.floorB, slab.tone)
              : look.floorA,
        );
        ctx.fillRect(x0, y0, T, T);
        ctx.fillStyle = toCss(water ? PALETTE.waterLight : look.seam);
        if (water) {
          ctx.globalAlpha = 0.6;
          for (let i = 0; i < 3; i++)
            ctx.fillRect(x0 + rng.int(1, 10), y0 + rng.int(2, 13), rng.int(3, 5), 1);
          ctx.globalAlpha = 1;
        } else if (floorArt) {
          ctx.drawImage(floorArt, x0, y0);
        } else {
          // Worn flagstones of mixed sizes (the art pass): seams only where one slab meets the next, chunky and
          // uneven, a lit upper edge and a dark lower edge on each slab, then chips, cracks and litter.
          if (slab) drawSlabEdges(ctx, x0, y0, T, slab, look.seam, rng);
          for (let i = 0; i < 2; i++)
            if (rng.chance(0.5)) px(ctx, x0 + rng.int(1, 14), y0 + rng.int(1, 14), PALETTE.stoneDark);
          if (rng.chance(0.16)) {
            // A crack wandering across the stone.
            let cx = rng.int(2, 12);
            let cy = rng.int(1, 5);
            const n = rng.int(4, 9);
            for (let i = 0; i < n; i++) {
              px(ctx, x0 + cx, y0 + cy, look.seam);
              cy++;
              cx = Math.max(1, Math.min(14, cx + rng.int(-1, 1)));
            }
          }
          if (rng.chance(look.litterChance)) drawLitter(ctx, x0, y0, look.litter, rng);
        }
        if (kind === TILE_SPIKES || kind === TILE_INK || kind === TILE_FUNGUS || CONVEYOR_DIR[kind]) {
          ctx.save();
          ctx.translate(x0, y0);
          drawFloorTile(ctx, kind, rng, look.puddle);
          ctx.restore();
        }
      }
    }
  }
  // The Librarian's lecterns.
  for (const l of room.lecterns) {
    const x0 = l.tx * T;
    const y0 = l.ty * T;
    ctx.fillStyle = toCss(PALETTE.outline);
    ctx.fillRect(x0 + 6, y0 + 7, 4, 8);
    ctx.fillRect(x0 + 2, y0 + 3, 12, 5);
    ctx.fillStyle = toCss(PALETTE.rust);
    ctx.fillRect(x0 + 7, y0 + 8, 2, 6);
    ctx.fillRect(x0 + 3, y0 + 4, 10, 3);
    ctx.fillStyle = toCss(PALETTE.cream);
    ctx.fillRect(x0 + 4, y0 + 4, 3, 2);
    ctx.fillRect(x0 + 9, y0 + 4, 3, 2);
  }
  // Hazard bases: piston plates, vent grates, leak stains (their moving parts are drawn live).
  for (const ob of room.template.objects) {
    if (ob.type !== 'hazard') continue;
    const x0 = (ob.tx + 1) * T;
    const y0 = (ob.ty + 1) * T;
    if (ob.hazard === 'piston') {
      ctx.fillStyle = toCss(PALETTE.outline);
      ctx.fillRect(x0 + 1, y0 + 1, 14, 14);
      ctx.fillStyle = toCss(PALETTE.slate);
      ctx.fillRect(x0 + 2, y0 + 2, 12, 12);
      for (const [x, y] of [
        [3, 3],
        [12, 3],
        [3, 12],
        [12, 12],
      ] as const)
        px(ctx, x0 + x, y0 + y, PALETTE.silver);
    } else if (ob.hazard === 'steam_vent') {
      ctx.fillStyle = toCss(PALETTE.outline);
      ctx.fillRect(x0 + 3, y0 + 3, 10, 10);
      ctx.fillStyle = toCss(PALETTE.stoneLight);
      for (let y = 4; y < 12; y += 2) ctx.fillRect(x0 + 4, y0 + y, 8, 1);
    } else if (ob.hazard === 'leak') {
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = toCss(PALETTE.waterLight);
      ctx.fillRect(x0 + 5, y0 + 5, 6, 6);
      ctx.globalAlpha = 1;
    }
  }
  // Big soft stains across the floor: old water, oil, ink. Then grime in the biome's colour (the art pass):
  // lumpy blotches made of overlapping soft spots, with a few dark splashes flicked around them.
  const inside = (x: number, y: number): boolean =>
    x >= T && y >= T && x < room.width - T && y < room.height - T;
  const softSpot = (sx: number, sy: number, r: number, color: string, a: number): void => {
    const g = ctx.createRadialGradient(sx, sy, 1, sx, sy, r);
    g.addColorStop(0, `rgba(${color},${a})`);
    g.addColorStop(0.6, `rgba(${color},${a * 0.6})`);
    g.addColorStop(1, `rgba(${color},0)`);
    ctx.fillStyle = g;
    const x0 = Math.max(T, sx - r);
    const y0 = Math.max(T, sy - r);
    ctx.fillRect(x0, y0, Math.min(room.width - T, sx + r) - x0, Math.min(room.height - T, sy + r) - y0);
  };
  const dirt = mix(look.grime, PALETTE.void, 0.55);
  const grime = `${(dirt >> 16) & 255},${(dirt >> 8) & 255},${dirt & 255}`;
  const area = (room.cols * room.rows) / 60;
  for (let i = 0; i < 4 + Math.round(area); i++)
    softSpot(
      rng.int(2, room.cols - 3) * T + rng.int(0, T),
      rng.int(2, room.rows - 3) * T + rng.int(0, T),
      rng.int(8, 22),
      '0,0,0',
      0.22,
    );
  for (let i = 0; i < 2 + Math.round(area * 0.6); i++) {
    const cx = rng.int(2, room.cols - 3) * T + rng.int(0, T);
    const cy = rng.int(2, room.rows - 3) * T + rng.int(0, T);
    for (let k = 0; k < 4; k++)
      softSpot(cx + rng.int(-14, 14), cy + rng.int(-9, 9), rng.int(5, 12), grime, 0.28 + rng.next() * 0.12);
    for (let k = 0; k < 7; k++) {
      const a = rng.next() * Math.PI * 2;
      const d = 14 + rng.int(0, 12);
      const x = Math.round(cx + Math.cos(a) * d);
      const y = Math.round(cy + Math.sin(a) * d * 0.7);
      if (!inside(x, y)) continue;
      ctx.fillStyle = `rgba(${grime},0.6)`;
      ctx.fillRect(x, y, rng.int(1, 2), 1);
    }
  }
  // The walls are inked where they meet the floor (a chunky dark line), the far wall throws a deep shadow
  // down the floor, and the side walls a thinner one.
  ctx.fillStyle = toCss(PALETTE.outline);
  ctx.fillRect(T, T, room.width - 2 * T, 1);
  ctx.fillRect(T, room.height - T - 1, room.width - 2 * T, 1);
  ctx.fillRect(T, T, 1, room.height - 2 * T);
  ctx.fillRect(room.width - T - 1, T, 1, room.height - 2 * T);
  for (let i = 1; i < 9; i++) {
    ctx.fillStyle = `rgba(0,0,0,${0.42 - i * 0.045})`;
    ctx.fillRect(T + 1, T + i, room.width - 2 * T - 2, 1);
  }
  for (let i = 1; i < 4; i++) {
    ctx.fillStyle = `rgba(0,0,0,${0.24 - i * 0.06})`;
    ctx.fillRect(T + i, T, 1, room.height - 2 * T);
    ctx.fillRect(room.width - T - 1 - i, T, 1, room.height - 2 * T);
    ctx.fillRect(T, room.height - T - 1 - i, room.width - 2 * T, 1);
  }
  // Corners sink into the dark.
  const vg = ctx.createRadialGradient(
    room.width / 2,
    room.height / 2,
    Math.min(room.width, room.height) * 0.35,
    room.width / 2,
    room.height / 2,
    Math.hypot(room.width, room.height) * 0.56,
  );
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.5)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, room.width, room.height);
  // Doorways.
  for (const d of room.doors) {
    const t = room.slotTile(d.slot);
    ctx.save();
    ctx.translate((t.tx + 0.5) * T, (t.ty + 0.5) * T);
    ctx.rotate(SIDE_ANGLE[d.side]);
    drawDoorway(ctx, d.style);
    ctx.restore();
  }
  // Cracked walls: a hidden room lies behind. Thin dark seams on the wall tile where its door would be,
  // so a careful player can spot them; after a bell rings in the room they show in bright wax.
  for (const slot of room.cracked) {
    const t = room.slotTile(slot);
    ctx.save();
    ctx.translate((t.tx + 0.5) * T, (t.ty + 0.5) * T);
    ctx.rotate(SIDE_ANGLE[room.slots[slot]!.side]);
    ctx.fillStyle = toCss(room.revealed ? PALETTE.amber : PALETTE.ink);
    if (room.chalked && !room.revealed) {
      // Chalk Nub: a faint pale cross beside the seam.
      ctx.save();
      ctx.globalAlpha = 0.45;
      ctx.fillStyle = toCss(PALETTE.wax);
      for (let k = -3; k <= 3; k++) {
        ctx.fillRect(k, 4 + k, 1, 1);
        ctx.fillRect(k, 4 - k, 1, 1);
      }
      ctx.restore();
    }
    for (const [x, y] of [
      [-1, -6],
      [0, -5],
      [0, -4],
      [1, -3],
      [0, -2],
      [-1, -1],
      [-2, 0],
      [-1, 1],
      [0, 2],
      [1, 3],
      [2, 4],
      [-4, -2],
      [-3, -1],
      [3, 0],
      [4, 1],
      [5, 1],
    ] as const)
      ctx.fillRect(x, y, 1, 1);
    ctx.restore();
  }
  // Obstacles on top of the floor.
  for (let ty = 0; ty < room.rows; ty++) {
    for (let tx = 0; tx < room.cols; tx++) {
      const kind = room.at(tx, ty);
      if (
        kind !== TILE_ROCK &&
        kind !== TILE_MARKED &&
        kind !== TILE_CRATE &&
        kind !== TILE_URN &&
        kind !== TILE_BARREL &&
        kind !== TILE_SHELF &&
        kind !== TILE_BELL &&
        kind !== TILE_LANTERN
      )
        continue;
      const art = stamp(OBSTACLE_ART[kind] ?? '');
      if (art) {
        ctx.drawImage(art, tx * T, ty * T);
        continue;
      }
      ctx.save();
      ctx.translate(tx * T, ty * T);
      drawObstacle(ctx, kind);
      ctx.restore();
    }
  }
  // Floor hints (start room of the first floor).
  let y = 7 * T + 4;
  for (const line of hint) {
    const w = textWidth(line);
    ctx.globalAlpha = 0.35;
    drawPixelText(ctx, line, Math.round(room.width / 2 - w / 2), y, toCss(PALETTE.wax));
    ctx.globalAlpha = 1;
    y += 7;
  }
}

function drawIcon(ctx: Ctx, rows: string[], color: number): void {
  for (let y = 0; y < rows.length; y++)
    for (let x = 0; x < (rows[y] ?? '').length; x++) if (rows[y]![x] === 'x') px(ctx, x + 1, y + 1, color);
  // Dark outline so icons read on any cell colour.
  const img = ctx.getImageData(0, 0, 7, 7);
  const solid = (x: number, y: number): boolean =>
    x >= 0 && y >= 0 && x < 7 && y < 7 && (img.data[(y * 7 + x) * 4 + 3] ?? 0) > 0;
  for (let y = 0; y < 7; y++)
    for (let x = 0; x < 7; x++)
      if (!solid(x, y) && (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1)))
        px(ctx, x, y, PALETTE.outline);
}

/** Door leaves, the trapdoor and map icons. */
function generateRoomParts(scene: Phaser.Scene): void {
  for (const style of DOOR_STYLES)
    makeCanvas(scene, `door_${style}`, 16, 16, (ctx) => drawDoorLeaf(ctx, style));
  makeCanvas(scene, 'trapdoor', 16, 16, (ctx) => {
    ctx.fillStyle = toCss(PALETTE.outline);
    ctx.fillRect(0, 0, 16, 16);
    ctx.fillStyle = toCss(PALETTE.rust);
    ctx.fillRect(1, 1, 14, 14);
    ctx.fillStyle = toCss(shade(PALETTE.rust, 1.3));
    ctx.fillRect(1, 1, 14, 1);
    ctx.fillStyle = toCss(PALETTE.void);
    ctx.fillRect(3, 3, 10, 10);
    ctx.fillStyle = toCss(PALETTE.soot);
    for (let y = 5; y < 13; y += 3) ctx.fillRect(5, y, 6, 1); // ladder rungs
    ctx.fillRect(4, 3, 1, 10);
    ctx.fillRect(11, 3, 1, 10);
  });
  // The hatch to an alternate path: a wax-sealed lid broken open, warm light down below, drips over the rim.
  makeCanvas(scene, 'hatch', 16, 16, (ctx) => {
    ctx.fillStyle = toCss(PALETTE.outline);
    ctx.fillRect(0, 0, 16, 16);
    ctx.fillStyle = toCss(shade(PALETTE.wax, 0.8));
    ctx.fillRect(1, 1, 14, 14);
    ctx.fillStyle = toCss(PALETTE.wax);
    ctx.fillRect(1, 1, 14, 2);
    ctx.fillStyle = toCss(PALETTE.void);
    ctx.fillRect(3, 3, 10, 10);
    ctx.fillStyle = toCss(shade(PALETTE.orange, 0.45));
    ctx.fillRect(5, 7, 6, 5);
    ctx.fillStyle = toCss(shade(PALETTE.amber, 0.7));
    ctx.fillRect(7, 9, 2, 2);
    // Wax running over the rim into the hole
    ctx.fillStyle = toCss(PALETTE.wax);
    for (const [x, len] of [
      [4, 3],
      [8, 2],
      [11, 4],
    ] as const)
      ctx.fillRect(x, 3, 1, len);
    px(ctx, 4, 3 + 3, PALETTE.cream);
    px(ctx, 11, 3 + 4, PALETTE.cream);
  });
  for (const [name, icon] of Object.entries(MAP_ICONS))
    makeCanvas(scene, `icon_${name}`, 7, 7, (ctx) => drawIcon(ctx, icon.rows, icon.color));
}

/** Draws a live room (walls, floor, terrain, doorways) into a texture. */
/** `biome`: the floor's biome, for the look of special rooms (boss arenas, shops) on that floor. */
export function generateRoomTexture(
  scene: Phaser.Scene,
  key: string,
  room: Room,
  hint: string[],
  biome = '',
): void {
  const stamp: Stamp = (name) =>
    name && scene.textures.exists(name)
      ? (scene.textures.get(name).getSourceImage() as CanvasImageSource)
      : null;
  makeCanvas(scene, key, room.width, room.height, (ctx) => drawRoomBackground(ctx, room, hint, biome, stamp));
}

// ------------------------------------------------------------------ Milestone 4: weapons, familiars, costumes

function generateCombatArt(scene: Phaser.Scene): void {
  // Lobbed shot: a heavier ember with a dark core ring.
  makeCanvas(scene, 'lob', 10, 10, (ctx) => {
    shape(
      ctx,
      10,
      10,
      circle(5, 5, 4.6),
      (x, y) => (x + y < 8 ? PALETTE.orange : PALETTE.ember),
      PALETTE.outline,
    );
    px(ctx, 3, 3, PALETTE.yellow);
    px(ctx, 4, 3, PALETTE.yellow);
  });
  // Blade: a curved sliver of flame (rotated while it flies).
  makeCanvas(scene, 'blade', 12, 12, (ctx) => {
    shape(
      ctx,
      12,
      12,
      (x, y) => {
        const d = Math.hypot(x - 6, y - 6);
        const a = Math.atan2(y - 6, x - 6);
        return d < 5.6 && d > 3.4 && a > -2.4 && a < 0.9;
      },
      (x, y) => (x + y < 10 ? PALETTE.cream : PALETTE.amber),
      PALETTE.outline,
    );
  });
  makeCanvas(scene, 'flask', 8, 10, (ctx) => {
    shape(
      ctx,
      8,
      10,
      (x, y) =>
        (y > 3 && (x - 4) ** 2 + (y - 6.5) ** 2 <= 10) || (y <= 4 && y > 0.5 && Math.abs(x - 4) < 1.4),
      (x, y) => (y < 4 ? PALETTE.silver : x < 4 ? PALETTE.amber : PALETTE.orange),
      PALETTE.outline,
    );
  });
  makeCanvas(scene, 'fam_cog', 11, 11, (ctx) =>
    shape(
      ctx,
      11,
      11,
      (x, y) => {
        const d = Math.hypot(x - 5.5, y - 5.5);
        const a = Math.atan2(y - 5.5, x - 5.5);
        return d < (Math.cos(a * 6) > 0.3 ? 5.2 : 4.1) && d > 1.6;
      },
      (x, y) => (x + y < 10 ? shade(PALETTE.brass, 1.25) : PALETTE.brass),
      PALETTE.outline,
    ),
  );
  makeCanvas(scene, 'fam_moth', 9, 7, (ctx) => {
    shape(
      ctx,
      9,
      7,
      (x, y) =>
        ((x - 2.3) / 2.3) ** 2 + ((y - 3) / 3) ** 2 <= 1 || ((x - 6.7) / 2.3) ** 2 + ((y - 3) / 3) ** 2 <= 1,
      (_x, y) => (y < 3 ? PALETTE.wax : PALETTE.violetGray),
      PALETTE.outline,
    );
    px(ctx, 4, 2, PALETTE.ink);
    px(ctx, 4, 3, PALETTE.ink);
    px(ctx, 4, 4, PALETTE.ink);
  });
  makeCanvas(scene, 'fam_ghost', 10, 12, (ctx) => {
    shape(
      ctx,
      10,
      12,
      (x, y) =>
        y < 6
          ? (x - 5) ** 2 + (y - 5.5) ** 2 <= 19
          : Math.abs(x - 5) < 4.4 && (y < 10.5 || Math.floor(x) % 3 !== 1),
      (x, y) => (Math.hypot(x - 5, y - 6) < 2 ? PALETTE.amber : PALETTE.cream),
      PALETTE.violetGray,
    );
    px(ctx, 3, 4, PALETTE.ink);
    px(ctx, 6, 4, PALETTE.ink);
  });
  // A soft dot for ground patches (tinted and scaled per patch).
  makeCanvas(scene, 'patch', 32, 32, (ctx) => {
    const g = ctx.createRadialGradient(16, 16, 2, 16, 16, 16);
    g.addColorStop(0, 'rgba(255,255,255,0.9)');
    g.addColorStop(0.7, 'rgba(255,255,255,0.55)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 32, 32);
  });
  makeCanvas(scene, 'star', 5, 5, (ctx) => {
    for (const [x, y] of [
      [2, 0],
      [2, 1],
      [0, 2],
      [1, 2],
      [2, 2],
      [3, 2],
      [4, 2],
      [2, 3],
      [2, 4],
    ] as const)
      px(ctx, x, y, PALETTE.yellow);
  });
}
