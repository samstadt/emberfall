/** A patch on the ground (§11 effects): fire puddles, soot clouds, the oil fire pool, slowing trails. */
export type AreaKind = 'fire' | 'soot' | 'oil' | 'trail' | 'embers';

export interface Area {
  kind: AreaKind;
  x: number;
  y: number;
  radius: number;
  /** Steps left, and the total (for fading). */
  steps: number;
  total: number;
  /** Damage to each enemy inside, every `tick` steps (0: none). */
  damage: number;
  tick: number;
  timer: number;
  /** Seconds of slow given to enemies inside (0: none). */
  slowSeconds: number;
}
