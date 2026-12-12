/**
 * Run stats from real play (after M8, Steve's "stats from your own runs"): every fight's length and the hits it
 * cost, every boss fight, where hits came from, and where the run ended. The World keeps the open run's numbers
 * in its tally (so a saved run carries them); when the run ends, Run turns them into one PlayLogRun and keeps the
 * last PLAYLOG_MAX of them in their own record. Settings → Data → Export run stats downloads them as a file, and
 * `npm run playlog` (scripts/playlog-report.ts) reads that file for balance work.
 */
import { isObject, SaveError, type RecordKind } from '../core/save';
import type { World } from '../systems/world';

/** One fight: a room that had enemies in it when Wick came in. */
export interface FightLog {
  floor: number;
  /** The room type: ordinary, boss, challenge, ... */
  type: string;
  /** The room's template (layout) id. */
  tpl: string;
  /** The boss's id, for a boss room. */
  boss?: string;
  /** Seconds from coming in to the room being cleared (or left, or the run ending). */
  secs: number;
  /** Half hearts lost in it. */
  hits: number;
  /** Cleared (false: left mid-fight, or the run ended here). */
  cleared: boolean;
  /** Passive items held when it started. */
  items: number;
}

/** A fight in progress (part of the tally, so a saved run keeps it). */
export interface OpenFight {
  index: number;
  start: number;
  floor: number;
  type: string;
  tpl: string;
  boss: string;
  hits: number;
  items: number;
}

/** One finished run, as kept and exported. */
export interface PlayLogRun {
  v: 1;
  /** The game version that played it (config GAME_VERSION). */
  game: string;
  date: string;
  seed: string;
  character: string;
  mode: string;
  /** 'easy', 'normal' or 'hard' (left out in logs made before difficulty levels: read as 'hard' for Hard runs, else 'normal'). */
  difficulty?: string;
  won: boolean;
  ending: string;
  cause: string;
  floor: number;
  seconds: number;
  /** Seconds spent on each floor (floor number → seconds). */
  floorSecs: Record<number, number>;
  /** Half hearts lost on each floor. */
  floorHits: Record<number, number>;
  /** Half hearts lost to each source (an enemy's name, 'spikes', 'Flare', ...). */
  hitSources: Record<string, number>;
  fights: FightLog[];
  items: number;
  /** Debug commands were used (numbers can't be trusted). */
  cheated: boolean;
}

/** How many finished runs are kept. */
export const PLAYLOG_MAX = 200;
/** How many fights one run keeps (a very long run keeps its first ones). */
const FIGHTS_MAX = 400;

export interface PlayLogState {
  runs: PlayLogRun[];
}

/** Starts a fight if the room just entered still has enemies to beat. */
function openFight(w: World, index: number): void {
  const t = w.tally;
  if (t.fight?.index === index) return; // a resumed run comes back into the fight it saved in
  closeFight(w, false);
  if (w.roomState.cleared) return;
  const fr = w.layout.rooms[index];
  t.fight = {
    index,
    start: w.runSteps,
    floor: w.floor,
    type: fr?.type ?? '?',
    tpl: fr?.templateId ?? '?',
    boss: fr?.type === 'boss' ? bossIn(w, index) || (w.bossDef?.id ?? '') : '',
    hits: 0,
    items: w.inventory.items.length,
  };
}

/** The boss the room's spawn list names (bossDef can still be the last floor's as the room is entered). */
function bossIn(w: World, index: number): string {
  const fr = w.layout.rooms[index];
  return fr?.spawns.find((s) => w.data.enemies.get(s.enemy)?.boss)?.enemy ?? '';
}

/** Ends the open fight, if there is one. */
function closeFight(w: World, cleared: boolean): void {
  const t = w.tally;
  const f = t.fight;
  if (!f) return;
  t.fight = null;
  if (t.fights.length >= FIGHTS_MAX) return;
  t.fights.push({
    floor: f.floor,
    type: f.type,
    tpl: f.tpl,
    ...(f.boss ? { boss: f.boss } : {}),
    secs: Math.round(((w.runSteps - f.start) / w.hz) * 10) / 10,
    hits: f.hits,
    cleared,
    items: f.items,
  });
}

/** Keeps the tally's fight log up to date from the World's events (called from trackTally). */
export function trackPlayLog(w: World): void {
  const bus = w.bus;
  bus.on('roomEntered', (e) => openFight(w, e.index));
  bus.on('roomCleared', (e) => {
    if (w.tally.fight?.index === w.roomIndex && e.first) closeFight(w, true);
  });
  bus.on('playerHurt', (e) => {
    const t = w.tally;
    t.hitSources[e.source] = (t.hitSources[e.source] ?? 0) + e.halves;
    t.floorHits[w.floor] = (t.floorHits[w.floor] ?? 0) + e.halves;
    if (t.fight) t.fight.hits += e.halves;
  });
  bus.on('runEnded', () => closeFight(w, false));
}

/** The finished run's log. `end` is what Run records for the history. */
export function finishPlayLog(
  w: World,
  end: {
    game: string;
    date: string;
    mode: string;
    won: boolean;
    ending: string;
    cause: string;
    floor: number;
    seconds: number;
    cheated: boolean;
  },
): PlayLogRun {
  const t = w.tally;
  const starts = Object.entries(t.floorStarts)
    .map(([f, s]) => [Number(f), s] as const)
    .sort((a, b) => a[0] - b[0]);
  if (!starts.some(([f]) => f === 1) && !w.tutorial) starts.unshift([1, 0]);
  const floorSecs: Record<number, number> = {};
  starts.forEach(([f, s], i) => {
    floorSecs[f] = Math.round((((starts[i + 1]?.[1] ?? w.runSteps) - s) / w.hz) * 10) / 10;
  });
  return {
    v: 1,
    game: end.game,
    date: end.date,
    seed: w.seed,
    character: w.character.id,
    mode: end.mode,
    difficulty: w.difficulty,
    won: end.won,
    ending: end.ending,
    cause: end.cause,
    floor: end.floor,
    seconds: end.seconds,
    floorSecs,
    floorHits: { ...t.floorHits },
    hitSources: { ...t.hitSources },
    fights: t.fights.map((f) => ({ ...f })),
    items: w.inventory.items.length,
    cheated: end.cheated,
  };
}

/** Adds a finished run, keeping the newest PLAYLOG_MAX. */
export function addPlayLog(state: PlayLogState, run: PlayLogRun): void {
  state.runs.push(run);
  if (state.runs.length > PLAYLOG_MAX) state.runs.splice(0, state.runs.length - PLAYLOG_MAX);
}

export const playLogRecord: RecordKind<PlayLogState> = {
  kind: 'playlog',
  key: 'emberfall.playlog',
  version: 1,
  migrations: {},
  fresh: () => ({ runs: [] }),
  check: (data) => {
    if (!isObject(data) || !Array.isArray(data['runs'])) throw new SaveError('no runs list');
    return { runs: (data['runs'] as unknown[]).filter(isPlayLogRun).slice(-PLAYLOG_MAX) };
  },
};

/** A logged run's difficulty, for logs older than the field too. */
export function runDifficulty(r: PlayLogRun): string {
  return r.difficulty ?? (r.mode === 'hard' ? 'hard' : 'normal');
}

export function isPlayLogRun(r: unknown): r is PlayLogRun {
  return (
    isObject(r) &&
    r['v'] === 1 &&
    typeof r['character'] === 'string' &&
    typeof r['seconds'] === 'number' &&
    Array.isArray(r['fights'])
  );
}
