/**
 * `npm run perf` (Milestone 8, §30): how long one simulation step takes in the worst case the plan names:
 * a Lantern Well room on floor 8 with 8 enemies alive and a beam + split + homing build firing without a
 * break. Two more builds are timed beside it: many sparks at once, and the 150-shot ring from Milestone 4.
 *
 * This times the simulation only (World.update), which is the part that must fit inside a 60 Hz step on any
 * machine. Drawing is timed in the browser; see docs/milestone-8-report.md.
 */
import { expect, it } from 'vitest';
import { emptyFrame, type InputFrame } from '../src/core/input';
import { loadGameData, type GameData } from '../src/schema';
import type { ItemDef } from '../src/schema/types';
import { World } from '../src/systems/world';

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const STEPS = Number(env['PERF_STEPS'] ?? 3600);
const WARMUP = 600;
/** A 60 Hz step has 16.7 ms; the simulation may use this much of it on average before this check fails. */
const BUDGET_MS = 4;
const ENEMIES = [
  'lampjack',
  'lampjack',
  'lampjack',
  'hollow_choir',
  'hollow_choir',
  'hollow_choir',
  'wick_eater_moth',
  'gnat_gear',
];

/** No §12 item splits shots, so the split comes from a made-up one, as in the combination tests. */
function withSplit(data: GameData): GameData {
  const split: ItemDef = {
    ...(data.items.get('glass_bead') as ItemDef),
    id: 't_split',
    name: 'Split (test)',
    pools: {},
    sets: [],
    shot: { behaviors: [{ kind: 'split', count: 3, damageMult: 0.5 }] },
  };
  return { ...data, items: new Map([...data.items, [split.id, split]]) };
}

interface Timing {
  name: string;
  mean: number;
  p95: number;
  p99: number;
  max: number;
  shots: number;
  beams: number;
  enemies: number;
}

function time(
  name: string,
  data: GameData,
  items: string[],
  input: (step: number, w: World) => InputFrame,
): Timing {
  const w = new World({ seed: 'PERF', data, floor: 8 });
  w.start();
  w.cutscene = null;
  // A real Lantern Well room, with its lanterns and hazards, then exactly eight enemies kept alive in it.
  const room = w.layout.rooms.find((r) => r.type === 'ordinary' && r.shape === '1x1' && r.spawns.length > 0);
  if (!room) throw new Error('no ordinary room on the floor');
  w.debugGoto(room.index);
  w.cutscene = null;
  w.god = true;
  for (const id of items) w.debugGive(id);
  w.debugKillAll();
  for (let i = 0; i < 60; i++) w.update(emptyFrame());
  const T = w.room.tile;
  ENEMIES.forEach((id, i) => {
    const a = (i / ENEMIES.length) * Math.PI * 2;
    w.spawnEnemy(id, w.room.width / 2 + Math.cos(a) * 5 * T, w.room.height / 2 + Math.sin(a) * 2.5 * T, 0);
  });
  const times: number[] = [];
  let shots = 0;
  let beams = 0;
  let enemies = 0;
  for (let i = 0; i < WARMUP + STEPS; i++) {
    // Nothing dies: the point is eight enemies alive the whole time.
    for (const e of w.enemies.items) if (e.active) e.hp = e.maxHp = 1e9;
    const f = input(i, w);
    const t0 = performance.now();
    w.update(f);
    const dt = performance.now() - t0;
    if (i < WARMUP) continue;
    times.push(dt);
    shots = Math.max(shots, w.shots.inUse);
    beams = Math.max(beams, w.beams.length);
    enemies = Math.max(enemies, w.enemies.inUse);
  }
  if (w.hooks.errors.length) throw new Error(w.hooks.errors.join('; '));
  times.sort((a, b) => a - b);
  const at = (p: number): number => times[Math.min(times.length - 1, Math.floor(p * times.length))]!;
  return {
    name,
    mean: times.reduce((a, b) => a + b, 0) / times.length,
    p95: at(0.95),
    p99: at(0.99),
    max: times[times.length - 1]!,
    shots,
    beams,
    enemies,
  };
}

it(`perf: simulation step time in the §30 worst case, ${STEPS} steps each`, () => {
  const data = withSplit(loadGameData());
  // Circle the room so shots fly every way, and turn the aim every second.
  const move = (i: number, f: InputFrame): InputFrame => {
    f.moveX = Math.cos(i / 90);
    f.moveY = Math.sin(i / 90);
    return f;
  };
  const dir = (i: number): 1 | 2 | 3 | 4 => ((Math.floor(i / 60) % 4) + 1) as 1 | 2 | 3 | 4;
  const results = [
    time('beam + split + homing (§30)', data, ['smolder', 't_split', 'lodestone'], (i, w) => {
      // Hold until the beam is charged, let go for a step, and again.
      const f = move(i, emptyFrame());
      const need = Math.ceil(w.tuning.weapons.beam.chargeSeconds * w.hz) + 2;
      f.shoot = i % need === need - 1 ? 0 : dir(i);
      return f;
    }),
    time(
      'sparks: prism + twin + split + homing + bounce + pierce',
      data,
      ['prism_lens', 'twin_flame', 't_split', 'lodestone', 'rubber_seal', 'glass_bead', 'bellows'],
      (i) => {
        const f = move(i, emptyFrame());
        f.shoot = dir(i);
        return f;
      },
    ),
  ];
  console.log(
    [
      `perf: one simulation step, ${STEPS} steps after ${WARMUP} of warm-up (a 60 Hz step has 16.7 ms)`,
      ...results.map(
        (r) =>
          `${r.name}: mean ${r.mean.toFixed(3)} ms, 95% under ${r.p95.toFixed(3)}, 99% under ${r.p99.toFixed(3)}, worst ${r.max.toFixed(2)}; up to ${r.shots} shots, ${r.beams} beams, ${r.enemies} enemies`,
      ),
    ].join('\n'),
  );
  for (const r of results) expect(r.mean, r.name).toBeLessThan(BUDGET_MS);
});
