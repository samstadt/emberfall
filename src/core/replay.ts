import type { InputFrame, ShootDir } from './input';

/** One change in the input stream: from `step` on, the frame looks like this. */
export type InputChange = [step: number, moveX: number, moveY: number, shoot: ShootDir, pressed: number];

/** Records inputs per simulation step, storing only changes. */
export class InputRecorder {
  readonly changes: InputChange[] = [];
  private step = 0;
  private lx = NaN;
  private ly = NaN;
  private ls = -1;
  private lp = -1;

  record(f: InputFrame): void {
    if (f.moveX !== this.lx || f.moveY !== this.ly || f.shoot !== this.ls || f.pressed !== this.lp) {
      this.changes.push([this.step, f.moveX, f.moveY, f.shoot, f.pressed]);
      this.lx = f.moveX;
      this.ly = f.moveY;
      this.ls = f.shoot;
      this.lp = f.pressed;
    }
    this.step++;
  }

  get steps(): number {
    return this.step;
  }
}

/** Plays a recorded log back one step at a time. */
export class InputPlayer {
  private step = 0;
  private idx = 0;

  constructor(private readonly changes: readonly InputChange[]) {}

  next(out: InputFrame): void {
    let c = this.changes[this.idx];
    while (c && c[0] <= this.step) {
      out.moveX = c[1];
      out.moveY = c[2];
      out.shoot = c[3];
      out.pressed = c[4];
      this.idx++;
      c = this.changes[this.idx];
    }
    this.step++;
  }
}
