/**
 * The simulation. Phaser-free and deterministic: it only counts steps, only uses seeded
 * streams, and reads input from InputFrames. The Run scene draws it; tests drive it directly.
 */
import { EventBus, type GameEvents } from '../core/events';
import { DIR_X, DIR_Y, type InputFrame, type ShootDir } from '../core/input';
import { Pool } from '../core/pool';
import { Rng, RngStreams } from '../core/rng';
import { SpatialHash } from '../core/spatialHash';
import { Enemy } from '../entities/enemy';
import { Player } from '../entities/player';
import { Pickup, type Flare, type Pedestal, type SavedPickup, type Statue } from '../entities/pickup';
import type { Area, AreaKind } from '../entities/area';
import type { Beam } from '../entities/beam';
import type { Familiar } from '../entities/familiar';
import {
  OWNER_CHARMED,
  OWNER_ENEMY,
  OWNER_PLAYER,
  Projectile,
  SHOT_TINT_CYAN,
  SHOT_TINT_VIOLET,
  SHOT_TINT_WHITE,
} from '../entities/projectile';
import { PALETTE } from '../art/palette';
import type { GameData, Tuning } from '../schema';
import type {
  ChampionTrait,
  OmenDef,
  CharacterDef,
  CharacterRule,
  ChestOutcome,
  EnemyDef,
  EnemyShotColor,
  ItemDef,
  PickupDef,
  PickupKind,
  PickupSpawnDef,
  RoomTypeDef,
  BiomeDef,
  ShotSpeedName,
  StatusKind,
  TransformationDef,
  TransformationPerk,
  TrialDef,
  TutorialDef,
  TrialRule,
  WeaponKind,
} from '../schema/types';
import { doorSlots, shapeCells, templateSize } from '../schema/shapes';
import { consumablePickupId } from '../schema/consumables';
import { aiInit, aiUpdate, deathBurstBehavior, splitBehavior, type AiTarget, type AiWorld } from './ai';
import {
  activeCapacity,
  addCharge,
  canCharge,
  tickActive,
  useActive,
  type ActiveSlot,
  type RoomSnapshot,
} from './combat/actives';
import { addArea, updateAreas } from './combat/areas';
import { beamChargeSteps, fireBeams, updateBeams } from './combat/beams';
import { EFFECTS } from './combat/effects';
import { regroupFamiliars, syncFamiliars, updateFamiliars, addFamiliar } from './combat/familiars';
import { Hooks, type HookContexts, type ShotSpec } from './combat/hooks';
import { collideShots, shotBlast, spawnPlainShot, spawnPlayerShot, updateShots } from './combat/shots';
import { applyStatus, clearStatus, isHeld, tickStatus } from './combat/status';
import { checkTransformations } from './combat/transformations';
import { buildVolley, composeLoadout, NO_MODS, type Loadout } from './combat/volley';
import { circlesOverlap } from './collision';
import {
  biomeForFloor,
  branchesAfter,
  crackedWalls,
  entrySlot,
  generateFloor,
  tutorialLayout,
  linkKey,
  SIDE_DX,
  SIDE_DY,
  visibleDoors,
  type FloorLayout,
  type FloorRoom,
  type Difficulty,
} from './floorGen';
import { Drops, enemyDropChance, roomClearChance } from './drops';
import { Health, type HeartLoss } from './health';
import { Inventory, type Resource } from './items';
import { ItemPools } from './pools';
import {
  enemyMask,
  MASK_ENEMY,
  MASK_PLAYER,
  MASK_PLAYER_FLYING,
  Room,
  FLARE_BREAKABLE,
  TILE_FLOOR,
  TILE_DEEP,
  TILE_PIT,
} from './roomLoader';
import { breakObstacle, buildHazards, cuePiston, hazardsHurt, updateTerrain, type Hazard } from './terrain';
import { Finale, floodEdge, updateFinale } from './finale';
import {
  addAlcoveRoom,
  bargainPrice,
  fillAlcove,
  payBargain,
  rollAlcove,
  tookAlcovePedestal,
  updateGraceLight,
} from './alcoves';
import { pickOmen, restlessSlot, useExtraLife } from './omens';
import { placeTwin, updateTwin } from './pair';
import { flareFixtures, makeFixture, resolveNpc, updateFixtures, type Fixture } from './fixtures';
import { isSlotKind, swapConsumables, takeConsumable, Tinctures, useConsumable } from './consumables';
import { championDeath, championHit, makeChampion, tickChampion } from './champions';
import { computeStats, type PlayerStats, type StatBreakdown, type StatMods } from './stats';
import type { PersistentState, RoomCheckpoint, SavedPlayer } from './runSave';
import { newTally, trackTally, type RunTally } from '../meta/tally';
import { Familiar as FamiliarEntity } from '../entities/familiar';

export const MAX_ENEMIES = 96;
export const MAX_SHOTS = 512;
export const MAX_PICKUPS = 96;

export interface WorldOptions {
  seed: string;
  data: GameData;
  floor?: number;
  /** Tests: a one-room floor built from this template, with no enemies and no doors. */
  testRoom?: string;
  /** Character id from characters.json (default: the first one). */
  character?: string;
  /** A saved run to carry on from (save-and-quit, §30). */
  resume?: RoomCheckpoint;
  /**
   * Content this save hasn't unlocked yet (§23), as unlock keys: `item:<id>`, `charm:<id>`, `tincture:<id>`,
   * `card:<id>`, `biome:<id>`, `finale`, `path:<id>`. Left out (tests and checks), everything is open.
   */
  locked?: readonly string[];
  /** Hard mode (§24): tougher floors, fewer pickups, dearer shops, a lower Alcove base chance. */
  hard?: boolean;
  /** Easy: weaker, fewer enemies, no champions, an extra heart, more pickups, cheaper shops. */
  easy?: boolean;
  /** A Trial (§24), by id from trials.json: its character, start and rules replace the usual ones. */
  trial?: string;
  /** The tutorial floor (tutorial.json) in place of the tower: fixed rooms, and its trapdoor ends it. */
  tutorial?: boolean;
}

/** The alternate finales (§19), fought after the Undertow when the run's Grace or Debt calls them. */
export type FinalePath = 'keeper' | 'hollow';
/** Who each alternate finale is (bosses.json). */
export const FINALE_BOSSES: Readonly<Record<FinalePath, string>> = {
  keeper: 'keeper_of_hours',
  hollow: 'hollow_wick',
};

/** What the run knows about each room on the floor. */
export interface RoomState {
  visited: boolean;
  cleared: boolean;
  /** Contents (pedestals, shop stock, chests) have been rolled. */
  rolled: boolean;
  /** The clear reward has been given (an ambush that re-closes the doors doesn't give another). */
  rewarded: boolean;
  /** Pickups left lying here when Wick walked out. */
  pickups: SavedPickup[];
  pedestals: Pedestal[];
  /** Obstacle tiles (room tile index) broken by shots, flares and blasts. */
  brokenTiles: number[];
  /** A bell rang here: cracked walls show clearly. */
  revealed: boolean;
  /** Lanterns lit here (room tile index). */
  lit: number[];
  statue: Statue | null;
  /** Beggars, machines and the sacrifice altar. */
  fixtures: Fixture[];
  /** Challenge rooms: waves started so far. */
  wave: number;
}

/** Steps where the simulation holds still: the room slide, the boss name card, the floor card. */
export type CutsceneKind = 'transition' | 'bossIntro' | 'floorCard' | 'ending';

const SHOT_TINTS: Record<EnemyShotColor, number> = {
  cyan: SHOT_TINT_CYAN,
  violet: SHOT_TINT_VIOLET,
  shotWhite: SHOT_TINT_WHITE,
};

/** Steps of Wick's position history kept for enemies that aim where he was. */
const TRAIL_LEN = 120;

export class World implements AiWorld {
  readonly seed: string;
  readonly data: GameData;
  readonly tuning: Tuning;
  readonly rng: RngStreams;
  readonly aiRng: Rng;
  readonly bus = new EventBus<GameEvents>();
  readonly hz: number;
  room!: Room;
  layout!: FloorLayout;
  roomIndex = 0;
  roomStates: RoomState[] = [];
  /** Debug `reveal`: show every room on the map. */
  revealed = false;
  /** The flame the controls drive. While The Pair's second flame takes its turn (asTwin) it is that flame. */
  player: Player;
  /** The Pair's second flame: mirrored moves and shots, its own hearts (null for everyone else). */
  readonly twin: Player | null;
  /** True while asTwin has swapped the second flame in. */
  twinPhase = false;
  readonly enemies: Pool<Enemy>;
  readonly shots: Pool<Projectile>;
  readonly hash: SpatialHash;
  stats: PlayerStats;
  statBreakdown: StatBreakdown;
  floor: number;
  readonly character: CharacterDef;
  /** The character's rules (characters.json), for quick checks. */
  readonly rules: ReadonlySet<CharacterRule>;
  /** Locked content keys (see WorldOptions.locked). */
  readonly locked: ReadonlySet<string>;
  /** The character's own shot (Spark's twin sparks, Ghostlight's spectral ones), as an item the loadout reads. */
  private readonly innateShot: ItemDef | null;
  readonly inventory: Inventory;
  readonly pickups: Pool<Pickup>;
  readonly itemPools: ItemPools;
  readonly dropper: Drops;
  readonly dropRng: Rng;
  /** Item pedestals in the live room (the same objects its RoomState keeps). */
  pedestals: Pedestal[] = [];
  flares: Flare[] = [];
  /** The live room's pistons, steam vents and leaks. */
  hazards: Hazard[] = [];
  /** Oil barrels about to go off. */
  blasts: { x: number; y: number; fuse: number }[] = [];
  /** Matron Cistern's ripples: the band about to flood. */
  floodWarning: { x0: number; x1: number; steps: number; total: number } | null = null;
  /** The finale's hands, whirlpools, rising water and Great Lantern (empty in every other room). */
  readonly finale = new Finale();
  /** Steps Wick's shots still leave ink trails after he walked through ink (§2; drawn only). */
  inkStain = 0;
  /** Spots the Glowmaw's glowing shots lit where they landed: steps left of each. */
  readonly lightSpots: { x: number; y: number; t: number; total: number }[] = [];
  /** The door slot Wick came in by (null: placed in the middle). */
  entrySlot: number | null = null;
  /** Step a bell last rang (so a stream of shots doesn't ring it every step). */
  bellRungAt = -1000;
  statue: Statue | null = null;
  /** The live room's beggars, machines and altar (the room state's own list). */
  fixtures: Fixture[] = [];
  /** Beggars' and machines' payouts (§21: their own seeded stream). */
  readonly npcRng: Rng;
  /** Alcove chance lost this floor (a flare killed a beggar). Milestone 6c's Alcoves read it. */
  alcovePenalty = 0;
  /** The Observatory's chance for the next floor (§15). */
  observatoryChance: number;
  /** Lore notes found this run, in order (kept for the Journal, Milestone 7). */
  readonly loreFound: string[] = [];
  /** Alcoves (§16): rolled once a floor when the boss falls; floors since the last one; Debt and Grace. */
  alcoveRolled = false;
  alcoveMisses = 0;
  debt = 0;
  grace = 0;
  /** Hits taken this floor, and whether any came in the boss fight (the Alcove chance's hitless bonuses). */
  floorHits = 0;
  bossHit = false;
  /** Pedestal groups handed out (one-of-two choices). */
  pedestalGroups = 0;
  /** This floor's omen (§17), or null. */
  omen: OmenDef | null = null;
  /** Doubled Floor: the boss room's second boss has been called. */
  private doubledSecond = false;
  /** Doubled Floor: which boss that is (so coming back to the room brings it, not the first one, again). */
  private doubledBossId: string | null = null;
  /** Debug `special`: optional room chances forced for the next floors generated. */
  debugChances: Record<string, number> = {};
  /** Steps until a challenge room's next wave. */
  private waveTimer = -1;
  /** Hidden-room links opened by flares, and locked doors opened with keys, this floor. */
  readonly openedLinks = new Set<string>();
  readonly unlockedLinks = new Set<string>();
  /** Rooms the map shows because of held items (Lamplighter's Hat, Brass Compass). */
  readonly mapKnown = new Set<number>();
  /** Shop prices × this for the rest of the run (blowing up a shop statue raises it; Hard starts it higher). */
  shopPriceMult = 1;
  /** Hard mode (§24). */
  readonly hard: boolean;
  readonly easy: boolean;
  /** The Trial being played (§24), or null. */
  readonly trial: TrialDef | null;
  /** The tutorial floor, when this run is the tutorial. */
  readonly tutorial: TutorialDef | null;
  /** The Trial's rule switches. */
  readonly trialRules: ReadonlySet<TrialRule>;
  /** The alternate final boss called after the Undertow (§19), once it has been called. */
  finalePath: FinalePath | null = null;
  /** Alternate paths this run went down (biome ids with branchOf): they take their main biome's floors. */
  branches: string[] = [];
  /** Volleys the Hollow Wick has copied (for Wick's every-nth effects). */
  private mirrorVolleys = 0;
  /** Debug `path`: the alternate finale forced (null: none; undefined: by Grace and Debt as usual). */
  debugPath: FinalePath | null | undefined = undefined;
  /** Steps left on a locked-door bump, so "need a key" fires once per push. */
  private lockedNotice = 0;

  // ---- Milestone 6: consumables and charms (§13)
  /** The run's tincture bottle colours and the ones Wick has named. */
  readonly tinctures: Tinctures;
  /** Feather Tea: flight until Wick leaves the room. */
  roomFlight = false;
  /** Stopped Clock: steps enemy shots still hold still. */
  timeStop = 0;
  /** Wax Seal: hits still ignored this floor. */
  floorShield = 0;
  /** Fogwater: rooms the map has forgotten (shown again once Wick walks back in). */
  readonly mapForgotten = new Set<number>();
  /** Tick: the whole floor shows on the map. */
  floorRevealed = false;
  /** Hollow Bead: Wick's shots are this much bigger. */
  shotSizeMult = 1;
  /** Votive Glass: 1 while this room's first hit is still to be blocked. */
  roomShield = 0;
  /** 1 once Wick has been hurt in the room he's in (Proud Flame). */
  roomHurt = 0;
  /** Burning Soles: where its last patch of fire went down (NaN: none yet in this room). */
  soleX = NaN;
  soleY = NaN;

  /** Steps since the world was created (including hit-stop). */
  step = 0;
  /** Steps of actual simulation (run timer). */
  runSteps = 0;
  hitStop = 0;
  god = false;
  kills = 0;
  over = false;
  won = false;
  cutscene: CutsceneKind | null = null;
  cutsceneSteps = 0;
  cutsceneTotal = 0;
  /** Counts down after the boss dies; the trapdoor opens at 0. -1 when idle. */
  trapdoorTimer = -1;
  /** The last floorStarted payload (the HUD starts after the first one is sent). */
  floorInfo: GameEvents['floorStarted'] | null = null;
  /** The boss whose name card is showing (or last showed). */
  bossDef: EnemyDef | null = null;
  private onTrapdoor = false;
  /** Like onTrapdoor, for the alternate path's hatch. */
  private onHatch = false;

  // ---- Milestone 4: synergies
  /** Item hooks, rebuilt from the inventory in pickup order. */
  readonly hooks: Hooks;
  /** How Wick shoots, composed from the held items (volley.ts). */
  loadout!: Loadout;
  /** Debug `weapon`: forces a weapon type. */
  weaponOverride: WeaponKind | null = null;
  /** Trigger pulls this run (every-nth effects). */
  volleys = 0;
  beams: Beam[] = [];
  areas: Area[] = [];
  readonly familiars: Familiar[] = [];
  cogAngle = 0;
  readonly transformations: TransformationDef[] = [];
  readonly perks = new Set<TransformationPerk>();
  /** Stat bonuses that last until Wick leaves the room (Tallow Pact). */
  readonly tempStats: StatMods[] = [];
  /** Snapshot taken on every room entry this floor (Pocket Sundial). */
  roomHistory: RoomSnapshot[] = [];
  /** Enemy shots caught by the Glass Jar not yet worth a gear. */
  jarShots = 0;
  readonly combatRng: Rng;
  /** Clockheart: steps until the next time bubble, and steps left on the current one. */
  timeSlowTimer = 0;
  timeSlowLeft = 0;
  private lastHalves = -1;
  private readonly aiTarget: AiTarget = { x: 0, y: 0, alive: false };

  private readonly testRoom: string | undefined;
  private readonly cutsceneQueue: [CutsceneKind, number][] = [];

  private nextEnemyId = 1;
  /** What this run adds to meta progression (kills, bosses, secrets...), saved with the run. */
  tally: RunTally = newTally();
  /** True while start() sends the opening floor and room events. */
  replayingStart = false;
  /** Save-and-quit: the checkpoint made as Wick entered the current room (null before the first one). */
  lastCheckpoint: RoomCheckpoint | null = null;
  /** A room change this step, waiting for the end of the step to finish its checkpoint. */
  private pendingCheckpoint: Omit<RoomCheckpoint, 'after'> | null = null;
  /** True while Wick's own update runs (a room change there comes before his trail is written). */
  private inPlayerPhase = false;
  /** This step's shoot direction. */
  private stepShoot: ShootDir = 0;
  private readonly queryBuf = new Int32Array(64);
  private readonly tmpPos = { x: 0, y: 0 };
  private readonly tmpPast = { x: 0, y: 0 };
  /** Wick's recent positions, x/y pairs in a ring (Rustcrawler surfaces where he was). */
  private readonly trail = new Float64Array(TRAIL_LEN * 2);
  /** Which way Wick was shooting each step (0: not shooting), for Wickless. */
  private readonly shootTrail = new Uint8Array(TRAIL_LEN);
  private trailN = 0;

  constructor(opts: WorldOptions) {
    this.seed = opts.seed;
    this.data = opts.data;
    this.tuning = opts.data.tuning;
    this.hz = this.tuning.sim.hz;
    this.floor = opts.floor ?? 1;
    this.rng = new RngStreams(opts.seed);
    this.aiRng = this.rng.get('ai');
    this.combatRng = this.rng.get('combat');
    this.hooks = new Hooks((msg) => {
      if (import.meta.env?.DEV) console.error(msg);
    });
    this.testRoom = opts.testRoom;
    const t = this.tuning;
    this.hard = opts.hard ?? false;
    this.easy = !this.hard && (opts.easy ?? false);
    this.tutorial = opts.tutorial ? opts.data.tutorial : null;
    this.trial = opts.trial ? (opts.data.trials.get(opts.trial) ?? null) : null;
    if (opts.trial && !this.trial) throw new Error(`Unknown trial ${opts.trial}`);
    this.trialRules = new Set(this.trial?.rules ?? []);
    const charId = this.tutorial?.character ?? this.trial?.character ?? opts.character;
    const base = charId ? opts.data.characters.get(charId) : opts.data.characters.values().next().value;
    if (!base) throw new Error(`Unknown character ${charId ?? ''}`);
    const ch0 = this.trial ? trialCharacter(base, this.trial) : base;
    const ch = this.easy ? easyCharacter(ch0, t.modes.easyExtraHearts) : ch0;
    this.character = ch;
    if (this.hard) this.shopPriceMult = t.modes.hardShopPriceMult;
    if (this.easy) this.shopPriceMult = t.modes.easyShopPriceMult;
    this.rules = new Set(ch.rules);
    this.locked = new Set(opts.locked ?? []);
    this.innateShot = ch.shot ? characterShotItem(ch) : null;
    const only = ch.rules.includes('sootOnly') ? 'soot' : ch.rules.includes('noWax') ? 'ember' : null;
    this.player = new Player(ch.radius ?? t.player.radius, new Health(t.hearts.cap, ch.hearts, only));
    for (let i = 0; i < (ch.hearts.gilded ?? 0); i++) this.player.health.gild();
    this.twin = ch.rules.includes('twin')
      ? new Player(ch.radius ?? t.player.radius, new Health(t.hearts.cap, ch.hearts, only))
      : null;
    this.inventory = new Inventory(t.resources);
    this.inventory.consumableSlots = t.consumables.slots;
    this.inventory.charmSlots = t.consumables.charmSlots;
    this.tinctures = new Tinctures(opts.seed, opts.data.consumables);
    this.inventory.add('gears', ch.start.gears);
    this.inventory.add('flares', ch.start.flares);
    this.inventory.add('keys', ch.start.keys);
    ({ stats: this.stats, breakdown: this.statBreakdown } = computeStats(ch.stats, [], t.stats));
    this.dropRng = this.rng.get('drops');
    this.npcRng = this.rng.get('npcs');
    this.observatoryChance = opts.data.tuning.specialRooms.observatoryBase;
    const lockedItems = new Set<string>();
    const lockedPickups = new Set<string>();
    for (const key of this.locked) {
      const [kind, id] = key.split(':') as [string, string | undefined];
      if (!id) continue;
      if (kind === 'item') lockedItems.add(id);
      else if (kind === 'charm' || kind === 'tincture' || kind === 'card')
        lockedPickups.add(consumablePickupId(kind, id));
    }
    // Clockwork Only: every item outside the set stays out of the pools (the empty-pool relic still comes).
    const set = this.trial?.itemSet;
    if (set)
      for (const item of opts.data.items.values()) if (!item.sets.includes(set)) lockedItems.add(item.id);
    this.itemPools = new ItemPools(opts.data.items, opts.data.pools, this.rng.get('itemPools'), lockedItems);
    this.dropper = new Drops(opts.data.pickups, opts.data.dropTables, lockedPickups);
    this.enemies = new Pool(MAX_ENEMIES, () => new Enemy());
    this.shots = new Pool(MAX_SHOTS, () => new Projectile(this.tuning.shotFx.maxHitList));
    this.pickups = new Pool(MAX_PICKUPS, () => new Pickup());
    // Sized for the biggest room (2×2).
    const big = templateSize('2x2');
    this.hash = new SpatialHash((big.w + 2) * t.tileSize, (big.h + 2) * t.tileSize, 32, 2048, MAX_ENEMIES);
    trackTally(this);
    if (opts.resume) {
      this.resumeFrom(opts.resume);
      return;
    }
    this.loadFloor(this.floor);
    this.rebuildCombat();
    for (const id of [...ch.start.items, ...(ch.start.active ? [ch.start.active] : [])]) {
      const item = opts.data.items.get(id);
      if (!item) continue;
      this.gainItem(item, false);
      // Starting items count as found (the Journal's Relics).
      if (!this.tally.relics.includes(id)) this.tally.relics.push(id);
    }
    this.enterRoom(this.layout.startIndex, null);
    // Starting consumable and charm (taken after the room exists, as if picked up at the door).
    if (ch.start.consumable) {
      const [kind, id] = ch.start.consumable.split(':') as ['tincture' | 'card', string];
      this.debugConsumable(kind, id);
    }
    if (ch.start.charm) this.debugConsumable('charm', ch.start.charm);
    this.finishCheckpoint();
  }

  /** Emits the start-of-run events (the start room is already live). Call after listeners are attached. */
  start(): void {
    // The run's first floor card and room (or a resumed run's, shown again): the tally leaves them alone, since the
    // room checkpoint was taken before them (the summary knows a run starts on floor 1 in the start room).
    this.replayingStart = true;
    this.emitFloorStarted();
    this.bus.emit('roomEntered', { index: this.roomIndex, type: this.currentRoom.type, firstVisit: true });
    this.replayingStart = false;
  }

  get currentRoom(): FloorRoom {
    return this.layout.rooms[this.roomIndex]!;
  }

  get roomState(): RoomState {
    return this.roomStates[this.roomIndex]!;
  }

  /** The biome of a floor on this run's path (an alternate path it took wins over the main biome). */
  biomeAt(floor = this.floor): BiomeDef {
    return biomeForFloor(this.data, floor, this.branches);
  }

  /** "The Flooded Belfry II": the biome's name and which of its floors this is. */
  floorName(floor = this.floor): string {
    if (this.tutorial) return this.tutorial.name;
    const b = this.biomeAt(floor);
    if (b.finale) return b.name;
    const n = b.floors.indexOf(floor) + 1;
    return `${b.name} ${['I', 'II', 'III', 'IV'][n - 1] ?? String(n)}`;
  }

  get contactHalves(): number {
    const list = this.tuning.combat.contactHalvesByFloor;
    return list[Math.min(this.floor, list.length) - 1] ?? 1;
  }

  /** Advance one fixed step. */
  update(input: InputFrame): void {
    // A room change made from outside a step (a debug jump, a test) is finished before anything moves.
    this.finishCheckpoint();
    this.stepShoot = input.shoot;
    this.stepOnce(input);
    this.finishCheckpoint();
  }

  private stepOnce(input: InputFrame): void {
    this.step++;
    if (this.over) return;
    // Buffer presses first, so ones made during hit-stop aren't lost.
    const p = this.player;
    for (let i = 0; i < 4; i++)
      if (input.pressed & (1 << i)) p.buffer[i] = this.tuning.player.inputBufferSteps;
    if (this.cutscene) {
      this.savePrevious();
      if (--this.cutsceneSteps <= 0) {
        const ended = this.cutscene;
        this.cutscene = null;
        if (ended === 'ending') {
          this.descend();
          return;
        }
        const next = this.cutsceneQueue.shift();
        if (next) this.beginCutscene(next[0], next[1]);
      }
      return;
    }
    if (this.hitStop > 0) {
      this.hitStop--;
      return;
    }
    this.runSteps++;
    const roomBefore = this.roomIndex;
    this.savePrevious();
    this.inPlayerPhase = true;
    this.updatePlayer(input);
    this.inPlayerPhase = false;
    const ti = this.trailN % TRAIL_LEN;
    this.trail[ti * 2] = this.player.x;
    this.trail[ti * 2 + 1] = this.player.y;
    this.shootTrail[ti] = input.shoot;
    this.trailN++;
    // The Pair: the second flame moves and shoots mirrored, after the first.
    if (this.twin && !this.cutscene && !this.over && this.roomIndex === roomBefore) updateTwin(this, input);
    // Walked through a door, dropped to the next floor, finished the demo, or teleported: nothing else moves.
    if (this.cutscene || this.over || this.roomIndex !== roomBefore) return;
    this.updateTimeSlow();
    this.updateEnemies();
    updateShots(this);
    updateBeams(this);
    updateAreas(this);
    updateFamiliars(this);
    this.updateFlares();
    updateTerrain(this);
    updateFinale(this);
    this.collide();
    this.updatePickups();
    // An ember chest teleported Wick: the new room starts on the next step, like walking through a door.
    if (this.roomIndex !== roomBefore || this.over) return;
    this.updateRoom();
    tickActive(this);
    if (this.timeStop > 0) this.timeStop--;
    if (this.runSteps % this.tuning.hooks.tickSteps === 0) this.hooks.run('onTick', { step: this.runSteps });
    if (this.hooks.has('onStep')) this.hooks.run('onStep', { step: this.runSteps });
    // Stats that depend on health (Melting Point).
    const halves = this.player.health.totalHalves;
    if (halves !== this.lastHalves) {
      this.lastHalves = halves;
      if (this.inventory.items.some((i) => i.statsWhen?.length)) this.recalcStats();
    }
  }

  /** Clockheart: every few seconds, enemies and their shots near Wick slow down for a moment. */
  private updateTimeSlow(): void {
    if (!this.perks.has('timeSlow')) return;
    const ts = this.tuning.transformations.timeSlow;
    if (this.timeSlowLeft > 0) this.timeSlowLeft--;
    if (++this.timeSlowTimer >= ts.periodSteps) {
      this.timeSlowTimer = 0;
      this.timeSlowLeft = ts.slowSteps;
      this.bus.emit('timeSlow', { steps: ts.slowSteps, radius: ts.radiusTiles * this.tuning.tileSize });
    }
  }

  get timeSlowActive(): boolean {
    return this.timeSlowLeft > 0;
  }

  /** Plays a cutscene now, or after the current one (a boss name card waits for the room slide). */
  private startCutscene(kind: CutsceneKind, steps: number): void {
    if (steps <= 0) return;
    if (this.cutscene) this.cutsceneQueue.push([kind, steps]);
    else this.beginCutscene(kind, steps);
  }

  private beginCutscene(kind: CutsceneKind, steps: number): void {
    this.cutscene = kind;
    this.cutsceneSteps = this.cutsceneTotal = steps;
    if (kind === 'bossIntro' && this.bossDef)
      this.bus.emit('bossIntro', {
        defId: this.bossDef.id,
        name: this.bossDef.name,
        line: this.bossDef.introLine ?? '',
        steps,
      });
  }

  requestHitStop(steps: number): void {
    // Never stack: take the longest pending one.
    if (steps > this.hitStop) {
      this.hitStop = steps;
      this.bus.emit('hitStop', { steps });
    }
  }

  private savePrevious(): void {
    const p = this.player;
    p.px = p.x;
    p.py = p.y;
    if (this.twin) {
      this.twin.px = this.twin.x;
      this.twin.py = this.twin.y;
    }
    for (const e of this.enemies.items) {
      if (!e.active) continue;
      e.px = e.x;
      e.py = e.y;
    }
    for (const s of this.shots.items) {
      if (!s.active) continue;
      s.px = s.x;
      s.py = s.y;
    }
    for (const pk of this.pickups.items) {
      if (!pk.active) continue;
      pk.px = pk.x;
      pk.py = pk.y;
    }
  }

  // ---------------------------------------------------------------- player

  private updatePlayer(input: InputFrame): void {
    const p = this.player;
    const tp = this.tuning.player;
    if (p.state === 'dying') {
      p.deathTimer--;
      p.vx *= 0.8;
      p.vy *= 0.8;
      if (p.deathTimer <= 0 && useExtraLife(this)) return;
      if (p.deathTimer <= 0) {
        p.state = 'dead';
        this.endRun(false, p.cause, 'death');
      }
      return;
    }
    if (p.state === 'dead') return;

    // Buffered presses (actives, flares, consumables, swaps) count down; set in update(). Consumed by later milestones.
    for (let i = 0; i < 4; i++) {
      if (!(input.pressed & (1 << i)) && (p.buffer[i] as number) > 0) p.buffer[i]! -= 1;
    }

    if (p.soak > 0) p.soak--;
    if (p.slow > 0) p.slow--;
    const waterproof = this.perks.has('waterImmune');

    // Movement with acceleration / deceleration.
    p.onWater = this.room.isWater(p.x, p.y);
    const inInk = !this.canFly && p.dash === 0 && this.room.isInk(p.x, p.y);
    // Ink stains Wick: his shots leave harmless ink trails for a while (§2).
    if (inInk) this.inkStain = this.tuning.terrain.inkStainSteps;
    else if (this.inkStain > 0) this.inkStain--;
    const full = tp.baseSpeed * this.stats.speed;
    const max =
      full *
      (p.onWater && !waterproof ? 1 - this.tuning.terrain.waterSlow : 1) *
      (inInk ? 1 - this.tuning.terrain.inkSlow : 1) *
      (p.slow > 0 && !waterproof ? this.tuning.status.playerSlowMult : 1);
    const tx = input.moveX * max;
    const ty = input.moveY * max;
    const moving = input.moveX !== 0 || input.moveY !== 0;
    const rate = full / (moving ? tp.accelSteps : tp.decelSteps);
    let dx = tx - p.vx;
    let dy = ty - p.vy;
    const dl = Math.hypot(dx, dy);
    if (dl > rate) {
      dx = (dx / dl) * rate;
      dy = (dy / dl) * rate;
    }
    p.vx += dx;
    p.vy += dy;

    let kx = 0;
    let ky = 0;
    if (p.kbSteps > 0) {
      const f = p.kbSteps / tp.knockbackDecaySteps;
      kx = p.kbx * f;
      ky = p.kby * f;
      p.kbSteps--;
    }
    if (p.dash > 0) {
      // Spare Spring: a fixed-speed dash over pits; it runs on until Wick isn't above one.
      p.dash--;
      kx = p.dashVx - p.vx;
      ky = p.dashVy - p.vy;
      if (p.dash === 0 && this.dashRunsOn(p.x, p.y)) p.dash = 1;
    }
    const fromX = p.x;
    const fromY = p.y;
    p.x += (p.vx + kx) / this.hz;
    p.y += (p.vy + ky) / this.hz;
    if (moving) this.doorLaneAssist(input.moveX, input.moveY);
    const mask = p.dash > 0 || this.canFly ? MASK_PLAYER_FLYING : MASK_PLAYER;
    if (this.room.resolveCircle(p, p.radius, mask)) {
      // Kill velocity into walls so stopping next to one doesn't feel sticky.
      const ax = p.x - (p.px + (p.vx + kx) / this.hz);
      const ay = p.y - (p.py + (p.vy + ky) / this.hz);
      if (Math.abs(ax) > 0.01 && Math.sign(ax) !== Math.sign(p.vx)) p.vx = 0;
      if (Math.abs(ay) > 0.01 && Math.sign(ay) !== Math.sign(p.vy)) p.vy = 0;
      // A dash blocked over a pit would run on forever: land on the nearest open floor instead.
      if (
        p.dash > 0 &&
        Math.hypot(p.x - fromX, p.y - fromY) < this.tuning.actives.dashStuckPx &&
        this.dashRunsOn(p.x, p.y)
      ) {
        const T = this.room.tile;
        this.placeNear(Math.floor(p.x / T), Math.floor(p.y / T), p);
        p.dash = 0;
        p.vx = p.vy = 0;
      }
    }
    if (p.invuln > 0) p.invuln--;
    if (p.recoil > 0) p.recoil--;
    if (this.checkDoors(input.moveX, input.moveY) || this.checkTrapdoor()) return;
    this.pushOutOfStatue();
    const roomBefore = this.roomIndex;
    updateFixtures(this);
    if (this.roomIndex !== roomBefore) return;
    if (this.pedestals.some((pd) => pd.alcove === 'grace'))
      updateGraceLight(this, (x, y, r) => this.shotHits(x, y, r));

    // Flares (buffered, so a press during hit-stop still counts).
    if ((p.buffer[1] as number) > 0 && this.inventory.spend('flares', 1)) {
      p.buffer[1] = 0;
      this.dropFlare();
    }

    // The active item (buffered too).
    if ((p.buffer[0] as number) > 0 && this.inventory.active) {
      p.buffer[0] = 0;
      const before = this.roomIndex;
      useActive(this);
      if (this.roomIndex !== before) return;
    }

    // The consumable (Q) and swapping two of them (buffered too).
    if ((p.buffer[3] as number) > 0) {
      p.buffer[3] = 0;
      swapConsumables(this);
    }
    if ((p.buffer[2] as number) > 0 && this.inventory.consumables.length) {
      p.buffer[2] = 0;
      const before = this.roomIndex;
      useConsumable(this);
      if (this.roomIndex !== before) return;
    }

    this.updateShooting(input.shoot);
  }

  /**
   * Shooting for the flame in `player` (The Pair's second flame takes its turn through asTwin). The cooldown
   * keeps running while you're not shooting, so tapping is no faster than holding unless
   * tuning.player.tapFireBonus says so.
   */
  updateShooting(shoot: ShootDir): void {
    const p = this.player;
    const tp = this.tuning.player;
    if (this.trialRules.has('noShooting')) {
      // Flare Runner: the stick still turns Wick, but nothing comes out.
      p.shooting = 0;
      p.charge = 0;
      if (shoot !== 0) p.facing = shoot;
      return;
    }
    if (this.loadout.weapon === 'beam' && !this.twinPhase) {
      this.updateBeamCharge(shoot);
      return;
    }

    const fireRate = this.stats.fireRate * (p.soak > 0 ? this.tuning.status.soak.fireRateMult : 1);
    const period = this.hz / fireRate;
    // Optional skill reward: re-pressing after a release shaves tapFireBonus off the wait. Held fire is unaffected.
    if (shoot !== 0 && p.shooting === 0 && p.fireCooldown > 0) {
      p.fireCooldown = Math.max(0, p.fireCooldown - period * tp.tapFireBonus);
    }
    p.shooting = shoot;
    p.fireCooldown -= 1;
    if (shoot !== 0) {
      p.facing = shoot;
      if (p.fireCooldown <= 0) {
        this.firePlayerShot(shoot);
        p.fireCooldown += period;
      }
    } else if (p.fireCooldown < 0) {
      p.fireCooldown = 0;
    }
  }

  /** Beam weapon: holding shoot charges; letting go with a full charge fires. */
  private updateBeamCharge(shoot: number): void {
    const p = this.player;
    p.shooting = shoot as typeof p.shooting;
    if (shoot !== 0) {
      p.facing = shoot as typeof p.facing;
      p.chargeDir = shoot as typeof p.chargeDir;
      const need = beamChargeSteps(this);
      if (p.charge < need) {
        const soak = p.soak > 0 ? this.tuning.status.soak.fireRateMult : 1;
        p.charge = Math.min(need, p.charge + soak);
        if (p.charge >= need) this.bus.emit('beamCharged', { x: p.x, y: p.y });
      }
      return;
    }
    if (p.charge > 0 && p.charge >= beamChargeSteps(this) * this.tuning.weapons.beam.minChargeFraction)
      this.firePlayerShot(p.chargeDir || p.facing);
    p.charge = 0;
  }

  /** One trigger pull: builds the volley (§11), lets hooks change it, then makes the shots. */
  private firePlayerShot(dir: number): void {
    const p = this.player;
    const dx = DIR_X[dir] ?? 0;
    const dy = DIR_Y[dir] ?? 0;
    this.volleys++;
    const lo = this.loadout;
    const angle = Math.atan2(dy, dx);
    const ctx = this.hooks.run('onFire', {
      shots: buildVolley(lo, this.stats, this.tuning, angle, this.volleys),
      dirX: dx,
      dirY: dy,
      volley: this.volleys,
    });
    p.recoil = this.tuning.player.recoilSteps;
    p.recoilDir = p.facing;
    if (ctx.shots.length === 0) return;
    // The Pair's second flame throws plain sparks for the beam, orbit and blade (they follow the first flame).
    const weapon = this.twinPhase && lo.weapon !== 'lob' ? 'spark' : lo.weapon;
    if (weapon === 'beam') fireBeams(this, ctx.shots);
    else
      ctx.shots.forEach((spec: ShotSpec, i: number) =>
        spawnPlayerShot(this, spec, weapon, lo.mods, lo.color, i, ctx.shots.length),
      );
    this.bus.emit('shotFired', {
      x: p.x + dx * this.tuning.shots.spawnOffset,
      y: p.y + dy * this.tuning.shots.spawnOffset,
      dirX: dx,
      dirY: dy,
      owner: 'player',
    });
  }

  /** Recomposes the loadout, item hooks and familiars from the inventory (after any item change). */
  rebuildCombat(): void {
    const shooting = this.innateShot ? [this.innateShot, ...this.inventory.items] : this.inventory.items;
    this.loadout = composeLoadout(shooting, this.tuning, {
      weapon: this.weaponOverride,
      trail: this.perks.has('slowTrail'),
    });
    const h = this.hooks;
    h.clear();
    const items = [...this.inventory.items];
    if (this.inventory.active) items.push(this.inventory.active.item);
    for (const it of items)
      for (const hk of it.hooks ?? []) {
        const fx = EFFECTS[hk.effect];
        if (!fx) continue;
        // Room-clear rewards pay once per room, like the room's own charge, not again after an ambush.
        if (hk.on === 'onRoomClear')
          h.add(hk.on, it.id, (ctx) => {
            if ((ctx as HookContexts['onRoomClear']).first) fx(this, hk.params, ctx);
          });
        else h.add(hk.on, it.id, (ctx) => fx(this, hk.params, ctx));
      }
    // Charms that work through hooks.
    const inv = this.inventory;
    if (inv.perk('critChance') > 0)
      h.add('onShotHit', 'cracked_lens', (ctx) => {
        const chance = inv.perk('critChance') + inv.perk('critPerLuck') * Math.max(0, this.stats.luck);
        if (!this.combatRng.chance(Math.min(1, chance))) return;
        ctx.damage *= inv.perk('critMult') || 2;
        this.bus.emit('criticalHit', { x: ctx.enemy.x, y: ctx.enemy.y });
      });
    if (inv.perk('mothOnKillChance') > 0)
      h.add('onKill', 'moth_wing', () => {
        if (!this.combatRng.chance(inv.perk('mothOnKillChance'))) return;
        if (addFamiliar(this, 'moth')) this.bus.emit('mothSpawned', { x: this.player.x, y: this.player.y });
      });
    this.shotSizeMult = inv.perk('shotSizeMult') * (this.character.shotSize ?? 1);
    // Transformation perks that work through hooks, in the order they triggered.
    if (this.perks.has('mothOnKill'))
      h.add('onKill', 'mothkin', () => {
        for (let i = 0; i < this.tuning.transformations.mothOnKill.count; i++) addFamiliar(this, 'moth');
      });
    if (this.perks.has('bellRing'))
      h.add('onFire', 'belltoller', (ctx) => {
        if (ctx.volley % this.tuning.transformations.bellRing.every !== 0) return;
        // This volley is a shock-wave ring instead.
        ctx.shots.length = 0;
        this.bellRing();
      });
    syncFamiliars(this);
  }

  /** Belltoller: a shock wave around Wick. */
  private bellRing(): void {
    const fx = this.tuning.shotFx;
    const p = this.player;
    const r = fx.belltollerRingRadiusTiles * this.tuning.tileSize;
    this.bus.emit('ringWave', { x: p.x, y: p.y, radius: r });
    shotBlast(this, null, p.x, p.y, r, this.stats.damage * fx.belltollerDamageMult, fx.belltollerKnockback);
  }

  /**
   * Healing from an item (Wax Ladle): wax is mended as a wax pickup mends it (Tallow's double, onPlayerHeal
   * handlers). Spark, Soot and Ghostlight have no wax, so they gain a heart of their own kind instead, as an
   * ember pickup would give them. Returns the halves gained.
   */
  mend(halves: number): number {
    const h = this.player.health;
    let gained: number;
    if (h.noWax)
      gained = h.addEmber(this.rules.has('emberHalf') ? Math.max(1, Math.floor(halves / 2)) : halves);
    else {
      const ctx = this.hooks.run('onPlayerHeal', {
        halves: halves * (this.rules.has('waxHealsDouble') ? 2 : 1),
      });
      gained = h.heal(ctx.halves);
    }
    if (gained > 0) this.bus.emit('playerHealed', { hpHalves: h.totalHalves });
    return gained;
  }

  /** Drops a flare (Fuse Chain: several, along a line in front of Wick). The caller has paid for it. */
  dropFlare(): void {
    const p = this.player;
    let chain = 1;
    let spacing = 0;
    let delay = 0;
    for (const it of this.inventory.items)
      if (it.flare && it.flare.chain > chain)
        ({ chain, spacingTiles: spacing, delaySteps: delay } = it.flare);
    const dx = DIR_X[p.facing] ?? 0;
    const dy = DIR_Y[p.facing] ?? 1;
    const T = this.tuning.tileSize;
    for (let i = 0; i < chain; i++)
      this.flares.push({
        x: p.x + dx * spacing * T * i,
        y: p.y + dy * spacing * T * i,
        fuse: this.tuning.flares.fuseSteps + delay * i,
      });
    this.bus.emit('flareDropped', { x: p.x, y: p.y });
  }

  // ---------------------------------------------------------------- enemies

  spawnEnemy(defId: string, x: number, y: number, freeze: number): Enemy | null {
    const def = this.data.enemies.get(defId);
    if (!def) return null;
    const e = this.enemies.acquire();
    if (!e) return null;
    this.resetEnemy(e, def, x, y, freeze);
    aiInit(e, this);
    this.bus.emit('enemySpawned', { id: e.id, defId, x, y });
    return e;
  }

  private resetEnemy(e: Enemy, def: EnemyDef, x: number, y: number, freeze: number): void {
    // A pool slot can come back from an enemy left in another room, statuses and all.
    clearStatus(e);
    e.id = this.nextEnemyId++;
    e.def = def;
    e.x = e.px = x;
    e.y = e.py = y;
    e.vx = e.vy = e.kbx = e.kby = 0;
    e.kbSteps = 0;
    e.radius = def.radius;
    // Bosses keep their listed HP (a Trial may ease it); floor scaling is for ordinary enemies. Anything listed
    // with 1 HP is meant to fall to one hit (the Margin Wraith's decoys), so it is never scaled.
    e.maxHp = e.hp = this.hpFor(def, false);
    e.flash = 0;
    e.freeze = e.freezeTotal = freeze;
    e.z = 0;
    e.airborne = false;
    e.hasMark = false;
    e.dying = -1;
    e.dyingTotal = 0;
    e.tell = '';
    e.tellProgress = 0;
    e.busy = 0;
    e.aimX = 0;
    e.aimY = 1;
    e.hidden = false;
    e.owner = 0;
    e.fodder = false;
    e.behaviors = def.behaviors;
    e.phase = 0;
    e.champion = '';
    e.speedMult = 1;
    e.invuln = 0;
    e.shroudT = 0;
    e.leechT = 0;
    e.face = Math.PI / 2;
    e.fade = 1;
    e.lureX = e.lureY = e.lureR = e.lureA = 0;
    e.takenMult = 1;
    e.state = 'spawn';
  }

  private updateEnemies(): void {
    const tc = this.tuning.combat;
    this.hash.clear();
    for (const e of this.enemies.items)
      if (e.active && !e.hidden) this.hash.insert(e.poolIndex, e.x, e.y, e.radius);

    for (const e of this.enemies.items) {
      if (!e.active) continue;
      if (e.flash > 0) e.flash--;
      tickChampion(this, e);
      if (e.dying >= 0) {
        e.dying--;
        e.tellProgress = 1 - e.dying / Math.max(1, e.dyingTotal);
        if (e.dying < 0) this.finishDeath(e, true);
        continue;
      }
      const burn = tickStatus(this, e);
      if (burn > 0) {
        this.dealDamage(e, burn, 0, 0, 0);
        if (!e.active || e.dying >= 0) continue;
      }
      // Clockheart's time bubble: enemies inside act at a fraction of the rate.
      if (this.timeSlowLeft > 0) {
        const ts = this.tuning.transformations.timeSlow;
        if (Math.hypot(e.x - this.player.x, e.y - this.player.y) < ts.radiusTiles * this.tuning.tileSize) {
          e.timeAcc += ts.factor;
          if (e.timeAcc < 1) continue;
          e.timeAcc -= 1;
        }
      }
      if (e.freeze > 0 || isHeld(e)) {
        if (e.freeze > 0) e.freeze--;
        e.state = e.freeze > 0 ? 'spawn' : e.frozen > 0 ? 'frozen' : 'stunned';
        // Frozen enemies can't act, but they still get pushed (Droplets pop apart when a Drip splits).
        if (e.kbSteps > 0) {
          const f = e.kbSteps / tc.enemyKnockbackDecaySteps;
          e.x += (e.kbx * f) / this.hz;
          e.y += (e.kby * f) / this.hz;
          e.kbSteps--;
          this.room.resolveCircle(e, e.radius, enemyMask(e.def));
        }
        continue;
      }
      e.vx = 0;
      e.vy = 0;
      if (e.fear > 0 && !e.airborne) {
        // Runs from Wick and can't attack.
        const dx = e.x - this.player.x;
        const dy = e.y - this.player.y;
        const d = Math.hypot(dx, dy) || 1;
        const sp = e.def.speed * this.tuning.status.fear.speedMult;
        e.vx = (dx / d) * sp;
        e.vy = (dy / d) * sp;
        e.state = 'fear';
      } else aiUpdate(e, this);
      if (e.airborne) continue;
      if (e.slow > 0) {
        e.vx *= e.slowMult;
        e.vy *= e.slowMult;
      }
      e.vx *= e.speedMult;
      e.vy *= e.speedMult;

      let kx = 0;
      let ky = 0;
      if (e.kbSteps > 0) {
        const f = e.kbSteps / tc.enemyKnockbackDecaySteps;
        kx = e.kbx * f;
        ky = e.kby * f;
        e.kbSteps--;
      }
      e.x += (e.vx + kx) / this.hz;
      e.y += (e.vy + ky) / this.hz;

      // Soft separation so enemies don't stack into one blob.
      if (!e.def.anchored) {
        const n = this.hash.query(e.x, e.y, e.radius, this.queryBuf);
        for (let i = 0; i < n; i++) {
          const o = this.enemies.items[this.queryBuf[i] as number];
          if (!o || o === e || !o.active || o.airborne || o.dying >= 0) continue;
          const dx = e.x - o.x;
          const dy = e.y - o.y;
          const r = e.radius + o.radius;
          const d2 = dx * dx + dy * dy;
          if (d2 >= r * r || d2 < 1e-6) continue;
          const d = Math.sqrt(d2);
          const push = (r - d) * tc.separationStrength;
          e.x += (dx / d) * push;
          e.y += (dy / d) * push;
        }
      }
      this.room.resolveCircle(e, e.radius, enemyMask(e.def));
    }
  }

  /** Kills the enemy, playing its death tell first if it has one (Drip wobbles before splitting). */
  killEnemy(e: Enemy): void {
    if (e.dying >= 0) return;
    const split = splitBehavior(e);
    if (split) {
      e.dying = e.dyingTotal = split.tell.steps;
      e.tell = split.tell.kind;
      e.tellProgress = 0;
      e.airborne = false;
      e.hasMark = false;
      e.z = 0;
      e.state = 'dying';
      this.emitTell(e, split.tell.kind);
      return;
    }
    this.finishDeath(e, true);
  }

  private finishDeath(e: Enemy, allowSplit: boolean): void {
    const def = e.def;
    this.kills++;
    // §20: a small chance of a pickup from the enemy's table (debug kills drop nothing).
    if (
      allowSplit &&
      def.drops in this.data.dropTables &&
      this.dropRng.chance(enemyDropChance(this.stats.luck, this.tuning.drops) * this.pickupMult)
    )
      this.dropFromTable(def.drops, e.x, e.y);
    this.bus.emit('enemyKilled', {
      id: e.id,
      defId: def.id,
      x: e.x,
      y: e.y,
      color: PALETTE[def.look.color],
      big: def.hp >= 12,
    });
    if (allowSplit) this.hooks.run('onKill', { enemy: e, x: e.x, y: e.y });
    // Frozen kills shatter into ice shards that hit other enemies.
    if (e.frozen > 0 && e.shardDamage > 0) {
      const tf = this.tuning.status.freeze;
      const base = this.combatRng.range(0, Math.PI * 2);
      for (let i = 0; i < tf.shards; i++)
        spawnPlainShot(
          this,
          e.x,
          e.y,
          base + (i / tf.shards) * Math.PI * 2,
          tf.shardSpeed,
          e.shardDamage,
          tf.shardRangeTiles * this.tuning.tileSize,
          { depth: 9, color: PALETTE.cyan, skip: e.id },
        );
      this.bus.emit('enemyShattered', { x: e.x, y: e.y });
    }
    // Pressure Valve: a ring of shots as it goes (it hissed and glowed first).
    const burst = allowSplit ? deathBurstBehavior(e) : null;
    if (burst) {
      for (let i = 0; i < burst.count; i++)
        this.fireEnemyShot(e, (i / burst.count) * Math.PI * 2, burst.speed, burst.color);
      this.emitAttack(e, 'deathBurst');
    }
    if (allowSplit) championDeath(this, e);
    if (def.boss) {
      // Its bells, mines and pistons go with it, and any warning it was giving.
      this.endBossHazards();
      this.floodWarning = null;
      if (this.biomeAt(this.floor).finale) {
        // The flood falls with the Undertow: its water and shots are gone at once.
        for (const s of this.shots.items) if (s.active && s.owner !== OWNER_PLAYER) this.shots.release(s);
        this.finale.hands.length = 0;
        this.finale.whirls.length = 0;
        this.finale.foam.length = 0;
        this.finale.wave = null;
        this.finale.recede(this.room.tiles);
        this.finale.rite = null;
      }
      for (const m of this.enemies.items)
        if (m.active && m !== e && m.owner === e.id && m.dying < 0) this.finishDeath(m, false);
    }
    const split = allowSplit ? splitBehavior(e) : null;
    const fodder = e.fodder;
    const x = e.x;
    const y = e.y;
    const r = e.radius;
    clearStatus(e);
    this.enemies.release(e);
    if (split) {
      const base = this.aiRng.range(0, Math.PI * 2);
      for (let i = 0; i < split.count; i++) {
        const a = base + (i / split.count) * Math.PI * 2;
        const c = this.spawnEnemy(
          split.into,
          x + Math.cos(a) * r,
          y + Math.sin(a) * r,
          this.tuning.combat.splitSpawnFreezeSteps,
        );
        if (c) {
          if (fodder) this.makeFodder(c);
          this.room.resolveCircle(c, c.radius, enemyMask(c.def));
          c.kbx = Math.cos(a) * 60;
          c.kby = Math.sin(a) * 60;
          c.kbSteps = this.tuning.combat.enemyKnockbackDecaySteps;
        }
      }
    }
  }

  // AiWorld
  fireEnemyShot(
    e: Enemy,
    angle: number,
    speedName: ShotSpeedName,
    color: EnemyShotColor | undefined,
  ): Projectile | null {
    const s = this.shots.acquire();
    if (!s) return null;
    const es = this.tuning.enemyShots;
    const speed = Math.min(es[speedName], es.maxSpeed);
    const cx = Math.cos(angle);
    const cy = Math.sin(angle);
    s.owner = e.charm > 0 ? OWNER_CHARMED : OWNER_ENEMY;
    s.shooter = e.id;
    s.weapon = 'spark';
    s.color = -1;
    s.tint = SHOT_TINTS[color ?? 'cyan'];
    s.x = s.px = e.x + cx * (e.radius * 0.6);
    s.y = s.py = e.y + cy * (e.radius * 0.6);
    s.vx = cx * speed;
    s.vy = cy * speed;
    s.radius = es.radius;
    s.damage = this.contactHalves;
    s.maxLife = s.life = es.life;
    s.z = 0;
    s.knockback = 0;
    s.blockedByObstacles = true;
    s.bounceLeft = 0;
    s.roll = 0;
    s.homing = 0;
    s.glow = false;
    s.inks = false;
    s.ringR = s.ringDR = s.ringW = 0;
    s.rewind = 0;
    s.big = false;
    s.source = e.def.name;
    this.bus.emit('shotFired', { x: s.x, y: s.y, dirX: cx, dirY: cy, owner: 'enemy' });
    return s;
  }

  rewindShot(shot: Projectile, outSteps: number, holdSteps: number): void {
    shot.rewind = 1;
    shot.rewindLeft = outSteps;
    shot.rewindHold = holdSteps;
    shot.rewindTravel = 0;
    shot.life = shot.maxLife = outSteps + holdSteps + outSteps + 2;
  }

  /** Steps between Wick's shots at his fire rate now. */
  playerFirePeriod(): number {
    return this.hz / Math.max(0.1, this.stats.fireRate);
  }

  /**
   * The Hollow Wick fires Wick's own volley back (§19): as many shots, the same spread and sideways spacing,
   * the same size, Wick's item tint, and his homing, bounces and spectral flight. Shots hurt like any enemy
   * shot (not with Wick's damage).
   */
  fireMirrorVolley(e: Enemy, angle: number, speedMult: number, color: EnemyShotColor | undefined): void {
    const lo = this.loadout;
    const specs = buildVolley(lo, this.stats, this.tuning, angle, ++this.mirrorVolleys);
    const ts = this.tuning.shots;
    const es = this.tuning.enemyShots;
    const speed = Math.min(es.maxSpeed, ts.baseSpeed * this.stats.shotSpeed * speedMult);
    const life = Math.max(
      1,
      Math.round((((this.stats.range + lo.rangeBonus) * this.room.tile) / speed) * this.hz),
    );
    const m = lo.mods;
    for (const spec of specs) {
      const shot = this.fireEnemyShot(e, spec.angle, 'normal', color);
      if (!shot) break;
      const cx = Math.cos(spec.angle);
      const cy = Math.sin(spec.angle);
      // Parallel shots sit side by side, square to the line of fire.
      shot.x = shot.px = shot.x - cy * spec.offset;
      shot.y = shot.py = shot.y + cx * spec.offset;
      shot.vx = cx * speed;
      shot.vy = cy * speed;
      shot.radius = Math.max(2, es.radius * Math.min(2, spec.sizeMult * this.shotSizeMult));
      shot.life = shot.maxLife = life;
      shot.big = spec.big;
      shot.color = lo.color;
      shot.bounceLeft = m.bounce;
      shot.blockedByObstacles = !m.spectral;
      shot.homing = m.homing ? this.tuning.finale.mirrorHomingTurn : 0;
    }
  }

  /** Who an enemy goes after (§7): a charmed one hunts the others; everyone else hunts a charmed one, then Wick. */
  targetOf(e: Enemy): AiTarget {
    const t = this.aiTarget;
    const p = this.player;
    let best: Enemy | null = null;
    let bd = Infinity;
    const wantCharmed = e.charm <= 0;
    for (const o of this.enemies.items) {
      if (!o.active || o === e || o.dying >= 0 || o.hidden || o.charm > 0 !== wantCharmed) continue;
      const d = Math.hypot(o.x - e.x, o.y - e.y);
      if (d < bd) {
        bd = d;
        best = o;
      }
    }
    if (best) {
      t.x = best.x;
      t.y = best.y;
      t.alive = true;
    } else if (e.charm > 0) {
      t.alive = false;
    } else {
      t.x = p.x;
      t.y = p.y;
      t.alive = p.state === 'alive';
    }
    return t;
  }

  emitTell(e: Enemy, kind: string): void {
    this.bus.emit('enemyTell', { id: e.id, defId: e.def.id, kind, x: e.x, y: e.y });
  }

  emitAttack(e: Enemy, kind: string): void {
    this.bus.emit('enemyAttack', { id: e.id, defId: e.def.id, kind, x: e.x, y: e.y });
  }

  emitLanded(e: Enemy): void {
    this.bus.emit('enemyLanded', { id: e.id, x: e.x, y: e.y });
  }

  pastTarget(e: Enemy, stepsAgo: number): { x: number; y: number } {
    const t = this.targetOf(e);
    const out = this.tmpPast;
    out.x = t.x;
    out.y = t.y;
    // Only Wick leaves a trail; a charmed target is used as it is now.
    if (t.x !== this.player.x || t.y !== this.player.y) return out;
    const n = Math.min(stepsAgo, this.trailN - 1, TRAIL_LEN - 1);
    if (n > 0) {
      const i = (this.trailN - 1 - n) % TRAIL_LEN;
      out.x = this.trail[i * 2]!;
      out.y = this.trail[i * 2 + 1]!;
    }
    return out;
  }

  floodEdge(side: 'N' | 'E' | 'S' | 'W'): void {
    floodEdge(this, side);
  }

  douse(e: Enemy): void {
    this.room.doused = true;
    this.room.lit.clear();
    this.roomState.lit.length = 0;
    this.bus.emit('lanternsDoused', { x: e.x, y: e.y });
  }

  /** Removes the enemy's minions (only those of `defId`, if given). */
  killMinions(e: Enemy, defId?: string): void {
    for (const m of this.enemies.items)
      if (m.active && m.owner === e.id && m.dying < 0 && (defId === undefined || m.def.id === defId)) {
        this.bus.emit('enemyVanish', { x: m.x, y: m.y, id: m.id });
        this.finishDeath(m, false);
      }
  }

  pastShootDir(stepsAgo: number): number {
    const n = Math.min(stepsAgo, this.trailN - 1, TRAIL_LEN - 1);
    if (n < 0) return 0;
    return this.shootTrail[(this.trailN - 1 - n) % TRAIL_LEN]!;
  }

  freeSpotNear(x: number, y: number, e: Enemy): { x: number; y: number } {
    const out = this.tmpPast;
    out.x = x;
    out.y = y;
    if (!this.room.circleHits(x, y, e.radius, enemyMask(e.def))) return out;
    const T = this.room.tile;
    let best = Infinity;
    for (let ty = 1; ty < this.room.rows - 1; ty++)
      for (let tx = 1; tx < this.room.cols - 1; tx++) {
        const cx = (tx + 0.5) * T;
        const cy = (ty + 0.5) * T;
        const d = Math.hypot(cx - x, cy - y);
        if (d < best && !this.room.circleHits(cx, cy, e.radius, enemyMask(e.def))) {
          best = d;
          out.x = cx;
          out.y = cy;
        }
      }
    return out;
  }

  minions(e: Enemy): number {
    let n = 0;
    for (const o of this.enemies.items) if (o.active && o.owner === e.id && o.dying < 0) n++;
    return n;
  }

  spawnMinion(e: Enemy, defId: string): Enemy | null {
    const a = this.aiRng.range(0, Math.PI * 2);
    const r = e.radius + 6;
    const at = this.freeSpotNear(e.x + Math.cos(a) * r, e.y + Math.sin(a) * r, e);
    const m = this.spawnEnemy(defId, at.x, at.y, this.tuning.combat.splitSpawnFreezeSteps);
    if (m) {
      m.owner = e.id;
      this.makeFodder(m);
    }
    return m;
  }

  /**
   * What a summoner makes keeps its listed HP (Hard's extra still counts): floor scaling toughens the summoner,
   * not its brood, or two Barnacle Clusters on a late floor would make Drips faster than a weak Wick can clear them.
   */
  private makeFodder(m: Enemy): void {
    m.fodder = true;
    m.maxHp = m.hp = this.hpFor(m.def, true);
  }

  private hpFor(def: EnemyDef, fodder: boolean): number {
    if (def.boss)
      return def.hp * (this.trial?.bossHp ?? 1) * (this.easy ? this.tuning.floorScaling.easyBossHpMult : 1);
    if (def.hp <= 1) return def.hp;
    if (fodder) return def.hp * this.difficultyHpMult;
    return def.hp * this.enemyHpScale;
  }

  // ---------------------------------------------------------------- shots

  expireShot(s: Projectile, wall: boolean): void {
    // The Glowmaw's glowing shots light the spot where they land for a while.
    if (s.glow && s.owner !== OWNER_PLAYER) {
      const steps = this.tuning.darkness.glowSpotSteps;
      if (this.lightSpots.length >= this.tuning.darkness.maxGlowSpots) this.lightSpots.shift();
      this.lightSpots.push({ x: s.x, y: s.y, t: steps, total: steps });
    }
    this.bus.emit('shotExpired', {
      x: s.x,
      y: s.y,
      vx: s.vx,
      vy: s.vy,
      wall,
      owner: s.owner === OWNER_PLAYER ? 'player' : 'enemy',
    });
    this.shots.release(s);
  }

  // ---------------------------------------------------------------- collisions

  private collide(): void {
    // Player shots vs enemies (broad phase through the spatial hash).
    this.hash.clear();
    for (const e of this.enemies.items)
      if (e.active && !e.hidden) this.hash.insert(e.poolIndex, e.x, e.y, e.radius);
    collideShots(this);
    // Charmed enemies hurt the others by touch.
    for (const c of this.enemies.items) {
      if (!c.active || c.charm <= 0 || c.dying >= 0 || c.charmHitCd > 0) continue;
      for (const e of this.enemies.items) {
        if (!e.active || e === c || e.charm > 0 || e.dying >= 0) continue;
        if (!circlesOverlap(c.x, c.y, c.radius, e.x, e.y, e.radius)) continue;
        c.charmHitCd = this.tuning.status.charm.contactCooldownSteps;
        this.dealDamage(
          e,
          this.tuning.status.charm.contactDamage * this.fixedDamageScale,
          e.x - c.x,
          e.y - c.y,
          0,
        );
        break;
      }
    }
    this.collideFlame();
    if (this.twin && this.twin.state === 'alive') this.asTwin(() => this.collideFlame());
  }

  /** Enemy shots, touching enemies and hazards against the flame in `player`. */
  private collideFlame(): void {
    const p = this.player;
    if (p.state !== 'alive') return;
    // Enemy shots vs player.
    for (const s of this.shots.items) {
      if (!s.active || s.owner !== OWNER_ENEMY) continue;
      if (!circlesOverlap(s.x, s.y, s.radius, p.x, p.y, p.radius)) continue;
      if (this.hurtPlayer(s.damage, s.source, s.x - s.vx, s.y - s.vy)) {
        this.bus.emit('shotHit', { x: s.x, y: s.y, damage: s.damage, owner: 'enemy' });
        this.shots.release(s);
      } else if (p.invuln > 0 || this.god) {
        // Shots that hit an invulnerable Wick still break, so you can see what happened.
        this.bus.emit('shotHit', { x: s.x, y: s.y, damage: 0, owner: 'enemy' });
        this.shots.release(s);
      }
    }
    // Contact damage.
    for (const e of this.enemies.items) {
      if (!e.active || e.dying >= 0 || e.hidden || e.freeze > 0 || e.airborne || isHeld(e) || e.charm > 0)
        continue;
      if (!circlesOverlap(e.x, e.y, e.radius, p.x, p.y, p.radius)) continue;
      this.hurtPlayer(this.contactHalves, e.def.name, e.x, e.y);
    }
    // The second flame meets the room's spikes, pistons and steam here (the first does in updateTerrain).
    if (this.twinPhase) hazardsHurt(this);
  }

  /** Runs `fn` with The Pair's second flame in `player`, then puts the first back. */
  asTwin<T>(fn: () => T): T {
    const main = this.player;
    const twin = this.twin;
    if (!twin || this.twinPhase) return fn();
    this.player = twin;
    this.twinPhase = true;
    try {
      return fn();
    } finally {
      this.player = main;
      this.twinPhase = false;
    }
  }

  /**
   * Damages an enemy from any source: flash, knockback along (dirX, dirY) scaled to `knock` px/s
   * (bosses resist), events, big-hit stop and death.
   */
  dealDamage(e: Enemy, dmg: number, dirX: number, dirY: number, knock: number): void {
    if (!e.active || e.dying >= 0 || e.hidden || dmg <= 0) return;
    // The Lantern rite shields the Undertow whatever state it's in (stunned, scared, frozen).
    if (e.invuln > 0 || this.finale.shields(e.id)) {
      this.bus.emit('shotBlocked', { x: e.x, y: e.y });
      return;
    }
    const tc = this.tuning.combat;
    dmg *= e.takenMult;
    e.hp -= dmg;
    championHit(this, e);
    this.checkBossPhase(e);
    e.flash = tc.enemyFlashSteps;
    if (knock > 0 && !e.def.anchored && !e.airborne) {
      const len = Math.hypot(dirX, dirY) || 1;
      const k = knock * (e.def.boss ? 1 - this.tuning.shots.bossKnockbackResist : 1);
      e.kbx = (dirX / len) * k;
      e.kby = (dirY / len) * k;
      e.kbSteps = tc.enemyKnockbackDecaySteps;
    }
    this.bus.emit('enemyHurt', {
      id: e.id,
      defId: e.def.id,
      x: e.x,
      y: e.y,
      damage: dmg,
      hp: e.hp,
      maxHp: e.maxHp,
    });
    if (!e.def.boss && dmg >= tc.bigHitThreshold * e.maxHp) this.requestHitStop(tc.bigHitStopSteps);
    if (e.hp <= 0) this.killEnemy(e);
  }

  /**
   * A boss dropped below its next phase's HP line (§19): hit-stop, a flash, and a short pause in which it
   * can't be hurt or attack; then the new phase's attacks.
   */
  private checkBossPhase(e: Enemy): void {
    const next = e.def.phases?.[e.phase];
    if (!next || e.hp <= 0 || e.hp >= e.maxHp * next.below) return;
    const tb = this.tuning.bosses;
    e.phase++;
    // A warning for an attack the old phase won't make now goes with it, and so do its look-alikes.
    for (const b of e.behaviors) if (b.kind === 'decoys') this.killMinions(e, b.into);
    e.behaviors = next.behaviors;
    this.finale.wave = null;
    this.finale.riseWarning = null;
    this.floodWarning = null;
    // A boss caught mid-fade, mid-burrow or mid-jump starts the new phase whole and on the ground.
    e.fade = 1;
    e.hidden = false;
    e.airborne = false;
    e.hasMark = false;
    e.z = 0;
    this.room.resolveCircle(e, e.radius, enemyMask(e.def));
    aiInit(e, this);
    e.busy = 0;
    e.tell = '';
    e.tellProgress = 0;
    e.invuln = tb.phasePauseSteps;
    e.freeze = e.freezeTotal = tb.phasePauseSteps;
    e.kbSteps = 0;
    this.endBossHazards();
    this.requestHitStop(tb.phaseHitStopSteps);
    this.bus.emit('bossPhase', { id: e.id, x: e.x, y: e.y, phase: e.phase + 1 });
  }

  /** Takes away the pistons a boss raised (its phase ended, or it died). */
  private endBossHazards(): void {
    if (this.hazards.some((h) => h.manual)) this.hazards = this.hazards.filter((h) => !h.manual);
  }

  addBossPiston(tx: number, ty: number): Hazard {
    const T = this.room.tile;
    const h: Hazard = {
      kind: 'piston',
      tx,
      ty,
      x: (tx + 0.5) * T,
      y: (ty + 0.5) * T,
      t: 0,
      period: this.tuning.hazards.piston.periodSteps,
      manual: true,
      cue: 0,
    };
    this.hazards.push(h);
    return h;
  }

  cuePiston(h: Hazard): void {
    cuePiston(this, h);
  }

  /** Ripples over a band of the floor (x0..x1 px) that's about to flood. */
  setFloodWarning(x0: number, x1: number, steps: number, total = steps): void {
    this.floodWarning = { x0, x1, steps, total };
  }

  /** Floods every floor tile whose centre is in x0..x1 (px) for `steps`. */
  flood(x0: number, x1: number, steps: number): void {
    const room = this.room;
    const T = room.tile;
    this.floodWarning = null;
    for (let ty = 1; ty < room.rows - 1; ty++)
      for (let tx = 1; tx < room.cols - 1; tx++) {
        const cx = (tx + 0.5) * T;
        if (cx < x0 || cx > x1 || room.at(tx, ty) !== TILE_FLOOR) continue;
        room.wet[ty * room.cols + tx] = steps;
      }
  }

  /** Applies a status effect (debug and tests; shots roll their own). */
  applyStatus(e: Enemy, kind: StatusKind, seconds = 0): boolean {
    return applyStatus(this, e, kind, seconds, {
      shardDamage: this.stats.damage * this.tuning.shotFx.shardDamageMult,
    });
  }

  addArea(
    kind: AreaKind,
    x: number,
    y: number,
    radius: number,
    steps: number,
    damage: number,
    tick: number,
    slowSeconds: number,
  ): Area | null {
    return addArea(this, kind, x, y, radius, steps, damage, tick, slowSeconds);
  }

  /** Adds active-item charge: room charges, or seconds for timed items. */
  chargeActive(n: number): number {
    return addCharge(this, n);
  }

  /** Puts a pickup down where Wick stands, still, and already "touched" so it stays until he steps off. */
  putDown(defId: string, x: number, y: number): void {
    const pk = this.spawnPickup(defId, x, y, { still: true });
    if (pk) pk.touching = true;
  }

  /** Does the map show this room as visited? (Fogwater forgets rooms until Wick walks back in.) */
  onMap(index: number): boolean {
    return !!this.roomStates[index]?.visited && !this.mapForgotten.has(index);
  }

  /** Fogwater: the map forgets every room but this one, and what cards showed. Held items still show theirs. */
  forgetMap(): void {
    for (const r of this.layout.rooms) if (r.index !== this.roomIndex) this.mapForgotten.add(r.index);
    this.floorRevealed = false;
    this.applyMapReveal();
    this.bus.emit('mapForgotten', {});
  }

  /** Tick: the whole floor (not the secret rooms) shows on the map. */
  revealFloor(): void {
    this.floorRevealed = true;
    this.applyMapReveal();
    this.bus.emit('mapRevealed', {});
  }

  /** Mothkin's wings, or Feather Tea for this room. */
  get canFly(): boolean {
    return this.perks.has('flight') || this.roomFlight || this.rules.has('flight');
  }

  /** Votive Glass: the first hit in this room is blocked (1 while it's up). */
  get roomShieldUp(): boolean {
    return this.roomShield > 0;
  }

  /** Moves Wick to another room of this floor at once (actives, chests). */
  teleportTo(index: number): void {
    this.enterRoom(index, null);
  }

  /** Is a hidden room open to Wick (its wall opened)? */
  isRevealed(index: number): boolean {
    const fr = this.layout.rooms[index];
    if (!fr) return false;
    if (!fr.hidden) return true;
    return fr.links.some((n) => n >= 0 && this.openedLinks.has(linkKey(index, n)));
  }

  killPlayer(source: string): void {
    const p = this.player;
    if (p.state !== 'alive') return;
    p.state = 'dying';
    p.deathTimer = this.tuning.player.deathSteps;
    p.cause = source;
    this.bus.emit('playerDied', { source, x: p.x, y: p.y });
  }

  /** Returns true if damage was applied. */
  hurtPlayer(halves: number, source: string, sx: number, sy: number): boolean {
    const p = this.player;
    if (p.state !== 'alive' || p.invuln > 0 || this.god) return false;
    if (
      (this.perks.has('blastImmune') || this.rules.has('flareImmune')) &&
      (source === 'Flare' || source === 'Fire')
    )
      return false;
    const ctx = this.hooks.run('onPlayerHurt', { halves, source, cancel: false });
    if (ctx.cancel || ctx.halves <= 0) return false;
    if (this.floorShield > 0) {
      // Wax Seal: this hit is ignored, with the usual moment of safety after it.
      this.floorShield--;
      p.invuln = this.tuning.player.invulnSteps;
      this.bus.emit('sealBroke', { x: p.x, y: p.y });
      return false;
    }
    halves = ctx.halves;
    const tp = this.tuning.player;
    const { losses } = p.health.damage(halves);
    p.invuln = tp.invulnSteps;
    let dx = p.x - sx;
    let dy = p.y - sy;
    const len = Math.hypot(dx, dy);
    if (len < 1e-3) {
      dx = -(DIR_X[p.facing] ?? 0);
      dy = -(DIR_Y[p.facing] ?? 1);
    } else {
      dx /= len;
      dy /= len;
    }
    p.kbx = dx * tp.knockbackImpulse;
    p.kby = dy * tp.knockbackImpulse;
    p.kbSteps = tp.knockbackDecaySteps;
    this.requestHitStop(this.tuning.combat.playerHurtHitStopSteps);
    this.bus.emit('playerHurt', {
      x: p.x,
      y: p.y,
      halves,
      hpHalves: p.health.totalHalves,
      source,
      twin: this.twinPhase,
    });
    // Soot: every hurt leaves a flare behind.
    if (this.rules.has('flareWhenHurt')) this.inventory.add('flares', 1);
    this.floorHits++;
    if (!this.roomHurt) {
      this.roomHurt = 1;
      if (this.inventory.items.some((i) => i.statsWhen?.length)) this.recalcStats();
    }
    if (this.roomIndex === this.layout.bossIndex && !this.roomState.cleared) this.bossHit = true;
    // Only now that the hit has landed: Grudge Coal, Sooty Lungs and Cinder Tithe answer it.
    this.hooks.run('onPlayerDamaged', { halves, source });
    for (const loss of losses) this.heartBurst(loss);
    if (p.health.isDead) this.killPlayer(source);
    return true;
  }

  // ---------------------------------------------------------------- floors and rooms

  get difficulty(): Difficulty {
    return this.hard ? 'hard' : this.easy ? 'easy' : 'normal';
  }

  /** Enemy health for the difficulty (bosses aside). */
  get difficultyHpMult(): number {
    const fs = this.tuning.floorScaling;
    return this.hard ? fs.hardHpMult : this.easy ? fs.easyHpMult : 1;
  }

  /** Hard mode: 10% fewer pickups from kills and room clears (§24). Easy: 20% more. */
  get pickupMult(): number {
    const m = this.tuning.modes;
    return this.hard ? m.hardPickupMult : this.easy ? m.easyPickupMult : 1;
  }

  /**
   * Damage that doesn't come from Wick's own shots (flares, familiars, fire, blasts, item effects) is a set number.
   * It grows by floor so it keeps up with enemy health as it did before the health retune (floorScaling.fixedDamage).
   */
  get fixedDamageScale(): number {
    const list = this.tuning.floorScaling.fixedDamage;
    return list[Math.min(this.floor, list.length) - 1] ?? 1;
  }

  get enemyHpScale(): number {
    const fs = this.tuning.floorScaling;
    const list = fs.enemyHp;
    return (list[Math.min(this.floor, list.length) - 1] ?? 1) * this.difficultyHpMult;
  }

  /** Generates the floor's layout (a one-room stand-in for tests). Doesn't enter a room. */
  private loadFloor(floor: number): void {
    // A treasure room left unvisited on the floor just finished raises the Observatory's chance (§15).
    if (this.layout && !this.testRoom) {
      const sr = this.tuning.specialRooms;
      const t = this.layout.rooms.find((r) => r.type === 'treasure');
      if (t && !this.roomStates[t.index]?.visited)
        this.observatoryChance = Math.min(sr.observatoryMax, this.observatoryChance + sr.observatoryPerSkip);
    }
    this.floor = floor;
    this.alcovePenalty = 0;
    this.alcoveRolled = false;
    this.floorHits = 0;
    this.bossHit = false;
    this.doubledSecond = false;
    this.doubledBossId = null;
    this.omen = this.testRoom
      ? this.debugOmen
      : (this.debugOmen ?? (this.tutorial ? null : pickOmen(this, floor)));
    if (this.omen?.oddFloorsOnly && floor % 2 === 0) this.omen = null;
    // Dark Hours: its omen on every floor but the finale.
    const trialOmen = this.trial?.omen ? this.data.omens.find((o) => o.id === this.trial!.omen) : undefined;
    if (trialOmen && !this.biomeAt(floor).finale) this.omen = trialOmen;
    this.roomHistory = [];
    this.rng.reseedFloor(floor);
    this.layout = this.testRoom
      ? this.testLayout(this.testRoom)
      : this.tutorial
        ? tutorialLayout(this.seed, this.data)
        : generateFloor(
            this.rng,
            floor,
            this.data,
            { observatory: this.observatoryChance, ...this.debugChances },
            this.omen?.id === 'doubled_floor' ? this.tuning.omens.doubledRoomsMult : 1,
            this.difficulty,
            this.branches,
          );
    this.roomStates = this.layout.rooms.map(() => this.freshRoomState());
    this.roomIndex = this.layout.startIndex;
    this.trapdoorTimer = -1;
    this.openedLinks.clear();
    this.unlockedLinks.clear();
    this.inventory.goldenFlare = false;
    this.inventory.goldenKey = false;
    this.floorRevealed = false;
    this.mapForgotten.clear();
    this.applyMapReveal();
  }

  private testLayout(templateId: string): FloorLayout {
    if (!this.data.templates.has(templateId)) throw new Error(`Unknown room template ${templateId}`);
    const W = this.tuning.floorGen.gridWidth;
    const H = this.tuning.floorGen.gridHeight;
    const cx = Math.floor(W / 2);
    const cy = Math.floor(H / 2);
    const grid = new Int16Array(W * H).fill(-1);
    const tpl = this.data.templates.get(templateId)!;
    const { cw, ch } = shapeCells(tpl.shape);
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) grid[(cy + y) * W + cx + x] = 0;
    const room: FloorRoom = {
      index: 0,
      cx,
      cy,
      shape: tpl.shape,
      cw,
      ch,
      type: 'ordinary',
      door: 'normal',
      hidden: false,
      templateId,
      distance: 0,
      links: doorSlots(tpl.shape).map(() => -1),
      spawns: [],
    };
    return {
      seed: this.seed,
      floor: this.floor,
      biome: this.biomeAt(this.floor).id,
      width: W,
      height: H,
      grid,
      rooms: [room],
      startIndex: 0,
      bossIndex: -1,
      attempts: 0,
    };
  }

  private emitFloorStarted(): void {
    const b = this.biomeAt(this.floor);
    // The whisper has its own little stream, so it never moves gameplay randomness.
    // The first floor of a run says what the run is for (§2) instead.
    const lines = this.data.whispers;
    const whisper =
      this.floor === 1 && !this.tutorial
        ? this.data.story.goal
        : (lines[Rng.fromString(`${this.seed}|whisper|${this.floor}`).int(0, lines.length - 1)] ?? '');
    this.floorInfo = {
      floor: this.floor,
      seed: this.seed,
      biome: b.id,
      name: this.floorName(),
      whisper,
      omen: this.omen?.name ?? '',
    };
    this.bus.emit('floorStarted', this.floorInfo);
    // Charms that pay out each floor: Spare Fuse, Ember Locket, Wax Seal.
    const inv = this.inventory;
    const flares = inv.perk('floorFlares');
    if (flares > 0) inv.add('flares', flares);
    const below = inv.perk('floorEmberBelow');
    if (below > 0 && this.player.health.emberHalves < below * 2) this.player.health.addEmber(2);
    this.floorShield = inv.perk('floorShield');
    this.hooks.run('onFloorStart', { floor: this.floor });
  }

  /**
   * Makes `index` the live room. `entrySide` is the side of the new room Wick comes in through
   * (null: placed in the middle, for the start room and debug jumps).
   */
  enterRoom(index: number, entrySlot: number | null): void {
    this.entrySlot = entrySlot;
    const fr = this.layout.rooms[index];
    if (!fr) throw new Error(`No room ${index} on this floor`);
    if (!this.data.templates.get(fr.templateId)) throw new Error(`Room ${index} has no template`);
    // The room being left keeps its pickups for when Wick comes back.
    if (this.room) this.stashPickups();
    // Save-and-quit: the run as it stands, just before this room is built.
    this.pendingCheckpoint = {
      room: index,
      slot: entrySlot,
      trailPending: this.inPlayerPhase,
      shoot: this.stepShoot,
      before: this.capturePersistent(),
    };
    this.roomIndex = index;
    this.room = this.buildRoom(fr);
    // Nothing else follows Wick between rooms.
    for (const e of this.enemies.items) if (e.active) this.enemies.release(e);
    for (const s of this.shots.items) if (s.active) this.shots.release(s);
    this.flares.length = 0;
    this.blasts.length = 0;
    this.floodWarning = null;
    this.lightSpots.length = 0;
    const gl = this.data.templates.get(fr.templateId)?.objects.find((o) => o.type === 'greatLantern');
    this.finale.reset(gl ? { x: (gl.tx + 1.5) * this.room.tile, y: (gl.ty + 1.5) * this.room.tile } : null);
    this.hazards = buildHazards(this);
    this.beams.length = 0;
    this.areas.length = 0;
    this.trapdoorTimer = -1;
    this.onTrapdoor = false;
    this.onHatch = false;
    this.player.charge = 0;
    this.player.dash = 0;
    this.roomFlight = false;
    this.timeStop = 0;
    this.mapForgotten.delete(index);
    this.soleX = this.soleY = NaN;
    if (this.tempStats.length || this.roomHurt) {
      this.tempStats.length = 0;
      this.roomHurt = 0;
      this.recalcStats();
    }

    const p = this.player;
    const T = this.tuning.tileSize;
    if (entrySlot !== null) {
      // Just inside the doorway, clear of the wall, keeping some of the walk-in speed.
      const d = this.room.slotTile(entrySlot);
      const side = this.room.slots[entrySlot]!.side;
      p.x = (d.tx + 0.5) * T - SIDE_DX[side] * (T + 2);
      p.y = (d.ty + 0.5) * T - SIDE_DY[side] * (T + 2);
      p.vx *= this.tuning.rooms.entryMomentum;
      p.vy *= this.tuning.rooms.entryMomentum;
    } else {
      this.placeNear((this.room.cols - 1) >> 1, (this.room.rows - 1) >> 1, p);
      p.vx = p.vy = 0;
    }
    p.kbSteps = 0;
    p.px = p.x;
    p.py = p.y;
    if (this.twin) placeTwin(this);
    regroupFamiliars(this);
    // Arriving on an open trapdoor (a debug jump lands in the middle) doesn't count as stepping onto it.
    this.onTrapdoor = this.isOnTrapdoor();
    this.onHatch = this.isOnHatch();

    const state = this.roomStates[index]!;
    const firstVisit = !state.visited;
    state.visited = true;
    const h = p.health;
    this.roomHistory.push({
      index,
      hearts: h.snapshot(),
      ...(this.twin ? { twinHearts: this.twin.health.snapshot() } : {}),
    });
    if (this.roomHistory.length > this.tuning.actives.roomHistoryMax) this.roomHistory.shift();
    let boss: EnemyDef | null = null;
    if (!state.cleared) {
      const placed: { x: number; y: number }[] = [];
      // Doubled Floor: once the second boss has come, it is the one waiting here (the first stays beaten).
      // The same for the Keeper of Hours or the Hollow Wick, once the Undertow has fallen (Second Wick).
      const atBoss = index === this.layout.bossIndex;
      const second = !atBoss
        ? null
        : this.doubledSecond
          ? this.doubledBossId
          : this.finalePath
            ? FINALE_BOSSES[this.finalePath]
            : null;
      if (second) {
        const def = this.spawnSecondBoss(second);
        if (def) {
          boss = def;
          placed.push({ x: 0, y: 0 });
        }
      }
      for (const sp of second ? [] : fr.spawns) {
        this.room.tileCenter(sp.tx + 1, sp.ty + 1, this.tmpPos);
        this.findSpawnSpot(
          this.tmpPos.x,
          this.tmpPos.y,
          placed,
          this.tmpPos,
          this.data.enemies.get(sp.enemy),
        );
        placed.push({ x: this.tmpPos.x, y: this.tmpPos.y });
        const e = this.spawnEnemy(
          sp.enemy,
          this.tmpPos.x,
          this.tmpPos.y,
          this.tuning.combat.spawnFreezeSteps,
        );
        if (e && sp.champion) makeChampion(this, e, sp.champion);
        if (e?.def.boss) boss = e.def;
      }
      if (fr.waves?.length) {
        // A challenge room: (re)start the current wave. Coming back mid-fight replays the wave Wick left.
        const w = Math.max(0, state.wave - 1);
        state.wave = w + 1;
        this.spawnWave(fr.waves[w]!);
        this.waveTimer = -1;
        placed.push({ x: 0, y: 0 });
      }
      if (placed.length === 0) state.cleared = true;
    }
    if (fr.type === 'observatory') this.observatoryChance = this.tuning.specialRooms.observatoryBase;
    this.room.setDoorsOpen(state.cleared);
    this.restoreRoomContents(fr, state);
    this.markArrivalTouches();
    this.room.trapdoorOpen = state.cleared && index === this.layout.bossIndex && this.room.trapdoor !== null;
    this.bus.emit('roomEntered', { index, type: fr.type, firstVisit });
    this.hooks.run('onRoomEnter', { index, first: firstVisit });
    if (!state.cleared) this.bus.emit('doorsChanged', { open: false });
    if (boss) {
      this.bossDef = boss;
      this.startCutscene('bossIntro', this.tuning.rooms.bossIntroSteps);
    }
  }

  /** A dash can't end here (a pit, or the finale's deep water), so it runs on. */
  private dashRunsOn(x: number, y: number): boolean {
    const t = this.room.tileAtPoint(x, y);
    return t === TILE_PIT || t === TILE_DEEP;
  }

  /** Puts a point on the open floor tile nearest (tx, ty). */
  placeNear(tx: number, ty: number, out: { x: number; y: number }): void {
    // Only floor that can be walked to from a door, so a jump never drops Wick in a pocket walled off by rocks
    // and crates (a character whose shots can't break crates would be stuck there).
    const room = this.room;
    const reach = new Uint8Array(room.cols * room.rows);
    const queue: number[] = [];
    for (const d of room.doors) {
      const t = room.slotTile(d.slot);
      const side = room.slots[d.slot]!.side;
      const ix = t.tx - SIDE_DX[side];
      const iy = t.ty - SIDE_DY[side];
      if (room.isOpenFloor(ix, iy) && !reach[iy * room.cols + ix]) {
        reach[iy * room.cols + ix] = 1;
        queue.push(iy * room.cols + ix);
      }
    }
    for (let h = 0; h < queue.length; h++) {
      const i = queue[h]!;
      const x = i % room.cols;
      const y = (i - x) / room.cols;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const j = (y + dy) * room.cols + x + dx;
        if (reach[j] || !room.isOpenFloor(x + dx, y + dy)) continue;
        reach[j] = 1;
        queue.push(j);
      }
    }
    const any = queue.length > 0;
    let best = Infinity;
    for (let y = 1; y < this.room.rows - 1; y++) {
      for (let x = 1; x < this.room.cols - 1; x++) {
        if (!this.room.isOpenFloor(x, y) || (any && !reach[y * room.cols + x])) continue;
        const d = (x - tx) ** 2 + (y - ty) ** 2;
        if (d < best) {
          best = d;
          this.room.tileCenter(x, y, out);
        }
      }
    }
  }

  /** Nudges Wick toward the middle of a door he's walking at, so doorways never snag. */
  private doorLaneAssist(mx: number, my: number): void {
    const room = this.room;
    if (!room.doorsOpen) return;
    const p = this.player;
    const T = room.tile;
    const step = this.tuning.rooms.doorLaneAssist / this.hz;
    for (const d of room.doors) {
      const side = d.side;
      if (mx * SIDE_DX[side] + my * SIDE_DY[side] < this.tuning.rooms.doorPushThreshold) continue;
      const t = room.slotTile(d.slot);
      const cx = (t.tx + 0.5) * T;
      const cy = (t.ty + 0.5) * T;
      if (side === 'N' || side === 'S') {
        if (Math.abs(p.y - cy) > T * 2 || Math.abs(p.x - cx) > T) continue;
        p.x += Math.max(-step, Math.min(step, cx - p.x));
      } else {
        if (Math.abs(p.x - cx) > T * 2 || Math.abs(p.y - cy) > T) continue;
        p.y += Math.max(-step, Math.min(step, cy - p.y));
      }
    }
  }

  /** Walks through an open door Wick is pushing into. Returns true if the room changed. */
  private checkDoors(mx: number, my: number): boolean {
    const p = this.player;
    const room = this.room;
    if (this.lockedNotice > 0) this.lockedNotice--;
    if (p.state !== 'alive' || !room.doorsOpen) return false;
    const T = room.tile;
    for (const d of room.doors) {
      const side = d.side;
      if (mx * SIDE_DX[side] + my * SIDE_DY[side] < this.tuning.rooms.doorPushThreshold) continue;
      if (d.locked) {
        this.tryUnlock(d.slot);
        continue;
      }
      if (!room.inDoorLane(p, d.slot)) continue;
      // How far Wick's centre is past the wall's inner face (negative: still inside the room).
      const past =
        side === 'N'
          ? T - p.y
          : side === 'S'
            ? p.y - (room.height - T)
            : side === 'W'
              ? T - p.x
              : p.x - (room.width - T);
      if (past < -p.radius - 0.5) continue;
      const fr = this.currentRoom;
      const to = fr.links[d.slot] ?? -1;
      if (to < 0) continue;
      if (this.challengeBarred(to)) {
        if (this.lockedNotice === 0) this.bus.emit('doorBarred', { side, reason: 'full health' });
        this.lockedNotice = this.tuning.rooms.lockedNoticeSteps;
        continue;
      }
      // Restless Doors (§17): sometimes another of this room's doors is the one Wick comes out of.
      const slot = this.omen?.id === 'restless_doors' ? restlessSlot(this, d.slot) : d.slot;
      if (slot !== d.slot) {
        const toRoom = fr.links[slot]!;
        this.bus.emit('omenRedirect', { from: to, to: toRoom });
        const from = this.roomIndex;
        this.startCutscene('transition', this.tuning.rooms.transitionSteps);
        this.bus.emit('roomTransition', {
          from,
          to: toRoom,
          side: this.room.slots[slot]!.side,
          slot,
          steps: this.tuning.rooms.transitionSteps,
        });
        this.enterRoom(toRoom, entrySlot(this.layout, fr, slot, this.layout.rooms[toRoom]!));
        return true;
      }
      const from = this.roomIndex;
      this.startCutscene('transition', this.tuning.rooms.transitionSteps);
      this.bus.emit('roomTransition', {
        from,
        to,
        side,
        slot: d.slot,
        steps: this.tuning.rooms.transitionSteps,
      });
      this.enterRoom(to, entrySlot(this.layout, fr, d.slot, this.layout.rooms[to]!));
      return true;
    }
    return false;
  }

  /**
   * A challenge room's door opens only at full health (§15): every wax heart full, or, with no wax hearts, every
   * heart slot taken. Once the challenge is won it's an ordinary door.
   */
  challengeBarred(to: number): boolean {
    const r = this.layout.rooms[to];
    if (!r || r.type !== 'challenge' || this.roomStates[to]?.cleared) return false;
    const h = this.player.health;
    return h.waxContainers > 0 ? h.waxHalves < h.waxContainers * 2 : !h.isFull;
  }

  /** Is one of Wick's shots touching (x, y)? It's used up if so. */
  private shotHits(x: number, y: number, r: number): boolean {
    for (const s of this.shots.items) {
      if (!s.active || s.owner !== OWNER_PLAYER) continue;
      if (Math.hypot(s.x - x, s.y - y) >= r + s.radius) continue;
      this.shots.release(s);
      return true;
    }
    return false;
  }

  /** Doubled Floor: the next floor's main boss enters the cleared boss room. Returns false if there's none. */
  private callSecondBoss(): boolean {
    const next = this.biomeAt(this.floor + 1);
    if (next.finale || !next.bosses.length) return false;
    const id = next.bosses[this.dropRng.int(0, next.bosses.length - 1)]!;
    const def = this.spawnSecondBoss(id);
    if (!def) return false;
    this.doubledSecond = true;
    this.doubledBossId = id;
    // A second fight with its own reward.
    this.roomState.rewarded = false;
    this.startAmbush();
    this.bossDef = def;
    this.startCutscene('bossIntro', this.tuning.rooms.bossIntroSteps);
    return true;
  }

  /** §19: the alternate finale this run has earned and this save has opened, if any. */
  finalePathDue(): FinalePath | null {
    if (this.debugPath !== undefined) return this.debugPath;
    const f = this.tuning.finale;
    if (this.grace >= f.keeperGrace && this.debt === 0 && !this.locked.has('path:keeper')) return 'keeper';
    if (this.debt >= f.hollowDebt && !this.locked.has('path:hollow')) return 'hollow';
    return null;
  }

  /** The Keeper of Hours or the Hollow Wick rises where the Undertow fell. */
  private callFinaleBoss(path: FinalePath): boolean {
    const def = this.spawnSecondBoss(FINALE_BOSSES[path]);
    if (!def) return false;
    this.finalePath = path;
    this.startAmbush();
    this.bossDef = def;
    this.startCutscene('bossIntro', this.tuning.rooms.bossIntroSteps);
    return true;
  }

  /** Puts the Doubled Floor's second boss on the boss spot. Returns its def (null if it doesn't exist). */
  private spawnSecondBoss(id: string): EnemyDef | null {
    const def = this.data.enemies.get(id);
    if (!def) return null;
    const at = this.templatePoints('boss')[0] ?? this.roomCenter();
    this.findSpawnSpot(at.x, at.y, [], this.tmpPos, def);
    this.spawnEnemy(id, this.tmpPos.x, this.tmpPos.y, this.tuning.combat.spawnFreezeSteps);
    return def;
  }

  /** One challenge wave, spread around the room away from Wick. */
  private spawnWave(ids: readonly string[]): void {
    const room = this.room;
    const T = room.tile;
    const anchors = [
      [2, 2],
      [room.cols - 3, 2],
      [2, room.rows - 3],
      [room.cols - 3, room.rows - 3],
      [room.cols >> 1, 2],
      [room.cols >> 1, room.rows - 3],
    ];
    const taken: { x: number; y: number }[] = [];
    ids.forEach((id, i) => {
      const [tx, ty] = anchors[i % anchors.length]!;
      this.findSpawnSpot((tx! + 0.5) * T, (ty! + 0.5) * T, taken, this.tmpPos, this.data.enemies.get(id));
      taken.push({ x: this.tmpPos.x, y: this.tmpPos.y });
      this.spawnEnemy(id, this.tmpPos.x, this.tmpPos.y, this.tuning.combat.spawnFreezeSteps);
    });
    this.bus.emit('challengeWave', { wave: this.roomState.wave, of: this.currentRoom.waves?.length ?? 0 });
  }

  /** Drops through an open trapdoor Wick steps onto. Returns true if the floor changed or the run ended. */
  private checkTrapdoor(): boolean {
    const room = this.room;
    const p = this.player;
    if (!room.trapdoorOpen || !room.trapdoor || p.state !== 'alive') return false;
    const onHatch = this.isOnHatch();
    const hatchEntered = onHatch && !this.onHatch;
    this.onHatch = onHatch;
    if (hatchEntered) {
      this.descend(room.hatch!.biome);
      return true;
    }
    const on = this.isOnTrapdoor();
    const entering = on && !this.onTrapdoor;
    this.onTrapdoor = on;
    if (!entering) return false;
    this.descend();
    return true;
  }

  private isOnTrapdoor(): boolean {
    return this.isOnTile(this.room.trapdoor);
  }

  private isOnHatch(): boolean {
    return this.isOnTile(this.room.hatch);
  }

  private isOnTile(t: { tx: number; ty: number } | null): boolean {
    if (!t) return false;
    const T = this.room.tile;
    const r = T * this.tuning.rooms.trapdoorTriggerRadius;
    return Math.hypot(this.player.x - (t.tx + 0.5) * T, this.player.y - (t.ty + 0.5) * T) < r;
  }

  /**
   * The hatch to an alternate path beside the boss room's trapdoor: the first branch that starts on the next
   * floor, takes the place of that floor's biome and this save has opened. It sits three or four tiles to a
   * side of the trapdoor (or above or below it) on plain floor, clear of the template's objects. Null if none.
   */
  private findHatch(room: Room): { tx: number; ty: number; biome: string } | null {
    const t = room.trapdoor;
    if (!t || this.tutorial || this.testRoom) return null;
    const main = biomeForFloor(this.data, this.floor + 1);
    if (main.finale) return null;
    const b = branchesAfter(this.data, this.floor).find(
      (x) => x.branchOf === main.id && !this.locked.has(`biome:${x.id}`),
    );
    if (!b) return null;
    const taken = new Set(room.template.objects.map((o) => `${o.tx + 1},${o.ty + 1}`));
    // Each offset is tried to the right and left, then below and above (tuning numbers can't be negative).
    for (const [ox, oy] of this.tuning.rooms.hatchOffsets as unknown as [number, number][])
      for (const [sx, sy] of [
        [1, 1],
        [-1, 1],
        [1, -1],
        [-1, -1],
      ] as const) {
        const tx = t.tx + ox * sx;
        const ty = t.ty + oy * sy;
        if (tx < 2 || ty < 2 || tx > room.cols - 3 || ty > room.rows - 3) continue;
        if (room.at(tx, ty) !== TILE_FLOOR || taken.has(`${tx},${ty}`)) continue;
        return { tx, ty, biome: b.id };
      }
    return null;
  }

  private descend(branch?: string): void {
    if (branch && !this.branches.includes(branch)) this.branches.push(branch);
    this.bus.emit('trapdoorEntered', { floor: this.floor, branch: branch ?? null });
    if (this.tutorial) {
      this.endRun(false, '', 'tutorial');
      return;
    }
    if (this.floor >= this.tuning.rooms.finaleFloor) {
      this.endRun(true, '', this.finalePath ?? 'undertow');
      return;
    }
    // Doubled Floor merged this floor with the next: the trapdoor skips it.
    const next = this.floor + (this.omen?.id === 'doubled_floor' && this.doubledSecond ? 2 : 1);
    const to = next > this.tuning.rooms.lastFloor ? this.tuning.rooms.finaleFloor : next;
    if (this.isFloorLocked(to)) {
      this.endRun(false, '', 'blocked');
      return;
    }
    this.goToFloor(to);
  }

  /** §23: a floor this save hasn't opened yet (its biome, or the finale). */
  isFloorLocked(floor: number): boolean {
    const b = this.biomeAt(floor);
    return this.locked.has(b.finale ? 'finale' : `biome:${b.id}`);
  }

  /** Ends the run: 'death', 'undertow' (won), 'blocked' (the way down is closed), later the alternate finales. */
  endRun(won: boolean, cause: string, ending: string): void {
    this.over = true;
    this.won = won;
    this.bus.emit('runEnded', {
      won,
      cause,
      ending,
      steps: this.runSteps,
      floor: this.floor,
      kills: this.kills,
    });
  }

  private goToFloor(floor: number): void {
    // Pickups left behind stay on the old floor.
    this.pickups.releaseAll();
    this.loadFloor(floor);
    this.startCutscene('floorCard', this.tuning.rooms.floorCardSteps);
    this.emitFloorStarted();
    this.enterRoom(this.layout.startIndex, null);
  }

  /** Room-clear and trapdoor bookkeeping, once per simulated step. */
  private updateRoom(): void {
    const state = this.roomState;
    const waves = this.currentRoom.waves;
    if (!state.cleared && waves && state.wave < waves.length && this.enemies.inUse === 0) {
      // Between challenge waves: a short breath, then the next one (the doors stay shut).
      if (this.waveTimer < 0) this.waveTimer = this.tuning.specialRooms.challengeWaveDelaySteps;
      else if (--this.waveTimer <= 0) {
        this.waveTimer = -1;
        state.wave++;
        this.spawnWave(waves[state.wave - 1]!);
      }
      return;
    }
    if (!state.cleared && this.player.state === 'alive' && this.enemies.inUse === 0) {
      state.cleared = true;
      this.room.setDoorsOpen(true);
      const fr = this.currentRoom;
      // A room that already paid out is being cleared again (an ambush after the real fight).
      const first = !state.rewarded;
      this.bus.emit('roomCleared', { index: this.roomIndex, type: fr.type, first });
      this.bus.emit('doorsChanged', { open: true });
      if (first) {
        const ta = this.tuning.actives;
        const slot = this.inventory.active;
        if (slot?.item.active?.charge === 'room')
          addCharge(this, this.roomIndex === this.layout.bossIndex ? ta.bossRoomCharge : ta.roomCharge);
      }
      this.hooks.run('onRoomClear', { index: this.roomIndex, type: fr.type, first });
      if (this.biomeAt(this.floor).finale && this.roomIndex === this.layout.bossIndex) {
        // The Undertow is beaten. A run with enough Grace or Debt meets one more (§19), in the same arena.
        if (!this.finalePath) {
          const path = this.finalePathDue();
          if (path && this.callFinaleBoss(path)) return;
        }
        // The last one is beaten: the Lantern relights, then the run is won.
        const steps = this.tuning.finale.endingSteps;
        this.bus.emit('finaleEnding', { steps });
        this.startCutscene('ending', steps);
        return;
      }
      this.clearReward(fr);
      if (this.roomIndex === this.layout.bossIndex && first) {
        // Doubled Floor (§17): the next floor's main boss comes straight after.
        if (this.omen?.id === 'doubled_floor' && !this.doubledSecond && this.callSecondBoss()) return;
        rollAlcove(this);
      }
      if (this.roomIndex === this.layout.bossIndex && this.room.trapdoor && !this.room.trapdoorOpen)
        this.trapdoorTimer = this.tuning.rooms.trapdoorDelaySteps;
    }
    if (this.trapdoorTimer > 0 && --this.trapdoorTimer === 0) {
      this.trapdoorTimer = -1;
      const t = this.room.trapdoor!;
      this.room.trapdoorOpen = true;
      // Standing on it when it opens doesn't count: step off and back on.
      this.onTrapdoor = this.isOnTrapdoor();
      this.onHatch = this.isOnHatch();
      const h = this.room.hatch;
      const T = this.room.tile;
      this.bus.emit('trapdoorOpened', {
        x: (t.tx + 0.5) * T,
        y: (t.ty + 0.5) * T,
        hatch: h ? { x: (h.tx + 0.5) * T, y: (h.ty + 0.5) * T, biome: h.biome } : null,
      });
    }
  }

  /**
   * Where a room's spawn actually goes. Keeps the template spot unless it's too close to Wick (who may have
   * come in through any door); then tries the mirrored spot across the room, then the nearest walkable tile
   * that is far enough from Wick. Never picks a spot another spawn in this room already took.
   * Deterministic (no RNG), so replays stay identical.
   */
  findSpawnSpot(
    x: number,
    y: number,
    taken: readonly { x: number; y: number }[],
    out: { x: number; y: number },
    def?: EnemyDef,
  ): void {
    const p = this.player;
    const minD = this.tuning.arena.minSpawnDistance;
    const room = this.room;
    const ok = (cx: number, cy: number): boolean => {
      if (!room.isOpenFloor(Math.floor(cx / room.tile), Math.floor(cy / room.tile))) return false;
      // Big enemies need room around them, or they'd start inside a rock.
      if (def && room.circleHits(cx, cy, def.radius - 0.5, enemyMask(def))) return false;
      if (Math.hypot(cx - p.x, cy - p.y) < minD) return false;
      for (const o of taken) if (Math.hypot(cx - o.x, cy - o.y) < room.tile) return false;
      return true;
    };
    out.x = x;
    out.y = y;
    if (ok(x, y)) return;
    const mx = room.width - x;
    const my = room.height - y;
    if (ok(mx, my)) {
      out.x = mx;
      out.y = my;
      return;
    }
    let best = Infinity;
    for (let ty = 1; ty < room.rows - 1; ty++) {
      for (let tx = 1; tx < room.cols - 1; tx++) {
        const cx = (tx + 0.5) * room.tile;
        const cy = (ty + 0.5) * room.tile;
        const d = Math.hypot(cx - x, cy - y);
        if (d < best && ok(cx, cy)) {
          best = d;
          out.x = cx;
          out.y = cy;
        }
      }
    }
  }

  // ---------------------------------------------------------------- items, pickups and room contents

  private roomType(fr: FloorRoom): RoomTypeDef | undefined {
    return this.data.roomTypes.find((t) => t.id === fr.type);
  }

  /** The live room: template, doors (locked ones from outside), cracked walls, broken rocks. */
  private buildRoom(fr: FloorRoom): Room {
    const tpl = this.data.templates.get(fr.templateId)!;
    const doors = visibleDoors(this.layout, fr, this.openedLinks).map((d) => {
      const n = this.layout.rooms[fr.links[d.slot]!]!;
      const rt = this.roomType(n);
      // The tutorial's locked room is locked from the room before it.
      const keyed = this.tutorial
        ? n.index > fr.index && !!this.tutorial.rooms[n.index]?.locked
        : !!rt && rt.keyFromFloor > 0 && this.floor >= rt.keyFromFloor;
      const locked = keyed && !this.unlockedLinks.has(linkKey(fr.index, n.index));
      return { ...d, locked };
    });
    const room = new Room(tpl, doors, this.tuning.tileSize, crackedWalls(this.layout, fr, this.openedLinks));
    const st = this.roomStates[fr.index]!;
    for (const i of st.brokenTiles) room.breakTile(i % room.cols, Math.floor(i / room.cols));
    room.revealed = st.revealed;
    room.chalked = this.inventory.perk('chalkMarks') > 0;
    for (const i of st.lit) room.lit.add(i);
    if (fr.index === this.layout.bossIndex) room.hatch = this.findHatch(room);
    return room;
  }

  /** Wick is pushing into a locked door: a key opens it for good. */
  private tryUnlock(slot: number): void {
    const p = this.player;
    const room = this.room;
    const T = room.tile;
    const t = room.slotTile(slot);
    const side = room.slots[slot]!.side;
    const lateral =
      side === 'N' || side === 'S' ? Math.abs(p.x - (t.tx + 0.5) * T) : Math.abs(p.y - (t.ty + 0.5) * T);
    const gap =
      side === 'N'
        ? p.y - T
        : side === 'S'
          ? room.height - T - p.y
          : side === 'W'
            ? p.x - T
            : room.width - T - p.x;
    if (lateral > T * 0.6 || gap > p.radius + 1) return;
    if (this.spendKeys(1)) {
      const n = this.currentRoom.links[slot]!;
      this.unlockedLinks.add(linkKey(this.roomIndex, n));
      room.unlockDoor(slot);
      this.bus.emit('doorUnlocked', { side, slot });
    } else if (this.lockedNotice === 0) {
      this.bus.emit('doorLocked', { side, x: (t.tx + 0.5) * T, y: (t.ty + 0.5) * T });
    }
    this.lockedNotice = this.tuning.rooms.lockedNoticeSteps;
  }

  /** Remembers the live room's pickups and clears them out. */
  private stashPickups(): void {
    const state = this.roomStates[this.roomIndex];
    if (!state) return;
    state.pickups = [];
    for (const pk of this.pickups.items) {
      if (!pk.active) continue;
      state.pickups.push({ defId: pk.def.id, x: pk.x, y: pk.y, price: pk.price });
      this.pickups.release(pk);
    }
  }

  private restoreRoomContents(fr: FloorRoom, state: RoomState): void {
    this.pedestals = state.pedestals;
    this.statue = state.statue;
    this.fixtures = state.fixtures;
    for (const f of this.fixtures) f.cooldown = 0;
    for (const sp of state.pickups) this.spawnPickup(sp.defId, sp.x, sp.y, { price: sp.price, still: true });
    state.pickups = [];
    if (!state.rolled) {
      state.rolled = true;
      this.rollContents(fr, state);
      this.maybeOrdinaryNpc(fr, state);
    }
  }

  /**
   * Whatever Wick arrives on top of (a debug jump or a teleport lands mid-room, where a treasure item sits)
   * counts as already touched, so taking it or opening it needs a step off and back on.
   */
  private markArrivalTouches(): void {
    const p = this.player;
    const reach = p.radius + this.tuning.pickups.radius;
    for (const pd of this.pedestals) pd.touching = Math.hypot(pd.x - p.x, pd.y - p.y) < reach;
    for (const pk of this.pickups.items)
      if (pk.active) pk.touching = Math.hypot(pk.x - p.x, pk.y - p.y) < reach;
    const fr = p.radius + this.tuning.npcs.radius;
    for (const f of this.fixtures) {
      f.touching = Math.hypot(f.x - p.x, f.y - p.y) < fr;
      f.armed = !f.touching;
    }
  }

  /** Points of one object type in the live room's template, as pixel positions. */
  private templatePoints(type: string): { x: number; y: number }[] {
    const T = this.room.tile;
    return this.room.template.objects
      .filter((o) => o.type === type)
      .map((o) => ({ x: (o.tx + 1.5) * T, y: (o.ty + 1.5) * T }));
  }

  private roomCenter(): { x: number; y: number } {
    const out = { x: 0, y: 0 };
    this.placeNear((this.room.cols - 1) >> 1, (this.room.rows - 1) >> 1, out);
    return out;
  }

  private contentPoint(type: string): { x: number; y: number } {
    return this.templatePoints(type)[0] ?? this.roomCenter();
  }

  private pickWeighted<T extends { weight: number }>(list: readonly T[]): T | undefined {
    let total = 0;
    for (const o of list) total += o.weight;
    let r = this.dropRng.next() * total;
    for (const o of list) {
      r -= o.weight;
      if (r < 0) return o;
    }
    return list[list.length - 1];
  }

  /** First visit: pedestals, shop stock or loose pickups, as the room type says. */
  private rollContents(fr: FloorRoom, state: RoomState): void {
    const lesson = this.tutorial?.rooms[fr.index];
    if (lesson) {
      // The tutorial lays out exactly what its lesson needs.
      const T = this.room.tile;
      for (const p of lesson.pickups ?? [])
        this.spawnPickup(p.pickup, (p.tx + 1.5) * T, (p.ty + 1.5) * T, { still: true });
      if (lesson.item) {
        const at = this.contentPoint('pedestal');
        this.addPedestal(at.x, at.y, lesson.item, 0);
      }
      return;
    }
    const rt = this.roomType(fr);
    if (!rt?.contents.length) return;
    const opt = this.pickWeighted(rt.contents);
    if (!opt) return;
    const at = this.contentPoint('pedestal');
    if (opt.pedestal) this.addPedestal(at.x, at.y, this.itemPools.draw(opt.pedestal), 0, opt.pedestal);
    if (opt.pickups) this.spawnPickupsFrom(opt.pickups, at.x, at.y);
    if (opt.shop) this.rollShop(state);
    if (opt.altar) state.fixtures.push(makeFixture('altar', 'altar', at.x, at.y));
    if (opt.alcove) fillAlcove(this, at.x, at.y);
    const npcs = opt.npcs ?? (opt.npc ? [opt.npc] : []);
    this.placeNpcs(state, npcs, at.x, at.y);
  }

  /** Beggars and machines side by side around (x, y), each on open floor. */
  private placeNpcs(state: RoomState, ids: readonly string[], x: number, y: number): void {
    const T = this.room.tile;
    const gap = this.tuning.npcs.spacingTiles * T;
    ids.forEach((idOrKind, i) => {
      const id = resolveNpc(this, idOrKind, this.npcRng);
      if (!id) return;
      const out = { x: 0, y: 0 };
      this.placeNear(Math.floor((x + (i - (ids.length - 1) / 2) * gap) / T), Math.floor(y / T), out);
      state.fixtures.push(makeFixture('npc', id, out.x, out.y));
    });
  }

  /** Ordinary rooms from floor 2 sometimes hold a beggar or a machine (§21), in a free corner of the room. */
  private maybeOrdinaryNpc(fr: FloorRoom, state: RoomState): void {
    const n = this.tuning.npcs;
    if (fr.type !== 'ordinary' || this.floor < n.ordinaryFromFloor) return;
    if (this.biomeAt(this.floor).finale || !this.npcRng.chance(n.ordinaryChance)) return;
    const kind = this.npcRng.chance(n.ordinaryMachineShare) ? 'machine' : 'beggar';
    // A corner tile, so it stays out of the fight's way.
    const corner = this.npcRng.int(0, 3);
    const tx = corner % 2 === 0 ? 2 : this.room.cols - 3;
    const ty = corner < 2 ? 2 : this.room.rows - 3;
    const T = this.room.tile;
    this.placeNpcs(state, [kind], (tx + 0.5) * T, (ty + 0.5) * T);
  }

  /** A lore note: one Wick hasn't read yet this run, if any are left. */
  private readLoreNote(): void {
    const notes = this.data.lore;
    const unread = notes.filter((n) => !this.loreFound.includes(n.id));
    const list = unread.length ? unread : notes;
    const note = list[this.dropRng.int(0, list.length - 1)];
    if (!note) return;
    if (unread.length) this.loreFound.push(note.id);
    this.bus.emit('loreFound', { id: note.id, text: note.text, count: this.loreFound.length });
  }

  /** Spawns n of an enemy around (x, y) (a Gear Press's gnats); a cleared room shuts its doors until they're gone. */
  spawnNear(defId: string, n: number, x: number, y: number): void {
    const taken: { x: number; y: number }[] = [];
    const def = this.data.enemies.get(defId);
    for (let i = 0; i < n; i++) {
      this.findSpawnSpot(x, y, taken, this.tmpPos, def);
      taken.push({ x: this.tmpPos.x, y: this.tmpPos.y });
      this.spawnEnemy(defId, this.tmpPos.x, this.tmpPos.y, this.tuning.combat.spawnFreezeSteps);
    }
    this.startAmbush();
  }

  /** An item's shop price (before the statue's markup). */
  shopItemPrice(item: ItemDef): number {
    const t = this.tuning.shop;
    return item.quality >= t.highQualityFrom ? t.highQualityPrice : t.itemPrice;
  }

  private rollShop(state: RoomState): void {
    const t = this.tuning.shop;
    const held = this.inventory.heldIds();
    const pickupSpots = this.templatePoints('shop_pickup');
    const itemSpots = this.templatePoints('shop_item');
    // Gilda: one more item for sale, on the first pickup spot.
    if (this.rules.has('extraShopSlot') && pickupSpots.length) itemSpots.push(pickupSpots.shift()!);
    for (const pt of itemSpots) {
      // Never offer something already held: with nothing left to offer, the slot sells a pickup instead.
      const id = this.itemPools.draw('shop', { exclude: held, allowRelic: false });
      const item = id ? this.data.items.get(id) : undefined;
      if (item) {
        this.addPedestal(pt.x, pt.y, item.id, this.shopItemPrice(item), 'shop');
      } else {
        pickupSpots.unshift(pt);
      }
    }
    // Sometimes a charm (§15): it takes the last pickup spot.
    const tc = this.tuning.consumables;
    const charm = pickupSpots.length > 0 && this.dropRng.chance(tc.shopCharmChance);
    const spots = charm ? pickupSpots.length - 1 : pickupSpots.length;
    const n = Math.min(spots, this.dropRng.int(t.pickupSlotsMin, t.pickupSlotsMax));
    if (charm) {
      const at = pickupSpots[pickupSpots.length - 1]!;
      const defId = this.dropper.roll(this.dropRng, 'charm_any');
      this.spawnPickup(defId, at.x, at.y, { price: tc.shopCharmPrice, still: true });
    }
    for (const pt of pickupSpots.slice(0, n)) {
      const defId = this.dropper.roll(this.dropRng, 'shop_stock');
      this.spawnPickup(defId, pt.x, pt.y, {
        price: this.dropRng.int(t.pickupPriceMin, t.pickupPriceMax),
        still: true,
      });
    }
    const s = this.templatePoints('statue')[0];
    if (s) state.statue = this.statue = { x: s.x, y: s.y, alive: true };
  }

  /** What a shop price costs right now (blowing up a statue raises every price). */
  price(base: number): number {
    if (base <= 0) return 0;
    const v = Math.round(base * this.shopPriceMult);
    // Copper Penny: −15%, rounded down, never free.
    const penny = this.inventory.perk('shopPriceMult');
    return penny === 1 ? v : Math.max(1, Math.floor(v * penny));
  }

  /** Spends keys for a door or chest: Rust Key sometimes keeps one. */
  spendKeys(n: number): boolean {
    if (!this.inventory.canSpend('keys', n)) return false;
    if (this.inventory.goldenKey) return true;
    const kept = this.dropRng.chance(this.inventory.perk('keySaveChance')) ? 1 : 0;
    this.inventory.spend('keys', n - kept);
    if (kept) this.bus.emit('keySaved', { x: this.player.x, y: this.player.y });
    return true;
  }

  addPedestal(x: number, y: number, itemId: string | null, price: number, pool = 'treasure'): Pedestal {
    const pd: Pedestal = { x, y, itemId, price, deny: 0, touching: false, pool, charge: -1 };
    this.pedestals.push(pd);
    this.bus.emit('pedestalSpawned', { x, y, itemId: itemId ?? '' });
    return pd;
  }

  /**
   * Where a new pedestal can stand near `at`: the spot itself if it's open floor with no pedestal on it,
   * otherwise the nearest free spot beside it (left and right first, then the rows above and below).
   */
  pedestalSpot(at: { x: number; y: number }): { x: number; y: number } {
    const T = this.room.tile;
    const step = this.tuning.rooms.pedestalSpacingTiles * T;
    const free = (x: number, y: number): boolean =>
      this.room.isOpenFloor(Math.floor(x / T), Math.floor(y / T)) &&
      this.pedestals.every((pd) => Math.hypot(pd.x - x, pd.y - y) >= step - 0.5);
    for (const dy of [0, step, -step])
      for (const dx of [0, step, -step, 2 * step, -2 * step]) {
        const x = at.x + dx;
        const y = at.y + dy;
        if (free(x, y)) return { x, y };
      }
    return { x: at.x, y: at.y };
  }

  /** Room-clear rewards: §20's chance of a drop in ordinary rooms, the boss's item pedestal. */
  private clearReward(fr: FloorRoom): void {
    const rt = this.roomType(fr);
    const state = this.roomState;
    if (!rt || state.rewarded) return;
    state.rewarded = true;
    if (
      rt.clearDrop &&
      this.dropRng.chance(roomClearChance(this.stats.luck, this.tuning.drops) * this.pickupMult)
    ) {
      const c = this.roomCenter();
      const low = this.player.health.totalHalves <= this.tuning.drops.lowHealthHalves;
      this.dropFromTable(
        'room_clear',
        c.x,
        c.y,
        low ? { wax: this.tuning.drops.lowHealthWaxMult } : undefined,
      );
    }
    if (rt.clearPedestal) {
      // A second reward in the same room (a Doubled Floor's second boss) goes beside the first, not on it.
      const at = this.pedestalSpot(this.contentPoint('pedestal'));
      this.addPedestal(at.x, at.y, this.itemPools.draw(rt.clearPedestal), 0, rt.clearPedestal);
    }
  }

  /** One roll on a drop table, through the held items' drop rules, popping out at (x, y). */
  dropFromTable(table: string, x: number, y: number, mult?: Partial<Record<PickupKind, number>>): void {
    // The tutorial has no chance drops: each lesson lays out what it needs (a stray key would spoil the lock).
    if (this.tutorial) return;
    const id = this.dropper.roll(this.dropRng, table, mult);
    for (const out of this.dropper.applyRules(this.dropRng, id, this.inventory.dropRules()))
      this.spawnPickup(out, x, y);
  }

  private spawnPickupsFrom(spec: PickupSpawnDef, x: number, y: number): void {
    const n = this.dropRng.int(spec.min, spec.max);
    for (let i = 0; i < n; i++) {
      if (spec.table) this.dropFromTable(spec.table, x, y);
      else if (spec.pickup) this.spawnPickup(spec.pickup, x, y);
    }
  }

  /** Puts a pickup in the room: popped out in a small arc, or lying still (shop stock, a room coming back). */
  spawnPickup(
    defId: string,
    x: number,
    y: number,
    opts: { price?: number; still?: boolean } = {},
  ): Pickup | null {
    const def = this.data.pickups.get(defId);
    if (!def) return null;
    // Penniless: no gears, from anything.
    if (def.kind === 'gear' && this.trialRules.has('noGearDrops')) return null;
    const pk = this.pickups.acquire();
    if (!pk) return null;
    const tp = this.tuning.pickups;
    pk.def = def;
    pk.x = pk.px = x;
    pk.y = pk.py = y;
    pk.price = opts.price ?? 0;
    pk.deny = 0;
    pk.touching = false;
    if (opts.still) {
      pk.vx = pk.vy = pk.z = pk.vz = 0;
      pk.delay = 0;
    } else {
      const a = this.dropRng.range(0, Math.PI * 2);
      const v = tp.popSpeed * (0.5 + this.dropRng.next() * 0.5);
      pk.vx = Math.cos(a) * v;
      pk.vy = Math.sin(a) * v;
      pk.z = 0;
      pk.vz = tp.popUpSpeed;
      pk.delay = tp.collectDelaySteps;
    }
    return pk;
  }

  /** Can Wick use this pickup right now? Pickups he can't use are pushed aside, not collected. */
  canUse(def: PickupDef): boolean {
    const inv = this.inventory;
    const h = this.player.health;
    switch (def.kind) {
      case 'gear':
        return !inv.isFull('gears');
      case 'flare':
        return !!def.golden || !inv.isFull('flares');
      case 'key':
        return !!def.golden || !inv.isFull('keys');
      case 'wax':
        return h.canHeal;
      case 'ember':
      case 'soot':
        return h.canAdd(def.kind);
      case 'gilded':
        return h.canGild;
      case 'oil':
        return canCharge(this);
      case 'chest':
      case 'tincture':
      case 'card':
      case 'charm':
      case 'note':
        return true;
    }
  }

  collect(def: PickupDef, x: number, y: number): void {
    const inv = this.inventory;
    const h = this.player.health;
    switch (def.kind) {
      case 'gear':
        // Thimble: sometimes a gear counts double.
        inv.add('gears', def.amount * (this.dropRng.chance(inv.perk('gearDoubleChance')) ? 2 : 1));
        if (def.luck) {
          inv.pickupStats.push({ luck: def.luck });
          this.recalcStats();
        }
        break;
      case 'flare':
        if (def.golden) inv.goldenFlare = true;
        else inv.add('flares', def.amount);
        break;
      case 'key':
        if (def.golden) inv.goldenKey = true;
        else inv.add('keys', def.amount);
        if (def.oil) addCharge(this, def.oil);
        break;
      case 'wax': {
        const heal = def.amount * (this.rules.has('waxHealsDouble') ? 2 : 1);
        const ctx = this.hooks.run('onPlayerHeal', { halves: heal });
        h.heal(ctx.halves);
        this.bus.emit('playerHealed', { hpHalves: h.totalHalves });
        break;
      }
      case 'oil':
        addCharge(this, def.amount);
        break;
      case 'ember':
        // Ghostlight: ember pickups count as half (never less than a half heart).
        h.addEmber(this.rules.has('emberHalf') ? Math.max(1, Math.floor(def.amount / 2)) : def.amount);
        break;
      case 'soot':
        h.addSoot(def.amount);
        break;
      case 'gilded':
        h.gild();
        break;
      case 'chest':
        return;
      case 'tincture':
      case 'card':
      case 'charm':
        takeConsumable(this, def, x, y);
        break;
      case 'note':
        this.readLoreNote();
        break;
    }
    this.bus.emit('pickupCollected', { defId: def.id, kind: def.kind, x, y });
    this.hooks.run('onPickup', { defId: def.id, kind: def.kind, x, y });
  }

  /** Pickup physics, buying, collecting and chests; pedestals. */
  private updatePickups(): void {
    const tp = this.tuning.pickups;
    const p = this.player;
    const dt = 1 / this.hz;
    const r = tp.radius;
    const list = this.pickups.items;
    for (const pk of list) {
      if (!pk.active) continue;
      if (pk.deny > 0) pk.deny--;
      if (pk.delay > 0) pk.delay--;
      if (pk.price > 0) continue; // shop stock sits on its spot
      pk.vz -= tp.gravity * dt;
      pk.z += pk.vz * dt;
      if (pk.z <= 0) {
        pk.z = 0;
        pk.vz = pk.vz < -tp.bounceMinSpeed ? -pk.vz * tp.bounce : 0;
      }
      pk.x += pk.vx * dt;
      pk.y += pk.vy * dt;
      pk.vx *= tp.friction;
      pk.vy *= tp.friction;
      if (Math.abs(pk.vx) < tp.restSpeed) pk.vx = 0;
      if (Math.abs(pk.vy) < tp.restSpeed) pk.vy = 0;
      this.room.resolveCircle(pk, r, MASK_ENEMY);
    }
    // Pickups slide apart if they overlap (pairs in pool order, so it's deterministic).
    for (let i = 0; i < list.length; i++) {
      const a = list[i]!;
      if (!a.active || a.price > 0) continue;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j]!;
        if (!b.active || b.price > 0) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d2 = dx * dx + dy * dy;
        if (d2 >= 4 * r * r) continue;
        const d = Math.sqrt(d2) || 1;
        const push = ((2 * r - d) * tp.separation) / 2;
        const ux = d2 > 1e-6 ? dx / d : 1;
        const uy = d2 > 1e-6 ? dy / d : 0;
        a.x -= ux * push;
        a.y -= uy * push;
        b.x += ux * push;
        b.y += uy * push;
      }
    }
    if (p.state !== 'alive') return;
    const room = this.roomIndex;
    for (const pk of list) {
      if (!pk.active) continue;
      const dx = pk.x - p.x;
      const dy = pk.y - p.y;
      const d = Math.hypot(dx, dy);
      const touching = d < p.radius + r && pk.z < tp.touchHeight && pk.delay === 0;
      const first = touching && !pk.touching;
      pk.touching = touching;
      if (!touching) continue;
      if (pk.def.kind === 'chest' && pk.price === 0) {
        this.openChest(pk, first);
        if (this.roomIndex !== room) return; // teleported
        continue;
      }
      if (pk.price > 0) {
        this.buyPickup(pk, first);
        continue;
      }
      // A slot item is taken on a fresh touch, so one Wick just put down stays down until he steps off it.
      if (isSlotKind(pk.def.kind) && !first) continue;
      if (this.canUse(pk.def)) {
        this.collect(pk.def, pk.x, pk.y);
        this.pickups.release(pk);
      } else {
        // Can't use it: nudge it out of the way.
        const ux = d > 1e-3 ? dx / d : 1;
        const uy = d > 1e-3 ? dy / d : 0;
        pk.vx = ux * tp.pushSpeed;
        pk.vy = uy * tp.pushSpeed;
      }
    }
    for (const pd of this.pedestals) {
      if (pd.deny > 0) pd.deny--;
      const touching = !!pd.itemId && Math.hypot(pd.x - p.x, pd.y - p.y) < p.radius + r;
      const first = touching && !pd.touching;
      pd.touching = touching;
      if (!first || !pd.itemId) continue;
      if (pd.alcove === 'bargain') {
        const it = this.data.items.get(pd.itemId);
        const bp = it ? bargainPrice(this, it) : null;
        if (!bp) {
          pd.deny = tp.denySteps;
          this.bus.emit('bargainRefused', { x: pd.x, y: pd.y });
          continue;
        }
        payBargain(this, bp);
      }
      if (pd.group !== undefined) tookAlcovePedestal(this, pd);
      const cost = this.price(pd.price);
      if (cost > 0 && !this.inventory.spend('gears', cost)) {
        pd.deny = tp.denySteps;
        this.bus.emit('cantAfford', { x: pd.x, y: pd.y, price: cost });
        continue;
      }
      if (cost > 0) this.bus.emit('gearsPaid', { gears: cost });
      const item = this.data.items.get(pd.itemId);
      const charge = pd.charge;
      pd.itemId = null;
      pd.price = 0;
      pd.charge = -1;
      if (item?.type === 'active') {
        // The old active goes down on this pedestal, keeping its charge.
        const old = this.inventory.active;
        if (old) {
          pd.itemId = old.item.id;
          pd.charge = old.charge;
          pd.touching = true;
          this.bus.emit('pedestalSpawned', { x: pd.x, y: pd.y, itemId: old.item.id });
        }
        this.gainActive(item, charge);
      } else if (item) this.gainItem(item);
    }
  }

  private buyPickup(pk: Pickup, first: boolean): void {
    if (!first) return;
    const cost = this.price(pk.price);
    if (!this.canUse(pk.def)) {
      if (pk.def.kind === 'wax' || pk.def.kind === 'ember' || pk.def.kind === 'soot')
        this.bus.emit('heartsFull', { x: pk.x, y: pk.y });
      return;
    }
    if (!this.inventory.spend('gears', cost)) {
      pk.deny = this.tuning.pickups.denySteps;
      this.bus.emit('cantAfford', { x: pk.x, y: pk.y, price: cost });
      return;
    }
    this.bus.emit('purchased', { x: pk.x, y: pk.y, price: cost });
    if (pk.def.kind === 'chest') {
      pk.price = 0; // a bought chest is now an ordinary chest
      pk.touching = true;
      return;
    }
    this.collect(pk.def, pk.x, pk.y);
    this.pickups.release(pk);
  }

  private openChest(pk: Pickup, first: boolean): void {
    const chest = pk.def.chest;
    if (!chest || !first) return;
    const inv = this.inventory;
    if (chest.opens === 'key') {
      const free = this.dropRng.chance(inv.lockedChestFreeChance());
      if (!free && !this.spendKeys(chest.cost)) {
        this.bus.emit('chestLocked', { x: pk.x, y: pk.y, needs: 'key' });
        return;
      }
    } else if (chest.opens === 'flares') {
      if (!inv.spend('flares', chest.cost)) {
        this.bus.emit('chestLocked', { x: pk.x, y: pk.y, needs: 'flares' });
        return;
      }
    }
    const x = pk.x;
    const y = pk.y;
    this.pickups.release(pk);
    if (chest.touchDamageHalves > 0) this.hurtPlayer(chest.touchDamageHalves, pk.def.name, x, y);
    if (chest.mimicChance > 0 && this.dropRng.chance(chest.mimicChance)) {
      this.bus.emit('chestOpened', { x, y, defId: pk.def.id, mimic: true });
      this.spawnEnemy(chest.mimic, x, y, this.tuning.combat.splitSpawnFreezeSteps);
      this.startAmbush();
      return;
    }
    this.bus.emit('chestOpened', { x, y, defId: pk.def.id, mimic: false });
    const out = this.pickWeighted(chest.outcomes);
    if (out) this.applyOutcome(out, x, y);
    // A locked chest's charm (§10), on top of what it held.
    if (chest.extra && this.dropRng.chance(chest.extra.chance))
      this.spawnPickup(this.dropper.roll(this.dropRng, `${chest.extra.kind}_any`), x, y);
  }

  private applyOutcome(out: ChestOutcome, x: number, y: number): void {
    if (out.pickups) this.spawnPickupsFrom(out.pickups, x, y);
    if (out.pedestal) this.addPedestal(x, y, this.itemPools.draw(out.pedestal), 0, out.pedestal);
    if (out.fight) {
      const pool = this.biomeAt(this.floor).enemyPool;
      const taken: { x: number; y: number }[] = [];
      for (let i = 0; i < out.fight; i++) {
        const id = pool[this.dropRng.int(0, pool.length - 1)]!;
        this.findSpawnSpot(x, y, taken, this.tmpPos, this.data.enemies.get(id));
        taken.push({ x: this.tmpPos.x, y: this.tmpPos.y });
        this.spawnEnemy(id, this.tmpPos.x, this.tmpPos.y, this.tuning.combat.spawnFreezeSteps);
      }
      this.startAmbush();
    }
    if (out.teleport) {
      const visited = this.layout.rooms.filter(
        (r) => r.index !== this.roomIndex && this.roomStates[r.index]!.visited,
      );
      const to = visited.length
        ? visited[this.dropRng.int(0, visited.length - 1)]!
        : this.layout.rooms[this.layout.startIndex]!;
      this.bus.emit('teleported', { from: this.roomIndex, to: to.index });
      this.enterRoom(to.index, null);
    }
  }

  /** Enemies appeared in a cleared room (a mimic, an ember chest's fight): the doors shut until they're gone. */
  private startAmbush(): void {
    const state = this.roomState;
    if (!state.cleared) return;
    state.cleared = false;
    this.room.setDoorsOpen(false);
    this.bus.emit('doorsChanged', { open: false });
  }

  /** Adds an item to the inventory and applies what it does on pickup. */
  gainItem(item: ItemDef, announce = true): void {
    if (item.type === 'active') {
      this.gainActive(item, -1, announce);
      return;
    }
    const inv = this.inventory;
    const h = this.player.health;
    const g = item.onGain;
    inv.items.push(item);
    this.itemPools.seen.add(item.id);
    let full = false;
    for (let i = 0; i < (g.waxContainers ?? 0); i++) if (!h.addContainer(true)) full = true;
    if (g.ember && h.addEmber(g.ember) < g.ember) full = true;
    if (g.soot && h.addSoot(g.soot) < g.soot) full = true;
    // The Pair: hearts from an item reach both flames.
    const th = this.twin && this.twin !== this.player ? this.twin.health : null;
    if (th) {
      for (let i = 0; i < (g.waxContainers ?? 0); i++) th.addContainer(true);
      if (g.ember) th.addEmber(g.ember);
      if (g.soot) th.addSoot(g.soot);
      if (g.fullHeal) th.fill();
    }
    if (g.keys) inv.add('keys', g.keys);
    if (g.flares) inv.add('flares', g.flares);
    if (g.gears) inv.add('gears', g.gears);
    if (g.fullHeal) h.fill();
    this.applyMapReveal();
    if (announce) this.bus.emit('itemGained', { id: item.id, name: item.name, tagline: item.tagline });
    if (full) this.bus.emit('heartsFull', { x: this.player.x, y: this.player.y });
    this.afterItemChange();
  }

  /** Takes an active item into the slot (any old one is dropped by the caller). `charge` -1 means full. */
  gainActive(item: ItemDef, charge = -1, announce = true): void {
    this.itemPools.seen.add(item.id);
    const cap = activeCapacity(this, item);
    const slot: ActiveSlot = { item, charge: charge < 0 ? cap : Math.min(cap, charge) };
    this.inventory.active = slot;
    if (!this.inventory.activesTaken.includes(item)) this.inventory.activesTaken.push(item);
    if (announce) this.bus.emit('itemGained', { id: item.id, name: item.name, tagline: item.tagline });
    this.afterItemChange();
  }

  /** Transformations, loadout, hooks, familiars and stats after the held items change. */
  afterItemChange(): void {
    if (this.room) this.room.chalked = this.inventory.perk('chalkMarks') > 0;
    if (checkTransformations(this).length) this.recalcStats();
    this.rebuildCombat();
    this.recalcStats();
  }

  /** Debug `take`: removes the item and its stats (pickup effects like hearts and keys stay). */
  removeItem(id: string): boolean {
    const inv = this.inventory;
    if (inv.active?.item.id === id) inv.active = null;
    else if (!inv.remove(id)) return false;
    this.applyMapReveal();
    this.rebuildCombat();
    this.recalcStats();
    return true;
  }

  recalcStats(): void {
    const before = this.stats;
    const sources = this.inventory.statSources();
    // Conditional item stats (Melting Point), transformations, and room-long bonuses (Tallow Pact).
    const halves = this.player.health.totalHalves;
    for (const it of this.inventory.items)
      for (const c of it.statsWhen ?? [])
        if (c.when === 'lowHealth' ? halves <= (c.halves ?? 0) : !this.roomHurt) sources.push(c.stats);
    for (const t of this.transformations) sources.push(t.stats);
    sources.push(...this.tempStats);
    ({ stats: this.stats, breakdown: this.statBreakdown } = computeStats(
      this.character.stats,
      sources,
      this.tuning.stats,
    ));
    if (before && JSON.stringify(before) !== JSON.stringify(this.stats))
      this.bus.emit('statsChanged', { before, after: this.stats });
  }

  /** Lamplighter's Hat and Brass Compass: rooms the map shows on this floor. */
  private applyMapReveal(): void {
    this.mapKnown.clear();
    const mode = this.floorRevealed ? 'all' : this.inventory.mapReveal();
    if (!mode || !this.layout) return;
    for (const r of this.layout.rooms) {
      if (r.hidden) continue;
      if (mode === 'all' || (r.type !== 'ordinary' && r.type !== 'start')) this.mapKnown.add(r.index);
    }
  }

  /** A gilded rim or a soot heart was lost. */
  private heartBurst(loss: HeartLoss): void {
    const p = this.player;
    const th = this.tuning.hearts;
    if (loss === 'gilded') {
      const n = this.dropRng.int(th.gildedGearsMin, th.gildedGearsMax);
      for (let i = 0; i < n; i++) this.spawnPickup(this.dropper.roll(this.dropRng, 'gilded_burst'), p.x, p.y);
      this.bus.emit('gildedBurst', { x: p.x, y: p.y, gears: n });
    } else {
      this.bus.emit('sootBurst', { x: p.x, y: p.y, steps: th.sootDarkenSteps });
      // Charmed enemies are on Wick's side for now, as with every other friendly source.
      for (const e of this.enemies.items)
        if (e.active && e.dying < 0 && !e.hidden && e.charm <= 0)
          this.blastEnemy(e, th.sootBurstDamage * this.fixedDamageScale, p.x, p.y, 0);
    }
  }

  /** Damage from a blast (flare, soot heart), with knockback away from its centre. */
  private blastEnemy(e: Enemy, dmg: number, fromX: number, fromY: number, knock: number): void {
    // Same rules as dealDamage: the Lantern rite's shield, and the damage the boss takes once it burns.
    if (e.invuln > 0 || this.finale.shields(e.id)) return;
    dmg *= e.takenMult;
    e.hp -= dmg;
    championHit(this, e);
    this.checkBossPhase(e);
    e.flash = this.tuning.combat.enemyFlashSteps;
    if (knock > 0 && !e.def.anchored && !e.airborne) {
      const dx = e.x - fromX;
      const dy = e.y - fromY;
      const len = Math.hypot(dx, dy) || 1;
      e.kbx = (dx / len) * knock;
      e.kby = (dy / len) * knock;
      e.kbSteps = this.tuning.combat.enemyKnockbackDecaySteps;
    }
    this.bus.emit('enemyHurt', {
      id: e.id,
      defId: e.def.id,
      x: e.x,
      y: e.y,
      damage: dmg,
      hp: e.hp,
      maxHp: e.maxHp,
    });
    if (e.hp <= 0) this.killEnemy(e);
  }

  // ---------------------------------------------------------------- flares

  private updateFlares(): void {
    if (!this.flares.length) return;
    const lit = this.flares;
    this.flares = [];
    for (const f of lit) {
      if (--f.fuse > 0) this.flares.push(f);
      else this.explode(f.x, f.y);
    }
  }

  /** A flare goes off: enemies, Wick, pickups, rocks, cracked walls and the shop statue. */
  explode(x: number, y: number, hurtsEnemies = true): void {
    const tf = this.tuning.flares;
    const room = this.room;
    const T = room.tile;
    const R = tf.radiusTiles * T;
    const p = this.player;
    this.bus.emit('flareExploded', { x, y, radius: R });
    if (hurtsEnemies)
      for (const e of this.enemies.items) {
        if (!e.active || e.dying >= 0 || e.hidden) continue;
        if (Math.hypot(e.x - x, e.y - y) < R + e.radius)
          this.blastEnemy(e, tf.damage * this.fixedDamageScale, x, y, tf.knockback);
      }
    if (p.state === 'alive' && Math.hypot(p.x - x, p.y - y) < R + p.radius)
      this.hurtPlayer(tf.selfDamageHalves, 'Flare', x, y);
    const tw = this.twinPhase ? null : this.twin;
    if (tw && tw.state === 'alive' && Math.hypot(tw.x - x, tw.y - y) < R + tw.radius)
      this.asTwin(() => this.hurtPlayer(tf.selfDamageHalves, 'Flare', x, y));
    if (this.perks.has('flareFire')) {
      const ff = this.tuning.transformations.flareFire;
      this.addArea(
        'embers',
        x,
        y,
        ff.radiusTiles * T,
        Math.round(ff.seconds * this.hz),
        ff.damage * this.fixedDamageScale,
        ff.tickSteps,
        0,
      );
    }
    for (const pk of this.pickups.items) {
      if (!pk.active || pk.price > 0) continue;
      const dx = pk.x - x;
      const dy = pk.y - y;
      const d = Math.hypot(dx, dy);
      if (d >= R) continue;
      pk.vx += (d > 1e-3 ? dx / d : 1) * tf.pickupKnock;
      pk.vy += (d > 1e-3 ? dy / d : 0) * tf.pickupKnock;
      pk.vz = this.tuning.pickups.popUpSpeed * tf.pickupLift;
    }
    let changed = false;
    for (let ty = 1; ty < room.rows - 1; ty++) {
      for (let tx = 1; tx < room.cols - 1; tx++) {
        if (!(FLARE_BREAKABLE & (1 << room.at(tx, ty)))) continue;
        if (Math.hypot((tx + 0.5) * T - x, (ty + 0.5) * T - y) >= R) continue;
        breakObstacle(this, tx, ty);
      }
    }
    for (const slot of room.cracked) {
      const t = room.slotTile(slot);
      if (Math.hypot((t.tx + 0.5) * T - x, (t.ty + 0.5) * T - y) < R) {
        this.openWall(slot);
        changed = true;
      }
    }
    const s = this.statue;
    if (s?.alive && Math.hypot(s.x - x, s.y - y) < R + this.tuning.shop.statueRadius) {
      s.alive = false;
      const n = this.dropRng.int(this.tuning.shop.statueGearsMin, this.tuning.shop.statueGearsMax);
      for (let i = 0; i < n; i++) this.spawnPickup(this.dropper.roll(this.dropRng, 'statue'), s.x, s.y);
      this.shopPriceMult *= this.tuning.shop.statuePriceMult;
      this.bus.emit('statueDestroyed', { x: s.x, y: s.y, gears: n });
    }
    flareFixtures(this, x, y, R);
    if (changed) this.bus.emit('roomChanged', { index: this.roomIndex });
  }

  /** A flare opened the cracked wall on `side`: a door from both rooms from now on. */
  private openWall(slot: number): void {
    const fr = this.currentRoom;
    const n = fr.links[slot] ?? -1;
    if (n < 0) return;
    this.openedLinks.add(linkKey(fr.index, n));
    const open = this.room.doorsOpen;
    const trap = this.room.trapdoorOpen;
    this.room = this.buildRoom(fr);
    this.room.setDoorsOpen(open);
    this.room.trapdoorOpen = trap;
    this.bus.emit('wallOpened', { side: this.room.slots[slot]!.side, slot, to: n });
  }

  /** The shop statue is solid. */
  private pushOutOfStatue(): void {
    const s = this.statue;
    if (!s?.alive) return;
    const p = this.player;
    const min = this.tuning.shop.statueRadius + p.radius;
    const dx = p.x - s.x;
    const dy = p.y - s.y;
    const d = Math.hypot(dx, dy);
    if (d >= min) return;
    const ux = d > 1e-3 ? dx / d : 0;
    const uy = d > 1e-3 ? dy / d : 1;
    p.x = s.x + ux * min;
    p.y = s.y + uy * min;
  }

  // ---------------------------------------------------------------- debug helpers

  /** Spawns at random walkable tiles away from Wick. Returns how many spawned. */
  debugSpawn(defId: string, count: number): number {
    if (!this.data.enemies.has(defId)) return 0;
    let n = 0;
    for (let i = 0; i < count; i++) {
      for (let attempt = 0; attempt < 40; attempt++) {
        const tx = this.aiRng.int(1, this.room.cols - 2);
        const ty = this.aiRng.int(1, this.room.rows - 2);
        if (!this.room.isOpenFloor(tx, ty)) continue;
        this.room.tileCenter(tx, ty, this.tmpPos);
        if (
          Math.hypot(this.tmpPos.x - this.player.x, this.tmpPos.y - this.player.y) <
          this.tuning.arena.minSpawnDistance
        )
          continue;
        if (this.spawnEnemy(defId, this.tmpPos.x, this.tmpPos.y, this.tuning.combat.spawnFreezeSteps)) n++;
        break;
      }
    }
    return n;
  }

  /** Debug: spawn one enemy as a champion. */
  debugChampion(trait: ChampionTrait, defId: string): Enemy | null {
    const before = new Set(this.enemies.items.filter((e) => e.active));
    if (!this.debugSpawn(defId, 1)) return null;
    const e = this.enemies.items.find((x) => x.active && !before.has(x)) ?? null;
    if (e) makeChampion(this, e, trait);
    return e;
  }

  /** Debug: set the boss's HP to a fraction of its max (phase changes happen as if it were hit). */
  debugBossHp(frac: number): boolean {
    const e = this.enemies.items.find((x) => x.active && x.def.boss && x.dying < 0);
    if (!e) return false;
    e.hp = Math.max(1, e.maxHp * Math.min(1, Math.max(0, frac)));
    while (e.def.phases?.[e.phase] && e.hp < e.maxHp * e.def.phases[e.phase]!.below) this.checkBossPhase(e);
    return true;
  }

  /** Debug: jump into a room (by index) without the slide. */
  debugGoto(index: number): boolean {
    // After the run has ended nothing moves, so a jump would happen invisibly behind the end screen.
    if (this.over) return false;
    const fr = this.layout.rooms[index];
    if (!fr) return false;
    // A hidden room has no doors until a flare opens its wall, so the jump opens its walls first.
    if (fr.hidden)
      for (const n of fr.links)
        if (n >= 0 && !this.layout.rooms[n]!.hidden) this.openedLinks.add(linkKey(index, n));
    this.cutscene = null;
    this.cutsceneQueue.length = 0;
    this.enterRoom(index, null);
    this.finishCheckpoint();
    return true;
  }

  /** Debug: start a floor (1..last demo floor) from its start room. */
  debugFloor(floor: number): boolean {
    if (this.over || !Number.isInteger(floor) || floor < 1 || floor > this.tuning.rooms.finaleFloor)
      return false;
    this.cutscene = null;
    this.cutsceneQueue.length = 0;
    this.goToFloor(floor);
    this.finishCheckpoint();
    return true;
  }

  /** Debug `omen`: forced on the next floors (null: rolled as usual). */
  debugOmen: OmenDef | null = null;

  private freshRoomState(): RoomState {
    return {
      visited: false,
      cleared: false,
      rolled: false,
      rewarded: false,
      pickups: [],
      pedestals: [],
      brokenTiles: [],
      revealed: false,
      lit: [],
      statue: null,
      fixtures: [],
      wave: 0,
    };
  }

  /** A new room joined the floor (the Alcove): its state. */
  addRoomState(): void {
    this.roomStates.push(this.freshRoomState());
  }

  /** The floor's links changed around the live room (the Alcove door): its doors again, as they were. */
  rebuildLiveRoom(): void {
    const fr = this.currentRoom;
    const open = this.room.doorsOpen;
    const trap = this.room.trapdoorOpen;
    this.room = this.buildRoom(fr);
    this.room.setDoorsOpen(open);
    this.room.trapdoorOpen = trap;
    this.bus.emit('roomChanged', { index: this.roomIndex });
    this.bus.emit('doorsChanged', { open });
  }

  /** Debug `alcove`: the Alcove door, now, if Wick is in the boss room. */
  debugAlcove(): boolean {
    if (this.roomIndex !== this.layout.bossIndex || this.layout.rooms.some((r) => r.type === 'alcove'))
      return false;
    return addAlcoveRoom(this);
  }

  /** Debug `npc`: a beggar, machine or altar beside Wick. */
  debugFixture(id: string): boolean {
    const T = this.room.tile;
    const p = this.player;
    const kind = id === 'altar' ? 'altar' : 'npc';
    if (kind === 'npc' && !this.data.npcs.has(id)) return false;
    const out = { x: 0, y: 0 };
    // Each one a little further round, so several don't stack.
    const k = this.fixtures.length;
    const dx = [2, -2, 0, 0, 3, -3][k % 6]!;
    const dy = [0, 0, 2, -2, 2, -2][k % 6]!;
    this.placeNear(Math.floor(p.x / T) + dx, Math.floor(p.y / T) + dy, out);
    this.fixtures.push(makeFixture(kind, id, out.x, out.y));
    return true;
  }

  debugKillAll(): number {
    let n = 0;
    for (const e of this.enemies.items) {
      if (!e.active) continue;
      this.finishDeath(e, false);
      n++;
    }
    return n;
  }

  /** Debug `give`: an item straight into the inventory (it's then gone from the pools). */
  debugGive(id: string): boolean {
    const item = this.data.items.get(id);
    if (!item) return false;
    this.gainItem(item);
    return true;
  }

  debugSetResource(r: Resource, n: number): void {
    this.inventory[r] = Math.max(0, Math.min(this.inventory.cap(r), Math.floor(n)));
  }

  /** Debug `tincture`/`card`/`charm`: straight into the slot (a full slot drops its old one). */
  debugConsumable(kind: 'tincture' | 'card' | 'charm', id: string): boolean {
    const def = this.data.pickups.get(consumablePickupId(kind, id));
    if (!def) return false;
    takeConsumable(this, def, this.player.x, this.player.y);
    return true;
  }

  /** Debug `drop`: a pickup at Wick's feet. */
  debugDrop(id: string): boolean {
    return !!this.spawnPickup(id, this.player.x, this.player.y);
  }

  /** Debug `weapon`: force a weapon type (null: back to what the items give). */
  debugWeapon(w: WeaponKind | null): void {
    this.weaponOverride = w;
    this.player.charge = 0;
    this.rebuildCombat();
  }

  /** Debug `status`: applies a status to every enemy in the room. */
  debugStatus(kind: StatusKind): number {
    let n = 0;
    for (const e of this.enemies.items) if (e.active && e.dying < 0 && this.applyStatus(e, kind)) n++;
    return n;
  }

  /** Debug `shots`: n slow sparks bouncing around the room for 30 s (the 150-shots performance check). */
  debugShotRing(n: number): number {
    const p = this.player;
    const mods = { ...NO_MODS, bounce: 99 };
    let made = 0;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      if (
        spawnPlainShot(this, p.x + Math.cos(a) * 12, p.y + Math.sin(a) * 12, a, 70 + (i % 5) * 12, 1, 2400, {
          mods,
        })
      )
        made++;
    }
    return made;
  }

  debugHeal(): void {
    this.player.health.fill();
    this.twin?.health.fill();
    this.bus.emit('playerHealed', { hpHalves: this.player.health.totalHalves });
  }

  /** Hash of the gameplay state, for determinism and replay tests. */
  // ---------------------------------------------------------------- save and quit (Milestone 7)

  /** Plain fields saved by name. Everything else that lasts between rooms has its own place in the save. */
  private static readonly NUMBERS = [
    'revealed',
    'observatoryChance',
    'alcovePenalty',
    'alcoveRolled',
    'alcoveMisses',
    'debt',
    'grace',
    'floorHits',
    'bossHit',
    'pedestalGroups',
    'shopPriceMult',
    'inkStain',
    'bellRungAt',
    'roomFlight',
    'timeStop',
    'floorShield',
    'floorRevealed',
    'shotSizeMult',
    'roomShield',
    'roomHurt',
    'step',
    'runSteps',
    'hitStop',
    'kills',
    'over',
    'won',
    'trapdoorTimer',
    'volleys',
    'cogAngle',
    'jarShots',
    'timeSlowTimer',
    'timeSlowLeft',
    'entrySlot',
    'weaponOverride',
    'doubledSecond',
    'doubledBossId',
    'finalePath',
    'waveTimer',
    'lockedNotice',
    'onTrapdoor',
    'onHatch',
    'lastHalves',
    'nextEnemyId',
    'trailN',
  ] as const;

  /** A deep copy of everything that lasts between rooms. */
  capturePersistent(): PersistentState {
    const p = this.player;
    const inv = this.inventory;
    const l = this.layout;
    const self = this as unknown as Record<string, number | boolean | string | null>;
    const n: Record<string, number | boolean | string | null> = {};
    for (const k of World.NUMBERS) n[k] = self[k] ?? null;
    const state: PersistentState = {
      floor: this.floor,
      roomIndex: this.roomIndex,
      layout: { ...l, grid: Array.from(l.grid) },
      roomStates: this.roomStates,
      rng: this.rng.serialize(),
      pools: {
        enemies: this.enemies.freeAfterReleaseAll(),
        shots: this.shots.freeAfterReleaseAll(),
        pickups: this.pickups.freeAfterReleaseAll(),
      },
      player: savePlayer(p),
      twin: this.twin ? savePlayer(this.twin) : null,
      branches: [...this.branches],
      inventory: {
        items: inv.items.map((i) => i.id),
        gears: inv.gears,
        flares: inv.flares,
        keys: inv.keys,
        goldenFlare: inv.goldenFlare,
        goldenKey: inv.goldenKey,
        pickupStats: inv.pickupStats,
        active: inv.active ? { id: inv.active.item.id, charge: inv.active.charge } : null,
        activesTaken: inv.activesTaken.map((i) => i.id),
        consumables: inv.consumables,
        consumableSlots: inv.consumableSlots,
        charms: inv.charms.map((c) => c.id),
        charmSlots: inv.charmSlots,
      },
      seen: [...this.itemPools.seen],
      identified: [...this.tinctures.identified],
      familiars: this.familiars.map((f) => ({ kind: f.kind, angle: f.angle, timer: f.timer })),
      transformations: this.transformations.map((t) => t.id),
      roomHistory: this.roomHistory,
      openedLinks: [...this.openedLinks],
      unlockedLinks: [...this.unlockedLinks],
      mapKnown: [...this.mapKnown],
      mapForgotten: [...this.mapForgotten],
      loreFound: this.loreFound,
      omen: this.omen?.id ?? null,
      floorInfo: this.floorInfo,
      bossDef: this.bossDef?.id ?? null,
      cutscene: this.cutscene,
      cutsceneSteps: this.cutsceneSteps,
      cutsceneTotal: this.cutsceneTotal,
      cutsceneQueue: this.cutsceneQueue,
      trail: Array.from(this.trail),
      shootTrail: Array.from(this.shootTrail),
      tally: this.tally,
      n,
    };
    // One deep copy, so the save never changes as the run goes on.
    return JSON.parse(JSON.stringify(state)) as PersistentState;
  }

  /**
   * Puts saved fields back. With `rooms` true (the `before` half) the floor, its layout and its rooms come
   * back too; the `after` half leaves the rooms as the rebuilt room made them.
   */
  private applyPersistent(saved: PersistentState, rooms: boolean): void {
    // A copy: the run changes its rooms and lists as it goes, and the checkpoint must not change with them.
    const s = JSON.parse(JSON.stringify(saved)) as PersistentState;
    const d = this.data;
    const item = (id: string): ItemDef => {
      const it = d.items.get(id);
      if (!it) throw new Error(`Saved run: unknown item ${id}`);
      return it;
    };
    if (rooms) {
      this.floor = s.floor;
      this.roomIndex = s.roomIndex;
      this.layout = { ...s.layout, grid: Int16Array.from(s.layout.grid) };
      this.roomStates = s.roomStates;
      this.enemies.restoreFree(s.pools.enemies);
      this.shots.restoreFree(s.pools.shots);
      this.pickups.restoreFree(s.pools.pickups);
    }
    this.rng.restore(s.rng);
    loadPlayer(this.player, s.player);
    if (this.twin && s.twin) loadPlayer(this.twin, s.twin);

    const inv = this.inventory;
    const si = s.inventory;
    inv.items.length = 0;
    inv.items.push(...si.items.map(item));
    inv.gears = si.gears;
    inv.flares = si.flares;
    inv.keys = si.keys;
    inv.goldenFlare = si.goldenFlare;
    inv.goldenKey = si.goldenKey;
    inv.pickupStats.length = 0;
    inv.pickupStats.push(...si.pickupStats);
    inv.active = si.active ? { item: item(si.active.id), charge: si.active.charge } : null;
    inv.activesTaken.length = 0;
    inv.activesTaken.push(...si.activesTaken.map(item));
    inv.consumables.length = 0;
    inv.consumables.push(...si.consumables);
    inv.consumableSlots = si.consumableSlots;
    inv.charms.length = 0;
    for (const id of si.charms) {
      const c = d.charms.get(id);
      if (!c) throw new Error(`Saved run: unknown charm ${id}`);
      inv.charms.push(c);
    }
    inv.charmSlots = si.charmSlots;
    this.itemPools.seen.clear();
    for (const id of s.seen) this.itemPools.seen.add(id);
    this.tinctures.identified.clear();
    for (const id of s.identified) this.tinctures.identified.add(id);

    this.transformations.length = 0;
    this.perks.clear();
    for (const id of s.transformations) {
      const t = d.transformations.find((x) => x.id === id);
      if (!t) throw new Error(`Saved run: unknown transformation ${id}`);
      this.transformations.push(t);
      for (const perk of t.perks) this.perks.add(perk);
    }
    this.roomHistory = s.roomHistory;
    const setOf = <T>(set: Set<T>, list: readonly T[]): void => {
      set.clear();
      for (const v of list) set.add(v);
    };
    setOf(this.openedLinks, s.openedLinks);
    setOf(this.unlockedLinks, s.unlockedLinks);
    setOf(this.mapKnown, s.mapKnown);
    setOf(this.mapForgotten, s.mapForgotten);
    this.loreFound.length = 0;
    this.loreFound.push(...s.loreFound);
    this.omen = s.omen ? (d.omens.find((o) => o.id === s.omen) ?? null) : null;
    this.floorInfo = s.floorInfo;
    this.bossDef = s.bossDef ? (d.enemies.get(s.bossDef) ?? null) : null;
    this.cutscene = s.cutscene;
    this.cutsceneSteps = s.cutsceneSteps;
    this.cutsceneTotal = s.cutsceneTotal;
    this.cutsceneQueue.length = 0;
    this.cutsceneQueue.push(...s.cutsceneQueue);
    this.trail.set(s.trail);
    this.shootTrail.set(s.shootTrail);
    // Saves from before a tally field existed start it at zero.
    this.tally = { ...newTally(), ...s.tally };
    this.branches = [...(s.branches ?? [])];
    const self = this as unknown as Record<string, number | boolean | string | null>;
    for (const k of World.NUMBERS) if (k in s.n) self[k] = s.n[k]!;

    // What follows from the items: hooks, shot composition, stats. Then the familiars as they were.
    this.rebuildCombat();
    this.recalcStats();
    this.familiars.length = 0;
    for (const f of s.familiars) {
      const fam = new FamiliarEntity(this.tuning.shotFx.maxHitList);
      fam.kind = f.kind;
      fam.angle = f.angle;
      fam.timer = f.timer;
      fam.x = fam.px = this.player.x;
      fam.y = fam.py = this.player.y;
      this.familiars.push(fam);
    }
  }

  /** The step that changed rooms is over: the checkpoint gets its `after` half. */
  private finishCheckpoint(): void {
    const c = this.pendingCheckpoint;
    if (!c) return;
    this.pendingCheckpoint = null;
    this.lastCheckpoint = { ...c, after: this.capturePersistent() };
  }

  /** Builds this World from a checkpoint (see runSave.ts). */
  private resumeFrom(cp: RoomCheckpoint): void {
    this.applyPersistent(cp.before, true);
    this.enterRoom(cp.room, cp.slot);
    this.pendingCheckpoint = null;
    this.applyPersistent(cp.after, false);
    const state = this.roomState;
    this.pedestals = state.pedestals;
    this.fixtures = state.fixtures;
    this.statue = state.statue;
    regroupFamiliars(this);
    this.lastCheckpoint = cp;
  }

  stateHash(): string {
    let h = 2166136261;
    const mix = (v: number): void => {
      const n = Math.round(v * 1000) | 0;
      h ^= n & 0xff;
      h = Math.imul(h, 16777619);
      h ^= (n >>> 8) & 0xff;
      h = Math.imul(h, 16777619);
      h ^= (n >>> 16) & 0xff;
      h = Math.imul(h, 16777619);
      h ^= (n >>> 24) & 0xff;
      h = Math.imul(h, 16777619);
    };
    const p = this.player;
    mix(this.runSteps);
    mix(p.x);
    mix(p.y);
    mix(p.health.totalHalves);
    if (this.twin) {
      mix(this.twin.x);
      mix(this.twin.y);
      mix(this.twin.health.totalHalves);
    }
    mix(this.floor);
    mix(this.roomIndex);
    mix(this.kills);
    mix(this.inventory.gears);
    mix(this.inventory.flares);
    mix(this.inventory.keys);
    mix(this.inventory.items.length);
    for (const pk of this.pickups.items) {
      if (!pk.active) continue;
      mix(pk.x);
      mix(pk.y);
    }
    for (const e of this.enemies.items) {
      if (!e.active) continue;
      mix(e.id);
      mix(e.x);
      mix(e.y);
      mix(e.hp);
    }
    for (const s of this.shots.items) {
      if (!s.active) continue;
      mix(s.x);
      mix(s.y);
    }
    return (h >>> 0).toString(16).padStart(8, '0');
  }
}

/** A character's own shot as a stand-in item, so the loadout treats it like any other shot item. */
/** A Trial's character (§24): its hearts, flares and items in place of, or added to, the character's own. */
export function trialCharacter(ch: CharacterDef, trial: TrialDef): CharacterDef {
  return {
    ...ch,
    hearts: trial.hearts ? { ...trial.hearts } : ch.hearts,
    start: {
      ...ch.start,
      flares: trial.flares ?? ch.start.flares,
      items: [...ch.start.items, ...trial.items],
    },
  };
}

/**
 * Easy's extra hearts: wax containers for those who carry wax, otherwise the hearts the character lives on (ember
 * for Spark and Ghostlight, soot for Soot).
 */
export function easyCharacter(ch: CharacterDef, extra: number): CharacterDef {
  const h = ch.hearts;
  const kind = ch.rules.includes('sootOnly')
    ? 'soot'
    : ch.rules.includes('noWax') || (h.wax === 0 && h.ember > 0)
      ? 'ember'
      : h.wax === 0 && h.soot > 0
        ? 'soot'
        : 'wax';
  return { ...ch, hearts: { ...h, [kind]: h[kind] + extra } };
}

function characterShotItem(ch: CharacterDef): ItemDef {
  return {
    id: `character_${ch.id}`,
    name: ch.name,
    tagline: '',
    description: '',
    type: 'passive',
    quality: 0,
    pools: {},
    sets: [],
    stats: {},
    onGain: {},
    mapReveal: '',
    dropRules: [],
    lockedChestFreeChance: 0,
    unlock: null,
    look: { color: 'amber', label: '' },
    shot: ch.shot!,
  } as ItemDef;
}

/** A flame's state for the run save. */
function savePlayer(p: Player): SavedPlayer {
  return {
    x: p.x,
    y: p.y,
    px: p.px,
    py: p.py,
    vx: p.vx,
    vy: p.vy,
    kbx: p.kbx,
    kby: p.kby,
    kbSteps: p.kbSteps,
    invuln: p.invuln,
    fireCooldown: p.fireCooldown,
    facing: p.facing,
    shooting: p.shooting,
    recoil: p.recoil,
    recoilDir: p.recoilDir,
    state: p.state,
    deathTimer: p.deathTimer,
    cause: p.cause,
    onWater: p.onWater,
    soak: p.soak,
    slow: p.slow,
    charge: p.charge,
    chargeDir: p.chargeDir,
    dash: p.dash,
    dashVx: p.dashVx,
    dashVy: p.dashVy,
    buffer: Array.from(p.buffer),
    hearts: p.health.hearts,
  };
}

function loadPlayer(p: Player, sp: SavedPlayer): void {
  p.x = sp.x;
  p.y = sp.y;
  p.px = sp.px;
  p.py = sp.py;
  p.vx = sp.vx;
  p.vy = sp.vy;
  p.kbx = sp.kbx;
  p.kby = sp.kby;
  p.kbSteps = sp.kbSteps;
  p.invuln = sp.invuln;
  p.fireCooldown = sp.fireCooldown;
  p.facing = sp.facing;
  p.shooting = sp.shooting;
  p.recoil = sp.recoil;
  p.recoilDir = sp.recoilDir;
  p.state = sp.state;
  p.deathTimer = sp.deathTimer;
  p.cause = sp.cause;
  p.onWater = sp.onWater;
  p.soak = sp.soak;
  p.slow = sp.slow;
  p.charge = sp.charge;
  p.chargeDir = sp.chargeDir;
  p.dash = sp.dash;
  p.dashVx = sp.dashVx;
  p.dashVy = sp.dashVy;
  p.buffer.set(sp.buffer);
  p.health.hearts.length = 0;
  p.health.hearts.push(...sp.hearts);
}
