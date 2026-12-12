/** Resolution and scaling. One room plus its wall border is the whole screen: 272 × 176. */
/** The game's version, written into run stats (playlog.ts). */
export const GAME_VERSION = '1.1.0';
export const BASE_WIDTH = 272;
export const BASE_HEIGHT = 176;

/**
 * Zoom for Settings → Scale: -1 FILL (the largest that fits, not rounded), 0 FIT (the largest whole number that
 * fits, at least 1), or that whole number, up to FIT.
 */
export function computeZoom(fixed = 0): number {
  const w = globalThis.innerWidth || BASE_WIDTH;
  const h = globalThis.innerHeight || BASE_HEIGHT;
  const most = Math.min(w / BASE_WIDTH, h / BASE_HEIGHT);
  // A screen smaller than the game (a phone): shrink to fit, whatever the setting.
  if (most < 1) return most;
  // FILL (-1): as large as the window allows, whole number or not (pixels stay sharp, a few a hair wider).
  if (fixed < 0) return Math.max(1, most);
  const fit = Math.max(1, Math.floor(most));
  return fixed > 0 ? Math.min(fixed, fit) : fit;
}
