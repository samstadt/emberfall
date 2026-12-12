/**
 * make-rooms: writes room templates as Tiled JSON maps (PROMPT.md §14). Run with `npm run make-rooms`.
 *
 * Two kinds of rooms come out of here:
 * - Hand-made rooms, drawn below as ASCII (the first Belfry rooms and the special rooms).
 * - Generated rooms: each biome gets 40 ordinary templates. The rest are built from small motifs
 *   (rock pillars, pools, crate piles, conveyor belts, piston rows...) stamped with mirror symmetry, then
 *   checked the same way the game's validator checks them (doors clear, every floor tile reachable).
 *   Generation is seeded by the template's name, so the same name always gives the same room.
 *
 * It NEVER overwrites a file that already exists: once a room is written, it's yours to edit in Tiled.
 * Delete a file to have it made again. It also writes collision.png, the tileset picture Tiled shows.
 *
 * ASCII legend
 *   tiles:   . floor  R rock  M marked rock  C crate  U urn  O oil barrel  Z bookshelf  L bell
 *            P pit  ~ water  ^ spikes  i ink  > < A V conveyor pushing east, west, north (A), south (V)
 *   objects: e enemy from the biome's pool  D drip  J puddlejumper  B bellhop  X boss  T trapdoor
 *            I item pedestal  S shop item  $ shop pickup  K shop statue  p piston  v steam vent  l leak
 *            Y lantern  f fungus  Q lectern  G the Great Lantern (finale)
 */

// No @types/node in this project: reach Node's modules without their types.
interface Fs {
  existsSync(p: string): boolean;
  mkdirSync(p: string, o: { recursive: boolean }): void;
  writeFileSync(p: string, d: string | Uint8Array): void;
  readFileSync(p: string, e: 'utf8'): string;
}
interface Zlib {
  deflateSync(d: Uint8Array): Uint8Array;
}
const fs = (await import('node:' + 'fs')) as unknown as Fs;
const zlib = (await import('node:' + 'zlib')) as unknown as Zlib;
const OUT = new URL('../src/data/rooms/', import.meta.url).pathname;
const TUNING = JSON.parse(
  fs.readFileSync(new URL('../src/data/tuning.json', import.meta.url).pathname, 'utf8'),
) as {
  hazards: { maxPerRoom: number; maxPerBigRoom: number };
};
const HAZARD_CAP = { small: TUNING.hazards.maxPerRoom, big: TUNING.hazards.maxPerBigRoom };

type Shape = '1x1' | '2x1' | '1x2' | '2x2';
interface RoomDef {
  folder: string;
  id: string;
  rows: string[];
  shape?: Shape;
  doors?: string;
  difficulty: number;
  weight?: number;
  tags?: string;
  /** Hazard cycle offsets, by object order (pistons fire in a pattern). */
  offsets?: number[];
}

// ------------------------------------------------------------------ Tiled output

const T = 16;
/** Tileset tiles in order; the first three keep the ids the first rooms were made with. */
const TILE_TYPES = [
  'rock',
  'pit',
  'water',
  'marked_rock',
  'crate',
  'urn',
  'barrel',
  'bookshelf',
  'bell',
  'spikes',
  'ink',
  'conveyor_n',
  'conveyor_e',
  'conveyor_s',
  'conveyor_w',
  'lantern',
  'fungus',
] as const;
const TILE_CHAR: Record<string, (typeof TILE_TYPES)[number]> = {
  R: 'rock',
  P: 'pit',
  '~': 'water',
  M: 'marked_rock',
  C: 'crate',
  U: 'urn',
  O: 'barrel',
  Z: 'bookshelf',
  L: 'bell',
  '^': 'spikes',
  i: 'ink',
  A: 'conveyor_n',
  '>': 'conveyor_e',
  V: 'conveyor_s',
  '<': 'conveyor_w',
  Y: 'lantern',
  f: 'fungus',
};
const OBJ_CHAR: Record<string, [string, Record<string, string>]> = {
  e: ['enemy', { pool: '' }],
  D: ['enemy', { enemy: 'drip' }],
  J: ['enemy', { enemy: 'puddlejumper' }],
  B: ['enemy', { enemy: 'bellhop' }],
  X: ['boss', {}],
  T: ['trapdoor', {}],
  I: ['pedestal', {}],
  S: ['shop_item', {}],
  $: ['shop_pickup', {}],
  K: ['statue', {}],
  p: ['hazard', { kind: 'piston' }],
  v: ['hazard', { kind: 'steam_vent' }],
  l: ['hazard', { kind: 'leak' }],
  Q: ['lectern', {}],
  G: ['greatLantern', {}],
};

function sizeOf(shape: Shape): [number, number] {
  const cw = shape === '2x1' || shape === '2x2' ? 2 : 1;
  const ch = shape === '1x2' || shape === '2x2' ? 2 : 1;
  return [15 * cw + 2 * (cw - 1), 9 * ch + 2 * (ch - 1)];
}

function toTiled(r: RoomDef): unknown {
  const shape = r.shape ?? '1x1';
  const [W, H] = sizeOf(shape);
  if (r.rows.length !== H || r.rows.some((row) => row.length !== W))
    throw new Error(`${r.id}: rows must be ${W}×${H}`);
  const coll: number[] = [];
  const objects: unknown[] = [];
  let oid = 1;
  let hazardN = 0;
  r.rows.forEach((row, y) => {
    [...row].forEach((ch, x) => {
      const t = TILE_CHAR[ch];
      coll.push(t ? TILE_TYPES.indexOf(t) + 1 : 0);
      const o = OBJ_CHAR[ch];
      if (!o) return;
      const props = Object.entries(o[1]).map(([name, value]) => ({
        name,
        type: 'string',
        value: name === 'pool' ? r.folder : value,
      }));
      if (o[0] === 'hazard') {
        const off = r.offsets?.[hazardN++];
        if (off !== undefined) props.push({ name: 'offset', type: 'float', value: off as unknown as string });
      }
      objects.push({
        id: oid++,
        name: '',
        type: o[0],
        x: x * T + 8,
        y: y * T + 8,
        width: 0,
        height: 0,
        rotation: 0,
        visible: true,
        point: true,
        properties: props,
      });
    });
  });
  const props: unknown[] = [
    { name: 'doors', type: 'string', value: r.doors ?? 'NESW' },
    { name: 'difficulty', type: 'int', value: r.difficulty },
    { name: 'weight', type: 'float', value: r.weight ?? 1 },
    { name: 'tags', type: 'string', value: r.tags ?? '' },
  ];
  if (shape !== '1x1') props.push({ name: 'shape', type: 'string', value: shape });
  return {
    type: 'map',
    version: '1.10',
    tiledversion: '1.10.2',
    orientation: 'orthogonal',
    renderorder: 'right-down',
    width: W,
    height: H,
    tilewidth: T,
    tileheight: T,
    infinite: false,
    nextlayerid: 4,
    nextobjectid: oid,
    properties: props,
    tilesets: [
      {
        firstgid: 1,
        name: 'collision',
        tilewidth: T,
        tileheight: T,
        tilecount: TILE_TYPES.length,
        columns: TILE_TYPES.length,
        image: '../collision.png',
        imagewidth: T * TILE_TYPES.length,
        imageheight: T,
        margin: 0,
        spacing: 0,
        tiles: TILE_TYPES.map((type, id) => ({ id, type })),
      },
    ],
    layers: [
      {
        id: 1,
        name: 'tiles',
        type: 'tilelayer',
        width: W,
        height: H,
        x: 0,
        y: 0,
        opacity: 1,
        visible: true,
        data: new Array<number>(W * H).fill(0),
      },
      {
        id: 2,
        name: 'collision',
        type: 'tilelayer',
        width: W,
        height: H,
        x: 0,
        y: 0,
        opacity: 1,
        visible: true,
        data: coll,
      },
      {
        id: 3,
        name: 'objects',
        type: 'objectgroup',
        x: 0,
        y: 0,
        opacity: 1,
        visible: true,
        draworder: 'topdown',
        objects,
      },
    ],
  };
}

// ------------------------------------------------------------------ hand-made rooms

const HAND: RoomDef[] = [
  // The tutorial floor (tutorial.json): six small rooms in a row, each teaching one thing. The bottom
  // middle of each is kept clear for the words drawn on the floor.
  {
    folder: 'tutorial',
    id: 'tutorial_move',
    rows: [
      '...............',
      '.R...........R.',
      '...............',
      '...............',
      '...............',
      '...............',
      '...............',
      '.R...........R.',
      '...............',
    ],
    doors: 'EW',
    difficulty: 1,
    tags: 'tutorial,no-enemies',
  },
  {
    folder: 'tutorial',
    id: 'tutorial_fight',
    rows: [
      '...............',
      '...............',
      '....R.....R....',
      '...............',
      '.........D.....',
      '...........D...',
      '...............',
      '...............',
      '...............',
    ],
    doors: 'EW',
    difficulty: 1,
    tags: 'tutorial',
  },
  {
    folder: 'tutorial',
    id: 'tutorial_flare',
    rows: [
      '...............',
      '......RRR......',
      '......RMR......',
      '...............',
      '...............',
      '...............',
      '...............',
      '...............',
      '...............',
    ],
    doors: 'EW',
    difficulty: 1,
    tags: 'tutorial,no-enemies',
  },
  {
    folder: 'tutorial',
    id: 'tutorial_key',
    rows: [
      '...............',
      '..C.........C..',
      '...............',
      '...............',
      '...............',
      '...............',
      '...............',
      '..C.........C..',
      '...............',
    ],
    doors: 'EW',
    difficulty: 1,
    tags: 'tutorial,no-enemies',
  },
  {
    folder: 'tutorial',
    id: 'tutorial_item',
    rows: [
      '...............',
      '...............',
      '...R.......R...',
      '...............',
      '.......I.......',
      '...............',
      '...............',
      '...............',
      '...............',
    ],
    doors: 'EW',
    difficulty: 1,
    tags: 'tutorial,no-enemies',
  },
  {
    folder: 'tutorial',
    id: 'tutorial_end',
    rows: [
      '...............',
      '..R.........R..',
      '..........B....',
      '...............',
      '.......T.......',
      '..........D....',
      '...............',
      '...............',
      '...............',
    ],
    doors: 'EW',
    difficulty: 1,
    tags: 'tutorial',
  },
  {
    // The Bound Librarian's arena: four lecterns she moves between, shelves along the sides.
    folder: 'special',
    id: 'special_boss_archive',
    rows: [
      '...............',
      '..Q.........Q..',
      'Z.............Z',
      'Z......X......Z',
      '.......T.......',
      'Z......I......Z',
      'Z.............Z',
      '..Q.........Q..',
      '...............',
    ],
    difficulty: 5,
    tags: 'boss',
  },
  {
    // The Well's arena: lanterns to light around the edge, fungus, and the dark in between.
    folder: 'special',
    id: 'special_boss_well',
    rows: [
      '.Y...........Y.',
      '..f.........f..',
      '...............',
      'Y......X......Y',
      '.......T.......',
      '.......I.......',
      '...............',
      '..f.........f..',
      '.Y...........Y.',
    ],
    difficulty: 5,
    tags: 'boss',
  },
  {
    // The finale: the Undertow presses in from the top, the dead Great Lantern stands below the middle,
    // four small lanterns to light. The water rises over the bottom and side edges in the second phase.
    folder: 'special',
    id: 'special_finale',
    rows: [
      '...............',
      '.Y...........Y.',
      '.......X.......',
      '...............',
      '...............',
      '.......G.......',
      '...............',
      '.Y...........Y.',
      '...............',
    ],
    difficulty: 5,
    tags: 'boss,finale',
  },
  {
    // The Chandler's workshop (and Old Snuff's): open, with wax puddles in the corners that she adds to.
    folder: 'special',
    id: 'special_boss_chandlery',
    rows: [
      'ii...........ii',
      'i.............i',
      '.......X.......',
      '...U.......U...',
      '.......T.......',
      '...............',
      '.......I.......',
      'i.............i',
      'ii...........ii',
    ],
    difficulty: 5,
    tags: 'boss',
  },
  {
    // The Gearwright's arena: open, so his platform can ride the rail around the edge.
    folder: 'special',
    id: 'special_boss_gearworks',
    rows: [
      '...............',
      '...............',
      '.......X.......',
      '...............',
      '.......T.......',
      '...............',
      '.......I.......',
      '...............',
      '...............',
    ],
    difficulty: 5,
    tags: 'boss',
  },
  {
    folder: 'belfry',
    id: 'belfry_four_stones',
    rows: [
      'e.............e',
      '...............',
      '...R.......R...',
      '...............',
      '...............',
      '...............',
      '...R.......R...',
      '.....~~........',
      '....~~~~......e',
    ],
    difficulty: 1,
  },
  {
    folder: 'belfry',
    id: 'belfry_flooded_nave',
    rows: [
      '...............',
      '.e..~~~~~~~..e.',
      '...~~~~~~~~~...',
      '...~~~~~~~~~...',
      '...............',
      '...~~~~~~~~~...',
      '...~~~~~~~~~...',
      '.e..~~~~~~~..e.',
      '...............',
    ],
    difficulty: 1,
    weight: 0.8,
  },
  {
    folder: 'belfry',
    id: 'belfry_drip_cistern',
    rows: [
      '...............',
      '.D.....~.....D.',
      '......~~~......',
      '..R..~~~~~..R..',
      '.....~~.~~.....',
      '..R..~~~~~..R..',
      '......~~~......',
      '.......~.......',
      '...............',
    ],
    difficulty: 1,
  },
  {
    folder: 'belfry',
    id: 'belfry_pillar_grid',
    rows: [
      '...............',
      '.e.R.......R.e.',
      '.....e...e.....',
      '...R.......R...',
      '...............',
      '...R.......R...',
      '...............',
      '.e.R.......R.e.',
      '...............',
    ],
    difficulty: 2,
  },
  {
    folder: 'belfry',
    id: 'belfry_bell_corridor',
    rows: [
      '...............',
      '.e...........e.',
      'RRRRR.....RRRRR',
      '...............',
      '...............',
      '...............',
      'RRRRR.....RRRRR',
      '.e...........e.',
      '...............',
    ],
    doors: 'NS',
    difficulty: 2,
  },
  {
    folder: 'belfry',
    id: 'belfry_bellhop_gallery',
    rows: [
      '...............',
      '.B...........B.',
      '..R.........R..',
      '...............',
      '......e.e......',
      '...............',
      '..R.........R..',
      '.B...........B.',
      '...............',
    ],
    difficulty: 3,
  },
  {
    folder: 'belfry',
    id: 'belfry_pit_ring',
    rows: [
      '...............',
      '.e...........e.',
      '...PPP...PPP...',
      '...P.......P...',
      '.......e.......',
      '...P.......P...',
      '...PPP...PPP...',
      '.e...........e.',
      '...............',
    ],
    difficulty: 3,
  },
  {
    folder: 'belfry',
    id: 'belfry_broken_floor',
    rows: [
      '...............',
      '.e..PP...PP..e.',
      '....PP...PP....',
      'PP.....R.....PP',
      '.......e.......',
      'PP.....R.....PP',
      '....PP...PP....',
      '.e..PP...PP..e.',
      '...............',
    ],
    doors: 'NS',
    difficulty: 4,
  },
  {
    folder: 'belfry',
    id: 'belfry_choir_loft',
    rows: [
      '...............',
      '.J..R.....R..J.',
      '....R.....R....',
      '....R..B..R....',
      '....RRR.RRR....',
      '...............',
      '.e...........e.',
      '...~~.....~~...',
      '...............',
    ],
    difficulty: 4,
  },
  {
    folder: 'belfry',
    id: 'belfry_puddle_court',
    rows: [
      '...............',
      '.J...~~~~~...J.',
      '....~~...~~....',
      '..R~~..e..~~R..',
      '...............',
      '..R~~..e..~~R..',
      '....~~...~~....',
      '.J...~~~~~...J.',
      '...............',
    ],
    difficulty: 5,
  },
  {
    folder: 'special',
    id: 'special_start',
    rows: [
      '...............',
      '...............',
      '...............',
      '...............',
      '...............',
      '...............',
      '...............',
      '...............',
      '...............',
    ],
    difficulty: 1,
    tags: 'start,no-enemies',
  },
  {
    folder: 'special',
    id: 'special_empty',
    rows: [
      '...............',
      '...............',
      '...R.......R...',
      '...............',
      '...............',
      '...............',
      '...R.......R...',
      '...............',
      '...............',
    ],
    difficulty: 1,
    tags: 'special,no-enemies',
  },
  {
    folder: 'special',
    id: 'special_boss_arena',
    rows: [
      '...............',
      '..R.........R..',
      '.......X.......',
      '...............',
      '.......T.......',
      '...............',
      '.......I.......',
      '..R.........R..',
      '...............',
    ],
    difficulty: 5,
    tags: 'boss',
  },
  {
    folder: 'special',
    id: 'special_treasure',
    rows: [
      '...............',
      '...............',
      '...R.......R...',
      '...............',
      '.......I.......',
      '...............',
      '...R.......R...',
      '...............',
      '...............',
    ],
    difficulty: 1,
    tags: 'special,no-enemies',
  },
  {
    folder: 'special',
    id: 'special_secret',
    rows: [
      '...............',
      '..R.........R..',
      '...............',
      '...............',
      '.......I.......',
      '...............',
      '...............',
      '..R.........R..',
      '...............',
    ],
    difficulty: 1,
    tags: 'special,no-enemies',
  },
  {
    folder: 'special',
    id: 'special_shop',
    rows: [
      '...............',
      '...............',
      '.......K.......',
      '...............',
      '.....S...S.....',
      '...............',
      '....$.$.$.$....',
      '...............',
      '...............',
    ],
    difficulty: 1,
    tags: 'special,no-enemies,shop',
  },
];

// ------------------------------------------------------------------ generated rooms

/** Small seeded generator (mulberry32 over a string hash): the same name always gives the same room. */
function rngFor(name: string): () => number {
  let h = 1779033703 ^ name.length;
  for (let i = 0; i < name.length; i++) {
    h = Math.imul(h ^ name.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const int = (r: () => number, lo: number, hi: number): number => lo + Math.floor(r() * (hi - lo + 1));
function pick<V>(r: () => number, list: readonly V[]): V {
  return list[Math.floor(r() * list.length)]!;
}
function pickWeighted<V>(r: () => number, list: readonly [V, number][]): V {
  let total = 0;
  for (const [, w] of list) total += w;
  let x = r() * total;
  for (const [v, w] of list) {
    x -= w;
    if (x < 0) return v;
  }
  return list[list.length - 1]![0];
}

/** A motif: rows of tile/object characters; space is "leave as it is". */
type Motif = string[];
interface BiomeRecipe {
  folder: string;
  names: [string[], string[]];
  motifs: [Motif, number][];
  /** Placed once per room at most, on the mirror line (bells). */
  centerpiece?: [string, number];
  /** Motifs per room: [min, max] for one cell. */
  count: [number, number];
  /** At least this many lanterns per cell (the Lantern Well). */
  minLanterns?: number;
}

const BELFRY: BiomeRecipe = {
  folder: 'belfry',
  names: [
    ['rope', 'dusk', 'moss', 'tide', 'hollow', 'vesper', 'lantern', 'gutter', 'chime', 'rain', 'crypt'],
    ['hall', 'loft', 'stair', 'nave', 'cloister', 'yard', 'vault', 'landing', 'gallery', 'sill', 'porch'],
  ],
  motifs: [
    [['R'], 6],
    [['RR', 'RR'], 3],
    [['RRR'], 2],
    [['R', 'R', 'R'], 2],
    [['RR', 'R '], 2],
    [['PP', 'PP'], 2],
    [['PPP'], 1],
    [[' ~~ ', '~~~~', ' ~~ '], 3],
    [['~~', '~~'], 2],
    [['~~~'], 1],
    [['C'], 2],
    [['CC'], 1],
    [['U U'], 2],
    [['U'], 2],
    [['^^^'], 1],
    [['l'], 2],
    [['M'], 0.4],
  ],
  centerpiece: ['L', 0.3],
  count: [3, 6],
};

const GEARWORKS: BiomeRecipe = {
  folder: 'gearworks',
  names: [
    [
      'brass',
      'cog',
      'rivet',
      'piston',
      'boiler',
      'spring',
      'ratchet',
      'valve',
      'sprocket',
      'anvil',
      'flywheel',
    ],
    ['works', 'floor', 'line', 'shop', 'press', 'gantry', 'yard', 'chamber', 'foundry', 'mill', 'deck'],
  ],
  motifs: [
    [['R'], 4],
    [['RR', 'RR'], 2],
    [['RRR'], 1],
    [['CC', 'CC'], 2],
    [['CCC'], 2],
    [['C'], 2],
    [['O'], 1.5],
    [['>>>>'], 2],
    [['>>>'], 1],
    [['V', 'V', 'V'], 2],
    [['ppp'], 2],
    [['p', 'p'], 1.5],
    [['v'], 2.5],
    [['^^'], 1.5],
    [['^', '^'], 1],
    [['PP', 'PP'], 1.5],
    [['PPP', 'PPP'], 0.8],
    [['U'], 1],
    [['M'], 0.4],
  ],
  count: [3, 6],
};

// The Chandlery (the Gearworks' alternate path): wax puddles (ink tiles, drawn as wax) that slow, crates of
// candles, wax pots, tallow vats (pits) and dipping lines (conveyors).
const CHANDLERY: BiomeRecipe = {
  folder: 'chandlery',
  names: [
    ['tallow', 'taper', 'wick', 'dip', 'mould', 'beeswax', 'snuff', 'spool', 'vat', 'sconce', 'drip'],
    ['room', 'loft', 'line', 'shop', 'store', 'cellar', 'yard', 'hall', 'press', 'kitchen', 'rack'],
  ],
  motifs: [
    [['R'], 3],
    [['RR', 'RR'], 1.5],
    [['ii', 'ii'], 3],
    [['iii'], 2],
    [[' i ', 'iii', ' i '], 1.5],
    [['CC'], 2],
    [['C'], 2],
    [['U U'], 2],
    [['U'], 2],
    [['O'], 1],
    [['PP', 'PP'], 2],
    [['PP'], 1],
    [['>>>'], 1.2],
    [['V', 'V', 'V'], 1],
    [['^^'], 1],
    [['M'], 0.4],
  ],
  count: [3, 6],
};

const ARCHIVE: BiomeRecipe = {
  folder: 'archive',
  names: [
    ['folio', 'quire', 'vellum', 'index', 'codex', 'margin', 'gloss', 'ledger', 'psalter', 'atlas', 'scroll'],
    [
      'stacks',
      'reading',
      'annex',
      'carrel',
      'gallery',
      'vault',
      'aisle',
      'study',
      'cellar',
      'wing',
      'alcove',
    ],
  ],
  motifs: [
    [['ZZZ'], 4],
    [['ZZ'], 2],
    [['Z', 'Z', 'Z'], 2],
    [['ZZZZ'], 1.5],
    [['R'], 2],
    [['RR', 'RR'], 1],
    [[' ii ', 'iiii', ' ii '], 3],
    [['ii', 'ii'], 2],
    [['iii'], 1.5],
    [['~~', '~~'], 1],
    [['U'], 1.5],
    [['C'], 1],
    [['PP'], 0.8],
    [['M'], 0.5],
  ],
  count: [3, 6],
};

const WELL: BiomeRecipe = {
  folder: 'well',
  names: [
    ['chain', 'wick', 'glim', 'gloam', 'shaft', 'ember', 'hollow', 'moth', 'cinder', 'lamp', 'mire'],
    ['drop', 'ledge', 'rim', 'pit', 'shelf', 'grotto', 'bottom', 'hollow', 'gallery', 'well', 'sump'],
  ],
  motifs: [
    [['PP', 'PP'], 3],
    [['PPP'], 2],
    [['P', 'P', 'P'], 1.5],
    [['PPP', 'PPP'], 1],
    [['Y'], 3],
    [['R'], 3],
    [['RR'], 1.5],
    [['f'], 2],
    [['ff', 'ff'], 1.5],
    [[' f ', 'fff', ' f '], 1],
    [['~~'], 1],
    [['U'], 1],
    [['^^'], 0.8],
    [['M'], 0.4],
  ],
  centerpiece: ['Y', 0.4],
  count: [4, 7],
  minLanterns: 2,
};

/** Characters anything can walk over (hazards sit on floor). */
const WALK = new Set(['.', '~', '^', 'i', '>', '<', 'A', 'V', 'p', 'v', 'l', 'e', 'f', 'Q', 'G']);
/** Crates and urns break to shots: they don't wall anything off for good. */
const BREAKS = new Set(['C', 'U']);
const MIRROR_X: Record<string, string> = { '>': '<', '<': '>' };
const MIRROR_Y: Record<string, string> = { A: 'V', V: 'A' };

interface Slot {
  side: 'N' | 'E' | 'S' | 'W';
  x: number;
  y: number;
}

/** The first floor tile in front of each door slot, like the game's shapes.ts. */
function slotsOf(shape: Shape, doors: string): Slot[] {
  const [W, H] = sizeOf(shape);
  const cw = W > 15 ? 2 : 1;
  const ch = H > 9 ? 2 : 1;
  const out: Slot[] = [];
  for (let cx = 0; cx < cw; cx++) {
    const x = cx * 17 + 7;
    if (doors.includes('N')) out.push({ side: 'N', x, y: 0 });
    if (doors.includes('S')) out.push({ side: 'S', x, y: H - 1 });
  }
  for (let cy = 0; cy < ch; cy++) {
    const y = cy * 11 + 4;
    if (doors.includes('W')) out.push({ side: 'W', x: 0, y });
    if (doors.includes('E')) out.push({ side: 'E', x: W - 1, y });
  }
  return out;
}

function generateRoom(
  recipe: BiomeRecipe,
  id: string,
  shape: Shape,
  doors: string,
  difficulty: number,
): RoomDef {
  const [W, H] = sizeOf(shape);
  const slots = slotsOf(shape, doors);
  for (let attempt = 0; ; attempt++) {
    if (attempt > 500) throw new Error(`${id}: no valid layout`);
    const r = rngFor(`${id}#${attempt}`);
    const g: string[][] = Array.from({ length: H }, () => new Array<string>(W).fill('.'));
    // Tiles in front of doors stay clear (3 wide, 3 deep).
    const keep = new Set<number>();
    for (const s of slots) {
      const inX = s.side === 'W' ? 1 : s.side === 'E' ? -1 : 0;
      const inY = s.side === 'N' ? 1 : s.side === 'S' ? -1 : 0;
      for (let d = 0; d < 3; d++)
        for (let a = -1; a <= 1; a++) {
          const x = s.x + inX * d + (inY !== 0 ? a : 0);
          const y = s.y + inY * d + (inX !== 0 ? a : 0);
          if (x >= 0 && y >= 0 && x < W && y < H) keep.add(y * W + x);
        }
    }
    const mx = r() < 0.85;
    const my = r() < (mx ? 0.45 : 0.9);
    /** Stamps a motif at (x, y) and its mirror images, if every copy fits. */
    const stamp = (m: Motif, x: number, y: number): boolean => {
      const mh = m.length;
      const mw = Math.max(...m.map((row) => row.length));
      const copies: [number, number, boolean, boolean][] = [[x, y, false, false]];
      if (mx) copies.push([W - x - mw, y, true, false]);
      if (my) copies.push([x, H - y - mh, false, true]);
      if (mx && my) copies.push([W - x - mw, H - y - mh, true, true]);
      const cells = new Map<number, string>();
      for (const [cx, cy, fx, fy] of copies) {
        for (let j = 0; j < mh; j++)
          for (let i = 0; i < mw; i++) {
            let ch = m[fy ? mh - 1 - j : j]![fx ? mw - 1 - i : i] ?? ' ';
            if (ch === ' ') continue;
            if (fx) ch = MIRROR_X[ch] ?? ch;
            if (fy) ch = MIRROR_Y[ch] ?? ch;
            const gx = cx + i;
            const gy = cy + j;
            if (gx < 0 || gy < 0 || gx >= W || gy >= H) return false;
            const k = gy * W + gx;
            if (keep.has(k) || g[gy]![gx] !== '.') return false;
            const prev = cells.get(k);
            if (prev !== undefined && prev !== ch) return false;
            cells.set(k, ch);
          }
      }
      for (const [k, ch] of cells) g[Math.floor(k / W)]![k % W] = ch;
      return true;
    };
    const big = shape !== '1x1';
    const area = big ? (shape === '2x2' ? 4 : 2) : 1;
    let n = int(r, recipe.count[0], recipe.count[1]) * Math.ceil(area * 0.75);
    // Easy rooms get fewer hazards.
    const motifs = recipe.motifs.map(([m, w]): [Motif, number] => {
      const hazard = m.some((row) => /[pv^O]/.test(row));
      return [m, hazard ? w * (0.4 + difficulty * 0.2) : w];
    });
    for (let tries = 0; n > 0 && tries < 200; tries++) {
      const m = pickWeighted(r, motifs);
      const x = int(r, 0, mx ? Math.floor(W / 2) : W - 1);
      const y = int(r, 0, my ? Math.floor(H / 2) : H - 1);
      if (stamp(m, x, y)) n--;
    }
    if (recipe.centerpiece && r() < recipe.centerpiece[1]) {
      const cx = mx ? (W - 1) / 2 : int(r, 2, W - 3);
      const cy = my ? (H - 1) / 2 : int(r, 2, H - 3);
      if (Number.isInteger(cx) && Number.isInteger(cy) && !keep.has(cy * W + cx) && g[cy]![cx] === '.')
        g[cy]![cx] = recipe.centerpiece[0];
    }
    // Enemy points: more for harder and bigger rooms, kept away from the doors.
    let enemies = [2, 3, 3, 4, 5][difficulty - 1]! * (big ? 2 : 1);
    const farFromDoors = (x: number, y: number): boolean =>
      slots.every((s) => Math.abs(s.x - x) + Math.abs(s.y - y) >= 4);
    for (let tries = 0; enemies > 0 && tries < 400; tries++) {
      const x = int(r, 1, W - 2);
      const y = int(r, 1, H - 2);
      const spots: [number, number][] = [[x, y]];
      if (mx && enemies > 1 && x !== W - 1 - x) spots.push([W - 1 - x, y]);
      if (!spots.every(([sx, sy]) => g[sy]![sx] === '.' && farFromDoors(sx, sy))) continue;
      for (const [sx, sy] of spots) g[sy]![sx] = 'e';
      enemies -= spots.length;
    }
    if (enemies > 0) continue;
    // Every walkable tile and every door must be reachable from the first door.
    const passable = (x: number, y: number): boolean => WALK.has(g[y]![x]!) || BREAKS.has(g[y]![x]!);
    const seen = new Set<number>();
    const first = slots[0]!;
    const stack = [[first.x, first.y] as [number, number]];
    seen.add(first.y * W + first.x);
    while (stack.length) {
      const [x, y] = stack.pop()!;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H || seen.has(ny * W + nx) || !passable(nx, ny)) continue;
        seen.add(ny * W + nx);
        stack.push([nx, ny]);
      }
    }
    let walk = 0;
    let ok = true;
    for (let y = 0; y < H && ok; y++)
      for (let x = 0; x < W; x++) {
        if (!passable(x, y)) continue;
        walk++;
        if (!seen.has(y * W + x)) ok = false;
      }
    if (!ok || walk < W * H * 0.62) continue;
    // Barrels never near doors (§14).
    if (
      slots.some((s) =>
        g.some((row, y) => row.some((ch, x) => ch === 'O' && Math.abs(s.x - x) + Math.abs(s.y - y) < 5)),
      )
    )
      continue;
    // The Well needs lanterns to light (a few per cell).
    if (recipe.minLanterns && g.flat().filter((ch) => ch === 'Y').length < recipe.minLanterns * area)
      continue;
    // A room full of hazards is a chore (tuning hazards.maxPerRoom / maxPerBigRoom).
    const hazards = g.reduce(
      (sum, row) => sum + row.filter((ch) => ch === 'p' || ch === 'v' || ch === 'l').length,
      0,
    );
    if (hazards > (big ? HAZARD_CAP.big : HAZARD_CAP.small)) continue;
    // Pistons in a row fire one after another; vents and leaks are spread out.
    let hz = 0;
    const offsets: number[] = [];
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const ch = g[y]![x]!;
        if (ch === 'p') offsets.push(((x + y) % 4) * 0.25);
        else if (ch === 'v' || ch === 'l') offsets.push((hz++ % 3) / 3);
      }
    return {
      folder: recipe.folder,
      id,
      rows: g.map((row) => row.join('')),
      shape,
      doors,
      difficulty,
      offsets,
    };
  }
}

/** The ordinary rooms a biome needs to reach 40: one-cell rooms with door sets, then 8 big rooms. */
function generateBiome(recipe: BiomeRecipe, have: number): RoomDef[] {
  const out: RoomDef[] = [];
  const used = new Set<string>();
  const nameRng = rngFor(`${recipe.folder}-names`);
  const name = (): string => {
    for (;;) {
      const n = `${recipe.folder}_${pick(nameRng, recipe.names[0])}_${pick(nameRng, recipe.names[1])}`;
      if (!used.has(n)) {
        used.add(n);
        return n;
      }
    }
  };
  const doorSets = ['NESW', 'NESW', 'NESW', 'NESW', 'NS', 'EW', 'NESW', 'NES', 'ESW', 'NSW', 'NEW'];
  const bigShapes: Shape[] = ['2x1', '1x2', '2x1', '1x2', '2x2', '2x1', '1x2', '2x2'];
  const small = 40 - have - bigShapes.length;
  for (let i = 0; i < small; i++)
    out.push(generateRoom(recipe, name(), '1x1', doorSets[i % doorSets.length]!, (i % 5) + 1));
  bigShapes.forEach((shape, i) => out.push(generateRoom(recipe, name(), shape, 'NESW', ((i + 2) % 5) + 1)));
  return out;
}

// ------------------------------------------------------------------ collision.png (what Tiled shows)

const TILE_COLORS: Record<(typeof TILE_TYPES)[number], [number, number, number]> = {
  rock: [85, 80, 106],
  pit: [11, 10, 18],
  water: [44, 89, 102],
  marked_rock: [255, 193, 77],
  crate: [154, 90, 60],
  urn: [63, 143, 138],
  barrel: [224, 69, 43],
  bookshelf: [95, 122, 74],
  bell: [217, 164, 65],
  spikes: [200, 204, 216],
  ink: [26, 22, 38],
  conveyor_n: [74, 85, 104],
  conveyor_e: [74, 85, 104],
  conveyor_s: [74, 85, 104],
  conveyor_w: [74, 85, 104],
  lantern: [255, 233, 107],
  fungus: [111, 184, 168],
};

function crc32(buf: Uint8Array): number {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return ~c >>> 0;
}

function png(w: number, h: number, rgba: Uint8Array): Uint8Array {
  const raw = new Uint8Array((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) raw.set(rgba.subarray(y * w * 4, (y + 1) * w * 4), y * (w * 4 + 1) + 1);
  const chunk = (type: string, data: Uint8Array): Uint8Array => {
    const out = new Uint8Array(12 + data.length);
    const v = new DataView(out.buffer);
    v.setUint32(0, data.length);
    for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
    out.set(data, 8);
    v.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
    return out;
  };
  const ihdr = new Uint8Array(13);
  const v = new DataView(ihdr.buffer);
  v.setUint32(0, w);
  v.setUint32(4, h);
  ihdr.set([8, 6, 0, 0, 0], 8);
  const parts = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', new Uint8Array(0)),
  ];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

function tilesetPng(): Uint8Array {
  const w = T * TILE_TYPES.length;
  const px = new Uint8Array(w * T * 4);
  TILE_TYPES.forEach((type, i) => {
    const [r, g, b] = TILE_COLORS[type];
    for (let y = 1; y < T - 1; y++)
      for (let x = 1; x < T - 1; x++) {
        const k = (y * w + i * T + x) * 4;
        px.set([r, g, b, 255], k);
      }
    // Conveyors: a light bar on the side they push toward.
    const dir = type.startsWith('conveyor_') ? type.slice(-1) : '';
    for (let a = 2; a < T - 2; a++) {
      const [x, y] =
        dir === 'n'
          ? [a, 2]
          : dir === 's'
            ? [a, T - 3]
            : dir === 'e'
              ? [T - 3, a]
              : dir === 'w'
                ? [2, a]
                : [-1, -1];
      if (x >= 0) px.set([217, 164, 65, 255], (y * w + i * T + x) * 4);
    }
  });
  return png(w, T, px);
}

// ------------------------------------------------------------------ main

const all: RoomDef[] = [
  ...HAND,
  ...generateBiome(BELFRY, 10),
  ...generateBiome(GEARWORKS, 0),
  ...generateBiome(CHANDLERY, 0),
  ...generateBiome(ARCHIVE, 0),
  ...generateBiome(WELL, 0),
];
let wrote = 0;
let kept = 0;
for (const r of all) {
  fs.mkdirSync(OUT + r.folder, { recursive: true });
  const file = `${OUT}${r.folder}/${r.id}.json`;
  if (fs.existsSync(file)) {
    kept++;
    continue;
  }
  fs.writeFileSync(file, JSON.stringify(toTiled(r), null, 1) + '\n');
  wrote++;
}
fs.writeFileSync(OUT + 'collision.png', tilesetPng());
console.log(`make-rooms: wrote ${wrote} new templates, kept ${kept} that already exist.`);
if (process_argv().includes('--print'))
  for (const r of all)
    console.log(
      `\n${r.id} (${r.shape ?? '1x1'} ${r.doors ?? 'NESW'} d${r.difficulty})\n${r.rows.join('\n')}`,
    );

function process_argv(): string[] {
  return (globalThis as { process?: { argv: string[] } }).process?.argv ?? [];
}
