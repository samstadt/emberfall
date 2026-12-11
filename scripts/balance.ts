/**
 * `npm run balance` (Milestone 8, §31): the room bot plays 20 runs as Wick and the numbers are set beside the
 * §31 targets. BALANCE_RUNS changes how many; BALANCE_SEED changes the seeds (the default is the same 20 every
 * time, so a tuning change can be compared run for run); BALANCE_OUT names a file for the raw numbers as JSON.
 *
 * What the bot is: it never stops shooting and never dodges, and its hearts refill. So its fight times are a
 * floor on a person's (who breaks off to dodge), and its hits are a ceiling. See docs/milestone-8-report.md for
 * how the two are read against §31.
 */
import { expect, it } from 'vitest';
import { loadGameData } from '../src/schema';
import { playRun, type FloorStats } from './run-harness';

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const RUNS = Number(env['BALANCE_RUNS'] ?? 20);
const SEED = env['BALANCE_SEED'] ?? 'BALANCE';
const CHARACTER = env['BALANCE_CHARACTER'] ?? 'wick';
/** 'keeper' or 'hollow' sends every run down that finale path (§19), whatever its Grace and Debt. */
const PATH =
  env['BALANCE_PATH'] === 'keeper' || env['BALANCE_PATH'] === 'hollow' ? env['BALANCE_PATH'] : null;

// No @types/node in this project: reach Node's fs without its types.
const fs = (await import('node:' + 'fs')) as unknown as { writeFileSync(p: string, d: string): void };

const avg = (a: number[]): number => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
const pct = (a: number[], p: number): number => {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor(p * s.length))]!;
};
const span = (a: number[], d = 0): string =>
  a.length ? `${avg(a).toFixed(d)} (${Math.min(...a).toFixed(d)}–${Math.max(...a).toFixed(d)})` : 'none';
const share = (a: number[], lo: number, hi: number): string =>
  `${Math.round((100 * a.filter((x) => x >= lo && x <= hi).length) / Math.max(1, a.length))}%`;

it(`balance: ${RUNS} bot runs against the §31 targets`, () => {
  const data = loadGameData();
  const t = data.tuning;
  const finaleFloor = t.rooms.finaleFloor;
  const runs = Array.from({ length: RUNS }, (_, i) =>
    playRun(data, `${SEED}${i}`, CHARACTER, {
      onWorld: (w) => {
        if (PATH) w.debugPath = PATH;
      },
    }),
  );
  const failures = runs.flatMap((r) => r.failures.map((f) => `${r.seed}: ${f}`));
  const floors = runs.flatMap((r) => r.floors);
  const on = (floor: number): FloorStats[] => floors.filter((f) => f.floor === floor);
  const lines: string[] = [];

  const roomTimes = floors.flatMap((f) => f.rooms.map((r) => r.seconds));
  lines.push(
    `ordinary rooms (target 8–25 s): ${roomTimes.length} rooms, median ${pct(roomTimes, 0.5).toFixed(1)} s, ` +
      `middle 80% ${pct(roomTimes, 0.1).toFixed(1)}–${pct(roomTimes, 0.9).toFixed(1)} s, ${share(roomTimes, 8, 25)} inside, ` +
      `${share(roomTimes, 0, 7.999)} under 8 s, ${share(roomTimes, 25.001, 1e9)} over 25 s`,
  );
  for (let floor = 1; floor <= finaleFloor; floor++) {
    const fl = on(floor);
    if (!fl.length) continue;
    const rt = fl.flatMap((f) => f.rooms.map((r) => r.seconds));
    const bosses = [...new Set(fl.map((f) => f.bossId))];
    const bossText = bosses
      .map((id) => {
        const of = fl.filter((f) => f.bossId === id);
        return `${id} ${Math.round(avg(of.map((f) => f.bossHp)))} HP in ${span(of.map((f) => f.bossSeconds))} s, ${avg(of.map((f) => f.bossHits)).toFixed(1)} hits`;
      })
      .join('; ');
    lines.push(
      `floor ${floor} (${fl[0]!.biome}): rooms median ${pct(rt, 0.5).toFixed(1)} s (${share(rt, 8, 25)} in 8–25); ${bossText}; ` +
        `floor takes ${avg(fl.map((f) => f.seconds / 60)).toFixed(1)} min; ` +
        `${avg(fl.map((f) => f.hits)).toFixed(1)} hits = ${avg(fl.map((f) => f.halvesLost / 2)).toFixed(1)} hearts; ` +
        `leaves with ${avg(fl.map((f) => f.itemsHeld)).toFixed(1)} items, sheet DPS ${span(fl.map((f) => f.sheetDps))}, dealt ${avg(fl.map((f) => f.dealtDps)).toFixed(0)}/s`,
    );
  }
  const group = (label: string, list: number[], target: string): void => {
    const fl = floors.filter((f) => list.includes(f.floor));
    lines.push(
      `${label} (target ${target}): ${span(fl.map((f) => f.bossSeconds))} s; hearts lost per floor ${avg(fl.map((f) => f.halvesLost / 2)).toFixed(1)}`,
    );
  };
  const last = t.rooms.lastFloor;
  const odd = Array.from({ length: last }, (_, i) => i + 1).filter((f) => f % 2 === 1);
  const even = Array.from({ length: last }, (_, i) => i + 1).filter((f) => f % 2 === 0);
  group('mini-bosses', odd, '30–60 s');
  group('main bosses', even, '45–90 s');
  group('finale', [finaleFloor], '120–180 s');
  const won = runs.filter((r) => r.won);
  lines.push(
    `full run (target 25–40 min): ${span(won.map((r) => r.minutes))} min, ${won.length}/${runs.length} won`,
  );
  const finales = won.map((r) => r.floors.at(-1)!);
  lines.push(
    `items at the finale (target 12–18): ${span(
      finales.map((f) => f.itemsHeld),
      1,
    )}`,
  );
  lines.push(
    `sheet DPS: start ${(data.characters.get(CHARACTER)!.stats.damage * data.characters.get(CHARACTER)!.stats.fireRate).toFixed(2)} (target ~9.5); ` +
      `end of run ${span(finales.map((f) => f.sheetDps))} (target 60–150); ${share(
        finales.map((f) => f.sheetDps),
        60,
        150,
      )} inside`,
  );
  const hurt: Record<string, number> = {};
  for (const r of runs) for (const [k, v] of Object.entries(r.hurtBy)) hurt[k] = (hurt[k] ?? 0) + v;
  const allHalves = Object.values(hurt).reduce((a, b) => a + b, 0);
  lines.push(
    `what hurt the bot most (share of hearts lost): ${Object.entries(hurt)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([k, v]) => `${k} ${Math.round((100 * v) / Math.max(1, allHalves))}%`)
      .join(', ')}`,
  );
  const byTemplate = new Map<string, number[]>();
  for (const f of floors)
    for (const r of f.rooms)
      byTemplate.set(r.templateId, [...(byTemplate.get(r.templateId) ?? []), r.seconds]);
  lines.push(
    `slowest room templates: ${[...byTemplate.entries()]
      .map(([id, s]) => ({ id, s: avg(s), n: s.length }))
      .sort((a, b) => b.s - a.s)
      .slice(0, 8)
      .map((x) => `${x.id} ${x.s.toFixed(0)} s (×${x.n})`)
      .join(', ')}`,
  );
  console.log(
    [`balance: ${RUNS} runs as ${CHARACTER}, seeds ${SEED}0…`, ...lines, ...failures.slice(0, 20)].join('\n'),
  );
  const outFile = env['BALANCE_OUT'];
  if (outFile)
    fs.writeFileSync(
      outFile,
      JSON.stringify(
        runs.map((r) => ({
          seed: r.seed,
          won: r.won,
          minutes: r.minutes,
          hurtBy: r.hurtBy,
          floors: r.floors,
        })),
      ),
    );
  expect(failures).toEqual([]);
});
