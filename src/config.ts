/** Resolution and scaling. One room plus its wall border is the whole screen: 272 × 176. */
export const BASE_WIDTH = 272;
export const BASE_HEIGHT = 176;

/** Largest integer zoom that fits the window (at least 1); `fixed` (Settings → Scale), if set, up to that. */
export function computeZoom(fixed = 0): number {
  const w = globalThis.innerWidth || BASE_WIDTH;
  const h = globalThis.innerHeight || BASE_HEIGHT;
  const fit = Math.max(1, Math.floor(Math.min(w / BASE_WIDTH, h / BASE_HEIGHT)));
  return fixed > 0 ? Math.min(fixed, fit) : fit;
}
