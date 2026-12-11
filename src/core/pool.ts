/** Fixed-capacity object pool. Items are preallocated; acquire/release never allocate. */
export interface Poolable {
  active: boolean;
  poolIndex: number;
}

export class Pool<T extends Poolable> {
  readonly items: T[];
  private readonly free: Int32Array;
  private freeCount: number;

  constructor(capacity: number, create: (index: number) => T) {
    this.items = new Array<T>(capacity);
    this.free = new Int32Array(capacity);
    for (let i = 0; i < capacity; i++) {
      const item = create(i);
      item.active = false;
      item.poolIndex = i;
      this.items[i] = item;
      this.free[i] = capacity - 1 - i;
    }
    this.freeCount = capacity;
  }

  get capacity(): number {
    return this.items.length;
  }

  get inUse(): number {
    return this.items.length - this.freeCount;
  }

  /** Returns null when the pool is exhausted (callers drop the effect rather than allocate). */
  acquire(): T | null {
    if (this.freeCount === 0) return null;
    const idx = this.free[--this.freeCount] as number;
    const item = this.items[idx] as T;
    item.active = true;
    return item;
  }

  release(item: T): void {
    if (!item.active) return;
    item.active = false;
    this.free[this.freeCount++] = item.poolIndex;
  }

  releaseAll(): void {
    for (const item of this.items) this.release(item);
  }

  /**
   * The free-slot stack as it will be once every active item is released in slot order (what a room change
   * does). Saved runs keep it, so a loaded run hands out the same slots in the same order.
   */
  freeAfterReleaseAll(): number[] {
    const out = Array.from(this.free.subarray(0, this.freeCount));
    for (const item of this.items) if (item.active) out.push(item.poolIndex);
    return out;
  }

  /** Everything inactive, with this free-slot stack (from `freeAfterReleaseAll`). */
  restoreFree(order: readonly number[]): void {
    if (order.length !== this.items.length) throw new Error('Pool: saved free list has the wrong size');
    for (const item of this.items) item.active = false;
    for (let i = 0; i < order.length; i++) this.free[i] = order[i]!;
    this.freeCount = order.length;
  }
}
