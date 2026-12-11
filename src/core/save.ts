/**
 * Saves (§4): separate records (meta progression, settings, the saved run), each stored as an envelope with a
 * version number. Loading runs the record through its migrations, one version at a time, then checks it.
 *
 * A record that can't be read is never thrown away: its text is kept under `<key>.backup` and the caller gets a
 * fresh value plus a note to show.
 */

/** localStorage, or an in-memory stand-in (tests, or a browser that blocks storage). */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export class MemoryStore implements KeyValueStore {
  readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

/** The browser's localStorage if it works here, otherwise memory (progress then lasts until the tab closes). */
export function browserStore(): { store: KeyValueStore; persistent: boolean } {
  try {
    const ls = globalThis.localStorage;
    const probe = 'emberfall.probe';
    ls.setItem(probe, '1');
    ls.removeItem(probe);
    return { store: ls, persistent: true };
  } catch {
    return { store: new MemoryStore(), persistent: false };
  }
}

export const GAME_ID = 'emberfall';

export interface Envelope {
  game: typeof GAME_ID;
  kind: string;
  version: number;
  data: unknown;
}

/** One kind of saved record. `migrations[n]` turns version n into version n + 1. */
export interface RecordKind<T> {
  kind: string;
  key: string;
  version: number;
  migrations: Record<number, (old: unknown) => unknown>;
  fresh(): T;
  /** Checks (and fills gaps in) a current-version value; throws SaveError if it can't be used. */
  check(data: unknown): T;
}

export class SaveError extends Error {}

export function wrap<T>(kind: RecordKind<T>, value: T): Envelope {
  return { game: GAME_ID, kind: kind.kind, version: kind.version, data: value };
}

/** An envelope (any version up to the current one) back to a value, through the migrations. */
export function unwrap<T>(kind: RecordKind<T>, env: unknown): T {
  if (!isObject(env) || env['game'] !== GAME_ID) throw new SaveError('not an Emberfall save');
  if (env['kind'] !== kind.kind) throw new SaveError(`expected ${kind.kind}, found ${String(env['kind'])}`);
  let v = env['version'];
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1) throw new SaveError(`bad version ${String(v)}`);
  if (v > kind.version) throw new SaveError(`made by a newer version of the game (${v})`);
  let data = env['data'];
  while (v < kind.version) {
    const step = kind.migrations[v];
    if (!step) throw new SaveError(`no way to update version ${v}`);
    data = step(data);
    v++;
  }
  return kind.check(data);
}

export interface Loaded<T> {
  value: T;
  /** Set when the stored record couldn't be used (it was kept as a backup). */
  problem: string | null;
  /** Nothing was stored. */
  missing: boolean;
}

export function loadRecord<T>(store: KeyValueStore, kind: RecordKind<T>): Loaded<T> {
  const text = store.getItem(kind.key);
  if (text === null) return { value: kind.fresh(), problem: null, missing: true };
  try {
    return { value: unwrap(kind, JSON.parse(text)), problem: null, missing: false };
  } catch (e) {
    store.setItem(`${kind.key}.backup`, text);
    const why = e instanceof SaveError ? e.message : 'it could not be read';
    return { value: kind.fresh(), problem: `${kind.kind} save: ${why}. A copy was kept.`, missing: false };
  }
}

export function saveRecord<T>(store: KeyValueStore, kind: RecordKind<T>, value: T): void {
  store.setItem(kind.key, JSON.stringify(wrap(kind, value)));
}

export function clearRecord<T>(store: KeyValueStore, kind: RecordKind<T>): void {
  store.removeItem(kind.key);
}

/** One file holding every record (Settings → Data → Export). */
export interface ExportFile {
  game: typeof GAME_ID;
  exported: string;
  records: Record<string, Envelope | null>;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyKind = RecordKind<any>;

export function exportSave(store: KeyValueStore, kinds: readonly AnyKind[], now: Date): string {
  const records: Record<string, Envelope | null> = {};
  for (const k of kinds) {
    const text = store.getItem(k.key);
    records[k.kind] = text === null ? null : (JSON.parse(text) as Envelope);
  }
  const file: ExportFile = { game: GAME_ID, exported: now.toISOString(), records };
  return JSON.stringify(file, null, 1);
}

/**
 * Reads an exported file and, only if every record in it is good, replaces the stored ones (a record the file
 * doesn't have is removed). Throws SaveError and changes nothing otherwise.
 */
export function importSave(store: KeyValueStore, kinds: readonly AnyKind[], text: string): void {
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    throw new SaveError('the file is not JSON');
  }
  if (!isObject(file) || file['game'] !== GAME_ID || !isObject(file['records']))
    throw new SaveError('not an Emberfall save file');
  const records = file['records'];
  const writes: [string, string | null][] = [];
  for (const k of kinds) {
    const env = records[k.kind];
    if (env === undefined || env === null) {
      writes.push([k.key, null]);
      continue;
    }
    unwrap(k, env); // throws if it can't be used
    writes.push([k.key, JSON.stringify(env)]);
  }
  for (const [key, value] of writes) {
    if (value === null) store.removeItem(key);
    else store.setItem(key, value);
  }
}

export function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
