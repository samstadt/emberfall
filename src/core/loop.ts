/**
 * Fixed-timestep accumulator. The simulation runs at a fixed rate; drawing interpolates
 * between the last two steps with `alpha`.
 */
export class FixedStepLoop {
  readonly hz: number;
  readonly stepMs: number;
  readonly maxCatchUp: number;
  /** Simulation speed multiplier (debug `speed` command). */
  speed = 1;
  paused = false;
  private acc = 0;

  constructor(hz = 60, maxCatchUp = 5) {
    this.hz = hz;
    this.stepMs = 1000 / hz;
    this.maxCatchUp = maxCatchUp;
  }

  /** Feed real elapsed time; returns how many simulation steps to run this frame. */
  advance(frameMs: number): number {
    if (this.paused) return 0;
    this.acc += Math.min(Math.max(frameMs, 0), 250) * this.speed;
    let steps = Math.floor(this.acc / this.stepMs);
    if (steps > this.maxCatchUp) {
      // A background tab or a long hitch: drop the backlog instead of spiraling.
      steps = this.maxCatchUp;
      this.acc = 0;
    } else {
      this.acc -= steps * this.stepMs;
    }
    return steps;
  }

  /** Interpolation factor between the previous and current step, 0..1. */
  get alpha(): number {
    return Math.min(1, this.acc / this.stepMs);
  }

  reset(): void {
    this.acc = 0;
  }
}
