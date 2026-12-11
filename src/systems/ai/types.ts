import type { Rng } from '../../core/rng';
import type { Enemy } from '../../entities/enemy';
import type { Player } from '../../entities/player';
import type { Projectile } from '../../entities/projectile';
import type { EnemyShotColor, ShotSpeedName } from '../../schema/types';
import type { Room } from '../roomLoader';
import type { Hazard } from '../terrain';
import type { Finale } from '../finale';

/** Who an enemy is going after: Wick, or another enemy when charm is involved. */
export interface AiTarget {
  x: number;
  y: number;
  alive: boolean;
}

/** What behaviors may touch. The World implements this. */
export interface AiWorld {
  readonly player: Player;
  /** The enemy's target this step (reuses one object: read it at once). */
  targetOf(e: Enemy): AiTarget;
  readonly room: Room;
  readonly hz: number;
  readonly aiRng: Rng;
  fireEnemyShot(
    e: Enemy,
    angle: number,
    speed: ShotSpeedName,
    color: EnemyShotColor | undefined,
  ): Projectile | null;
  emitTell(e: Enemy, kind: string): void;
  emitAttack(e: Enemy, kind: string): void;
  emitLanded(e: Enemy): void;
  /** Where the enemy's target was `stepsAgo` steps ago (Rustcrawler). Reuses one object: read it at once. */
  pastTarget(e: Enemy, stepsAgo: number): { x: number; y: number };
  /** The nearest spot to (x, y) where `e` fits. Reuses one object: read it at once. */
  freeSpotNear(x: number, y: number, e: Enemy): { x: number; y: number };
  /** How many enemies `e` has summoned that are still alive. */
  minions(e: Enemy): number;
  spawnMinion(e: Enemy, defId: string): Enemy | null;
  /** Boss attacks that change the room. */
  readonly hazards: Hazard[];
  /** Hazards the boss owns (made by pistonPattern); cleared when it dies. */
  addBossPiston(tx: number, ty: number): Hazard;
  cuePiston(h: Hazard): void;
  /** Marks a band of floor that is about to flood (ripples), then floods it. */
  setFloodWarning(x0: number, x1: number, steps: number, total?: number): void;
  flood(x0: number, x1: number, steps: number): void;
  killEnemy(e: Enemy): void;
  /** Which way Wick was shooting `stepsAgo` steps ago (0: not shooting; 1 up, 2 right, 3 down, 4 left). */
  pastShootDir(stepsAgo: number): number;
  /** Puts out the room's lanterns for good (the Glowmaw). */
  douse(e: Enemy): void;
  /** Its summoned look-alikes crumble (the Margin Wraith). */
  killMinions(e: Enemy): void;
  /** The finale's effects: hands, whirlpools, foam, rising water and the Great Lantern. */
  readonly finale: Finale;
  /** The water takes an edge of the arena (the Undertow). */
  floodEdge(side: 'N' | 'E' | 'S' | 'W'): void;
  /** The Keeper of Hours: the shot flies `outSteps`, holds still `holdSteps`, then runs back the way it came. */
  rewindShot(shot: Projectile, outSteps: number, holdSteps: number): void;
  /** The Hollow Wick: Wick's own volley, fired from the enemy at `angle`. */
  fireMirrorVolley(e: Enemy, angle: number, speedMult: number, color: EnemyShotColor | undefined): void;
  /** Steps between Wick's shots at his fire rate. */
  playerFirePeriod(): number;
}
