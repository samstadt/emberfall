/**
 * room-check (PROMPT.md §30, Milestone 5: "no softlocks"): generates floors until every enemy room template of
 * each floor's biome has come up on that floor, and has the bot clear each one, plus every boss room. Fails on
 * any error, any room it can't clear in time, and any template that never came up.
 * Every room and boss of the first 25 floors per floor number is played too (ROOM_CHECK_ALL changes that), and
 * every challenge room that comes up, wave after wave (Milestone 6).
 * Run with `npm run room-check`; ROOM_CHECK_SEEDS caps the floors tried per floor number.
 */
import { expect, it } from 'vitest';
import { loadGameData } from '../src/schema';
import { biomeForFloor } from '../src/systems/floorGen';
import { World } from '../src/systems/world';
import { clearRoom, type RoomRun } from './room-harness';

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const SEEDS = Number(env['ROOM_CHECK_SEEDS'] ?? 400);
const ALL_ROOMS_SEEDS = Number(env['ROOM_CHECK_ALL'] ?? 25);
const FINALE_SEEDS = Number(env['ROOM_CHECK_FINALE'] ?? 10);
const ROOM_STEPS = 60 * 90;
const BOSS_STEPS = 60 * 300;

it(`room-check: every template on every floor of its biome, every boss, and the finale`, () => {
  const data = loadGameData();
  const lastFloor = data.tuning.rooms.lastFloor;
  const failures: string[] = [];
  const lines: string[] = [];
  // Each floor, then each alternate path's floors (a run that went down its hatch).
  const plan: { floor: number; branches: string[] }[] = [];
  for (let floor = 1; floor <= lastFloor; floor++) plan.push({ floor, branches: [] });
  for (const b of data.biomes)
    if (b.branchOf) for (const floor of b.floors) plan.push({ floor, branches: [b.id] });
  for (const { floor, branches } of plan) {
    const biome = biomeForFloor(data, floor, branches);
    const tag = branches.length ? `${biome.id} ` : '';
    const want = new Set(
      [...data.templates.values()]
        .filter(
          (t) =>
            t.folder === biome.templateFolder &&
            !t.tags.includes('no-enemies') &&
            (t.shape === '1x1' || floor >= data.tuning.floorGen.bigRoomFromFloor),
        )
        .map((t) => t.id),
    );
    const seen = new Set<string>();
    const bossesSeen = new Set<string>();
    const runs: RoomRun[] = [];
    let seeds = 0;
    for (; seeds < SEEDS && (seen.size < want.size || seeds < ALL_ROOMS_SEEDS); seeds++) {
      const w = new World({ seed: `ROOMCHECK${tag}${floor}-${seeds}`, data });
      w.start();
      w.god = true;
      w.branches = [...branches];
      if (floor > 1) w.debugFloor(floor);
      w.cutscene = null;
      const rooms = w.layout.rooms;
      for (const fr of rooms) {
        const boss = fr.type === 'boss';
        const challenge = fr.type === 'challenge';
        // Every room of the first floors (for variety: champions, groups, enemy mixes), then only templates
        // not yet played on this floor.
        const all = seeds < ALL_ROOMS_SEEDS;
        if (
          !boss &&
          !challenge &&
          (fr.type !== 'ordinary' || !fr.spawns.length || (!all && seen.has(fr.templateId)))
        )
          continue;
        const bossId = boss ? (fr.spawns[0]?.enemy ?? '?') : '';
        if (boss && !all && bossesSeen.has(bossId)) continue;
        // The bot is a bare Wick with no items, so give it time in step with the floor's enemy HP.
        const hpScale = data.tuning.floorScaling.enemyHp[floor - 1] ?? 1;
        const limit = boss ? BOSS_STEPS : ROOM_STEPS * (challenge ? (fr.waves?.length ?? 1) : 1);
        const r = clearRoom(w, fr.index, Math.round(limit * hpScale));
        runs.push(Object.assign(r, { seed: seeds }));
        if (boss) bossesSeen.add(bossId);
        else if (!challenge) seen.add(fr.templateId);
        if (r.error || !r.cleared)
          failures.push(
            `${tag}floor ${floor} seed ${seeds} room ${fr.index} ${fr.templateId}${boss ? ` (${bossId})` : ''}: ${r.error ?? `not cleared in ${Math.round(r.steps / 60)} s; left: ${r.left.join('; ')}`}`,
          );
        if (w.over) break;
      }
    }
    const missing = [...want].filter((id) => !seen.has(id));
    if (missing.length) failures.push(`${tag}floor ${floor}: never generated ${missing.join(', ')}`);
    const times = runs.filter((r) => r.cleared && r.type === 'ordinary').map((r) => r.steps / 60);
    const challengeTimes = runs.filter((r) => r.cleared && r.type === 'challenge').map((r) => r.steps / 60);
    const bossTimes = runs.filter((r) => r.cleared && r.type === 'boss').map((r) => r.steps / 60);
    const avg = (a: number[]) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
    const slowest = runs
      .filter((r) => r.cleared && r.type === 'ordinary')
      .reduce<(RoomRun & { seed?: number }) | null>((a, r) => (!a || r.steps > a.steps ? r : a), null);
    const hits = avg(runs.filter((r) => r.type === 'ordinary').map((r) => r.hits));
    const range = (x: number[]) =>
      x.length
        ? `${avg(x).toFixed(0)} s (${Math.min(...x).toFixed(0)}–${Math.max(...x).toFixed(0)})`
        : 'none';
    lines.push(
      `floor ${floor} (${biome.id}): ${seen.size}/${want.size} templates, ${runs.length} rooms from ${seeds} floors; ` +
        `cleared in ${avg(times).toFixed(1)} s on average (slowest ${Math.max(0, ...times).toFixed(1)} s, ${slowest?.templateId ?? '-'} seed ${slowest?.seed ?? '-'}), ` +
        `${hits.toFixed(1)} hits taken per room; ${[...bossesSeen].join(', ')} beaten in ${range(bossTimes)}` +
        (challengeTimes.length
          ? `; ${challengeTimes.length} challenge rooms won in ${range(challengeTimes)}`
          : ''),
    );
  }
  // The finale: the Undertow, with the Great Lantern rite, from a fresh drop each time. Then the same with each
  // alternate finale (§19) after it: the Keeper of Hours and the Hollow Wick.
  const finaleFloor = data.tuning.rooms.finaleFloor;
  const hpScale = data.tuning.floorScaling.enemyHp.at(-1) ?? 1;
  const paths = [
    { path: null, name: 'the Undertow' },
    { path: 'keeper', name: 'the Undertow, then the Keeper of Hours,' },
    { path: 'hollow', name: 'the Undertow, then the Hollow Wick,' },
  ] as const;
  for (const { path, name } of paths) {
    const times: number[] = [];
    const hits: number[] = [];
    for (let seed = 0; seed < FINALE_SEEDS; seed++) {
      const w = new World({ seed: `ROOMCHECKFINALE-${seed}`, data, floor: finaleFloor });
      w.start();
      w.god = true;
      w.cutscene = null;
      w.debugPath = path;
      const limit = Math.round(BOSS_STEPS * hpScale) * (path ? 2 : 1);
      const r = clearRoom(w, w.layout.bossIndex, limit);
      const wrong = path && w.finalePath !== path ? ` (met ${w.finalePath ?? 'no second boss'})` : '';
      if (r.error || !r.cleared || wrong)
        failures.push(
          `finale ${path ?? 'undertow'} seed ${seed}: ${r.error ?? (wrong || `not cleared in ${Math.round(r.steps / 60)} s; left: ${r.left.join('; ')}`)}`,
        );
      else {
        times.push(r.steps / 60);
        hits.push(r.hits);
      }
    }
    if (times.length)
      lines.push(
        `finale (${biomeForFloor(data, finaleFloor).id}): ${name} beaten ${times.length}/${FINALE_SEEDS} times in ` +
          `${(times.reduce((a, b) => a + b, 0) / times.length).toFixed(0)} s on average ` +
          `(${Math.min(...times).toFixed(0)}–${Math.max(...times).toFixed(0)}), ` +
          `${(hits.reduce((a, b) => a + b, 0) / hits.length).toFixed(1)} hits taken`,
      );
  }
  // The tutorial's fights, on its own fixed floor.
  {
    const w = new World({ seed: 'ROOMCHECKTUTORIAL', data, tutorial: true });
    w.start();
    w.cutscene = null;
    const runs = w.layout.rooms
      .filter((fr) => fr.spawns.length)
      .map((fr) => clearRoom(w, fr.index, ROOM_STEPS));
    for (const r of runs)
      if (r.error || !r.cleared)
        failures.push(
          `tutorial room ${r.index} ${r.templateId}: ${r.error ?? `not cleared in ${Math.round(r.steps / 60)} s; left: ${r.left.join('; ')}`}`,
        );
    lines.push(
      `tutorial: ${runs.map((r) => `${r.templateId} cleared in ${(r.steps / 60).toFixed(1)} s, ${r.hits} hits`).join('; ')}`,
    );
  }
  console.log([`room-check: ${failures.length} problems`, ...lines, ...failures.slice(0, 20)].join('\n'));
  expect(failures).toEqual([]);
});
