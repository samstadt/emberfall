import type { Poolable } from '../core/pool';
import type { BehaviorDef, ChampionTrait, EnemyDef, TellKind } from '../schema/types';

/** Slots of per-behavior AI state: 8 numbers for each of up to 4 behaviors. */
export const AI_SLOTS_PER_BEHAVIOR = 8;

export class Enemy implements Poolable {
  active = false;
  poolIndex = 0;
  /** Stable id, unique within a run. */
  id = 0;
  def!: EnemyDef;
  x = 0;
  y = 0;
  px = 0;
  py = 0;
  /** Desired velocity set by behaviors each step (px/s). */
  vx = 0;
  vy = 0;
  kbx = 0;
  kby = 0;
  kbSteps = 0;
  radius = 6;
  hp = 1;
  maxHp = 1;
  flash = 0;
  /** Steps left frozen after spawning (no AI, no contact damage). */
  freeze = 0;
  freezeTotal = 0;
  /** Height for hops (visual + no contact while airborne). */
  z = 0;
  airborne = false;
  /** Landing marker for hops. */
  hasMark = false;
  markX = 0;
  markY = 0;
  /** Dying with a tell (e.g. Drip wobbling before it splits). -1 when not dying. */
  dying = -1;
  dyingTotal = 0;
  tell: TellKind | '' = '';
  /**
   * Which behavior owns the enemy's current attack (warning, hop or shots): its AI slot + 1, or 0 when free.
   * A behavior starts an attack only while this is 0, so attacks never overlap whatever order they're listed in.
   */
  busy = 0;
  tellProgress = 0;
  aimX = 0;
  aimY = 1;
  /** Underground (Rustcrawler) or faded out (Hollow Choir): can't be hit, touched or targeted. */
  hidden = false;
  /** The enemy that summoned this one (Barnacle Cluster), 0 for none. */
  owner = 0;
  /** Summoned, or split off something summoned: keeps its listed HP whatever the floor's scaling. */
  fodder = false;
  /** The behaviours it runs now: the def's, or a boss's current phase's. */
  behaviors: readonly BehaviorDef[] = [];
  /** Bosses: 0 for the first phase. */
  phase = 0;
  /** Champion trait (§18), or '' for an ordinary enemy. */
  champion: ChampionTrait | '' = '';
  /** Movement speed multiplier (hardened and swift champions). */
  speedMult = 1;
  /** Steps it can't be hurt (shielded champions after a hit, bosses between phases). */
  invuln = 0;
  /** Shrouded champions: where it is in its fade cycle. Leeching: steps to the next heal. */
  shroudT = 0;
  leechT = 0;
  /** Which way it faces (radians): Lampjack's shield. */
  face = 0;
  /** How visible it is, 0..1 (the Hollow Choir fading; drawn only). */
  fade = 1;
  /** A light it carries somewhere else (the Glowmaw's lure): radius in px, 0 for none. */
  lureX = 0;
  lureY = 0;
  lureR = 0;
  /** Where the lure is in its circle around Wick (radians). */
  lureA = 0;
  /** Damage taken is multiplied by this (the Undertow once the Great Lantern burns). */
  takenMult = 1;
  /** Short label for the debug overlay. */
  state = '';
  readonly ai = new Float64Array(AI_SLOTS_PER_BEHAVIOR * 4);

  // ---- Status effects (§7), in steps left. See systems/combat/status.ts.
  burn = 0;
  burnTick = 0;
  burnDamage = 0;
  frozen = 0;
  /** Can't be frozen again until this reaches 0. */
  freezeImmune = 0;
  /** Frozen with ice shards to release on death, and their damage. */
  shardDamage = 0;
  slow = 0;
  slowMult = 1;
  fear = 0;
  charm = 0;
  /** Stunned by the Bell of Waking: like frozen, without shards. */
  stun = 0;
  /** Clockheart's time bubble: movement owed at the slowed rate. */
  timeAcc = 0;
  /** Charmed: steps until its touch hurts another enemy again. */
  charmHitCd = 0;
}
