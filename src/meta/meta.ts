/**
 * Meta progression (§23): what lasts between runs. Unlocks, completion marks, the Journal's contents, the last
 * 50 runs and lifetime totals. Saved as its own record (see core/save.ts); a finished run adds to it once.
 */
import { isObject, SaveError, type RecordKind } from '../core/save';
import { DAILY_MAX, type DailyEntry } from './daily';
import type { RunTally } from './tally';

export const HISTORY_MAX = 50;

/** One finished run, as the History tab shows it. */
export interface RunRecord {
  /** When it ended (ISO). */
  date: string;
  seed: string;
  character: string;
  /** 'normal', 'easy', 'hard', 'seeded', 'daily', 'practice' (a Daily's later tries) or 'trial:<id>'. */
  mode: string;
  floor: number;
  floorName: string;
  won: boolean;
  /** 'death', or which ending: 'undertow', 'blocked' (the way down is closed), and later the alternate finales. */
  ending: string;
  /** What put the flame out ('' for a win). */
  cause: string;
  seconds: number;
  items: string[];
  /** Daily and practice runs: the §24 score (0 otherwise). */
  score: number;
}

export interface LifetimeStats {
  runs: number;
  wins: number;
  deaths: number;
  playSeconds: number;
  kills: number;
  gearsSpent: number;
  flaresUsed: number;
  secretRooms: number;
  machinesBroken: number;
  challengesWon: number;
  bargains: number;
  graces: number;
  /** The most items held at once in any run. */
  mostItems: number;
  /** Daily Runs played to the end. */
  dailies: number;
}

export interface MetaState {
  unlocks: string[];
  /** Completion marks by character id. */
  marks: Record<string, string[]>;
  /** Items, charms and consumables ever taken (the Relics tab). */
  relics: string[];
  /** Kills by enemy id (the Bestiary; an enemy with a count has been seen). */
  kills: Record<string, number>;
  /** Bosses ever beaten, and those beaten without a hit. */
  bosses: string[];
  hitlessBosses: string[];
  transformations: string[];
  lore: string[];
  history: RunRecord[];
  stats: LifetimeStats;
  /** Deaths by cause. */
  deathsBy: Record<string, number>;
  /** Endings reached other than death: 'undertow', 'blocked', 'keeper', 'hollow'. */
  endings: string[];
  /** Trials won (§24). */
  trials: string[];
  /** The intro's version last shown (story.json introVersion): a rewritten intro plays once more. */
  introSeen: number;
  /** The title screen has put "How to play" first once (a new save's first visit). */
  tutorialOffered: boolean;
  /** Each Daily's first try, newest first (the Daily table, §24). */
  dailyScores: DailyEntry[];
}

/** §22: the completion marks each character can earn. All of them give that character its other flame. */
export const MARKS = [
  'matron_cistern',
  'gearwright',
  'bound_librarian',
  'glowmaw',
  'undertow',
  'keeper',
  'hollow',
  'hard',
  'daily',
] as const;

export const MARK_LABEL: Record<string, string> = {
  matron_cistern: 'Matron Cistern',
  gearwright: 'The Gearwright',
  bound_librarian: 'The Bound Librarian',
  glowmaw: 'The Glowmaw',
  undertow: 'The Undertow',
  keeper: 'The Keeper of Hours',
  hollow: 'The Hollow Wick',
  hard: 'A Hard clear',
  daily: 'A Daily clear',
};

/** A label for a run mode (the history and the end screen): '' for a normal run. */
export function modeLabel(mode: string, trialName = (id: string) => id): string {
  if (mode === 'hard') return 'Hard';
  if (mode === 'easy') return 'Easy';
  if (mode === 'seeded') return 'Seeded';
  if (mode === 'daily') return 'Daily';
  if (mode === 'practice') return 'Daily practice';
  if (mode.startsWith('trial:')) return `Trial: ${trialName(mode.slice('trial:'.length))}`;
  return '';
}

export function hasAllMarks(meta: MetaState, character: string): boolean {
  const m = meta.marks[character] ?? [];
  return MARKS.every((k) => m.includes(k));
}

export function freshMeta(): MetaState {
  return {
    unlocks: [],
    marks: {},
    relics: [],
    kills: {},
    bosses: [],
    hitlessBosses: [],
    transformations: [],
    lore: [],
    history: [],
    stats: freshStats(),
    deathsBy: {},
    endings: [],
    trials: [],
    introSeen: 0,
    tutorialOffered: false,
    dailyScores: [],
  };
}

function freshStats(): LifetimeStats {
  return {
    runs: 0,
    wins: 0,
    deaths: 0,
    playSeconds: 0,
    kills: 0,
    gearsSpent: 0,
    flaresUsed: 0,
    secretRooms: 0,
    machinesBroken: 0,
    challengesWon: 0,
    bargains: 0,
    graces: 0,
    mostItems: 0,
    dailies: 0,
  };
}

// ---- checking

const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const counts = (v: unknown): Record<string, number> => {
  const out: Record<string, number> = {};
  if (isObject(v)) for (const [k, x] of Object.entries(v)) if (typeof x === 'number' && x > 0) out[k] = x;
  return out;
};

function checkRecord(v: unknown): RunRecord | null {
  if (!isObject(v) || typeof v['seed'] !== 'string' || typeof v['character'] !== 'string') return null;
  return {
    date: typeof v['date'] === 'string' ? v['date'] : '',
    seed: v['seed'],
    character: v['character'],
    mode: typeof v['mode'] === 'string' ? v['mode'] : 'normal',
    floor: num(v['floor']),
    floorName: typeof v['floorName'] === 'string' ? v['floorName'] : '',
    won: v['won'] === true,
    ending: typeof v['ending'] === 'string' ? v['ending'] : v['won'] === true ? 'undertow' : 'death',
    cause: typeof v['cause'] === 'string' ? v['cause'] : '',
    seconds: num(v['seconds']),
    items: strings(v['items']),
    score: num(v['score']),
  };
}

function checkDaily(v: unknown): DailyEntry | null {
  if (!isObject(v) || typeof v['date'] !== 'string' || typeof v['character'] !== 'string') return null;
  return {
    date: v['date'],
    character: v['character'],
    score: num(v['score']),
    floor: num(v['floor']),
    won: v['won'] === true,
    seconds: num(v['seconds']),
  };
}

export function checkMeta(data: unknown): MetaState {
  if (!isObject(data)) throw new SaveError('progress is not an object');
  const stats = freshStats();
  if (isObject(data['stats']))
    for (const k of Object.keys(stats) as (keyof LifetimeStats)[]) stats[k] = num(data['stats'][k]);
  const marks: Record<string, string[]> = {};
  if (isObject(data['marks'])) for (const [k, v] of Object.entries(data['marks'])) marks[k] = strings(v);
  return {
    unlocks: strings(data['unlocks']),
    marks,
    relics: strings(data['relics']),
    kills: counts(data['kills']),
    bosses: strings(data['bosses']),
    hitlessBosses: strings(data['hitlessBosses']),
    transformations: strings(data['transformations']),
    lore: strings(data['lore']),
    history: (Array.isArray(data['history']) ? data['history'] : [])
      .map(checkRecord)
      .filter((r): r is RunRecord => r !== null)
      .slice(0, HISTORY_MAX),
    stats,
    deathsBy: counts(data['deathsBy']),
    endings: strings(data['endings']),
    trials: strings(data['trials']),
    // Saves from before the intro had versions stored true for "seen": that was version 1.
    introSeen: data['introSeen'] === true ? 1 : Math.max(0, Math.floor(num(data['introSeen']))),
    tutorialOffered: data['tutorialOffered'] === true,
    dailyScores: (Array.isArray(data['dailyScores']) ? data['dailyScores'] : [])
      .map(checkDaily)
      .filter((d): d is DailyEntry => d !== null)
      .slice(0, DAILY_MAX),
  };
}

/** Today's Daily has been tried already: another go is practice. */
export function dailyPlayed(meta: MetaState, date: string): boolean {
  return meta.dailyScores.some((d) => d.date === date);
}

/**
 * A Daily's first try starts: its line goes in the table at once (score 0), so quitting or restarting can't
 * buy a second first try. The run's end fills it in. Returns the line.
 */
export function startDaily(meta: MetaState, date: string, character: string): DailyEntry {
  const found = meta.dailyScores.find((d) => d.date === date);
  if (found) return found;
  const d: DailyEntry = { date, character, score: 0, floor: 1, won: false, seconds: 0 };
  meta.dailyScores.unshift(d);
  meta.dailyScores.length = Math.min(meta.dailyScores.length, DAILY_MAX);
  return d;
}

/**
 * Version 1 was the first draft of this record: runs kept as `runs` with their items in one comma-separated
 * string, totals as `totals`, no marks or Journal. Version 2 is the one above.
 */
function migrate1to2(old: unknown): unknown {
  if (!isObject(old)) throw new SaveError('progress is not an object');
  const totals = isObject(old['totals']) ? old['totals'] : {};
  const runs = Array.isArray(old['runs']) ? old['runs'] : [];
  const history = runs.filter(isObject).map((r) => ({
    ...r,
    items: typeof r['items'] === 'string' ? r['items'].split(',').filter(Boolean) : [],
  }));
  const relics = [...new Set(history.flatMap((r) => r.items))];
  return {
    unlocks: old['unlocks'],
    marks: {},
    relics,
    kills: {},
    bosses: [],
    hitlessBosses: [],
    transformations: [],
    lore: [],
    history,
    stats: { ...totals, deaths: num(totals['runs']) - num(totals['wins']) },
    deathsBy: {},
    introSeen: 1,
  };
}

export const metaRecord: RecordKind<MetaState> = {
  kind: 'progress',
  key: 'emberfall.progress',
  version: 2,
  migrations: { 1: migrate1to2 },
  fresh: freshMeta,
  check: checkMeta,
};

// ---- a finished run

export interface RunSummary {
  record: RunRecord;
  tally: RunTally;
  lore: readonly string[];
  debt: number;
  grace: number;
  /** Seeded runs don't count toward unlocks (§24), but they still go in the history. */
  counts: boolean;
}

const addAll = (list: string[], ids: readonly string[]): void => {
  for (const id of ids) if (!list.includes(id)) list.push(id);
};

/** Adds a finished run to the save. */
export function recordRun(meta: MetaState, run: RunSummary): void {
  const r = run.record;
  const t = run.tally;
  meta.history.unshift(r);
  meta.history.length = Math.min(meta.history.length, HISTORY_MAX);
  const s = meta.stats;
  s.runs++;
  if (r.won) s.wins++;
  else if (r.ending === 'death') {
    s.deaths++;
    meta.deathsBy[r.cause] = (meta.deathsBy[r.cause] ?? 0) + 1;
  }
  s.playSeconds += r.seconds;
  // The Journal fills in from every run, seeded or not.
  for (const [id, n] of Object.entries(t.kills)) {
    meta.kills[id] = (meta.kills[id] ?? 0) + n;
    s.kills += n;
  }
  addAll(meta.relics, t.relics);
  addAll(meta.lore, run.lore);
  // A Daily played with debug commands keeps its line in the table, at 0 (its first try is used up).
  if (r.mode === 'daily' && run.counts) {
    const date = r.seed.replace(/^DAILY-/, '');
    const d = startDaily(meta, date, r.character);
    d.score = r.score;
    d.floor = r.floor;
    d.won = r.won;
    d.seconds = r.seconds;
  }
  if (!run.counts) return;
  s.gearsSpent += t.gearsSpent;
  s.flaresUsed += t.flaresUsed;
  s.secretRooms += t.secretRooms;
  s.machinesBroken += t.machinesBroken;
  s.challengesWon += t.challengesWon;
  s.bargains += run.debt;
  s.graces += run.grace;
  s.mostItems = Math.max(s.mostItems, t.mostItems);
  if (r.mode === 'daily') s.dailies++;
  addAll(meta.bosses, t.bosses);
  addAll(meta.hitlessBosses, t.hitlessBosses);
  addAll(meta.transformations, t.transformations);
  if (r.ending !== 'death') addAll(meta.endings, [r.ending]);
  if (r.won && r.mode.startsWith('trial:')) addAll(meta.trials, [r.mode.slice('trial:'.length)]);
  // Completion marks (§22): the main bosses beaten, and how the run ended.
  const marks = (meta.marks[r.character] ??= []);
  addAll(
    marks,
    t.bosses.filter((b) => (MARKS as readonly string[]).includes(b)),
  );
  if (r.won) {
    addAll(marks, ['undertow']);
    if (r.ending === 'keeper' || r.ending === 'hollow') addAll(marks, [r.ending]);
    if (r.mode === 'hard') addAll(marks, ['hard']);
    if (r.mode === 'daily') addAll(marks, ['daily']);
  }
}
