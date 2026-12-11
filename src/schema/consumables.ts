/**
 * Tinctures, clock cards and charms (§13) live in consumables.json. Each one also becomes a pickup
 * (`tincture_<id>`, `card_<id>`, `charm_<id>`) so drop tables can name the kind, as for gears and keys.
 */
import type { PickupDef } from './types';

type Kind = 'tincture' | 'card' | 'charm';
const LISTS: readonly [string, Kind][] = [
  ['tinctures', 'tincture'],
  ['cards', 'card'],
  ['charms', 'charm'],
];

export function consumablePickupId(kind: Kind, id: string): string {
  return `${kind}_${id}`;
}

/** The pickups for every consumable in the raw file (anything malformed is skipped: the validator reports it). */
export function consumablePickups(raw: unknown): PickupDef[] {
  const out: PickupDef[] = [];
  if (typeof raw !== 'object' || raw === null) return out;
  for (const [key, kind] of LISTS) {
    const list = (raw as Record<string, unknown>)[key];
    if (!Array.isArray(list)) continue;
    for (const x of list) {
      const c = x as { id?: unknown; name?: unknown; weight?: unknown };
      if (typeof c?.id !== 'string') continue;
      out.push({
        id: consumablePickupId(kind, c.id),
        kind,
        // A tincture's name stays hidden until that colour has been drunk.
        name: kind === 'tincture' ? 'Tincture' : typeof c.name === 'string' ? c.name : c.id,
        weight: typeof c.weight === 'number' ? c.weight : 1,
        amount: 0,
        consumable: c.id,
      });
    }
  }
  return out;
}
