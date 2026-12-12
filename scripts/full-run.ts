/**
 * `npm run full-run` (Milestone 5, §30): the room bot plays whole runs, floor 1 to the Undertow, one run per
 * character (Milestone 7). It clears
 * every ordinary room, takes the treasure room's and each boss's item, drops through each trapdoor, beats
 * the finale and watches the ending. Like room-check, Wick's hearts refill (the bot doesn't dodge), so this
 * proves a run can be finished from start to end and gives numbers for the run-length estimate; it is
 * not a person playing.
 *
 * Time estimate per floor: the bot's fighting time, plus a fixed walk between rooms (the bot jumps).
 */
import { expect, it } from 'vitest';
import { loadGameData } from '../src/schema';
import { playRun } from './run-harness';

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
/** One run per character by default (Milestone 7). */
const RUNS_ENV = env['FULL_RUN_SEEDS'];

it('full-run: the bot plays from floor 1 through the Undertow', () => {
  const data = loadGameData();
  const chars = [...data.characters.keys()];
  const RUNS = Number(RUNS_ENV ?? chars.length);
  const lines: string[] = [];
  const failures: string[] = [];
  const totals: number[] = [];
  // Milestone 6: how often a run's pools run dry (the Hollow Relic), and the omens and Alcoves it met.
  let pedestalsSeen = 0;
  const relicsAt: string[] = [];
  const omens: string[] = [];
  let alcovesOpened = 0;
  let alcoveRolls = 0;
  const only = env['FULL_RUN_ONLY'];
  for (let run = 0; run < RUNS; run++) {
    if (only !== undefined && String(run) !== only) continue;
    const character = chars[run % chars.length]!;
    // Every other run goes down the alternate path (the Chandlery) where its hatch opens.
    const branch = run % 2 === 1;
    const r = playRun(data, `FULLRUN${run}`, character, {
      branch,
      dump: !!env['FULL_RUN_DUMP'],
      onWorld: (w) => {
        w.bus.on('pedestalSpawned', (e) => {
          if (!e.itemId) return;
          pedestalsSeen++;
          if (e.itemId === 'hollow_relic')
            relicsAt.push(`${run}:${w.floor}:${w.layout.rooms[w.roomIndex]?.type}`);
        });
        w.bus.on('floorStarted', (e) => {
          if (e.omen) omens.push(`${e.floor}:${e.omen}`);
        });
        w.bus.on('alcoveRolled', (e) => {
          alcoveRolls++;
          if (e.opened) alcovesOpened++;
        });
      },
    });
    const w = r.world;
    if (branch && r.floors.length > 2 && !w.branches.length)
      failures.push(`run ${run}: no hatch to the alternate path opened after floor 2`);
    failures.push(...r.failures.map((f) => `run ${run}${f.startsWith('not won') ? ':' : ''} ${f}`));
    totals.push(r.minutes);
    const perFloor = r.floors.map(
      (f) =>
        `${f.floor}: ${(f.seconds / 60).toFixed(1)} min (boss ${f.bossSeconds.toFixed(0)} s, ${f.hits} hits, ${f.itemsHeld} items)`,
    );
    lines.push(
      `run ${run} (${character}${w.branches.length ? ` via ${w.branches.join(', ')}` : ''}${r.won ? `, ${r.ending} ending, grace ${w.grace} debt ${w.debt}` : ''}): ${r.won ? 'won' : 'NOT WON'} in about ${r.minutes.toFixed(0)} min. ${perFloor.join('; ')}`,
    );
  }
  const avg = totals.reduce((a, b) => a + b, 0) / Math.max(1, totals.length);
  console.log(
    [
      `full-run: ${totals.length - failures.filter((f) => f.includes('not won')).length}/${totals.length} won; estimated ${avg.toFixed(0)} min a run (${Math.min(...totals).toFixed(0)}–${Math.max(...totals).toFixed(0)})`,
      ...lines,
      `pedestals seen ${pedestalsSeen}, Hollow Relics ${relicsAt.length} (run:floor:room ${relicsAt.join(' ')}); Alcoves opened ${alcovesOpened}/${alcoveRolls}; omens ${omens.join(' ') || 'none'}`,
      ...failures.slice(0, 20),
    ].join('\n'),
  );
  expect(failures).toEqual([]);
});
