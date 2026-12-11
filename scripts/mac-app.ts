/**
 * `npm run mac-app`: makes `Emberfall.app`, a Mac app that opens the game, so it can sit in the Dock.
 *
 * It needs no server and nothing installed: the built game (dist/) is copied into the app with its script written
 * into index.html, so it runs from a file:// address. The app opens it in Chrome (or Edge, Brave, Chromium) as a
 * window of its own, or in the default browser when none of those is installed. The icon is Wick, drawn by the
 * same code as the game's sprite. Art files in public/atlas are not used by the app (a page opened from a file
 * can't read other files); they work in the served build.
 *
 * Run it after `npm run build` (the npm script does both). Output: `release/Emberfall.app` and the icon as
 * `release/emberfall-icon.png` (MAC_APP_OUT picks another folder).
 */
import { expect, it } from 'vitest';
import { PALETTE } from '../src/art/palette';
import { drawFlame } from '../src/art/sprites/characters';
import { loadGameData } from '../src/schema';

// No @types/node in this project: reach Node's modules without their types.
interface Fs {
  existsSync(p: string): boolean;
  mkdirSync(p: string, o: { recursive: boolean }): void;
  rmSync(p: string, o: { recursive: boolean; force: boolean }): void;
  readdirSync(p: string): string[];
  readFileSync(p: string, e: 'utf8'): string;
  writeFileSync(p: string, d: string | Uint8Array): void;
  chmodSync(p: string, mode: number): void;
}
interface Zlib {
  deflateSync(d: Uint8Array, o: { level: number }): Uint8Array;
}
const fs = (await import('node:' + 'fs')) as unknown as Fs;
const zlib = (await import('node:' + 'zlib')) as unknown as Zlib;
const { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync, chmodSync } = fs;
const join = (...p: string[]): string => p.join('/').replace(/\/+/g, '/');

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const ROOT = (globalThis as { process?: { cwd(): string } }).process!.cwd();
const DIST = join(ROOT, 'dist');
const OUT = env['MAC_APP_OUT'] ?? join(ROOT, 'release');
const APP = join(OUT, 'Emberfall.app');

// ------------------------------------------------------------------ PNG and ICNS, by hand (no packages)

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 255]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
const ascii = (t: string): number[] => [...t].map((c) => c.charCodeAt(0));
const u32 = (n: number): number[] => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
function chunk(type: string, data: Uint8Array): Uint8Array {
  const body = concat([new Uint8Array(ascii(type)), data]);
  return concat([new Uint8Array(u32(data.length)), body, new Uint8Array(u32(crc32(body)))]);
}
/** An RGBA image as a PNG file. */
export function encodePng(w: number, h: number, rgba: Uint8Array): Uint8Array {
  const raw = new Uint8Array(h * (w * 4 + 1));
  for (let y = 0; y < h; y++) raw.set(rgba.subarray(y * w * 4, (y + 1) * w * 4), y * (w * 4 + 1) + 1);
  const ihdr = new Uint8Array([...u32(w), ...u32(h), 8, 6, 0, 0, 0]);
  return concat([
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', new Uint8Array(0)),
  ]);
}
/** PNGs as an .icns file (macOS reads PNG data in these slots). */
export function encodeIcns(pngs: Map<string, Uint8Array>): Uint8Array {
  const body = concat(
    [...pngs].map(([type, png]) => concat([new Uint8Array([...ascii(type), ...u32(png.length + 8)]), png])),
  );
  return concat([new Uint8Array([...ascii('icns'), ...u32(body.length + 8)]), body]);
}

// ------------------------------------------------------------------ the icon

const rgb = (c: number): [number, number, number] => [(c >> 16) & 255, (c >> 8) & 255, c & 255];

/**
 * The icon at `size` px: a dark rounded square (macOS proportions: the shape fills 824 of 1024) with a warm glow,
 * and Wick's sprite scaled up in whole steps so the pixels stay crisp.
 */
export function drawIcon(size: number): Uint8Array {
  const data = loadGameData();
  const look = data.characters.get('wick')!.look;
  const flame = drawFlame(look, look.width, look.height, { eyes: 'happy' });
  const out = new Uint8Array(size * size * 4);
  const s = size / 1024;
  const inset = 100 * s;
  const side = 824 * s;
  const radius = 185 * s;
  const [vr, vg, vb] = rgb(PALETTE.void);
  const [ir, ig, ib] = rgb(PALETTE.night);
  const [gr, gg, gb] = rgb(PALETTE.ember);
  const cx = size / 2;
  const cy = size * 0.56;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      // Rounded square, with a soft one-pixel edge.
      const dx = Math.max(inset + radius - (x + 0.5), 0, x + 0.5 - (inset + side - radius));
      const dy = Math.max(inset + radius - (y + 0.5), 0, y + 0.5 - (inset + side - radius));
      const d = Math.hypot(dx, dy) - radius;
      const a = Math.max(0, Math.min(1, 0.5 - d));
      if (a <= 0) continue;
      // Dark stone, lighter at the top, with an ember glow behind the flame.
      const t = (y - inset) / side;
      let r = ir + (vr - ir) * t;
      let g = ig + (vg - ig) * t;
      let b = ib + (vb - ib) * t;
      const glow = Math.max(0, 1 - Math.hypot(x - cx, y - cy) / (side * 0.5)) ** 2 * 0.8;
      r += (gr - r) * glow;
      g += (gg - g) * glow;
      b += (gb - b) * glow;
      const i = (y * size + x) * 4;
      out.set([Math.round(r), Math.round(g), Math.round(b), Math.round(a * 255)], i);
    }
  // The flame, in whole-number steps, sitting a little below the middle.
  const scale = Math.max(1, Math.floor((side * 0.78) / flame.h));
  const fx = Math.round(cx - (flame.w * scale) / 2);
  const fy = Math.round(inset + side * 0.53 - (flame.h * scale) / 2);
  for (let y = 0; y < flame.h * scale; y++)
    for (let x = 0; x < flame.w * scale; x++) {
      const si = (Math.floor(y / scale) * flame.w + Math.floor(x / scale)) * 4;
      const fa = flame.data[si + 3]! / 255;
      if (fa <= 0) continue;
      const px = fx + x;
      const py = fy + y;
      if (px < 0 || py < 0 || px >= size || py >= size) continue;
      const i = (py * size + px) * 4;
      for (let k = 0; k < 3; k++) out[i + k] = Math.round(out[i + k]! * (1 - fa) + flame.data[si + k]! * fa);
      out[i + 3] = Math.max(out[i + 3]!, Math.round(fa * 255));
    }
  return out;
}

/** A square RGBA image averaged down to `to` px (colour weighted by alpha, so edges don't darken). */
export function shrink(src: Uint8Array, from: number, to: number): Uint8Array {
  if (from === to) return src;
  const k = from / to;
  const out = new Uint8Array(to * to * 4);
  for (let y = 0; y < to; y++)
    for (let x = 0; x < to; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let yy = y * k; yy < (y + 1) * k; yy++)
        for (let xx = x * k; xx < (x + 1) * k; xx++) {
          const i = (yy * from + xx) * 4;
          const w = src[i + 3]!;
          r += src[i]! * w;
          g += src[i + 1]! * w;
          b += src[i + 2]! * w;
          a += w;
        }
      const o = (y * to + x) * 4;
      if (a > 0)
        out.set([Math.round(r / a), Math.round(g / a), Math.round(b / a), Math.round(a / (k * k))], o);
    }
  return out;
}

// ------------------------------------------------------------------ the app

const LAUNCHER = `#!/bin/sh
# Opens Emberfall in a window of its own (Chrome, Edge, Brave or Chromium), else in the default browser.
GAME="$(cd "$(dirname "$0")/../Resources/game" && pwd)/index.html"
URL="file://$(printf '%s' "$GAME" | sed 's/ /%20/g')"
for B in "Google Chrome" "Microsoft Edge" "Brave Browser" "Chromium"; do
  if open -Ra "$B" >/dev/null 2>&1; then
    exec open -na "$B" --args --app="$URL"
  fi
done
exec open "$URL"
`;

const PLIST = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>Emberfall</string>
  <key>CFBundleDisplayName</key><string>Emberfall</string>
  <key>CFBundleIdentifier</key><string>local.emberfall.game</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>CFBundleShortVersionString</key><string>0.1.0</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleExecutable</key><string>Emberfall</string>
  <key>CFBundleIconFile</key><string>Emberfall</string>
  <key>LSMinimumSystemVersion</key><string>10.13</string>
  <key>NSHighResolutionCapable</key><true/>
</dict>
</plist>
`;

/** The built page with its script written in, so it runs from a file:// address (no fetch of a module). */
export function inlinePage(html: string, js: string): string {
  if (/<\/script/i.test(js)) throw new Error('the bundle contains </script and cannot be written inline');
  const tag = /<script type="module" crossorigin src="\.\/assets\/[^"]+\.js"><\/script>/;
  if (!tag.test(html)) throw new Error('no module script tag in dist/index.html');
  // The script goes at the end of the body (a module runs after the page is read either way).
  return html.replace(tag, '').replace('</body>', () => `<script type="module">${js}</script>\n</body>`);
}

it('makes Emberfall.app', () => {
  expect(existsSync(join(DIST, 'index.html')), 'run npm run build first').toBe(true);
  const assets = readdirSync(join(DIST, 'assets')).filter((f: string) => f.endsWith('.js'));
  expect(assets).toHaveLength(1);
  const page = inlinePage(
    readFileSync(join(DIST, 'index.html'), 'utf8'),
    readFileSync(join(DIST, 'assets', assets[0]!), 'utf8'),
  );

  mkdirSync(OUT, { recursive: true });
  rmSync(APP, { recursive: true, force: true });
  const contents = join(APP, 'Contents');
  const game = join(contents, 'Resources', 'game');
  mkdirSync(join(contents, 'MacOS'), { recursive: true });
  mkdirSync(game, { recursive: true });
  writeFileSync(join(contents, 'Info.plist'), PLIST);
  writeFileSync(join(contents, 'PkgInfo'), 'APPL????');
  writeFileSync(join(contents, 'MacOS', 'Emberfall'), LAUNCHER);
  chmodSync(join(contents, 'MacOS', 'Emberfall'), 0o755);
  writeFileSync(join(game, 'index.html'), page);

  const sizes: [string, number][] = [
    ['icp4', 16],
    ['icp5', 32],
    ['icp6', 64],
    ['ic07', 128],
    ['ic08', 256],
    ['ic09', 512],
    ['ic10', 1024],
    ['ic11', 32],
    ['ic12', 64],
    ['ic13', 256],
    ['ic14', 512],
  ];
  // Drawn once at full size; smaller sizes are averaged down from it (1024 divides evenly by each).
  const full = drawIcon(1024);
  const pngs = new Map<string, Uint8Array>();
  const made = new Map<number, Uint8Array>();
  for (const [type, px] of sizes) {
    if (!made.has(px)) made.set(px, encodePng(px, px, shrink(full, 1024, px)));
    pngs.set(type, made.get(px)!);
  }
  writeFileSync(join(contents, 'Resources', 'Emberfall.icns'), encodeIcns(pngs));
  writeFileSync(join(OUT, 'emberfall-icon.png'), made.get(1024)!);
  console.log(`made ${APP} (${Math.round(page.length / 1024)} KB page, ${sizes.length} icon sizes)`);
});
