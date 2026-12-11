/**
 * Art from files (Milestone 8). The game draws all of its art at boot. After that, every atlas named in
 * `public/atlas/manifest.json` is loaded and its frames take the place of the drawn ones **by frame name**, so
 * changing a sprite is a file change, never a code change. A frame the game doesn't know yet (say
 * `tile_floor_belfry`) is added under its name. ART_GUIDE.md lists the names and sizes.
 *
 * `atlas export` in the debug console saves the drawn art as atlases to start from.
 */
import Phaser from 'phaser';
import { ATLAS_NAMES, SHEET_KEYS, atlasFor, manifestNames } from './atlasNames';
import { rehome, sheetFrames, sheetOf } from './sheet';

export { ATLAS_NAMES } from './atlasNames';

export const ATLAS_DIR = 'atlas';
export const ATLAS_MANIFEST = `${ATLAS_DIR}/manifest.json`;
const MANIFEST_KEY = 'atlas-manifest';
/** Registry key: how many frames came from atlas files at boot. */
export const ATLAS_COUNT_KEY = 'atlasFrames';

const textureKey = (name: string): string => `atlas_${name}`;

/**
 * Queues the manifest in a scene's preload. A missing manifest just means no atlases. A page opened from a file
 * (the Mac app, `npm run mac-app`) can't read other files, so it doesn't try: it uses the drawn art.
 */
export function queueManifest(scene: Phaser.Scene): void {
  if (typeof location !== 'undefined' && location.protocol === 'file:') return;
  scene.load.json(MANIFEST_KEY, ATLAS_MANIFEST);
}

/**
 * Loads the atlases the manifest names and puts their frames in place of the drawn ones, then calls `done`
 * with how many frames were replaced. Call after the drawn art exists.
 */
export function loadAtlases(scene: Phaser.Scene, done: (replaced: number) => void): void {
  const names = manifestNames(scene.cache.json.get(MANIFEST_KEY));
  if (names.length === 0) {
    done(0);
    return;
  }
  for (const n of names) scene.load.atlas(textureKey(n), `${ATLAS_DIR}/${n}.png`, `${ATLAS_DIR}/${n}.json`);
  scene.load.once(Phaser.Loader.Events.COMPLETE, () => {
    let replaced = 0;
    for (const n of names)
      if (scene.textures.exists(textureKey(n))) replaced += useAtlas(scene, textureKey(n));
    done(replaced);
  });
  scene.load.start();
}

/** Puts every frame of a loaded atlas in place of the drawn art with the same name. */
function useAtlas(scene: Phaser.Scene, key: string): number {
  const tex = scene.textures.get(key);
  const source = tex.getSourceImage() as CanvasImageSource;
  let n = 0;
  for (const name of tex.getFrameNames()) {
    const f = tex.get(name);
    if (sheetOf(name)) rehome(name, key);
    else {
      // A texture of its own: redraw it from the file, at the file's size. A packer may have trimmed the
      // empty edges off (the frame then sits at an offset inside its full size) or turned it a quarter
      // clockwise to fit: both are put back here.
      if (scene.textures.exists(name)) scene.textures.remove(name);
      const own = scene.textures.createCanvas(name, f.realWidth, f.realHeight);
      if (!own) continue;
      const ctx = own.getContext();
      if (f.rotated) {
        ctx.save();
        ctx.translate(f.x, f.y + f.cutHeight);
        ctx.rotate(-Math.PI / 2);
        ctx.drawImage(source, f.cutX, f.cutY, f.cutHeight, f.cutWidth, 0, 0, f.cutHeight, f.cutWidth);
        ctx.restore();
      } else
        ctx.drawImage(source, f.cutX, f.cutY, f.cutWidth, f.cutHeight, f.x, f.y, f.cutWidth, f.cutHeight);
      own.refresh();
    }
    n++;
  }
  return n;
}

export interface AtlasFile {
  name: string;
  /** The PNG as a data URL. */
  image: string;
  /** Phaser/TexturePacker "JSON hash": frame name → rectangle. */
  json: string;
  frames: number;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function hashJson(name: string, frames: ReadonlyMap<string, Rect>, w: number, h: number): string {
  const out: Record<string, unknown> = {};
  for (const [frame, r] of [...frames].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    out[frame] = {
      frame: { x: r.x, y: r.y, w: r.w, h: r.h },
      rotated: false,
      trimmed: false,
      spriteSourceSize: { x: 0, y: 0, w: r.w, h: r.h },
      sourceSize: { w: r.w, h: r.h },
    };
  }
  const meta = {
    app: 'emberfall atlas export',
    image: `${name}.png`,
    format: 'RGBA8888',
    size: { w, h },
    scale: 1,
  };
  return JSON.stringify({ frames: out, meta }, null, 1);
}

const PAD = 1;
const EXPORT_WIDTH = 512;

/** The art on screen right now as atlas files, one per name in ATLAS_NAMES (or just the one asked for). */
export function exportAtlases(scene: Phaser.Scene, only?: string): AtlasFile[] {
  const files: AtlasFile[] = [];
  for (const name of ATLAS_NAMES) {
    if (only && only !== name) continue;
    // Each picture to pack: where it is now, and the name it goes by.
    const parts: { frame: string; source: CanvasImageSource; x: number; y: number; w: number; h: number }[] =
      [];
    if ((SHEET_KEYS as readonly string[]).includes(name)) {
      for (const frame of sheetFrames(name)) {
        const f = scene.textures.getFrame(sheetOf(frame) ?? name, frame);
        if (f) {
          const source = f.source.image as CanvasImageSource;
          parts.push({ frame, source, x: f.cutX, y: f.cutY, w: f.cutWidth, h: f.cutHeight });
        }
      }
    }
    for (const key of scene.textures.getTextureKeys()) {
      if (atlasFor(key) !== name) continue;
      const f = scene.textures.getFrame(key);
      if (f) {
        const source = f.source.image as CanvasImageSource;
        parts.push({ frame: key, source, x: f.cutX, y: f.cutY, w: f.cutWidth, h: f.cutHeight });
      }
    }
    if (parts.length === 0) continue;
    parts.sort((a, b) => b.h - a.h || (a.frame < b.frame ? -1 : 1));
    const rects = new Map<string, Rect>();
    let x = PAD;
    let y = PAD;
    let rowH = 0;
    let width = 0;
    for (const p of parts) {
      if (x + p.w + PAD > EXPORT_WIDTH) {
        x = PAD;
        y += rowH + PAD;
        rowH = 0;
      }
      rects.set(p.frame, { x, y, w: p.w, h: p.h });
      x += p.w + PAD;
      rowH = Math.max(rowH, p.h);
      width = Math.max(width, x);
    }
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = y + rowH + PAD;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;
    for (const p of parts) {
      const r = rects.get(p.frame);
      if (r) ctx.drawImage(p.source, p.x, p.y, p.w, p.h, r.x, r.y, p.w, p.h);
    }
    files.push({
      name,
      image: canvas.toDataURL('image/png'),
      json: hashJson(name, rects, canvas.width, canvas.height),
      frames: parts.length,
    });
  }
  return files;
}

/** Hands the exported files to the browser as downloads (`player.png`, `player.json`, …). */
export function downloadAtlases(files: readonly AtlasFile[]): void {
  const save = (href: string, file: string): void => {
    const a = document.createElement('a');
    a.href = href;
    a.download = file;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };
  files.forEach((f, i) => {
    // Browsers drop downloads fired in the same instant, so space them out.
    window.setTimeout(() => {
      save(f.image, `${f.name}.png`);
      save(`data:application/json;charset=utf-8,${encodeURIComponent(f.json)}`, `${f.name}.json`);
    }, i * 400);
  });
}
