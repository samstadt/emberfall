/**
 * `npm run playlog`: sums up run stats exported from the game (Settings → Data → Export run stats) for balance
 * work. PLAYLOG=path/to/emberfall-runs-….json (default ./emberfall-runs.json); PLAYLOG_OUT=path writes the
 * Markdown report there too.
 */
import { expect, it } from 'vitest';
import { isPlayLogRun, type PlayLogRun } from '../src/meta/playlog';
import { playLogReport } from '../src/meta/playlogReport';

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};

it('playlog: run stats from real play', async () => {
  const fs = (await import('node:' + 'fs')) as unknown as {
    readFileSync(p: string, enc: string): string;
    writeFileSync(p: string, d: string): void;
  };
  const path = env['PLAYLOG'] ?? 'emberfall-runs.json';
  const file = JSON.parse(fs.readFileSync(path, 'utf8')) as { runs?: unknown[] };
  const runs = (file.runs ?? []).filter(isPlayLogRun) as PlayLogRun[];
  const report = playLogReport(runs);
  console.log(report);
  if (env['PLAYLOG_OUT']) fs.writeFileSync(env['PLAYLOG_OUT'], report);
  expect(runs.length).toBeGreaterThan(0);
});
