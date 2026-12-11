/**
 * Seeded randomness. Everything random in the simulation comes from a named stream here.
 * `Math.random()` is banned by lint.
 */

/** cyrb128: hashes a string into four 32-bit seeds. */
export function cyrb128(str: string): [number, number, number, number] {
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;
  for (let i = 0; i < str.length; i++) {
    const k = str.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4;
  h2 ^= h1;
  h3 ^= h1;
  h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

export type RngState = [number, number, number, number];

/** sfc32 generator. */
export class Rng {
  private a: number;
  private b: number;
  private c: number;
  private d: number;

  constructor(seed: readonly [number, number, number, number]) {
    this.a = seed[0] >>> 0;
    this.b = seed[1] >>> 0;
    this.c = seed[2] >>> 0;
    this.d = seed[3] >>> 0;
    for (let i = 0; i < 15; i++) this.nextU32();
  }

  static fromString(str: string): Rng {
    return new Rng(cyrb128(str));
  }

  nextU32(): number {
    const t0 = (this.a + this.b) | 0;
    this.a = this.b ^ (this.b >>> 9);
    this.b = (this.c + (this.c << 3)) | 0;
    this.c = (this.c << 21) | (this.c >>> 11);
    this.d = (this.d + 1) | 0;
    const t = (t0 + this.d) | 0;
    this.c = (this.c + t) | 0;
    return t >>> 0;
  }

  /** Float in [0, 1). */
  next(): number {
    return this.nextU32() / 4294967296;
  }

  /** Integer in [min, max], inclusive. */
  int(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1));
  }

  /** Float in [min, max). */
  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  chance(p: number): boolean {
    return this.next() < p;
  }

  sign(): 1 | -1 {
    return this.next() < 0.5 ? -1 : 1;
  }

  pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new Error('Rng.pick: empty list');
    return items[this.int(0, items.length - 1)] as T;
  }

  shuffle<T>(items: T[]): T[] {
    for (let i = items.length - 1; i > 0; i--) {
      const j = this.int(0, i);
      const tmp = items[i] as T;
      items[i] = items[j] as T;
      items[j] = tmp;
    }
    return items;
  }

  getState(): RngState {
    return [this.a >>> 0, this.b >>> 0, this.c >>> 0, this.d >>> 0];
  }

  setState(s: RngState): void {
    this.a = s[0] >>> 0;
    this.b = s[1] >>> 0;
    this.c = s[2] >>> 0;
    this.d = s[3] >>> 0;
  }
}

export const STREAM_NAMES = [
  'floorGen',
  'roomContents',
  'itemPools',
  'drops',
  'combat',
  'ai',
  'cosmetic',
  'npcs',
] as const;
export type StreamName = (typeof STREAM_NAMES)[number];
const FLOOR_STREAMS: readonly StreamName[] = ['floorGen', 'roomContents'];

/** One generator per stream, each derived from the run seed and the stream name. */
export class RngStreams {
  readonly seed: string;
  private readonly streams: Record<StreamName, Rng>;

  constructor(seed: string) {
    this.seed = seed;
    const s = {} as Record<StreamName, Rng>;
    for (const name of STREAM_NAMES) s[name] = Rng.fromString(`${seed}|${name}`);
    this.streams = s;
  }

  get(name: StreamName): Rng {
    return this.streams[name];
  }

  /** Floor-scoped streams are reseeded from seed + floor so earlier floors never change later layouts. */
  reseedFloor(floorIndex: number): void {
    for (const name of FLOOR_STREAMS)
      this.streams[name] = Rng.fromString(`${this.seed}|${floorIndex}|${name}`);
  }

  serialize(): Record<StreamName, RngState> {
    const out = {} as Record<StreamName, RngState>;
    for (const name of STREAM_NAMES) out[name] = this.streams[name].getState();
    return out;
  }

  restore(states: Record<StreamName, RngState>): void {
    for (const name of STREAM_NAMES) this.streams[name].setState(states[name]);
  }
}

/** Seed codes: 8 characters with no 0/O or 1/I/L, shown as `XXXX XXXX`. */
export const SEED_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function seedFromU32s(values: ArrayLike<number>): string {
  let out = '';
  for (let i = 0; i < 8; i++) out += SEED_ALPHABET[(values[i] ?? 0) % SEED_ALPHABET.length];
  return out;
}

/** A fresh seed for a new run. Uses the browser's crypto source, never Math.random. */
export function newSeedCode(): string {
  const buf = new Uint32Array(8);
  globalThis.crypto.getRandomValues(buf);
  return seedFromU32s(buf);
}

export function formatSeed(code: string): string {
  // A Daily's seed is its date (§24).
  if (code.startsWith('DAILY-')) return `DAILY ${code.slice('DAILY-'.length)}`;
  return `${code.slice(0, 4)} ${code.slice(4, 8)}`;
}

/** Accepts user input like "abcd efgh"; returns the normalized code or null if invalid. */
export function parseSeed(input: string): string | null {
  const code = input.replace(/[\s-]/g, '').toUpperCase();
  if (code.length !== 8) return null;
  for (const ch of code) if (!SEED_ALPHABET.includes(ch)) return null;
  return code;
}
