/**
 * Names used by the atlas files (atlas.ts), kept apart from Phaser so they can be tested on their own.
 */

/** The sprite sheets the game packs at boot. */
export const SHEET_KEYS = ['player', 'enemies', 'bosses'] as const;
export type SheetKey = (typeof SHEET_KEYS)[number];

/** The atlas files an artist works in. Which file a frame sits in doesn't matter when loading: names do. */
export const ATLAS_NAMES = [
  'player',
  'enemies',
  'bosses',
  'items',
  'pickups',
  'effects',
  'ui',
  'tiles',
] as const;
export type AtlasName = (typeof ATLAS_NAMES)[number];

/** Which exported atlas a lone texture goes in; undefined for textures that aren't art to swap. */
export function atlasFor(key: string): AtlasName | undefined {
  if (/^(room_|atlas_|__)/.test(key) || key === 'font') return undefined;
  if ((SHEET_KEYS as readonly string[]).includes(key)) return undefined;
  if (key.startsWith('costume_')) return 'player';
  if (key.startsWith('enemy_')) return undefined; // fallbacks; the real ones are sheet frames
  if (key.startsWith('item_')) return 'items';
  if (/^(pickup_|bottle_|pedestal$|padlock$|flask$)/.test(key)) return 'pickups';
  if (
    /^(tile_|door_|trapdoor$|statue$|altar$|npc_|cup|alcove_lantern$|bargain_candle$|grace_light$)/.test(key)
  )
    return 'tiles';
  if (/^(heart_|res_|icon_|omen_|star$)/.test(key)) return 'ui';
  if (/^(vignette_|light_|darkness$|pixel$|patch$)/.test(key)) return undefined; // lighting, not sprites
  return 'effects';
}

/** Reads the names in the manifest; anything that isn't a plain file name is dropped. */
export function manifestNames(json: unknown): string[] {
  const list = (json as { atlases?: unknown } | null)?.atlases;
  if (!Array.isArray(list)) return [];
  return list.filter((n): n is string => typeof n === 'string' && /^[a-z0-9_-]+$/i.test(n));
}
