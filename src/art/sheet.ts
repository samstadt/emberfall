/**
 * Sprite sheets built at boot from drawn frames (Milestone 8). Each sheet is one texture with named frames, laid
 * out like the atlases an artist would export, so a frame from a file can take a drawn frame's place by name
 * (see atlas.ts).
 */
import Phaser from 'phaser';
import type { SheetKey } from './atlasNames';
import type { Pix } from './pix';

/** Which sheet holds a frame, by frame name. Frames not listed are textures of their own. */
const HOME = new Map<string, string>();
/** The sheet each frame was drawn into, which stays true after a file takes the frame over. */
const DRAWN = new Map<string, string>();

export { SHEET_KEYS, type SheetKey } from './atlasNames';

/** The sheet a frame lives in, if it is in one. */
export function sheetOf(frame: string): string | undefined {
  return HOME.get(frame);
}

export function hasArt(scene: Phaser.Scene, frame: string): boolean {
  return HOME.has(frame) || scene.textures.exists(frame);
}

/** Shows a frame on an image, whether it is in a sheet or a texture of its own. */
export function setArt<T extends Phaser.GameObjects.Image>(img: T, frame: string): T {
  const sheet = HOME.get(frame);
  if (sheet) {
    if (img.texture.key !== sheet || img.frame.name !== frame) img.setTexture(sheet, frame);
  } else if (img.texture.key !== frame) img.setTexture(frame);
  return img;
}

/** A new image showing a frame. */
export function addArt(scene: Phaser.Scene, x: number, y: number, frame: string): Phaser.GameObjects.Image {
  const sheet = HOME.get(frame);
  return sheet ? scene.add.image(x, y, sheet, frame) : scene.add.image(x, y, frame);
}

/** Size of a frame in pixels. */
export function artSize(scene: Phaser.Scene, frame: string): { w: number; h: number } {
  const sheet = HOME.get(frame);
  const f = sheet ? scene.textures.getFrame(sheet, frame) : scene.textures.getFrame(frame);
  return { w: f?.width ?? 16, h: f?.height ?? 16 };
}

/** One frame as a texture of its own (shots, icons: things drawn alone and tinted). */
export function addPixTexture(scene: Phaser.Scene, key: string, pix: Pix): void {
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const tex = scene.textures.createCanvas(key, pix.w, pix.h);
  if (!tex) return;
  const data = new ImageData(pix.w, pix.h);
  data.data.set(pix.data);
  tex.getContext().putImageData(data, 0, 0);
  tex.refresh();
}

const PAD = 1;

/** Packs frames into one canvas texture (rows of equal height, tallest first) and names each frame. */
export function addSheet(
  scene: Phaser.Scene,
  key: SheetKey,
  frames: ReadonlyMap<string, Pix>,
  maxWidth = 1024,
): void {
  const list = [...frames].sort((a, b) => b[1].h - a[1].h || (a[0] < b[0] ? -1 : 1));
  const spots: { name: string; pix: Pix; x: number; y: number }[] = [];
  let x = PAD;
  let y = PAD;
  let rowH = 0;
  let width = 0;
  for (const [name, pix] of list) {
    if (x + pix.w + PAD > maxWidth) {
      x = PAD;
      y += rowH + PAD;
      rowH = 0;
    }
    spots.push({ name, pix, x, y });
    x += pix.w + PAD;
    rowH = Math.max(rowH, pix.h);
    width = Math.max(width, x);
  }
  const height = y + rowH + PAD;
  if (scene.textures.exists(key)) scene.textures.remove(key);
  for (const [name, home] of DRAWN) {
    if (home !== key) continue;
    DRAWN.delete(name);
    HOME.delete(name);
  }
  const tex = scene.textures.createCanvas(key, Math.max(1, width), Math.max(1, height));
  if (!tex) return;
  const ctx = tex.getContext();
  for (const s of spots) {
    const data = new ImageData(s.pix.w, s.pix.h);
    data.data.set(s.pix.data);
    ctx.putImageData(data, s.x, s.y);
    tex.add(s.name, 0, s.x, s.y, s.pix.w, s.pix.h);
    HOME.set(s.name, key);
    DRAWN.set(s.name, key);
  }
  tex.refresh();
}

/** Points a sheet frame at another texture that has a frame of the same name (an atlas from a file). */
export function rehome(frame: string, key: string): void {
  HOME.set(frame, key);
}

/** Every frame name in a sheet (for the atlas export). */
export function sheetFrames(key: string): string[] {
  return [...DRAWN].filter(([, home]) => home === key).map(([name]) => name);
}
