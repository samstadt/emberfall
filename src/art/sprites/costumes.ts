/**
 * What a transformation adds to the flame (§12): `costume_<id>`, 24 × 24, drawn over the character's sprite
 * (same size, same anchor), so it fits every flame and every frame.
 */
import type { TransformationDef } from '../../schema/types';
import { isPaletteKey, PALETTE } from '../palette';
import { mul, Pix } from '../pix';
import { CHAR_SIZE } from './characters';
import { cog, taper } from './enemies';

export function costumeFrames(transformations: Iterable<TransformationDef>): Map<string, Pix> {
  const out = new Map<string, Pix>();
  for (const t of transformations) {
    const c = isPaletteKey(t.look.color) ? PALETTE[t.look.color] : PALETTE.brass;
    const p = new Pix(CHAR_SIZE, CHAR_SIZE);
    switch (t.id) {
      case 'clockheart':
        // A wind-up key in his side, and a little gear riding on his shoulder (the face stays clear).
        p.rect(17, 19, 4, 1, mul(c, 0.8));
        p.ellipse(21.5, 19.5, 2, 2.4, c).hole(21.5, 19.5, 0.8, 1.1);
        cog(p, 4.5, 15.5, 1.6, c, 0.3, 6);
        break;
      case 'mothkin':
        // Dusty wings either side.
        for (const side of [-1, 1]) {
          p.blob(12 + side * 9, 13, 2.6, 4.4, c, mul(c, 0.7));
          p.blob(12 + side * 8.5, 18.5, 2, 2.4, mul(c, 0.85), mul(c, 0.6));
          p.set(12 + side * 9, 12, PALETTE.amber);
        }
        break;
      case 'sootborn':
        // A crown of soot around the tip.
        for (const [x, y] of [
          [8, 6],
          [12, 2],
          [16, 6],
          [10, 4],
          [14, 4],
        ] as const)
          p.rect(x, y, 2, 2, c);
        break;
      case 'tidewalker':
        // Drips at the base.
        for (const [x, y] of [
          [5, 21],
          [18, 20],
          [11, 22],
        ] as const) {
          taper(p, x + 0.5, y - 3, y, 1.4, c);
          p.set(x, y - 1, PALETTE.shotWhite);
        }
        break;
      case 'belltoller':
        // A tiny bell for a hat.
        p.rect(11, 0, 2, 2, mul(PALETTE.brass, 0.7));
        taper(p, 12, 1, 6, 4, PALETTE.brass, 0, 0.5);
        p.rect(8, 6, 8, 1, mul(PALETTE.brass, 1.25)).set(10, 3, PALETTE.white);
        break;
      default:
        p.ellipse(12, 20, 1.5, 1.5, c);
    }
    out.set(`costume_${t.id}`, p.outline(PALETTE.outline));
  }
  return out;
}
