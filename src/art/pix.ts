/**
 * A small pixel buffer the game's sprites are drawn into (Milestone 8). It needs no canvas, so the same drawing
 * code runs at boot in the browser and in tests. Colours are 0xRRGGBB numbers; coordinates are whole pixels.
 *
 * The look (ART_GUIDE.md): flat colour with one shade, a highlight, and a chunky dark outline added last.
 */
import { PALETTE } from './palette';

/** A colour made darker (f < 1) or lighter (f > 1). */
export function mul(c: number, f: number): number {
  const r = Math.min(255, Math.round(((c >> 16) & 255) * f));
  const g = Math.min(255, Math.round(((c >> 8) & 255) * f));
  const b = Math.min(255, Math.round((c & 255) * f));
  return (r << 16) | (g << 8) | b;
}

/** A colour part of the way (t: 0–1) toward another. */
export function mix(a: number, b: number, t: number): number {
  const ch = (s: number): number => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

export type Point = readonly [number, number];

export class Pix {
  readonly data: Uint8ClampedArray;

  constructor(
    readonly w: number,
    readonly h: number,
  ) {
    this.data = new Uint8ClampedArray(w * h * 4);
  }

  /** Alpha (0–255) at a pixel; 0 outside the buffer. */
  alpha(x: number, y: number): number {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return 0;
    return this.data[(y * this.w + x) * 4 + 3]!;
  }

  colorAt(x: number, y: number): number {
    const i = (y * this.w + x) * 4;
    return (this.data[i]! << 16) | (this.data[i + 1]! << 8) | this.data[i + 2]!;
  }

  /** Paints one pixel (blended over what's there when a < 1). */
  set(x: number, y: number, color: number, a = 1): this {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h || a <= 0) return this;
    const i = (y * this.w + x) * 4;
    const d = this.data;
    const r = (color >> 16) & 255;
    const g = (color >> 8) & 255;
    const b = color & 255;
    const da = d[i + 3]! / 255;
    if (a >= 1 || da === 0) {
      d[i] = r;
      d[i + 1] = g;
      d[i + 2] = b;
      d[i + 3] = Math.round(Math.min(1, a) * 255);
      return this;
    }
    const oa = a + da * (1 - a);
    d[i] = Math.round((r * a + d[i]! * da * (1 - a)) / oa);
    d[i + 1] = Math.round((g * a + d[i + 1]! * da * (1 - a)) / oa);
    d[i + 2] = Math.round((b * a + d[i + 2]! * da * (1 - a)) / oa);
    d[i + 3] = Math.round(oa * 255);
    return this;
  }

  erase(x: number, y: number): this {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return this;
    this.data[(y * this.w + x) * 4 + 3] = 0;
    return this;
  }

  rect(x: number, y: number, w: number, h: number, color: number, a = 1): this {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, color, a);
    return this;
  }

  /** Paints every pixel whose centre passes `inside`. `color` may depend on the pixel. */
  fill(
    inside: (x: number, y: number) => boolean,
    color: number | ((x: number, y: number) => number),
    a = 1,
  ): this {
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++)
        if (inside(x + 0.5, y + 0.5)) this.set(x, y, typeof color === 'number' ? color : color(x, y), a);
    return this;
  }

  ellipse(cx: number, cy: number, rx: number, ry: number, color: number, a = 1): this {
    if (rx <= 0 || ry <= 0) return this;
    return this.fill((x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1, color, a);
  }

  /**
   * A shaded blob: `base` with a darker crescent along the bottom right and (if `light` is given) a small
   * highlight top left. The staple of the hand-drawn look.
   */
  blob(cx: number, cy: number, rx: number, ry: number, base: number, shade?: number, light?: number): this {
    if (rx <= 0 || ry <= 0) return this;
    const sh = shade ?? mul(base, 0.72);
    const k = Math.max(0.6, 1 - 1.6 / Math.max(rx, ry));
    this.fill(
      (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1,
      (x, y) => {
        const dx = (x + 0.5 - (cx - rx * 0.16)) / (rx * k);
        const dy = (y + 0.5 - (cy - ry * 0.16)) / (ry * k);
        return dx * dx + dy * dy <= 1 ? base : sh;
      },
    );
    if (light !== undefined && rx >= 3 && ry >= 3) {
      const lx = Math.round(cx - rx * 0.45);
      const ly = Math.round(cy - ry * 0.5);
      this.set(lx, ly, light);
      if (rx >= 5) this.set(lx - 1, ly + 1, light);
    }
    return this;
  }

  /** Clears an ellipse (rings, holes, bites). */
  hole(cx: number, cy: number, rx: number, ry: number): this {
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++)
        if (((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1) this.erase(x, y);
    return this;
  }

  /** A line of round dots `width` pixels thick. */
  line(x0: number, y0: number, x1: number, y1: number, color: number, width = 1, a = 1): this {
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n;
      const y = y0 + ((y1 - y0) * i) / n;
      if (width <= 1) this.set(Math.floor(x), Math.floor(y), color, a);
      else this.ellipse(x, y, width / 2, width / 2, color, a);
    }
    return this;
  }

  /** A filled polygon (even-odd). */
  poly(points: readonly Point[], color: number, a = 1): this {
    return this.fill(
      (x, y) => {
        let inside = false;
        for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
          const [xi, yi] = points[i]!;
          const [xj, yj] = points[j]!;
          if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
        }
        return inside;
      },
      color,
      a,
    );
  }

  /** Rows of text as pixels: each character picks a colour from `colors`; '.' and ' ' are skipped. */
  stamp(x: number, y: number, rows: readonly string[], colors: Readonly<Record<string, number>>): this {
    rows.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) {
        const c = colors[row[i]!];
        if (c !== undefined) this.set(x + i, y + j, c);
      }
    });
    return this;
  }

  /** A dark line around everything drawn so far. `corners` also fills the diagonal gaps (chunkier). */
  outline(color: number = PALETTE.outline, corners = false): this {
    const add: number[] = [];
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) {
        if (this.alpha(x, y) > 0) continue;
        const near =
          this.alpha(x - 1, y) > 127 ||
          this.alpha(x + 1, y) > 127 ||
          this.alpha(x, y - 1) > 127 ||
          this.alpha(x, y + 1) > 127 ||
          (corners &&
            (this.alpha(x - 1, y - 1) > 127 ||
              this.alpha(x + 1, y - 1) > 127 ||
              this.alpha(x - 1, y + 1) > 127 ||
              this.alpha(x + 1, y + 1) > 127));
        if (near) add.push(x, y);
      }
    for (let i = 0; i < add.length; i += 2) this.set(add[i]!, add[i + 1]!, color);
    return this;
  }

  /**
   * Cartoon shading before the outline (the art pass): pixels on the shape's lower-right edge go darker and
   * those on its upper-left edge catch a little light, so flat shapes read as round and hand-inked. Pixels
   * already as dark as the outline are left alone.
   */
  shadeEdges(dark = 0.66, light = 1.15): this {
    const solid = (x: number, y: number): boolean => this.alpha(x, y) > 127;
    const changes: [number, number, number][] = [];
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) {
        if (!solid(x, y)) continue;
        const c = this.colorAt(x, y);
        const lum = ((c >> 16) & 255) + ((c >> 8) & 255) + (c & 255);
        if (lum < 90) continue;
        if (!solid(x + 1, y) || !solid(x, y + 1)) changes.push([x, y, mul(c, dark)]);
        else if (!solid(x - 1, y) || !solid(x, y - 1)) changes.push([x, y, mul(c, light)]);
      }
    for (const [x, y, c] of changes) {
      const i = (y * this.w + x) * 4;
      this.data[i] = (c >> 16) & 255;
      this.data[i + 1] = (c >> 8) & 255;
      this.data[i + 2] = c & 255;
    }
    return this;
  }

  /** Every painted pixel recoloured by `fn` (tints, silhouettes). */
  recolor(fn: (color: number, x: number, y: number) => number): this {
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) {
        const i = (y * this.w + x) * 4;
        if (this.data[i + 3] === 0) continue;
        const c = fn(this.colorAt(x, y), x, y);
        this.data[i] = (c >> 16) & 255;
        this.data[i + 1] = (c >> 8) & 255;
        this.data[i + 2] = c & 255;
      }
    return this;
  }

  /** Draws another buffer onto this one (optionally mirrored left to right). */
  blit(src: Pix, dx: number, dy: number, flipX = false): this {
    for (let y = 0; y < src.h; y++)
      for (let x = 0; x < src.w; x++) {
        const a = src.alpha(x, y);
        if (a === 0) continue;
        this.set(dx + (flipX ? src.w - 1 - x : x), dy + y, src.colorAt(x, y), a / 255);
      }
    return this;
  }

  clone(): Pix {
    const p = new Pix(this.w, this.h);
    p.data.set(this.data);
    return p;
  }

  flipped(): Pix {
    return new Pix(this.w, this.h).blit(this, 0, 0, true);
  }

  /**
   * A copy squashed toward the bottom edge: `sy` of its height and `sx` of its width (about the middle). Used
   * for the generic melt at the start of a death.
   */
  squashed(sx: number, sy: number): Pix {
    const p = new Pix(this.w, this.h);
    const cx = this.w / 2;
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) {
        const srcX = Math.floor(cx + (x + 0.5 - cx) / sx);
        const srcY = Math.floor(this.h - (this.h - (y + 0.5)) / sy);
        const a = this.alpha(srcX, srcY);
        if (a > 0) {
          const i = (y * this.w + x) * 4;
          const c = this.colorAt(srcX, srcY);
          p.data[i] = (c >> 16) & 255;
          p.data[i + 1] = (c >> 8) & 255;
          p.data[i + 2] = c & 255;
          p.data[i + 3] = a;
        }
      }
    return p;
  }

  /** True if nothing is painted. */
  get empty(): boolean {
    for (let i = 3; i < this.data.length; i += 4) if (this.data[i] !== 0) return false;
    return true;
  }
}

/** A tiny repeatable noise for speckles and drips: 0–1 from whole-number inputs. */
export function hash2(x: number, y: number, seed = 0): number {
  let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
