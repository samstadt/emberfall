/**
 * combo-check (PROMPT.md §30, Milestones 4 and 6): 2,000 random 5-item combinations (plus a charm and a
 * consumable every 2.5 s), each firing for 10 simulated
 * seconds in an empty room. Fails on any error. Run with `npm run combo-check`; COMBO_CHECK_RUNS changes the count.
 */
import { expect, it } from 'vitest';
import { loadGameData } from '../src/schema';
import { runCombo } from './combo-harness';

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const RUNS = Number(env['COMBO_CHECK_RUNS'] ?? 2000);

it(`combo-check: ${RUNS} random 5-item combinations`, () => {
  const data = loadGameData();
  const failures: string[] = [];
  let ms = 0;
  let worst = 0;
  let maxShots = 0;
  const weapons = new Map<string, number>();
  for (let i = 0; i < RUNS; i++) {
    const r = runCombo(data, i);
    ms += r.ms;
    worst = Math.max(worst, r.ms);
    maxShots = Math.max(maxShots, r.maxShots);
    const wk = r.weapon ?? 'items';
    weapons.set(wk, (weapons.get(wk) ?? 0) + 1);
    if (r.error)
      failures.push(
        `#${i} ${r.items.join(', ')}${r.weapon ? ` (weapon ${r.weapon})` : ''}; ${r.consumables.join(', ')}\n  ${r.error}`,
      );
  }
  console.log(
    [
      `combo-check: ${RUNS} runs × 600 steps, ${failures.length} failed`,
      `  average ${(ms / RUNS).toFixed(1)} ms per run (10 s of game), worst ${worst.toFixed(1)} ms`,
      `  most shots + beams on screen at once: ${maxShots}`,
      `  forced weapons: ${[...weapons].map(([k, v]) => `${k} ${v}`).join(', ')}`,
      ...failures.slice(0, 10),
    ].join('\n'),
  );
  expect(failures).toEqual([]);
});
