/** Map icons (7 × 7 with outline). Phaser-free, so the data validator can check roomTypes.json against it. */
import { PALETTE } from './palette';

export const MAP_ICONS: Record<string, { color: number; rows: string[] }> = {
  skull: { color: PALETTE.flareRed, rows: ['.xxx.', 'x.x.x', 'xxxxx', '.x.x.'] },
  crown: { color: PALETTE.yellow, rows: ['x.x.x', 'xxxxx', 'xxxxx'] },
  coin: { color: PALETTE.brass, rows: ['.xxx.', 'x.x.x', 'x.x.x', '.xxx.'] },
  swords: { color: PALETTE.silver, rows: ['x...x', '.x.x.', '..x..', '.x.x.', 'x...x'] },
  spike: { color: PALETTE.flareRed, rows: ['..x..', '..x..', '.xxx.', 'xxxxx'] },
  book: { color: PALETTE.teal, rows: ['xxxx', 'x..x', 'xxxx', 'xxxx'] },
  gear: { color: PALETTE.silver, rows: ['x.x.x', '.xxx.', 'xx.xx', '.xxx.', 'x.x.x'] },
  star: { color: PALETTE.yellow, rows: ['..x..', '.xxx.', 'xxxxx', '.xxx.', '.x.x.'] },
  key: { color: PALETTE.brass, rows: ['xx...', 'xxxxx', 'xx.x.'] },
  candle: { color: PALETTE.violet, rows: ['..x..', '.xxx.', '..x..', '.xxx.', '.xxx.'] },
};

export const MAP_ICON_NAMES: readonly string[] = Object.keys(MAP_ICONS);
