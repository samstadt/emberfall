import type { PaletteKey } from '../art/palette';

export type ShotSpeedName = 'slow' | 'normal' | 'fast';
export type EnemyShotColor = 'cyan' | 'violet' | 'shotWhite';
export const TELL_KINDS = [
  'crouch',
  'glow',
  'wobble',
  'rumble',
  'flap',
  'rear',
  'bulge',
  'hiss',
  'sing',
  'brighten',
  'flutter',
  'fade',
  'jaw',
  'surge',
  'ripple',
  'swirl',
  'rise',
] as const;
export type TellKind = (typeof TELL_KINDS)[number];

export interface TellDef {
  kind: TellKind;
  steps: number;
}

export interface ChaseDef {
  kind: 'chase';
  speedScale?: number;
}
export interface HopDef {
  kind: 'hop';
  interval: number;
  /** In tiles. */
  range: number;
  airSteps: number;
  tell: TellDef;
}
export interface RingShotDef {
  kind: 'ringShot';
  on: 'land' | 'interval';
  count: number;
  speed: ShotSpeedName;
  color?: EnemyShotColor;
  interval?: number;
  angleOffsetDeg?: number;
  /** Interval rings only: a warning before each ring. */
  tell?: TellDef;
  /** Each ring turns this much from the last (spirals). */
  spinDeg?: number;
  /** The interval shrinks to this fraction of itself as the enemy's HP runs out (Matron Cistern). */
  hasteTo?: number;
}
export interface BurstShotDef {
  kind: 'burstShot';
  interval: number;
  count: number;
  spacing: number;
  speed: ShotSpeedName;
  color?: EnemyShotColor;
  tell: TellDef;
}
export interface SplitOnDeathDef {
  kind: 'splitOnDeath';
  into: string;
  count: number;
  tell: TellDef;
}

/** Drifts in a random direction, turning every `turnSteps`. */
export interface WanderDef {
  kind: 'wander';
  turnSteps: number;
  speedScale?: number;
}
/** Erratic flight: a new heading every `interval` steps, toward the target with `towardChance`. */
export interface DartDef {
  kind: 'dart';
  interval: number;
  towardChance: number;
}
/**
 * Up for `interval` steps, then underground (can't be hit) for `underSteps`. It then warns where Wick stood
 * `lagSteps` ago and surfaces there.
 */
export interface BurrowDef {
  kind: 'burrow';
  interval: number;
  underSteps: number;
  lagSteps: number;
  tell: TellDef;
}
/** Circles the target for `interval` steps, hovers (the tell), then dives in a straight line. */
export interface CircleDiveDef {
  kind: 'circleDive';
  interval: number;
  radiusTiles: number;
  /** Dive speed in px/s. */
  diveSpeed: number;
  diveSteps: number;
  tell: TellDef;
}
/** Stands still; when the target lines up in its row or column, rears back and charges until it hits a wall. */
export interface ChargeDef {
  kind: 'charge';
  /** px/s. */
  chargeSpeed: number;
  /** How far off the row or column still counts (px). */
  alignPx: number;
  stunSteps: number;
  cooldown: number;
  tell: TellDef;
}
/** Spawns `into` next to itself every `interval` steps while fewer than `max` of its own are alive. */
export interface SummonDef {
  kind: 'summon';
  into: string;
  interval: number;
  max: number;
  tell: TellDef;
  /** How many come at once (default 1). */
  count?: number;
}
/** A fan of shots toward the target (a swung bell, a wrench, Lampjack's lantern). */
export interface FanShotDef {
  kind: 'fanShot';
  interval: number;
  count: number;
  arcDeg: number;
  speed: ShotSpeedName;
  color?: EnemyShotColor;
  /** Short-range swings: the shots vanish after this many tiles. */
  rangeTiles?: number;
  /** Fire along the way the enemy faces (Lampjack's shield), not straight at the target. */
  fromFacing?: boolean;
  /** The shots leave slowing ink where they pass (the Bound Librarian's ink waves). */
  inks?: boolean;
  tell: TellDef;
}
/** A stream of shots while turning across an arc centred on the target (Matron Cistern's spout). */
export interface SweepDef {
  kind: 'sweep';
  interval: number;
  arcDeg: number;
  /** How long the stream lasts, and a shot every `every` steps. */
  steps: number;
  every: number;
  speed: ShotSpeedName;
  color?: EnemyShotColor;
  tell: TellDef;
}
/** Counts down, warns, then dies (so its death effects go off): the Sexton's bells, gear mines. */
export interface SelfDestructDef {
  kind: 'selfDestruct';
  afterSteps: number;
  tell: TellDef;
}
/** Rides a rail around the room, `insetTiles` in from the walls (the Gearwright's platform). */
export interface RailDef {
  kind: 'rail';
  /** px/s. */
  speed: number;
  insetTiles: number;
}
/** Shots that bounce off walls `bounces` times, then roll to a stop and lie there (the Gearwright's gears). */
export interface BounceShotDef {
  kind: 'bounceShot';
  interval: number;
  count: number;
  spreadDeg: number;
  speed: ShotSpeedName;
  bounces: number;
  /** Speed kept each step once the bounces are used up. */
  drag: number;
  lifeSteps: number;
  color?: EnemyShotColor;
  tell: TellDef;
}
/** Floods a third of the floor with slowing water, marked by ripples first (Matron Cistern). */
export interface FloodDef {
  kind: 'flood';
  interval: number;
  wetSteps: number;
  tell: TellDef;
}
/** Floor pistons fire in patterns, lit before they slam (the Gearwright). */
export interface PistonPatternDef {
  kind: 'pistonPattern';
  interval: number;
  /** Pistons sit every `spacingTiles` tiles in a grid over the room. */
  spacingTiles: number;
}
/** A ring of shots on death. Below `warnBelow` of its HP it shows the `hiss` tell. */
export interface DeathBurstDef {
  kind: 'deathBurst';
  count: number;
  speed: ShotSpeedName;
  color?: EnemyShotColor;
  warnBelow: number;
}

/** Leaves ink on the floor it crosses; the ink slows Wick and fades after `lifeSteps` (Inkblot). */
export interface TrailDef {
  kind: 'trail';
  lifeSteps: number;
}
/**
 * A ghost (Hollow Choir): drifts toward the target through obstacles, then fades out (it can't be hit and
 * doesn't hurt) and back in.
 */
export interface PhaseDef {
  kind: 'phase';
  visibleSteps: number;
  hiddenSteps: number;
  /** How long fading out and in each take (drawn; it can still be hit while fading). */
  fadeSteps: number;
  speedScale?: number;
}
/** Aimed shots every `interval` (only while visible). Homing ones turn toward the target. */
export interface AimedShotDef {
  kind: 'aimedShot';
  interval: number;
  count?: number;
  spreadDeg?: number;
  speed: ShotSpeedName;
  color?: EnemyShotColor;
  /** Degrees per second the shot turns toward the target (0: straight). */
  homingDegPerSec?: number;
  /** Shots last this long (default: until a wall). */
  lifeSteps?: number;
  /** Glowing shots: they light the dark, and light the spot where they land for a while (the Glowmaw). */
  glows?: boolean;
  tell: TellDef;
}
/** A shield on its front blocks shots from within `arcDeg`; it turns toward the target slowly (Lampjack). */
export interface FrontShieldDef {
  kind: 'frontShield';
  arcDeg: number;
  turnDegPerSec: number;
}
/** Flutters (the tell), then becomes one of `count + 1` look-alikes in different spots (the Margin Wraith). */
export interface DecoysDef {
  kind: 'decoys';
  into: string;
  count: number;
  interval: number;
  /** How long the look-alikes stay before they crumble. */
  holdSteps: number;
  tell: TellDef;
}
/** Wickless: stays opposite Wick across the room and fires where Wick was firing `delaySteps` ago. */
export interface MirrorDef {
  kind: 'mirror';
  delaySteps: number;
  fireEvery: number;
  speed: ShotSpeedName;
  color?: EnemyShotColor;
  /** Shots side by side (2 in the second phase). */
  count?: number;
  /** Stays at least this far from Wick (tiles), even when he stands in the middle of the room. */
  keepTiles: number;
}
/** Fades out and back in at another of the room's lecterns (the Bound Librarian). */
export interface TeleportDef {
  kind: 'teleport';
  interval: number;
  /** Steps unseen between lecterns. */
  goneSteps: number;
  tell: TellDef;
}
/** A line of shots across the whole room, with one gap, moving toward the target. */
export interface LineShotDef {
  kind: 'lineShot';
  interval: number;
  /** Shots every `spacingTiles` along the line. */
  spacingTiles: number;
  /** Missing shots in a row where the gap is. */
  gap: number;
  speed: ShotSpeedName;
  color?: EnemyShotColor;
  tell: TellDef;
}
/** A ring of shots around the room's middle that turns and tightens, with one gap (the Librarian's pages). */
export interface PageRingDef {
  kind: 'pageRing';
  interval: number;
  count: number;
  gap: number;
  radiusTiles: number;
  /** Tiles per second the ring tightens; degrees per second it turns. */
  shrinkTilesPerSec: number;
  spinDegPerSec: number;
  color?: EnemyShotColor;
  tell: TellDef;
}
/** A glowing lure drifts toward the target; it is the only light the Glowmaw gives off. */
export interface LureDef {
  kind: 'lure';
  /** px/s. */
  speed: number;
  /** How far the lure strays from the body. */
  reachTiles: number;
  /** The lure circles Wick this far out (tiles), so it stays in sight beside him. */
  orbitTiles: number;
  orbitDegPerSec: number;
}
/** Lunges along a straight line at the lure (or the target), after its jaw outline flashes. */
export interface LungeDef {
  kind: 'lunge';
  interval: number;
  /** px/s. */
  speed: number;
  steps: number;
  tell: TellDef;
}
/** Puts out the room's lanterns, which can't be lit again during the fight (the Glowmaw's last phase). */
export interface DouseDef {
  kind: 'douse';
}

// ---------------------------------------------------------------- The Undertow (the finale)

/** A wall of water crosses the arena from one side, with a gap marked by foam. */
export interface WaveDef {
  kind: 'wave';
  interval: number;
  /** px/s. */
  speed: number;
  spacingTiles: number;
  /** The gap's width in tiles. */
  gapTiles: number;
  color?: EnemyShotColor;
  tell: TellDef;
}
/** Water hands rise under Wick: a ripple where he stands, then the hand. */
export interface HandsDef {
  kind: 'hands';
  interval: number;
  /** Hands in a row, each aimed where Wick is when its ripple starts. */
  count: number;
  /** The ripple before each hand (the tell). */
  rippleSteps: number;
  upSteps: number;
  radiusTiles: number;
}
/** Whirlpools that pull Wick in, harder near the middle; the eye hurts. */
export interface WhirlpoolDef {
  kind: 'whirlpool';
  interval: number;
  max: number;
  lifeSteps: number;
  radiusTiles: number;
  /** px/s at the eye, falling off to 0 at the rim. */
  pull: number;
  tell: TellDef;
}
/** The water rises over the arena's edges (the arena shrinks), a band at a time after a warning. */
export interface RiseWaterDef {
  kind: 'riseWater';
  /** Edges that flood, one tile deep each, in this order. */
  sides: Side[];
  warnSteps: number;
}
/** The scripted moment: Wick stands on the Great Lantern to light it. Until then the Undertow can't be hurt. */
export interface LanternRiteDef {
  kind: 'lanternRite';
  standSteps: number;
  radiusTiles: number;
  /** Progress lost per step off the Lantern. */
  decay: number;
  /** Damage taken once the Lantern burns. */
  damageMult: number;
}

/**
 * The Keeper of Hours: shots fly out, stop, hang for a moment, then run back along their own path to where
 * they were fired from.
 */
export interface RewindShotDef {
  kind: 'rewindShot';
  interval: number;
  /** A ring all round, or a fan aimed at the target. */
  pattern: 'ring' | 'fan';
  count: number;
  /** Fan only: the arc the shots cover. */
  arcDeg?: number;
  speed: ShotSpeedName;
  /** Steps out, steps held still, then the same steps back. */
  outSteps: number;
  holdSteps: number;
  /** Each ring turns this much from the last. */
  spinDeg?: number;
  color?: EnemyShotColor;
  tell: TellDef;
}
/**
 * The Hollow Wick: fires Wick's own volley back at him (count, spread, size, tint, homing, bounces, spectral),
 * as often as Wick can fire times `rateMult`.
 */
export interface MirrorVolleyDef {
  kind: 'mirrorVolley';
  /** Its fire period is Wick's times this (2: half as often). */
  rateMult: number;
  /** Shot speed as a fraction of Wick's own. */
  speedMult: number;
  /** Bursts of this many volleys, then a pause of `restSteps`. */
  burst: number;
  restSteps: number;
  color?: EnemyShotColor;
}

export type BehaviorDef =
  | ChaseDef
  | HopDef
  | RingShotDef
  | BurstShotDef
  | SplitOnDeathDef
  | WanderDef
  | DartDef
  | BurrowDef
  | CircleDiveDef
  | ChargeDef
  | SummonDef
  | DeathBurstDef
  | FanShotDef
  | SweepDef
  | SelfDestructDef
  | RailDef
  | BounceShotDef
  | FloodDef
  | PistonPatternDef
  | TrailDef
  | PhaseDef
  | AimedShotDef
  | FrontShieldDef
  | DecoysDef
  | MirrorDef
  | TeleportDef
  | LineShotDef
  | PageRingDef
  | LureDef
  | LungeDef
  | DouseDef
  | WaveDef
  | HandsDef
  | WhirlpoolDef
  | RiseWaterDef
  | LanternRiteDef
  | RewindShotDef
  | MirrorVolleyDef;
export type BehaviorKind = BehaviorDef['kind'];

export interface BossPhaseDef {
  below: number;
  behaviors: BehaviorDef[];
}

export interface EnemyLook {
  shape: 'circle' | 'square' | 'triangle' | 'hexagon';
  size: number;
  color: PaletteKey;
  label: string;
}

export interface EnemyDef {
  id: string;
  name: string;
  hp: number;
  radius: number;
  speed: number;
  flying: boolean;
  /** Anchored enemies ignore knockback (turrets). */
  anchored: boolean;
  biomes: string[];
  /** The cost of one spawn: the whole group when `group` is set. */
  budgetCost: number;
  /** Comes in a group of this many (min, max), bought together (Gnat Gear). */
  group?: [number, number];
  championAllowed: boolean;
  /** A ghost: moves through obstacles (the Hollow Choir). */
  ghost?: boolean;
  /** Gives off light in the dark (tiles of radius): Lampjack's lantern. */
  lightTiles?: number;
  look: EnemyLook;
  behaviors: BehaviorDef[];
  drops: string;
  boss?: boolean;
  /** Bosses: the line under the name on the boss card. */
  introLine?: string;
  /**
   * Bosses: later phases (§19). `behaviors` is phase 1; each phase here starts when HP drops below `below`
   * (a fraction of max HP), with hit-stop, a flash and a short pause in which the boss can't be hurt.
   */
  phases?: BossPhaseDef[];
}

/** Collision-layer tile kinds (the tileset tile's `type`). */
export const TILE_KINDS = [
  'floor',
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
export type TileKind = (typeof TILE_KINDS)[number];
/** Champion traits (§18): a normal enemy with one of these, a tint and an extra drop. */
export const CHAMPION_TRAITS = [
  'hardened',
  'swift',
  'volatile',
  'splitting',
  'shielded',
  'leeching',
  'shrouded',
  'gilded',
] as const;
export type ChampionTrait = (typeof CHAMPION_TRAITS)[number];
/** Tiles nothing walks through (shots stop on them too). */
export const SOLID_TILE_KINDS: readonly TileKind[] = [
  'rock',
  'marked_rock',
  'crate',
  'urn',
  'barrel',
  'bookshelf',
  'bell',
  'lantern',
];
export const HAZARD_KINDS = ['piston', 'steam_vent', 'leak'] as const;
export type HazardKind = (typeof HAZARD_KINDS)[number];
export type Side = 'N' | 'E' | 'S' | 'W';
import type { RoomShape } from './shapes';

export const TEMPLATE_OBJECT_TYPES = [
  'enemy',
  'boss',
  'trapdoor',
  'pedestal',
  'shop_item',
  'shop_pickup',
  'statue',
  'hazard',
  /** The Bound Librarian's lecterns: she teleports between them. */
  'lectern',
  /** The finale's Great Lantern: Wick stands on it to light it. */
  'greatLantern',
] as const;
export type TemplateObjectType = (typeof TEMPLATE_OBJECT_TYPES)[number];

export interface TemplateObject {
  type: TemplateObjectType;
  /** Floor-tile coordinates inside the 15 × 9 template. */
  tx: number;
  ty: number;
  /** A specific enemy id... */
  enemy?: string;
  /** ...or a pool tag (a biome id): the generator buys enemies from that biome's pool with the room's budget. */
  pool?: string;
  /** Hazards: which one. */
  hazard?: HazardKind;
  /** Hazards: where in its cycle it starts, 0–1 (so pistons can fire in a pattern). */
  offset?: number;
}

/** A room template parsed from Tiled JSON (src/data/rooms/<folder>/<id>.json). */
export interface RoomTemplate {
  id: string;
  folder: string;
  /** Sides that may have doors. */
  doors: Side[];
  difficulty: number;
  weight: number;
  tags: string[];
  /** Map cells the room takes (1x1, 2x1, 1x2, 2x2). */
  shape: RoomShape;
  /** Floor size in tiles: 15 × 9 for one cell, 32 wide or 20 tall for big rooms. */
  w: number;
  h: number;
  /** w × h, row-major. */
  collision: TileKind[];
  objects: TemplateObject[];
}

export type RoomPlacement =
  | 'start'
  | 'ordinary'
  | 'boss'
  | 'required'
  | 'optional'
  | 'secret'
  | 'deepSecret'
  /** Never generated: added off the boss room when the Alcove roll comes up (§16). */
  | 'alcove';
export type DoorStyle =
  'normal' | 'boss' | 'treasure' | 'shop' | 'locked' | 'challenge' | 'sacrifice' | 'secret' | 'alcove';

export interface RoomTypeDef {
  id: string;
  name: string;
  placement: RoomPlacement;
  door: DoorStyle;
  /** Template id for special rooms; empty for ordinary rooms (picked by the generator). */
  template: string;
  mapIcon: string;
  chance: number;
  minFloor: number;
  maxFloor: number;
  /** From this floor on, the door into this room is locked (a key opens it for good). 0: never locked. */
  keyFromFloor: number;
  /** What the room holds, rolled once when Wick first walks in: one option, by weight. */
  contents: RoomContentOption[];
  /** Ordinary rooms: roll the room-clear reward (§20). */
  clearDrop: boolean;
  /** Boss rooms: an item pedestal from this pool appears when the room is cleared ('' for none). */
  clearPedestal: string;
}

export interface PickupSpawnDef {
  /** A drop table id... */
  table?: string;
  /** ...or one pickup id. */
  pickup?: string;
  min: number;
  max: number;
}

export interface RoomContentOption {
  weight: number;
  /** An item pedestal from this pool. */
  pedestal?: string;
  pickups?: PickupSpawnDef;
  /** Shop stock: item slots, pickup slots and the statue, from the template's points. */
  shop?: boolean;
  /** One beggar or machine: an npcs.json id, or "beggar" / "machine" for a random one. */
  npc?: string;
  /** These beggars and machines, side by side. */
  npcs?: string[];
  /** A sacrifice altar. */
  altar?: boolean;
  /** Challenge waves (the floor generator buys them; this just marks the room). */
  waves?: boolean;
  /** The Alcove's Bargain and Grace pedestals. */
  alcove?: boolean;
}

export const PICKUP_KINDS = [
  'gear',
  'flare',
  'key',
  'wax',
  'ember',
  'soot',
  'gilded',
  'oil',
  'chest',
  'tincture',
  'card',
  'charm',
  'note',
] as const;
export type PickupKind = (typeof PICKUP_KINDS)[number];

export interface ChestOutcome {
  weight: number;
  pickups?: PickupSpawnDef;
  /** An item pedestal from this pool. */
  pedestal?: string;
  /** Spawns this many enemies from the biome's pool. */
  fight?: number;
  /** Sends Wick to a random room he has already visited. */
  teleport?: boolean;
}

export interface ChestDef {
  /** touch: walk into it; key: costs keys; flares: costs flares. */
  opens: 'touch' | 'key' | 'flares';
  cost: number;
  /** Half hearts lost opening it (trapped chests). */
  touchDamageHalves: number;
  mimicChance: number;
  /** Enemy id that pops out instead, at mimicChance. */
  mimic: string;
  outcomes: ChestOutcome[];
  /** Besides the outcome: at this chance, one more pickup of this kind (a locked chest's charm, §10). */
  extra?: { chance: number; kind: PickupKind };
}

export interface PickupDef {
  id: string;
  kind: PickupKind;
  name: string;
  /** Weight among the variants of its kind when a drop table names the kind. */
  weight: number;
  /** Gears, flares, keys; half hearts for wax, ember and soot. */
  amount: number;
  /** Lucky gear: permanent Luck. */
  luck?: number;
  /** Golden flare / key: unlimited until the floor ends. */
  golden?: boolean;
  /** Charged key: also gives this many active-item charges. */
  oil?: number;
  chest?: ChestDef;
  /** Tinctures, clock cards and charms: which one (made from consumables.json at load). */
  consumable?: string;
}

export interface DropEntry {
  weight: number;
  /** Any variant of this kind, by the variants' own weights... */
  kind?: PickupKind;
  /** ...or this exact pickup. */
  pickup?: string;
}

export type DropTables = Record<string, DropEntry[]>;

export interface PoolsDef {
  pools: Record<string, { qualityWeights: number[] }>;
  /** Draw from this pool when another one is empty. */
  fallbackPool: string;
  /** The item given when the fallback is empty too. */
  emptyRelic: string;
}

export interface ItemStatMods {
  speed?: number;
  fireRatePoints?: number;
  fireRateMult?: number;
  damagePoints?: number;
  damageFlat?: number;
  damageMult?: number;
  range?: number;
  shotSpeed?: number;
  luck?: number;
}

export interface ItemOnGain {
  waxContainers?: number;
  /** Half hearts. */
  ember?: number;
  soot?: number;
  keys?: number;
  flares?: number;
  gears?: number;
  fullHeal?: boolean;
}

/** Changes how drops come out while the item is held. */
export interface DropRule {
  chance: number;
  fromKind: PickupKind;
  /** Becomes the nearest variant of this kind (by amount)... */
  toKind?: PickupKind;
  /** ...or comes out twice. */
  pair?: boolean;
}

// ------------------------------------------------------------------ Milestone 4: synergies

export const WEAPON_KINDS = ['spark', 'beam', 'lob', 'orbit', 'blade'] as const;
export type WeaponKind = (typeof WEAPON_KINDS)[number];

export const STATUS_KINDS = ['burn', 'freeze', 'slow', 'fear', 'charm'] as const;
export type StatusKind = (typeof STATUS_KINDS)[number];

/** One shot behaviour from an item (§11 steps 4–6). Numbers that aren't given use tuning.shotFx defaults. */
export type ShotBehavior =
  | { kind: 'homing'; strength: number; rangeTiles: number }
  | { kind: 'spiral'; amplitudePx: number; periodSteps: number }
  | { kind: 'accelerate'; perSecond: number }
  | { kind: 'boomerang' }
  | { kind: 'pierce'; count: number }
  | { kind: 'bounce'; count: number }
  | { kind: 'spectral' }
  | { kind: 'explode'; radiusTiles: number; damageMult: number }
  | { kind: 'split'; count: number; damageMult: number }
  | { kind: 'puddle'; seconds: number; damageMult: number; tickSteps: number; radiusTiles: number }
  | { kind: 'chain'; count: number; rangeTiles: number; damageMult: number }
  | {
      kind: 'status';
      effect: StatusKind;
      chance: number;
      perLuck?: number;
      seconds?: number;
      shardDamageMult?: number;
    };
export type ShotBehaviorKind = ShotBehavior['kind'];
export const SHOT_BEHAVIOR_KINDS: readonly ShotBehaviorKind[] = [
  'homing',
  'spiral',
  'accelerate',
  'boomerang',
  'pierce',
  'bounce',
  'spectral',
  'explode',
  'split',
  'puddle',
  'chain',
  'status',
];

export interface ItemShotDef {
  weapon?: WeaponKind;
  multiplicity?: { count: number; spreadDeg?: number; parallelPx?: number };
  behaviors?: ShotBehavior[];
  /** Palette colour blended into the shot's look. */
  tint?: PaletteKey;
  /** Every nth volley is bigger and stronger. */
  everyNth?: { n: number; sizeMult: number; damageMult: number };
}

export const HOOK_NAMES = [
  'onFire',
  'onShotUpdate',
  'onShotHit',
  'onShotExpire',
  'onPlayerHurt',
  'onPlayerDamaged',
  'onPlayerHeal',
  'onKill',
  'onRoomEnter',
  'onRoomClear',
  'onFloorStart',
  'onPickup',
  'onActiveUse',
  'onTick',
  'onStep',
] as const;
export type HookName = (typeof HOOK_NAMES)[number];

/** An item's hook handler: which hook, which effect (from the effects registry), and the effect's numbers. */
export interface ItemHookDef {
  on: HookName;
  effect: string;
  params: Record<string, number>;
}

export const FAMILIAR_KINDS = ['cog', 'moth', 'ghost'] as const;
export type FamiliarKind = (typeof FAMILIAR_KINDS)[number];

export const STAT_CONDITIONS = ['lowHealth', 'unhurt'] as const;

export interface ConditionalStats {
  /**
   * lowHealth: at `halves` half hearts or fewer (any type).
   * unhurt: until Wick is hurt in the room he's in (`halves` is not used).
   */
  when: (typeof STAT_CONDITIONS)[number];
  halves?: number;
  stats: ItemStatMods;
}

export const ACTIVE_EFFECTS = [
  'rewind',
  'stunAll',
  'reroll',
  'oilFlask',
  'snuff',
  'blueprint',
  'tallowPact',
  'dash',
  'jar',
  'ferry',
  'heal',
  'freeFlare',
] as const;
export type ActiveEffect = (typeof ACTIVE_EFFECTS)[number];

export interface ActiveDef {
  /** room: a charge per room cleared; timed: `max` seconds to refill; single: used up; none: free to use. */
  charge: 'room' | 'timed' | 'single' | 'none';
  /** Room charges (1–12) or seconds for timed. */
  max: number;
  effect: ActiveEffect;
  params: Record<string, number>;
}

export interface ItemDef {
  id: string;
  name: string;
  tagline: string;
  description: string;
  type: 'passive' | 'active';
  /** 0–4. */
  quality: number;
  pools: Record<string, number>;
  sets: string[];
  stats: ItemStatMods;
  onGain: ItemOnGain;
  /** Each floor start: show special rooms, or the whole (non-secret) layout. */
  mapReveal: '' | 'special' | 'all';
  dropRules: DropRule[];
  /** Locked chests open without a key this often. */
  lockedChestFreeChance: number;
  unlock: string | null;
  look: { color: PaletteKey; label: string };
  shot?: ItemShotDef;
  hooks?: ItemHookDef[];
  familiars?: { kind: FamiliarKind; count: number }[];
  statsWhen?: ConditionalStats[];
  /** Added to the Alcove room chance. */
  alcoveChance?: number;
  /** An extra life (§12), used up on death: back in the previous room, or right where Wick fell. */
  extraLife?: 'previousRoom' | 'here';
  /** Flares explode `chain` times along a line. */
  flare?: { chain: number; spacingTiles: number; delaySteps: number };
  active?: ActiveDef;
}

export const TRANSFORMATION_PERKS = [
  'timeSlow',
  'flight',
  'mothOnKill',
  'blastImmune',
  'flareFire',
  'waterImmune',
  'slowTrail',
  'bellRing',
] as const;
export type TransformationPerk = (typeof TRANSFORMATION_PERKS)[number];

export interface TransformationDef {
  id: string;
  name: string;
  tagline: string;
  /** Holding tuning.transformations.need items from this set triggers it. */
  set: string;
  stats: ItemStatMods;
  onGain: ItemOnGain;
  perks: TransformationPerk[];
  look: { color: PaletteKey };
}

export interface CharacterDef {
  id: string;
  name: string;
  blurb: string;
  stats: { speed: number; fireRate: number; damage: number; range: number; shotSpeed: number; luck: number };
  /** `gilded`: how many of the wax hearts start gilded. */
  hearts: { wax: number; ember: number; soot: number; gilded?: number };
  start: {
    gears: number;
    flares: number;
    keys: number;
    items: string[];
    active: string | null;
    consumable: string | null;
    charm: string | null;
  };
  /** Character twists (§22). */
  rules: CharacterRule[];
  /** The unlock (unlocks.json) that opens this character, or null if open from the start. */
  unlock: string | null;
  /** How to unlock it, shown on the locked card. */
  hint: string;
  /** Its twist in one or two sentences (character select). */
  twist: string;
  /** Collider radius in px (default tuning.player.radius). */
  radius?: number;
  /** A shot the character always has, read like an item's (Spark's twin sparks). */
  shot?: ItemShotDef;
  /** Multiplies the size of every shot. */
  shotSize?: number;
  look: CharacterLook;
}

export const CHARACTER_RULES = [
  'noWax',
  'sootOnly',
  'waxHealsDouble',
  'flareWhenHurt',
  'flareImmune',
  'flight',
  'emberHalf',
  'extraShopSlot',
  'bargainInGears',
  /** The Pair: a second flame moves mirrored left to right and shoots mirrored; it has its own hearts. */
  'twin',
] as const;
export type CharacterRule = (typeof CHARACTER_RULES)[number];

/** Flame colours (palette keys) and proportions for the placeholder sprite; `alt` once every mark is earned. */
export interface FlameColors {
  outer: PaletteKey;
  rim: PaletteKey;
  mid: PaletteKey;
  core: PaletteKey;
}
export interface CharacterLook extends FlameColors {
  width: number;
  height: number;
  alt: FlameColors;
  /** The Pair: the second flame's colours (and `twinAlt` once every mark is earned). */
  twin?: FlameColors;
  twinAlt?: FlameColors;
}

/** §24: a Trial's rule switches. */
export const TRIAL_RULES = ['noGearDrops', 'noShooting'] as const;
export type TrialRule = (typeof TRIAL_RULES)[number];

/** One room of the tutorial floor: its template, what lies in it and the words drawn on its floor. */
export interface TutorialRoom {
  /** A room template from rooms/tutorial/. Its enemy objects are the room's enemies. */
  template: string;
  /** Pickups lying in the room when Wick first comes in (template floor tiles). */
  pickups?: { pickup: string; tx: number; ty: number }[];
  /** An item on the template's pedestal point. */
  item?: string;
  /** The door into this room needs a key. */
  locked?: boolean;
  /** The pickup inside the room's marked rock (the tutorial has no chance drops). */
  hidden?: string;
  /** Lines drawn on the floor (capitals; up to 3). */
  hint: string[];
  /** The same lines for a gamepad, where they name a key. Left out: `hint` serves both. */
  hintPad?: string[];
}

/** §30: the optional tutorial floor: a fixed row of rooms, first to last. It never counts as a run. */
export interface TutorialDef {
  name: string;
  character: string;
  /** The biome whose look and music it borrows. */
  biome: string;
  rooms: TutorialRoom[];
}

/** §24: one Trial, a preset run: who plays, what they start with and what's switched on. */
export interface TrialDef {
  id: string;
  name: string;
  blurb: string;
  character: string;
  /** An omen on every floor (Dark Hours: Gloom), or null. */
  omen: string | null;
  /** Starting hearts in place of the character's, or null. */
  hearts: { wax: number; ember: number; soot: number } | null;
  /** Items added to the character's own. */
  items: string[];
  /** Starting flares in place of the character's, or null. */
  flares: number | null;
  /** Only items of this set come out of pools (Clockwork Only), or null. */
  itemSet: string | null;
  /** Boss health times this (Flare Runner: a flare's damage never grows, so the bosses give a little), or null. */
  bossHp: number | null;
  rules: TrialRule[];
}

/** The placeholder pictures the Story scene can draw (until Milestone 8's art). */
export const STORY_ARTS = [
  'valley',
  'lantern_lit',
  'flood',
  'spark',
  'wake',
  'lantern_dark',
  'tower',
  'descend',
  'relight',
  'keeper',
  'ledger',
  'hollow',
  'snuffer',
] as const;

/** One story panel (§2): placeholder art drawn by the Story scene, and one line. */
export interface StoryPanel {
  art: string;
  text: string;
}
export interface StoryDef {
  /** Raise it when the intro is rewritten: saves that saw an older one are shown it once more. */
  introVersion: number;
  intro: StoryPanel[];
  /** The goal, on the first floor's card in place of a whisper. */
  goal: string;
  /** Ending panels by ending id (undertow, keeper, hollow). */
  endings: Record<string, StoryPanel[]>;
}

/** §23: one unlock, its goal and what it opens. */
export interface UnlockDef {
  id: string;
  name: string;
  goal: string;
  reward: string;
  condition: UnlockCondition;
  /** Content keys it opens: item:, charm:, tincture:, card:, character:, biome:, mode:, feature:, path:, finale. */
  gives: string[];
}

export type UnlockCondition =
  | { type: 'boss'; id: string }
  | { type: 'bossHitless'; id: string }
  | { type: 'hitlessBosses'; n: number }
  | { type: 'stat'; key: string; n: number }
  | { type: 'allTransformations' }
  | { type: 'allLore' }
  | { type: 'ending'; id: string }
  | { type: 'trial'; id: string }
  | { type: 'run'; won: boolean; minGrace?: number; minDebt?: number }
  /** Every one of these characters has this completion mark. */
  | { type: 'marks'; mark: string; characters: string[] };

export interface BiomeDef {
  id: string;
  name: string;
  floors: number[];
  enemyPool: string[];
  /** Enemy budget for difficulty 1..5 before the floor multiplier. */
  budgetByDifficulty: number[];
  bosses: string[];
  miniBosses: string[];
  templateFolder: string;
  /** The biome's own boss arena (a template tagged boss); without it, the boss room type's template. */
  bossTemplate?: string;
  /** Darkness (§2, §27): rooms are dark outside the light around Wick, lanterns, shots and fungus. */
  dark?: boolean;
  /** The finale (the Great Lantern): one arena, the run's last fight, no trapdoor. */
  finale?: boolean;
  /**
   * An alternate path: this biome can take the place of the named one on the same floors. Its hatch opens
   * beside the trapdoor in the boss room of the floor before (once the save has opened `biome:<id>`).
   */
  branchOf?: string;
  /** Palette colour of trails left on the floor here (Inkblot ink by default; wax in the Chandlery). */
  trailColor?: string;
}

// ------------------------------------------------------------------ Milestone 6: consumables (§13)

/** What a tincture or clock card does. Numbers are in the data. */
export type ConsumableEffect =
  | { kind: 'fullHeal' }
  | { kind: 'stats'; stats: ItemStatMods }
  | { kind: 'ember'; halves: number }
  | { kind: 'spawnPickups'; pickup: string; min: number; max: number }
  | { kind: 'identifyAll' }
  | { kind: 'roomFlight' }
  | { kind: 'forgetMap' }
  | { kind: 'hurt'; halves: number }
  | { kind: 'teleport'; to: 'start' | 'boss' | 'treasure' | 'shop' }
  | { kind: 'revealMap' }
  | { kind: 'resources'; keys?: number; flares?: number; gears?: number }
  | { kind: 'stunAll'; seconds: number }
  | { kind: 'reroll' }
  | { kind: 'stopTime'; seconds: number };
export type ConsumableEffectKind = ConsumableEffect['kind'];
export const CONSUMABLE_EFFECT_KINDS: readonly ConsumableEffectKind[] = [
  'fullHeal',
  'stats',
  'ember',
  'spawnPickups',
  'identifyAll',
  'roomFlight',
  'forgetMap',
  'hurt',
  'teleport',
  'revealMap',
  'resources',
  'stunAll',
  'reroll',
  'stopTime',
];

export interface TinctureDef {
  id: string;
  name: string;
  description: string;
  good: boolean;
  weight: number;
  effect: ConsumableEffect;
}

export interface CardDef {
  id: string;
  name: string;
  description: string;
  weight: number;
  effect: ConsumableEffect;
}

/** A charm's small passive effects (§13). Each is optional; several charms' perks would add up. */
export interface CharmPerks {
  luck?: number;
  /** Cracked Lens: a shot's chance to deal critMult damage, + critPerLuck per Luck. */
  critChance?: number;
  critPerLuck?: number;
  critMult?: number;
  /** Flares given at each floor's start. */
  floorFlares?: number;
  keySaveChance?: number;
  gearDoubleChance?: number;
  /** Hits ignored each floor. */
  floorShield?: number;
  mothOnKillChance?: number;
  shopPriceMult?: number;
  /** At each floor's start, below this many ember hearts, gain one. */
  floorEmberBelow?: number;
  shotSizeMult?: number;
  alcoveChance?: number;
  chalkMarks?: number;
}
export const CHARM_PERK_KEYS = [
  'luck',
  'critChance',
  'critPerLuck',
  'critMult',
  'floorFlares',
  'keySaveChance',
  'gearDoubleChance',
  'floorShield',
  'mothOnKillChance',
  'shopPriceMult',
  'floorEmberBelow',
  'shotSizeMult',
  'alcoveChance',
  'chalkMarks',
] as const;

export interface CharmDef {
  id: string;
  name: string;
  description: string;
  weight: number;
  color: PaletteKey;
  perks: CharmPerks;
}

export interface ConsumablesDef {
  /** Palette colours for tincture bottles, one per tincture, shuffled each run. */
  bottleColors: PaletteKey[];
  tinctures: TinctureDef[];
  cards: CardDef[];
  charms: CharmDef[];
}

/** What a beggar or machine pays out (one option, by weight). */
export interface NpcPayout {
  weight: number;
  /** This pickup, min–max of them (default 1)... */
  pickup?: string;
  /** ...or rolls on this drop table, min–max times. */
  table?: string;
  min?: number;
  max?: number;
  /** An item from this pool, on a pedestal (a beggar then leaves). */
  item?: string;
  /** This item, if it hasn't been seen this run (otherwise the first pickup option). */
  itemId?: string;
  /** Spawns min–max of this enemy. */
  spawn?: string;
  /** Nothing at all. */
  nothing?: boolean;
  /** Fortune Clock: a hint. */
  hint?: boolean;
  /** Shell Swap: the cup game. */
  cups?: boolean;
}

export const NPC_KINDS = ['beggar', 'machine'] as const;
export type NpcKind = (typeof NPC_KINDS)[number];

/** Beggars and machines (§21). */
export interface NpcDef {
  id: string;
  name: string;
  kind: NpcKind;
  description: string;
  color: string;
  /** What one use takes: gears, or half wax hearts. */
  cost: { gears?: number; waxHalves?: number };
  /** Chance a use pays anything (beggars); machines use 1 and put "nothing" in their payouts. */
  payChance: number;
  payouts: NpcPayout[];
  /** Shell Swap: what the right cup pays. */
  prizes?: NpcPayout[];
  /** Machines: what a flare knocks out of it. null for beggars (a flare kills them for nothing). */
  broken: { pickup: string; min: number; max: number } | null;
}

/** The sacrifice altar's rewards (§15); how many touches each needs is in tuning.specialRooms. */
export interface AltarDef {
  lowTable: string;
  chestPickup: string;
  itemPool: string;
}

export interface LoreNote {
  id: string;
  text: string;
}

/** Omens with code behind them (omens.json may only use these ids). */
export const OMEN_IDS = [
  'gloom',
  'fog_of_hours',
  'doubled_floor',
  'veiled_wax',
  'shuffled_hands',
  'restless_doors',
] as const;
export type OmenId = (typeof OMEN_IDS)[number];

/** Floor curses (§17). */
export interface OmenDef {
  id: OmenId;
  name: string;
  description: string;
  /** The HUD icon's colour. */
  color: string;
  weight: number;
  /** Doubled Floor: only on odd floors (it merges a floor with the next). */
  oddFloorsOnly: boolean;
}
