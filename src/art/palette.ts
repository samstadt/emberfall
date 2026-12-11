/**
 * The 32-color palette. Everything drawn uses these.
 * Warm = player and player shots. Cool and muted = enemies. Cool and bright with dark outline = enemy shots.
 */
export const PALETTE = {
  // Darks and backgrounds
  void: 0x0b0a12,
  ink: 0x1a1626,
  night: 0x241f33,
  stoneDark: 0x2e2a3b,
  stone: 0x3d3850,
  stoneLight: 0x55506a,
  mortar: 0x1f1b2b,
  waterDeep: 0x1d3a4a,
  waterLight: 0x2c5966,
  // Player warm range
  cream: 0xfff2d1,
  wax: 0xf3e6c4,
  amber: 0xffc14d,
  orange: 0xff8a2b,
  ember: 0xe0452b,
  yellow: 0xffe96b,
  white: 0xffffff,
  // Enemy muted range
  teal: 0x3f8f8a,
  seafoam: 0x6fb8a8,
  slateBlue: 0x5a6fa8,
  violetGray: 0x7a6896,
  rust: 0x9a5a3c,
  moss: 0x5f7a4a,
  slate: 0x4a5568,
  // Enemy shots (bright, cool)
  cyan: 0x6ff2ff,
  violet: 0xc58bff,
  shotWhite: 0xeef6ff,
  outline: 0x0e0b16,
  // UI / pickups
  brass: 0xd9a441,
  silver: 0xc8ccd8,
  flareRed: 0xff4d5e,
  soot: 0x3a3440,
  hurtRed: 0xc0182c,
} as const;

export type PaletteKey = keyof typeof PALETTE;

export function isPaletteKey(k: string): k is PaletteKey {
  return Object.prototype.hasOwnProperty.call(PALETTE, k);
}

export function toCss(c: number): string {
  return `#${c.toString(16).padStart(6, '0')}`;
}
