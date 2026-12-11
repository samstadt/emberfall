/**
 * A tiny 3×5 pixel font generated at boot (no external font files to license).
 * Each glyph is 5 rows of 3 bits. Lowercase is drawn as uppercase.
 */
const G: Record<string, string> = {
  A: '010101111101101',
  B: '110101110101110',
  C: '011100100100011',
  D: '110101101101110',
  E: '111100110100111',
  F: '111100110100100',
  G: '011100101101011',
  H: '101101111101101',
  I: '111010010010111',
  J: '001001001101010',
  K: '101101110101101',
  L: '100100100100111',
  M: '101111101101101',
  N: '110101101101101',
  O: '010101101101010',
  P: '110101110100100',
  Q: '010101101110011',
  R: '110101110101101',
  S: '011100010001110',
  T: '111010010010010',
  U: '101101101101111',
  V: '101101101101010',
  W: '101101111111101',
  X: '101101010101101',
  Y: '101101010010010',
  Z: '111001010100111',
  '0': '111101101101111',
  '1': '010110010010111',
  '2': '110001010100111',
  '3': '110001010001110',
  '4': '101101111001001',
  '5': '111100110001110',
  '6': '011100111101111',
  '7': '111001010010010',
  '8': '111101111101111',
  '9': '111101111001110',
  ' ': '000000000000000',
  '.': '000000000000010',
  ',': '000000000010100',
  ':': '000010000010000',
  '!': '010010010000010',
  '?': '110001010000010',
  '-': '000000111000000',
  '+': '000010111010000',
  '×': '000101010101000',
  '−': '000000111000000',
  '/': '001001010100100',
  '(': '001010010010001',
  ')': '100010010010100',
  '%': '101001010100101',
  '=': '000111000111000',
  '<': '001010100010001',
  '>': '100010001010100',
  "'": '010010000000000',
  _: '000000000000111',
  '#': '101111101111101',
  '[': '110100100100110',
  ']': '011001001001011',
  '*': '000101010101000',
  '`': '100010000000000',
  '|': '010010010010010',
  '"': '101101000000000',
  '@': '010101111100011',
  '&': '010101010101011',
  '^': '010101000000000',
  '~': '000011110000000',
  ';': '000010000010100',
  $: '011110010011110',
  '{': '011010110010011',
  '}': '110010011010110',
};

export const FONT_KEY = 'pixel';
export const FONT_CHARS = Object.keys(G).join('');
export const GLYPH_W = 3;
export const GLYPH_H = 5;
export const CELL_W = 4;
export const CELL_H = 6;

export function glyphBits(ch: string): string {
  return G[ch.toUpperCase()] ?? (G['?'] as string);
}

/** Draws text straight onto a 2D canvas (used to bake labels into placeholder textures). */
export function drawPixelText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color: string,
): void {
  ctx.fillStyle = color;
  let cx = x;
  for (const ch of text) {
    const bits = glyphBits(ch);
    for (let i = 0; i < 15; i++) if (bits[i] === '1') ctx.fillRect(cx + (i % 3), y + Math.floor(i / 3), 1, 1);
    cx += CELL_W;
  }
}

export function textWidth(text: string): number {
  return text.length * CELL_W - 1;
}

/** Canvas holding every glyph in one row (white), for Phaser's RetroFont. */
export function buildFontCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = FONT_CHARS.length * CELL_W;
  canvas.height = CELL_H;
  const ctx = canvas.getContext('2d');
  if (ctx) drawPixelText(ctx, FONT_CHARS, 0, 0, '#ffffff');
  return canvas;
}
