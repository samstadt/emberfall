/**
 * Broad-phase collision: a uniform grid of 32 px cells over a fixed area.
 * Insert and query are allocation-free; results go into a caller-owned Int32Array.
 */
export class SpatialHash {
  readonly cellSize: number;
  readonly cols: number;
  readonly rows: number;
  private readonly head: Int32Array;
  private readonly next: Int32Array;
  private readonly entryId: Int32Array;
  private entryCount = 0;
  private readonly stamp: Int32Array;
  private queryStamp = 0;

  constructor(width: number, height: number, cellSize = 32, maxEntries = 2048, maxIds = 1024) {
    this.cellSize = cellSize;
    this.cols = Math.ceil(width / cellSize) + 2;
    this.rows = Math.ceil(height / cellSize) + 2;
    this.head = new Int32Array(this.cols * this.rows).fill(-1);
    this.next = new Int32Array(maxEntries);
    this.entryId = new Int32Array(maxEntries);
    this.stamp = new Int32Array(maxIds);
  }

  clear(): void {
    this.head.fill(-1);
    this.entryCount = 0;
  }

  private cellX(x: number): number {
    const c = Math.floor(x / this.cellSize) + 1;
    return c < 0 ? 0 : c >= this.cols ? this.cols - 1 : c;
  }

  private cellY(y: number): number {
    const c = Math.floor(y / this.cellSize) + 1;
    return c < 0 ? 0 : c >= this.rows ? this.rows - 1 : c;
  }

  insert(id: number, x: number, y: number, r: number): void {
    const x0 = this.cellX(x - r);
    const x1 = this.cellX(x + r);
    const y0 = this.cellY(y - r);
    const y1 = this.cellY(y + r);
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        if (this.entryCount >= this.next.length) return;
        const cell = cy * this.cols + cx;
        const e = this.entryCount++;
        this.entryId[e] = id;
        this.next[e] = this.head[cell] as number;
        this.head[cell] = e;
      }
    }
  }

  /** Writes unique ids of entries whose cells overlap the circle's box into `out`; returns the count. */
  query(x: number, y: number, r: number, out: Int32Array): number {
    this.queryStamp++;
    let count = 0;
    const x0 = this.cellX(x - r);
    const x1 = this.cellX(x + r);
    const y0 = this.cellY(y - r);
    const y1 = this.cellY(y + r);
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        let e = this.head[cy * this.cols + cx] as number;
        while (e !== -1) {
          const id = this.entryId[e] as number;
          if (this.stamp[id] !== this.queryStamp) {
            this.stamp[id] = this.queryStamp;
            if (count < out.length) out[count++] = id;
          }
          e = this.next[e] as number;
        }
      }
    }
    return count;
  }
}
