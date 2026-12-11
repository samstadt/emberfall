import { doorSlots } from '../src/schema/shapes';
import { templateSlots } from '../src/schema/validate';
import { describe, expect, it } from 'vitest';
import { RngStreams } from '../src/core/rng';
import { loadGameData } from '../src/schema';
import { linkSlots, generateFloor, validateFloor, type FloorLayout } from '../src/systems/floorGen';

const data = loadGameData();

function gen(seed: string, floor: number): FloorLayout {
  const s = new RngStreams(seed);
  s.reseedFloor(floor);
  return generateFloor(s, floor, data);
}

const print = (l: FloorLayout): string => JSON.stringify({ grid: Array.from(l.grid), rooms: l.rooms });

describe('floor generation', () => {
  it('500 seeds × 2 floors are all valid (npm run gen-check does 10,000)', () => {
    for (let i = 0; i < 500; i++) {
      for (const floor of [1, 2]) {
        const l = gen(`SEED${i}`, floor);
        expect(validateFloor(l, data), `seed SEED${i} floor ${floor}`).toEqual([]);
      }
    }
  });

  it('the same seed and floor always give the same layout, templates and enemies', () => {
    for (const seed of ['AAAAAAAA', 'K7MQ2XPR', 'ZZZZ9999']) {
      for (const floor of [1, 2]) expect(print(gen(seed, floor))).toBe(print(gen(seed, floor)));
    }
  });

  it('different seeds and floors give different layouts', () => {
    expect(print(gen('AAAAAAAA', 1))).not.toBe(print(gen('BBBBBBBB', 1)));
    expect(print(gen('AAAAAAAA', 1))).not.toBe(print(gen('AAAAAAAA', 2)));
  });

  it('room count follows min(22, floor(3.2 × floor) + 6..8)', () => {
    for (let i = 0; i < 200; i++) {
      for (const floor of [1, 2]) {
        const l = gen(`COUNT${i}`, floor);
        const main = l.rooms.filter((r) => !r.hidden).length;
        const base = Math.floor(3.2 * floor);
        expect(main).toBeGreaterThanOrEqual(base + 6);
        expect(main).toBeLessThanOrEqual(base + 8);
      }
    }
  });

  it('the start is in the centre, and the boss is the farthest dead end', () => {
    for (let i = 0; i < 200; i++) {
      const l = gen(`BOSS${i}`, 1);
      const start = l.rooms[l.startIndex]!;
      expect([start.cx, start.cy]).toEqual([5, 4]);
      const boss = l.rooms[l.bossIndex]!;
      expect(linkSlots(boss).filter((s) => !l.rooms[boss.links[s]!]!.hidden).length).toBe(1);
      const far = Math.max(...l.rooms.filter((r) => !r.hidden).map((r) => r.distance));
      expect(boss.distance).toBe(far);
      expect(boss.spawns.map((s) => s.enemy)).toEqual(['sexton']);
    }
  });

  it('special rooms sit on dead ends; ordinary rooms get templates that fit their doors', () => {
    for (let i = 0; i < 200; i++) {
      const l = gen(`SPEC${i}`, 2);
      for (const r of l.rooms) {
        if (r.hidden) continue;
        const visible = linkSlots(r).filter((s) => !l.rooms[r.links[s]!]!.hidden);
        if (!['ordinary', 'start'].includes(r.type)) expect(visible.length, r.type).toBe(1);
        if (r.type === 'ordinary') {
          const t = data.templates.get(r.templateId)!;
          expect(t.folder).toBe('belfry');
          const offered = templateSlots(t);
          for (const s of linkSlots(r)) expect(offered).toContain(doorSlots(t.shape)[s]);
        }
      }
    }
  });

  it('rooms farther from the start get harder templates on average', () => {
    let near = 0;
    let nearN = 0;
    let far = 0;
    let farN = 0;
    for (let i = 0; i < 300; i++) {
      const l = gen(`DIFF${i}`, 1);
      for (const r of l.rooms) {
        if (r.type !== 'ordinary') continue;
        const d = data.templates.get(r.templateId)!.difficulty;
        if (r.distance <= 1) {
          near += d;
          nearN++;
        } else if (r.distance >= 4) {
          far += d;
          farN++;
        }
      }
    }
    expect(far / farN).toBeGreaterThan(near / nearN + 1);
  });

  it('generation averages well under 5 ms per floor', () => {
    const t0 = performance.now();
    for (let i = 0; i < 400; i++) gen(`PERF${i}`, 1 + (i % 2));
    expect((performance.now() - t0) / 400).toBeLessThan(5);
  });

  it('the validator catches broken floors', () => {
    const l = gen('BROKEN11', 1);
    const treasure = l.rooms.find((r) => r.type === 'treasure')!;
    treasure.type = 'ordinary';
    const errs = validateFloor(l, data);
    expect(errs.join()).toMatch(/treasure/);
    const l3 = gen('BROKEN33', 1);
    const deep = l3.rooms.find((r) => r.type === 'deepSecret')!;
    for (const n of deep.links) if (n >= 0) l3.rooms[n]!.type = 'shop';
    expect(validateFloor(l3, data).join()).toMatch(/deep secret/);
    const l2 = gen('BROKEN22', 1);
    l2.rooms[l2.bossIndex]!.spawns = [];
    expect(validateFloor(l2, data).join()).toMatch(/boss/);
  });

  it('the secret room takes the empty cell touching the most rooms', () => {
    for (let i = 0; i < 300; i++) {
      const l = gen(`SECRET${i}`, 2);
      const W = l.width;
      const secret = l.rooms.find((r) => r.type === 'secret')!;
      const deep = l.rooms.find((r) => r.type === 'deepSecret')!;
      const boss = l.rooms[l.bossIndex]!;
      const isMain = (x: number, y: number): boolean => {
        if (x < 0 || y < 0 || x >= W || y >= l.height) return false;
        const r = l.rooms[l.grid[y * W + x]!];
        return !!r && !r.hidden;
      };
      const touching = (x: number, y: number): number =>
        [isMain(x - 1, y), isMain(x + 1, y), isMain(x, y - 1), isMain(x, y + 1)].filter(Boolean).length;
      let best = 0;
      for (let y = 0; y < l.height; y++)
        for (let x = 0; x < W; x++) {
          const r = l.rooms[l.grid[y * W + x]!];
          if (r && r !== secret && r !== deep) continue;
          if (Math.abs(x - boss.cx) + Math.abs(y - boss.cy) === 1) continue;
          best = Math.max(best, touching(x, y));
        }
      expect(touching(secret.cx, secret.cy)).toBe(best);
    }
  });

  it("pool spawn points buy from the biome they name, not the floor's", () => {
    const tpl = structuredClone(data.templates.get('belfry_four_stones')!);
    for (const o of tpl.objects) if (o.type === 'enemy') o.pool = 'testpool';
    const templates = new Map([...data.templates].filter(([, t]) => t.folder !== 'belfry'));
    templates.set(tpl.id, { ...tpl, doors: ['N', 'E', 'S', 'W'] });
    const biomes = [
      ...data.biomes,
      { ...data.biomes[0]!, id: 'testpool', floors: [], enemyPool: ['puddlejumper'], templateFolder: 'none' },
    ];
    const d = { ...data, templates, biomes };
    const s = new RngStreams('POOLTEST');
    s.reseedFloor(1);
    const l = generateFloor(s, 1, d);
    const bought = l.rooms.filter((r) => r.type === 'ordinary').flatMap((r) => r.spawns.map((x) => x.enemy));
    expect(bought.length).toBeGreaterThan(0);
    expect(new Set(bought)).toEqual(new Set(['puddlejumper']));
  });
});

describe('a gentler start (after M8)', () => {
  it("floor 1's rooms near the start get easier templates and fewer enemies, never none", () => {
    const gs = data.tuning.floorScaling.gentleStart;
    // The same floors with the gentle start switched off, to compare against.
    const off = {
      ...data,
      tuning: {
        ...data.tuning,
        floorScaling: { ...data.tuning.floorScaling, gentleStart: { ...gs, floor: 0 } },
      },
    };
    const sum = { near: 0, nearDiff: 0, nearSpawns: 0, usualDiff: 0, usualSpawns: 0, usualN: 0 };
    for (let i = 0; i < 80; i++) {
      const l = gen(`gentle-${i}`, 1);
      const s = new RngStreams(`gentle-${i}`);
      s.reseedFloor(1);
      const u = generateFloor(s, 1, off);
      for (const r of l.rooms) {
        if (r.type !== 'ordinary' || r.hidden || r.distance > gs.distance) continue;
        expect(r.spawns.length, `${r.templateId} is empty`).toBeGreaterThan(0);
        sum.near++;
        sum.nearDiff += data.templates.get(r.templateId)!.difficulty;
        sum.nearSpawns += r.spawns.length;
      }
      for (const r of u.rooms) {
        if (r.type !== 'ordinary' || r.hidden || r.distance > gs.distance) continue;
        sum.usualN++;
        sum.usualDiff += data.templates.get(r.templateId)!.difficulty;
        sum.usualSpawns += r.spawns.length;
      }
    }
    expect(sum.near).toBeGreaterThan(80);
    expect(sum.nearDiff / sum.near).toBeLessThan(sum.usualDiff / sum.usualN);
    expect(sum.nearSpawns / sum.near).toBeLessThan(sum.usualSpawns / sum.usualN);
  });
});
