import type { ShootDir } from '../core/input';
import { Health } from '../systems/health';

export type PlayerState = 'alive' | 'dying' | 'dead';

/** Wick. Plain data; the World moves it. */
export class Player {
  readonly id = 0;
  x = 0;
  y = 0;
  px = 0;
  py = 0;
  vx = 0;
  vy = 0;
  kbx = 0;
  kby = 0;
  kbSteps = 0;
  radius: number;
  invuln = 0;
  fireCooldown = 0;
  facing: ShootDir = 3;
  shooting: ShootDir = 0;
  recoil = 0;
  recoilDir: ShootDir = 0;
  state: PlayerState = 'alive';
  deathTimer = 0;
  cause = '';
  onWater = false;
  readonly health: Health;
  /** Status steps left: soak (fire rate down) and slow (§7). */
  soak = 0;
  slow = 0;
  /** Beam weapon: steps spent charging (while the shoot input is held). */
  charge = 0;
  /** The direction the beam is charging toward. */
  chargeDir: ShootDir = 0;
  /** Spare Spring dash: steps left and its velocity. */
  dash = 0;
  dashVx = 0;
  dashVy = 0;
  /** Steps left on each buffered press (active, flare, consumable, swap). */
  readonly buffer = new Int32Array(4);

  constructor(radius: number, health: Health) {
    this.radius = radius;
    this.health = health;
  }
}
