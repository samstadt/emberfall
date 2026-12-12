/**
 * gen-check (PROMPT.md §14): generates 10,000 random seeds for every floor of every biome, validates each
 * floor, checks that regenerating gives the same floor, and reports timing. Run with `npm run gen-check`.
 * Odd floors are also generated as Doubled Floors (the §17 omen, Milestone 6). Set GEN_CHECK_SEEDS to try a
 * different number of seeds.
 */
import { expect, it } from 'vitest';
import { formatSeed, Rng, RngStreams } from '../src/core/rng';
import { loadGameData } from '../src/schema';
import { generateFloor, validateFloor, type FloorLayout } from '../src/systems/floorGen';

// No @types/node in this project, so reach the environment without the global's type.
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const SEEDS = Number(env['GEN_CHECK_SEEDS'] ?? 10000);
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function seedCode(r: Rng): string {
  let s = '';
  for (let i = 0; i < 8; i++) s += ALPHABET[r.int(0, ALPHABET.length - 1)];
  return s;
}

function fingerprint(l: FloorLayout): string {
  return JSON.stringify({ grid: Array.from(l.grid), rooms: l.rooms });
}

it(`gen-check: ${SEEDS} seeds per floor`, () => {
  const data = loadGameData();
  const pick = Rng.fromString('gen-check');
  const lines: string[] = [];
  let invalid = 0;
  for (const biome of data.biomes) {
    // An alternate path (branchOf) is generated as a run that went down its hatch.
    const branches = biome.branchOf ? [biome.id] : [];
    for (const floor of biome.floors) {
      let bad = 0;
      let ms = 0;
      let worst = 0;
      let rooms = 0;
      let bigRooms = 0;
      let attempts = 0;
      const types = new Map<string, number>();
      const firstErrors: string[] = [];
      for (let i = 0; i < SEEDS; i++) {
        const seed = seedCode(pick);
        const streams = new RngStreams(seed);
        streams.reseedFloor(floor);
        const t0 = performance.now();
        let layout: FloorLayout;
        try {
          layout = generateFloor(streams, floor, data, {}, 1, 'normal', branches);
        } catch (err) {
          // Count it and keep going, so the report names the seed.
          bad++;
          if (firstErrors.length < 5)
            firstErrors.push(`  ${formatSeed(seed)}: ${err instanceof Error ? err.message : String(err)}`);
          continue;
        }
        const dt = performance.now() - t0;
        ms += dt;
        worst = Math.max(worst, dt);
        rooms += layout.rooms.length;
        bigRooms += layout.rooms.filter((r) => r.shape !== '1x1').length;
        attempts += layout.attempts;
        for (const r of layout.rooms) types.set(r.type, (types.get(r.type) ?? 0) + 1);
        const errors = validateFloor(layout, data);
        // Determinism: the same seed and floor must give exactly the same floor.
        const again = new RngStreams(seed);
        again.reseedFloor(floor);
        if (fingerprint(generateFloor(again, floor, data, {}, 1, 'normal', branches)) !== fingerprint(layout))
          errors.push('regenerating gave a different floor');
        if (errors.length) {
          bad++;
          if (firstErrors.length < 5) firstErrors.push(`  ${formatSeed(seed)}: ${errors.join('; ')}`);
        }
      }
      invalid += bad;
      const optional = ['challenge', 'sacrifice', 'library', 'workshop', 'observatory', 'vault']
        .map((t) => `${t} ${(((types.get(t) ?? 0) / SEEDS) * 100).toFixed(1)}%`)
        .join(', ');
      lines.push(
        `${biome.id} floor ${floor}: ${bad} invalid of ${SEEDS}. ` +
          `avg ${(ms / SEEDS).toFixed(3)} ms, worst ${worst.toFixed(2)} ms, ` +
          `avg ${(rooms / SEEDS).toFixed(1)} rooms (with 2 secret, ${(bigRooms / SEEDS).toFixed(2)} big), avg ${(attempts / SEEDS).toFixed(2)} layout attempts`,
        `  optional rooms: ${optional}`,
        ...firstErrors,
      );
      expect(ms / SEEDS, `${biome.id} floor ${floor} average generation time`).toBeLessThan(5);
      // Doubled Floor: odd floors only, about 1.6× the rooms.
      if (floor % 2 === 1 && floor >= data.tuning.omens.fromFloor && !biome.finale) {
        const mult = data.tuning.omens.doubledRoomsMult;
        let dBad = 0;
        let dRooms = 0;
        let dMs = 0;
        const n = Math.ceil(SEEDS / 4);
        for (let i = 0; i < n; i++) {
          const seed = seedCode(pick);
          const streams = new RngStreams(seed);
          streams.reseedFloor(floor);
          const t0 = performance.now();
          try {
            const l = generateFloor(streams, floor, data, {}, mult, 'normal', branches);
            dMs += performance.now() - t0;
            dRooms += l.rooms.length;
            const errors = validateFloor(l, data);
            if (errors.length) {
              dBad++;
              if (firstErrors.length < 5)
                firstErrors.push(`  doubled ${formatSeed(seed)}: ${errors.join('; ')}`);
            }
          } catch (err) {
            dBad++;
            if (firstErrors.length < 5)
              firstErrors.push(
                `  doubled ${formatSeed(seed)}: ${err instanceof Error ? err.message : String(err)}`,
              );
          }
        }
        invalid += dBad;
        lines.push(
          `  doubled: ${dBad} invalid of ${n}, avg ${(dRooms / n).toFixed(1)} rooms, avg ${(dMs / n).toFixed(3)} ms`,
          ...firstErrors.filter((e) => e.startsWith('  doubled')),
        );
      }
    }
  }
  lines.push(
    invalid === 0 ? 'gen-check: OK, 0 invalid floors.' : `gen-check: FAILED, ${invalid} invalid floors.`,
  );
  console.log(lines.join('\n'));
  expect(invalid).toBe(0);
}, 600_000);
