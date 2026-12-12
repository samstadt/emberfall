import { describe, expect, it } from 'vitest';
import { emptyFrame } from '../src/core/input';
import type { RoomCheckpoint } from '../src/systems/runSave';
import { biomeForFloor, branchesAfter, generateFloor } from '../src/systems/floorGen';
import { RngStreams } from '../src/core/rng';
import { validateBiomes, validateFloorCoverage } from '../src/schema/validate';
import { World } from '../src/systems/world';
import { data } from './combatKit';

const t = data.tuning;
const T = t.tileSize;

function run(w: World, steps: number): void {
  for (let i = 0; i < steps; i++) w.update(emptyFrame());
}

/** Beats the live floor's boss and waits for the trapdoor (and the hatch, if any) to open. */
function openTrapdoor(w: World): void {
  w.debugGoto(w.layout.bossIndex);
  run(w, t.rooms.bossIntroSteps);
  const trap = w.room.trapdoor!;
  w.player.x = (trap.tx + 0.5) * T;
  w.player.y = (trap.ty + 2.5) * T;
  w.debugKillAll();
  run(w, t.rooms.trapdoorDelaySteps + 2);
  expect(w.room.trapdoorOpen).toBe(true);
}

function stepOn(w: World, at: { tx: number; ty: number }): void {
  w.player.x = (at.tx + 0.5) * T;
  w.player.y = (at.ty + 0.5) * T;
  w.update(emptyFrame());
  w.cutscene = null;
}

describe('the Chandlery: an alternate path off the Gearworks', () => {
  it('takes floors 3 and 4 only for a run that went down its hatch', () => {
    expect(biomeForFloor(data, 3).id).toBe('gearworks');
    expect(biomeForFloor(data, 4).id).toBe('gearworks');
    expect(biomeForFloor(data, 3, ['chandlery']).id).toBe('chandlery');
    expect(biomeForFloor(data, 4, ['chandlery']).id).toBe('chandlery');
    expect(biomeForFloor(data, 5, ['chandlery']).id).toBe('archive');
    expect(branchesAfter(data, 2).map((b) => b.id)).toEqual(['chandlery']);
    expect(branchesAfter(data, 3)).toEqual([]);
  });

  it('builds its floors from its own rooms, enemies and bosses', () => {
    const pool = new Set(data.biomes.find((b) => b.id === 'chandlery')!.enemyPool);
    for (const floor of [3, 4]) {
      for (let i = 0; i < 20; i++) {
        const s = new RngStreams(`CHAND${i}`);
        s.reseedFloor(floor);
        const l = generateFloor(s, floor, data, {}, 1, 'normal', ['chandlery']);
        expect(l.biome).toBe('chandlery');
        for (const r of l.rooms) {
          const tpl = data.templates.get(r.templateId)!;
          if (r.type === 'ordinary') expect(tpl.folder, r.templateId).toBe('chandlery');
          if (r.type === 'boss') {
            expect(r.templateId).toBe('special_boss_chandlery');
            expect(r.spawns.map((x) => x.enemy)).toEqual([floor === 3 ? 'old_snuff' : 'the_chandler']);
          } else if (r.type === 'ordinary')
            for (const sp of r.spawns)
              expect(pool.has(sp.enemy) || !!data.enemies.get(sp.enemy)?.boss).toBe(true);
        }
      }
    }
  });

  it("opens a hatch beside floor 2's trapdoor; dropping through it leads to the Chandlery, then back to the Archive", () => {
    const w = new World({ seed: 'HATCH', data });
    w.start();
    w.god = true;
    w.debugFloor(2);
    const opened: (string | null)[] = [];
    w.bus.on('trapdoorOpened', (e) => opened.push(e.hatch?.biome ?? null));
    const names: string[] = [];
    w.bus.on('floorStarted', (e) => names.push(e.name));
    openTrapdoor(w);
    expect(opened).toEqual(['chandlery']);
    const hatch = w.room.hatch!;
    const trap = w.room.trapdoor!;
    expect(hatch.biome).toBe('chandlery');
    expect(Math.hypot(hatch.tx - trap.tx, hatch.ty - trap.ty)).toBeGreaterThanOrEqual(2);
    stepOn(w, hatch);
    expect(w.floor).toBe(3);
    expect(w.branches).toEqual(['chandlery']);
    expect(w.layout.biome).toBe('chandlery');
    // Floor 3's boss room has no hatch (nothing branches after it), floor 4 stays in the Chandlery.
    openTrapdoor(w);
    expect(w.room.hatch).toBe(null);
    stepOn(w, w.room.trapdoor!);
    expect(w.floor).toBe(4);
    expect(w.layout.biome).toBe('chandlery');
    openTrapdoor(w);
    stepOn(w, w.room.trapdoor!);
    expect(w.floor).toBe(5);
    expect(w.layout.biome).toBe('archive');
    expect(names).toEqual(['The Chandlery I', 'The Chandlery II', 'The Drowned Archive I']);
  });

  it('the trapdoor still goes to the Gearworks', () => {
    const w = new World({ seed: 'HATCH', data });
    w.start();
    w.god = true;
    w.debugFloor(2);
    openTrapdoor(w);
    stepOn(w, w.room.trapdoor!);
    expect(w.floor).toBe(3);
    expect(w.branches).toEqual([]);
    expect(w.layout.biome).toBe('gearworks');
  });

  it("has no hatch until the save has opened it, and none on other floors' boss rooms", () => {
    const w = new World({ seed: 'HATCH', data, locked: ['biome:chandlery'] });
    w.start();
    w.god = true;
    w.debugFloor(2);
    const opened: unknown[] = [];
    w.bus.on('trapdoorOpened', (e) => opened.push(e.hatch));
    openTrapdoor(w);
    expect(w.room.hatch).toBe(null);
    expect(opened).toEqual([null]);
    const v = new World({ seed: 'HATCH', data });
    v.start();
    v.god = true;
    openTrapdoor(v); // floor 1
    expect(v.room.hatch).toBe(null);
  });

  it('a saved run remembers the path it took', () => {
    const w = new World({ seed: 'HATCHSAVE', data });
    w.start();
    w.god = true;
    w.debugFloor(2);
    openTrapdoor(w);
    stepOn(w, w.room.hatch!);
    run(w, 5);
    const saved = JSON.parse(JSON.stringify(w.lastCheckpoint)) as RoomCheckpoint;
    const b = new World({ seed: w.seed, data, resume: saved });
    b.start();
    expect(b.branches).toEqual(['chandlery']);
    expect(b.layout.biome).toBe('chandlery');
    expect(b.floorName()).toBe('The Chandlery I');
    expect(b.biomeAt(4).id).toBe('chandlery');
  });

  it('validation: a branch must name a main biome and share its floors', () => {
    const biomes = JSON.parse(JSON.stringify(data.biomes)) as Record<string, unknown>[];
    const enemyIds = new Set(data.enemies.keys());
    const bossIds = new Set([...data.enemies.values()].filter((e) => e.boss).map((e) => e.id));
    const folders = new Set([...data.templates.values()].map((x) => x.folder));
    expect(validateBiomes(biomes, enemyIds, folders, bossIds, data.templates)).toEqual([]);
    expect(validateFloorCoverage(t, biomes)).toEqual([]);
    const ch = biomes.find((b) => b['id'] === 'chandlery')!;
    ch['floors'] = [3, 4, 5];
    expect(validateBiomes(biomes, enemyIds, folders, bossIds, data.templates).join()).toMatch(/same floors/);
    ch['floors'] = [3, 4];
    ch['branchOf'] = 'nowhere';
    expect(validateBiomes(biomes, enemyIds, folders, bossIds, data.templates).join()).toMatch(/no biome/);
    ch['branchOf'] = 'lantern';
    expect(validateBiomes(biomes, enemyIds, folders, bossIds, data.templates).join()).toMatch(/main biome/);
  });
});
