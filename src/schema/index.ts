import tuningJson from '../data/tuning.json';
import enemiesJson from '../data/enemies.json';
import bossesJson from '../data/bosses.json';
import biomesJson from '../data/biomes.json';
import roomTypesJson from '../data/roomTypes.json';
import whispersJson from '../data/whispers.json';
import charactersJson from '../data/characters.json';
import itemsJson from '../data/items.json';
import poolsJson from '../data/pools.json';
import pickupsJson from '../data/pickups.json';
import dropTablesJson from '../data/dropTables.json';
import transformationsJson from '../data/transformations.json';
import consumablesJson from '../data/consumables.json';
import npcsJson from '../data/npcs.json';
import loreJson from '../data/lore.json';
import omensJson from '../data/omens.json';
import unlocksJson from '../data/unlocks.json';
import trialsJson from '../data/trials.json';
import storyJson from '../data/story.json';
import musicJson from '../data/music.json';
import tutorialJson from '../data/tutorial.json';
import { validateMusic, type MusicDef } from '../audio/score';
import { consumablePickups } from './consumables';
import type {
  BiomeDef,
  CardDef,
  CharacterDef,
  CharmDef,
  ConsumablesDef,
  DropTables,
  EnemyDef,
  AltarDef,
  ItemDef,
  LoreNote,
  NpcDef,
  OmenDef,
  PickupDef,
  PoolsDef,
  RoomTemplate,
  RoomTypeDef,
  TinctureDef,
  TransformationDef,
  UnlockDef,
  TrialDef,
  StoryDef,
  TutorialDef,
} from './types';
import { STORY_ARTS } from './types';
import {
  enemyIdSet,
  parseTemplate,
  validateBiomes,
  validateCharacters,
  validateConsumables,
  validateDropTables,
  validateEnemies,
  validateItems,
  validateLore,
  validateNpcs,
  validateOmens,
  validatePickups,
  validatePools,
  validateRoomContents,
  type ContentIds,
  validateFloorCoverage,
  validateRoomTypes,
  validateTemplate,
  validateTransformations,
  validateTuning,
  validateUnlocks,
  validateWhispers,
  validateTrials,
  validateTutorial,
  validateStory,
} from './validate';

export type Tuning = typeof tuningJson;

export interface GameData {
  tuning: Tuning;
  /** Enemies and bosses, by id. */
  enemies: Map<string, EnemyDef>;
  templates: Map<string, RoomTemplate>;
  biomes: BiomeDef[];
  roomTypes: RoomTypeDef[];
  whispers: string[];
  characters: Map<string, CharacterDef>;
  items: Map<string, ItemDef>;
  pools: PoolsDef;
  pickups: Map<string, PickupDef>;
  dropTables: DropTables;
  transformations: TransformationDef[];
  consumables: ConsumablesDef;
  tinctures: Map<string, TinctureDef>;
  cards: Map<string, CardDef>;
  charms: Map<string, CharmDef>;
  /** Beggars and machines (§21). */
  npcs: Map<string, NpcDef>;
  altar: AltarDef;
  lore: LoreNote[];
  omens: OmenDef[];
  /** §23: the 30 unlocks. */
  unlocks: UnlockDef[];
  /** §24: the five Trials, by id. */
  trials: Map<string, TrialDef>;
  /** §2: intro and ending panels. */
  story: StoryDef;
  /** §28: the music, as written tracks. */
  music: MusicDef;
  /** §30: the tutorial floor. */
  tutorial: TutorialDef;
}

/** Room templates: every Tiled map under src/data/rooms/<folder>/. */
const roomFiles = import.meta.glob('../data/rooms/*/*.json', { eager: true, import: 'default' }) as Record<
  string,
  unknown
>;

export interface RawRoomFile {
  folder: string;
  id: string;
  data: unknown;
}

/** All data files, for the validator and data tests. */
export const RAW_DATA = {
  tuning: tuningJson as unknown,
  enemies: [...enemiesJson, ...bossesJson] as unknown,
  biomes: biomesJson as unknown,
  roomTypes: roomTypesJson as unknown,
  whispers: whispersJson as unknown,
  characters: charactersJson as unknown,
  items: itemsJson as unknown,
  pools: poolsJson as unknown,
  // Each tincture, clock card and charm is also a pickup.
  pickups: [...pickupsJson, ...consumablePickups(consumablesJson)] as unknown,
  consumables: consumablesJson as unknown,
  npcs: npcsJson as unknown,
  lore: loreJson as unknown,
  omens: omensJson as unknown,
  unlocks: unlocksJson as unknown,
  trials: trialsJson as unknown,
  story: storyJson as unknown,
  music: musicJson as unknown,
  tutorial: tutorialJson as unknown,
  dropTables: dropTablesJson as unknown,
  transformations: transformationsJson as unknown,
  rooms: Object.entries(roomFiles).map(([path, data]): RawRoomFile => {
    const parts = path.split('/');
    return {
      folder: parts[parts.length - 2] ?? '',
      id: (parts[parts.length - 1] ?? '').replace(/\.json$/, ''),
      data,
    };
  }),
};

function parseAll(raw: typeof RAW_DATA): { templates: Map<string, RoomTemplate>; errors: string[] } {
  const errors: string[] = [];
  const templates = new Map<string, RoomTemplate>();
  for (const f of raw.rooms) {
    const { template, errors: e } = parseTemplate(f.data, f.id, f.folder);
    errors.push(...e);
    if (template) {
      if (templates.has(template.id)) errors.push(`rooms/${f.folder}/${f.id}.json: duplicate template id`);
      templates.set(template.id, template);
    }
  }
  return { templates, errors };
}

export function validateAll(raw = RAW_DATA): string[] {
  const errors = [
    ...validateTuning(raw.tuning),
    ...validateEnemies(raw.enemies),
    ...validateWhispers(raw.whispers),
  ];
  const ids = Array.isArray(raw.enemies) ? enemyIdSet(raw.enemies as EnemyDef[]) : new Set<string>();
  const { templates, errors: parseErrors } = parseAll(raw);
  errors.push(...parseErrors);
  const pools = new Set(Array.isArray(raw.biomes) ? (raw.biomes as BiomeDef[]).map((b) => b.id) : []);
  const hz = (raw.tuning as { hazards?: { maxPerRoom?: number; maxPerBigRoom?: number } } | undefined)
    ?.hazards;
  for (const t of templates.values()) {
    errors.push(...validateTemplate(t, ids, pools));
    // A room full of pistons is a chore, not a challenge (§2): cap them.
    const n = t.objects.filter((o) => o.type === 'hazard').length;
    const cap = t.shape === '1x1' ? hz?.maxPerRoom : hz?.maxPerBigRoom;
    if (cap !== undefined && n > cap)
      errors.push(`${t.id}: ${n} hazards (at most ${cap} in a ${t.shape} room)`);
  }
  const bossIds = new Set(
    Array.isArray(raw.enemies) ? (raw.enemies as EnemyDef[]).filter((e) => e.boss).map((e) => e.id) : [],
  );
  errors.push(
    ...validateBiomes(raw.biomes, ids, new Set(raw.rooms.map((r) => r.folder)), bossIds, templates),
  );
  errors.push(...validateRoomTypes(raw.roomTypes, templates));
  errors.push(...validateFloorCoverage(raw.tuning, raw.biomes));
  const idsOf = (v: unknown): Set<string> =>
    new Set(
      Array.isArray(v)
        ? v.map((x) => (x as { id?: unknown })?.id).filter((x): x is string => typeof x === 'string')
        : [],
    );
  const poolsObj = (raw.pools as { pools?: unknown } | null)?.pools;
  const content: ContentIds = {
    items: idsOf(raw.items),
    pickups: idsOf(raw.pickups),
    tables: new Set(typeof raw.dropTables === 'object' && raw.dropTables ? Object.keys(raw.dropTables) : []),
    pools: new Set(typeof poolsObj === 'object' && poolsObj ? Object.keys(poolsObj) : []),
    enemies: ids,
    npcs: idsOf((raw.npcs as { npcs?: unknown } | null)?.npcs),
  };
  errors.push(...validateItems(raw.items, content));
  errors.push(...validatePools(raw.pools, content.items));
  errors.push(...validatePickups(raw.pickups, content));
  errors.push(...validateConsumables(raw.consumables, content));
  errors.push(...validateNpcs(raw.npcs, content));
  errors.push(...validateLore(raw.lore));
  errors.push(...validateOmens(raw.omens));
  errors.push(...validateDropTables(raw.dropTables, content));
  errors.push(...validateCharacters(raw.characters, content));
  errors.push(...validateRoomContents(raw.roomTypes, content));
  const itemSets = new Set(
    Array.isArray(raw.items)
      ? (raw.items as ItemDef[]).flatMap((i) => (Array.isArray(i?.sets) ? i.sets : []))
      : [],
  );
  errors.push(...validateTransformations(raw.transformations, itemSets));
  errors.push(
    ...validateUnlocks(raw.unlocks, {
      items: content.items,
      pickups: content.pickups,
      bosses: bossIds,
      biomes: pools,
      characters: new Map(
        Array.isArray(raw.characters)
          ? (raw.characters as CharacterDef[]).map((ch) => [ch.id, ch.unlock ?? null] as const)
          : [],
      ),
    }),
  );
  errors.push(
    ...validateTrials(raw.trials, {
      characters: new Set(
        Array.isArray(raw.characters) ? (raw.characters as CharacterDef[]).map((ch) => ch.id) : [],
      ),
      items: content.items,
      omens: idsOf((raw.omens as { omens?: unknown } | null)?.omens),
      sets: itemSets,
    }),
  );
  errors.push(...validateStory(raw.story, STORY_ARTS));
  errors.push(...validateMusic(raw.music));
  errors.push(
    ...validateTutorial(raw.tutorial, {
      templates,
      items: content.items,
      pickups: content.pickups,
      characters: new Set(
        Array.isArray(raw.characters) ? (raw.characters as CharacterDef[]).map((ch) => ch.id) : [],
      ),
      biomes: pools,
    }),
  );
  // An enemy's drops name a drop table, or "none".
  if (Array.isArray(raw.enemies))
    for (const e of raw.enemies as EnemyDef[])
      if (typeof e.drops === 'string' && e.drops !== 'none' && !content.tables.has(e.drops))
        errors.push(`enemies.json: ${e.id}.drops: unknown drop table "${e.drops}" (or "none")`);
  // A walking room enemy must fit through a one-tile gap, or it can wedge in one and wall Wick off.
  const tile = (raw.tuning as { tileSize?: number } | undefined)?.tileSize;
  if (Array.isArray(raw.enemies) && typeof tile === 'number')
    for (const e of raw.enemies as EnemyDef[])
      if (!e.boss && !e.flying && !e.anchored && !e.ghost && e.radius >= tile / 2)
        errors.push(`enemies.json: ${e.id}.radius: ${e.radius} won't fit a one-tile gap (under ${tile / 2})`);
  return errors;
}

/** Validate, then return typed data. Throws with every error listed if anything is wrong. */
export function loadGameData(): GameData {
  const errors = validateAll();
  if (errors.length) throw new Error(`Data errors:\n${errors.join('\n')}`);
  const enemies = new Map<string, EnemyDef>();
  for (const e of RAW_DATA.enemies as EnemyDef[]) enemies.set(e.id, e);
  return {
    tuning: tuningJson,
    enemies,
    templates: parseAll(RAW_DATA).templates,
    biomes: RAW_DATA.biomes as BiomeDef[],
    roomTypes: RAW_DATA.roomTypes as RoomTypeDef[],
    whispers: RAW_DATA.whispers as string[],
    characters: new Map((RAW_DATA.characters as CharacterDef[]).map((c) => [c.id, c])),
    items: new Map((RAW_DATA.items as ItemDef[]).map((i) => [i.id, i])),
    pools: RAW_DATA.pools as PoolsDef,
    pickups: new Map((RAW_DATA.pickups as PickupDef[]).map((p) => [p.id, p])),
    dropTables: RAW_DATA.dropTables as DropTables,
    transformations: RAW_DATA.transformations as TransformationDef[],
    consumables: consumablesJson as ConsumablesDef,
    tinctures: new Map((consumablesJson as ConsumablesDef).tinctures.map((x) => [x.id, x])),
    cards: new Map((consumablesJson as ConsumablesDef).cards.map((x) => [x.id, x])),
    charms: new Map((consumablesJson as ConsumablesDef).charms.map((x) => [x.id, x])),
    npcs: new Map((npcsJson as { npcs: NpcDef[] }).npcs.map((x) => [x.id, x])),
    altar: (npcsJson as { altar: AltarDef }).altar,
    lore: (loreJson as { notes: LoreNote[] }).notes,
    omens: (omensJson as { omens: OmenDef[] }).omens,
    unlocks: unlocksJson as UnlockDef[],
    trials: new Map((trialsJson as TrialDef[]).map((t) => [t.id, t])),
    story: storyJson as StoryDef,
    music: musicJson as MusicDef,
    tutorial: tutorialJson as TutorialDef,
  };
}
