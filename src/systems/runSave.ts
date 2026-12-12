/**
 * Save-and-quit (§4, §30): what a run is, as JSON.
 *
 * The run is saved "between rooms": as Wick walks into a room, the World keeps a checkpoint made of
 *  - `before`: everything that lasts between rooms, just before the room was built, and
 *  - `after`: the same fields at the end of that step (an active item's charge spent, a card used up).
 * Loading builds a World from `before`, builds the room again exactly as it was built the first time (same
 * random numbers, same pool slots), then lays `after` on top. Rooms themselves are never saved half-fought.
 *
 * Everything here is plain JSON: items, charms and omens are kept by id.
 */
import type { RngState, StreamName } from '../core/rng';
import { isObject, SaveError, type RecordKind } from '../core/save';
import type { GameEvents } from '../core/events';
import type { ShootDir } from '../core/input';
import type { PlayerState } from '../entities/player';
import type { Heart } from './health';
import type { HeldConsumable } from './consumables';
import type { RoomSnapshot } from './combat/actives';
import type { RoomState, CutsceneKind } from './world';
import type { FloorRoom } from './floorGen';
import type { StatMods } from './stats';
import type { FamiliarKind } from '../schema/types';
import type { RunTally } from '../meta/tally';

export interface SavedLayout {
  seed: string;
  floor: number;
  biome: string;
  width: number;
  height: number;
  grid: number[];
  rooms: FloorRoom[];
  startIndex: number;
  bossIndex: number;
  attempts: number;
}

export interface SavedPlayer {
  x: number;
  y: number;
  px: number;
  py: number;
  vx: number;
  vy: number;
  kbx: number;
  kby: number;
  kbSteps: number;
  invuln: number;
  fireCooldown: number;
  facing: ShootDir;
  shooting: ShootDir;
  recoil: number;
  recoilDir: ShootDir;
  state: PlayerState;
  deathTimer: number;
  cause: string;
  onWater: boolean;
  soak: number;
  slow: number;
  charge: number;
  chargeDir: ShootDir;
  dash: number;
  dashVx: number;
  dashVy: number;
  buffer: number[];
  hearts: Heart[];
}

export interface SavedInventory {
  items: string[];
  gears: number;
  flares: number;
  keys: number;
  goldenFlare: boolean;
  goldenKey: boolean;
  pickupStats: StatMods[];
  active: { id: string; charge: number } | null;
  activesTaken: string[];
  consumables: HeldConsumable[];
  consumableSlots: number;
  charms: string[];
  charmSlots: number;
}

export interface SavedFamiliar {
  kind: FamiliarKind;
  angle: number;
  timer: number;
}

/** Everything about a run that lasts from one room to the next. */
export interface PersistentState {
  floor: number;
  roomIndex: number;
  layout: SavedLayout;
  roomStates: RoomState[];
  rng: Record<StreamName, RngState>;
  /** Free slots of the enemy, shot and pickup pools, as they'll be once the room being left is gone. */
  pools: { enemies: number[]; shots: number[]; pickups: number[] };
  player: SavedPlayer;
  /** The Pair's second flame (null for everyone else; missing in saves from before it). */
  twin?: SavedPlayer | null;
  /** Alternate paths taken (World.branches; missing in saves from before them). */
  branches?: string[];
  inventory: SavedInventory;
  seen: string[];
  identified: string[];
  familiars: SavedFamiliar[];
  transformations: string[];
  roomHistory: RoomSnapshot[];
  openedLinks: string[];
  unlockedLinks: string[];
  mapKnown: number[];
  mapForgotten: number[];
  loreFound: string[];
  omen: string | null;
  floorInfo: GameEvents['floorStarted'] | null;
  bossDef: string | null;
  cutscene: CutsceneKind | null;
  cutsceneSteps: number;
  cutsceneTotal: number;
  cutsceneQueue: [CutsceneKind, number][];
  trail: number[];
  shootTrail: number[];
  tally: RunTally;
  /** Plain numbers and flags, by field name (see World.NUMBERS). */
  n: Record<string, number | boolean | string | null>;
}

export interface RoomCheckpoint {
  /** The room being entered and the door slot (null: placed in the middle). */
  room: number;
  slot: number | null;
  /** The room change happened while Wick moved, before his trail was written for the step. */
  trailPending: boolean;
  /** That step's shoot direction (for the trail). */
  shoot: ShootDir;
  before: PersistentState;
  after: PersistentState;
}

/** A saved run, as stored and exported. */
export interface RunSave {
  seed: string;
  character: string;
  /** Wall-clock time it was saved (ISO), for the title screen. */
  savedAt: string;
  /** "The Flooded Belfry II", for the title screen. */
  floorName: string;
  checkpoint: RoomCheckpoint;
  /** Run options (mode, trial, daily date), kept as given. */
  options: Record<string, string | number | boolean | null>;
}

/** The saved-run record (one at a time; Continue loads it and clears it). */
export const runRecord: RecordKind<RunSave | null> = {
  kind: 'run',
  key: 'emberfall.run',
  version: 1,
  migrations: {},
  fresh: () => null,
  check(data) {
    if (data === null) return null;
    if (!isObject(data)) throw new SaveError('the saved run is not an object');
    const cp = data['checkpoint'];
    if (
      typeof data['seed'] !== 'string' ||
      typeof data['character'] !== 'string' ||
      !isObject(cp) ||
      !isObject(cp['before']) ||
      !isObject(cp['after']) ||
      typeof cp['room'] !== 'number'
    )
      throw new SaveError('the saved run is missing parts');
    return {
      seed: data['seed'],
      character: data['character'],
      savedAt: typeof data['savedAt'] === 'string' ? data['savedAt'] : '',
      floorName: typeof data['floorName'] === 'string' ? data['floorName'] : '',
      checkpoint: cp as unknown as RoomCheckpoint,
      options: isObject(data['options']) ? (data['options'] as RunSave['options']) : {},
    };
  },
};
