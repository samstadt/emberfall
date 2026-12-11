import Phaser from 'phaser';
import type { Rng } from '../core/rng';
import { ImagePool } from './imagePool';

/** Cosmetic particles. Uses the cosmetic stream only; never affects gameplay. Fixed capacity, no allocation. */
export class Particles {
  readonly capacity: number;
  private readonly x: Float32Array;
  private readonly y: Float32Array;
  private readonly vx: Float32Array;
  private readonly vy: Float32Array;
  private readonly life: Float32Array;
  private readonly max: Float32Array;
  private readonly size: Float32Array;
  private readonly grav: Float32Array;
  private readonly color: Uint32Array;
  private next = 0;
  private readonly pool: ImagePool;

  constructor(
    scene: Phaser.Scene,
    private readonly rng: Rng,
    capacity = 384,
    depth = 40,
  ) {
    this.capacity = capacity;
    this.x = new Float32Array(capacity);
    this.y = new Float32Array(capacity);
    this.vx = new Float32Array(capacity);
    this.vy = new Float32Array(capacity);
    this.life = new Float32Array(capacity);
    this.max = new Float32Array(capacity);
    this.size = new Float32Array(capacity);
    this.grav = new Float32Array(capacity);
    this.color = new Uint32Array(capacity);
    this.pool = new ImagePool(scene, 'pixel', depth);
  }

  /** Emits `count` particles in a radial burst (speeds in px per step). */
  burst(
    x: number,
    y: number,
    count: number,
    color: number,
    speedMin: number,
    speedMax: number,
    life: number,
    gravity = 0,
    size = 1,
  ): void {
    for (let i = 0; i < count; i++) {
      const a = this.rng.range(0, Math.PI * 2);
      const s = this.rng.range(speedMin, speedMax);
      this.spawn(x, y, Math.cos(a) * s, Math.sin(a) * s, life + this.rng.int(-2, 2), color, gravity, size);
    }
  }

  spawn(
    x: number,
    y: number,
    vx: number,
    vy: number,
    life: number,
    color: number,
    gravity: number,
    size: number,
  ): void {
    const i = this.next;
    this.next = (this.next + 1) % this.capacity;
    this.x[i] = x;
    this.y[i] = y;
    this.vx[i] = vx;
    this.vy[i] = vy;
    this.life[i] = this.max[i] = Math.max(1, life);
    this.color[i] = color;
    this.grav[i] = gravity;
    this.size[i] = size;
  }

  step(): void {
    for (let i = 0; i < this.capacity; i++) {
      if ((this.life[i] as number) <= 0) continue;
      this.life[i]! -= 1;
      this.x[i]! += this.vx[i] as number;
      this.y[i]! += this.vy[i] as number;
      this.vx[i]! *= 0.9;
      this.vy[i] = (this.vy[i] as number) * 0.9 + (this.grav[i] as number);
    }
  }

  draw(): void {
    this.pool.begin();
    for (let i = 0; i < this.capacity; i++) {
      const l = this.life[i] as number;
      if (l <= 0) continue;
      const img = this.pool.get();
      img.setPosition(Math.round(this.x[i] as number), Math.round(this.y[i] as number));
      img.setTint(this.color[i] as number);
      img.setAlpha(Math.min(1, (l / (this.max[i] as number)) * 1.5));
      img.setScale((this.size[i] as number) * 0.5);
    }
    this.pool.end();
  }

  /** Removes every particle (e.g. when leaving a room). */
  clear(): void {
    this.life.fill(0);
  }

  get live(): number {
    let n = 0;
    for (let i = 0; i < this.capacity; i++) if ((this.life[i] as number) > 0) n++;
    return n;
  }
}
