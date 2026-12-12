/**
 * Reads exported run stats (playlog.ts) and sums them up for balance work: how long fights and bosses take a
 * person, how many hits each floor costs, and what ends runs. `npm run playlog` prints it for a file.
 */
import { runDifficulty, type FightLog, type PlayLogRun } from './playlog';

const median = (xs: number[]): number => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};
const mean = (xs: number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const f1 = (n: number): string => n.toFixed(1);
const mins = (secs: number): string =>
  `${Math.floor(secs / 60)}:${String(Math.round(secs % 60)).padStart(2, '0')}`;

function groupBy<T>(xs: T[], key: (x: T) => string | number): Map<string | number, T[]> {
  const m = new Map<string | number, T[]>();
  for (const x of xs) {
    const k = key(x);
    m.set(k, [...(m.get(k) ?? []), x]);
  }
  return m;
}

/** The numbers the report is built from (tests read these). */
export interface PlayLogTotals {
  runs: number;
  wins: number;
  /** Ordinary rooms by floor: fights, median seconds, mean half hearts lost. */
  rooms: { floor: number; n: number; medianSecs: number; meanHits: number; leftPct: number }[];
  /** Boss fights by boss: tries, wins, median seconds of the won fights, mean hits. */
  bosses: { id: string; tries: number; wins: number; medianSecs: number; meanHits: number }[];
  /** Runs that ended on each floor (not won). */
  deathsByFloor: Record<number, number>;
  causes: [string, number][];
  hitSources: [string, number][];
}

/** Sums for one difficulty (Normal by default): Easy and Hard fights would skew the times balance is tuned from. */
export function playLogTotals(all: PlayLogRun[], difficulty = 'normal'): PlayLogTotals {
  const runs = counted(all).filter((r) => runDifficulty(r) === difficulty);
  const fights = runs.flatMap((r) => r.fights);
  const ordinary = fights.filter((f) => f.type === 'ordinary');
  const rooms = [...groupBy(ordinary, (f) => f.floor)]
    .sort((a, b) => Number(a[0]) - Number(b[0]))
    .map(([floor, fs]) => {
      const done = fs.filter((f) => f.cleared);
      return {
        floor: Number(floor),
        n: fs.length,
        medianSecs: median(done.map((f) => f.secs)),
        meanHits: mean(fs.map((f) => f.hits)),
        leftPct: (100 * (fs.length - done.length)) / fs.length,
      };
    });
  const bossFights = fights.filter((f): f is FightLog & { boss: string } => !!f.boss);
  const bosses = [...groupBy(bossFights, (f) => f.boss)]
    .map(([id, fs]) => {
      const won = fs.filter((f) => f.cleared);
      return {
        id: String(id),
        tries: fs.length,
        wins: won.length,
        medianSecs: median(won.map((f) => f.secs)),
        meanHits: mean(fs.map((f) => f.hits)),
      };
    })
    .sort((a, b) => firstFloor(bossFights, a.id) - firstFloor(bossFights, b.id));
  const deathsByFloor: Record<number, number> = {};
  const causes = new Map<string, number>();
  const sources = new Map<string, number>();
  for (const r of runs) {
    if (!r.won) {
      deathsByFloor[r.floor] = (deathsByFloor[r.floor] ?? 0) + 1;
      causes.set(r.cause || r.ending, (causes.get(r.cause || r.ending) ?? 0) + 1);
    }
    for (const [k, v] of Object.entries(r.hitSources)) sources.set(k, (sources.get(k) ?? 0) + v);
  }
  const top = (m: Map<string, number>): [string, number][] => [...m].sort((a, b) => b[1] - a[1]).slice(0, 12);
  return {
    runs: runs.length,
    wins: runs.filter((r) => r.won).length,
    rooms,
    bosses,
    deathsByFloor,
    causes: top(causes),
    hitSources: top(sources),
  };
}

/** "(easy)", "(seeded, hard)" and so on after a run's character; nothing for a Normal run. */
function runTag(r: PlayLogRun): string {
  const d = runDifficulty(r);
  const tags = [r.mode !== 'normal' && r.mode !== d ? r.mode : '', d !== 'normal' ? d : ''].filter(Boolean);
  return tags.length ? ` (${tags.join(', ')})` : '';
}

function firstFloor(fs: { boss: string; floor: number }[], id: string): number {
  return Math.min(...fs.filter((f) => f.boss === id).map((f) => f.floor));
}

/** Runs that count: no debug commands, not the tutorial. */
function counted(all: PlayLogRun[]): PlayLogRun[] {
  return all.filter((r) => !r.cheated && r.mode !== 'tutorial');
}

/** The report as Markdown. */
export function playLogReport(all: PlayLogRun[]): string {
  const t = playLogTotals(all);
  const runs = counted(all);
  const others = ['easy', 'hard']
    .map((d) => {
      const o = playLogTotals(all, d);
      return o.runs ? `${o.runs} on ${d[0]!.toUpperCase()}${d.slice(1)} (${o.wins} won)` : '';
    })
    .filter(Boolean);
  const out: string[] = [];
  out.push(`# Emberfall run stats`, '');
  out.push(
    `${runs.length} runs (${all.length - runs.length} left out: debug commands or the tutorial), ` +
      `${runs.filter((r) => r.won).length} won.` +
      (runs.length ? ` Versions: ${[...new Set(runs.map((r) => r.game))].join(', ')}.` : ''),
    '',
    `The tables below use the ${t.runs} Normal run${t.runs === 1 ? '' : 's'} only` +
      (others.length ? `; also played: ${others.join(', ')}.` : '.'),
    '',
  );
  out.push('## Runs', '');
  for (const r of runs)
    out.push(
      `- ${r.date.slice(0, 16).replace('T', ' ')} ${r.character}${runTag(r)}: ` +
        `${r.won ? `won (${r.ending})` : `out on floor ${r.floor} to ${r.cause || r.ending}`} in ${mins(r.seconds)}, ` +
        `${Object.values(r.floorHits).reduce((a, b) => a + b, 0) / 2} hearts lost, ${r.items} items`,
    );
  out.push(
    '',
    '## Ordinary rooms by floor',
    '',
    '| Floor | Fights | Median time (s) | Hearts lost per room | Left mid-fight |',
  );
  out.push('| --- | --- | --- | --- | --- |');
  for (const r of t.rooms)
    out.push(
      `| ${r.floor} | ${r.n} | ${f1(r.medianSecs)} | ${f1(r.meanHits / 2)} | ${Math.round(r.leftPct)}% |`,
    );
  out.push('', '## Bosses', '', '| Boss | Tries | Beaten | Median time to beat (s) | Hearts lost per try |');
  out.push('| --- | --- | --- | --- | --- |');
  for (const b of t.bosses)
    out.push(
      `| ${b.id} | ${b.tries} | ${b.wins} | ${b.wins ? f1(b.medianSecs) : '-'} | ${f1(b.meanHits / 2)} |`,
    );
  out.push('', '## Where runs ended', '');
  out.push(
    Object.entries(t.deathsByFloor)
      .map(([f, n]) => `floor ${f}: ${n}`)
      .join(', ') || 'No deaths.',
  );
  out.push('', 'Causes: ' + (t.causes.map(([c, n]) => `${c} ${n}`).join(', ') || 'none'));
  out.push('', '## Hearts lost, by what hit', '');
  out.push(t.hitSources.map(([c, n]) => `${c} ${n / 2}`).join(', ') || 'No hits.');
  return out.join('\n') + '\n';
}
