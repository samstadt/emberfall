import type { FamiliarKind } from '../schema/types';

/** A friend that follows Wick between rooms (§12): cogs, moths and the lantern ghost. Plain data. */
export class Familiar {
  kind: FamiliarKind = 'cog';
  x = 0;
  y = 0;
  px = 0;
  py = 0;
  /** Cog: angle around Wick. */
  angle = 0;
  /** Ghost: steps to the next shot. */
  timer = 0;
  /** Recently hit enemies and when (per-enemy hit cooldown). */
  readonly hitIds: Int32Array;
  readonly hitAt: Int32Array;
  hitN = 0;

  /** `hitMemory`: how many recent hits it remembers (tuning.shotFx.maxHitList). */
  constructor(hitMemory: number) {
    this.hitIds = new Int32Array(Math.max(1, hitMemory));
    this.hitAt = new Int32Array(Math.max(1, hitMemory));
  }
  /** Moth: the enemy it's chasing (id), 0 for none. */
  target = 0;
}
