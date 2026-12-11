import type { Poolable } from '../core/pool';
import type { WeaponKind } from '../schema/types';
import { NO_MODS, type ShotMods } from '../systems/combat/volley';

export const OWNER_PLAYER = 0;
export const OWNER_ENEMY = 1;
/** Shots from a charmed enemy: they hurt other enemies, never Wick. */
export const OWNER_CHARMED = 2;

/** Shot tint: 0 = player spark, 1 = cyan, 2 = violet, 3 = white. */
export const SHOT_TINT_PLAYER = 0;
export const SHOT_TINT_CYAN = 1;
export const SHOT_TINT_VIOLET = 2;
export const SHOT_TINT_WHITE = 3;

/** Weapon phases. Orbit: circling, then launched. Blade: out, then back. Lob: first arc, then the bounce. */
export const PHASE_A = 0;
export const PHASE_B = 1;

export class Projectile implements Poolable {
  active = false;
  poolIndex = 0;
  owner = OWNER_PLAYER;
  x = 0;
  y = 0;
  px = 0;
  py = 0;
  vx = 0;
  vy = 0;
  radius = 4;
  damage = 0;
  life = 0;
  maxLife = 0;
  /** Visual height above the ground; sparks drop to 0 at the end of their range. */
  z = 0;
  knockback = 0;
  blockedByObstacles = true;
  tint = SHOT_TINT_PLAYER;
  /** Mixed item tint (0xRRGGBB), or -1 for the default look. */
  color = -1;
  /** Enemy name for "cause of death". */
  source = '';
  /** Charmed enemy that fired it (so it doesn't hit itself). */
  shooter = 0;

  // ---- Milestone 4: composed shots
  weapon: WeaponKind = 'spark';
  mods: ShotMods = NO_MODS;
  age = 0;
  /** Where the shot would be without its corkscrew offset. */
  bx = 0;
  by = 0;
  /** Starting speed (px/s), for acceleration and relaunches. */
  speed = 0;
  pierceLeft = 0;
  bounceLeft = 0;
  /** Enemy shots that roll to a stop once their bounces are used up: speed kept each step (0: none). */
  roll = 0;
  /** Enemy shots: radians per step they turn toward their target (0: straight). */
  homing = 0;
  /** Enemy shots that light the dark, and light the spot where they land (the Glowmaw). */
  glow = false;
  /** Enemy shots that leave ink where they pass (the Bound Librarian). */
  inks = false;
  /** Enemy shots in a turning, tightening ring around (ox, oy) at angle `a` (the Librarian's pages). */
  ringR = 0;
  ringDR = 0;
  ringW = 0;
  /** The Keeper of Hours' shots: 0 none, 1 flying out, 2 holding still, 3 running back. */
  rewind = 0;
  /** Steps left out, or held; how far it went out, in full-speed steps (it runs back as far). */
  rewindLeft = 0;
  rewindHold = 0;
  rewindTravel = 0;
  /** 0 for a fired shot; splits and shards are deeper, and only depth 0 splits. */
  depth = 0;
  /** Recently hit enemies (by id) and the step of each hit, so piercing shots hit each one once per cooldown. */
  readonly hitIds: Int32Array;
  readonly hitAt: Int32Array;
  hitN = 0;

  /** `hitMemory`: how many recent hits it remembers (tuning.shotFx.maxHitList). */
  constructor(hitMemory: number) {
    this.hitIds = new Int32Array(Math.max(1, hitMemory));
    this.hitAt = new Int32Array(Math.max(1, hitMemory));
  }
  phase = PHASE_A;
  /** Orbit: angle around Wick. Lob: start point. */
  a = 0;
  ox = 0;
  oy = 0;
  /** Lob: landing point; steps in the current arc. */
  tx = 0;
  ty = 0;
  arc = 0;
  /** Every-nth shot (drawn bigger). */
  big = false;
  /** Lob: blast radius (px) and multiplier; 0 radius means it only lands (oil flask). */
  blast = 0;
  /** Oil Flask: a fire pool where it lands. */
  flask = false;
  /** Fired by The Pair's second flame (a boomerang comes back to it). */
  fromTwin = false;
  /** Oil Flask: the fire pool's numbers (the active's params when thrown). */
  flaskPool: Readonly<Record<string, number>> | null = null;
  /** Steps until the next slowing-trail patch (Tidewalker). */
  trailTimer = 0;
  /** Steps until the homing target is looked up again, and the target's enemy id. */
  retarget = 0;
  target = 0;
}
