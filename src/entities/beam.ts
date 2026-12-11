/** A fired beam (Smolder, §12). Its path is recomputed every step from Wick's position. */
export interface Beam {
  /** Starting point offset from Wick (parallel beams) and its direction. */
  angle: number;
  offset: number;
  /** Branch beams start where the parent hit and don't follow Wick. */
  branch: boolean;
  ox: number;
  oy: number;
  length: number;
  damage: number;
  width: number;
  steps: number;
  total: number;
  /** Steps to the next damage tick. */
  tick: number;
  /** Path points (x0, y0, x1, y1, ...), and how many points. */
  readonly pts: Float32Array;
  n: number;
  /** Enemies this beam has already branched from (one branch per enemy). */
  readonly branched: Set<number>;
  /** End-point effects (explode, puddle) happen once. */
  endDone: boolean;
  /** Mixed tint, -1 for default. */
  color: number;
  big: boolean;
  /** Room tile index of a crate, urn, barrel or bell the beam ends on (-1: none). */
  blockTile: number;
}

export const BEAM_MAX_POINTS = 64;
