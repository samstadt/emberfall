import { describe, expect, it } from 'vitest';
import { emptyFrame } from '../src/core/input';
import { loadGameData } from '../src/schema';
import { MASK_ENEMY } from '../src/systems/roomLoader';
import { World } from '../src/systems/world';

const data = loadGameData();
/** A one-room floor (the Milestone 1 room: four rocks, a puddle), no doors and no enemies. */
const TEST_ROOM = 'belfry_four_stones';
const make = (): World => new World({ seed: 'TESTSEED', data, testRoom: TEST_ROOM });
const t = data.tuning;

function run(w: World, steps: number, f = emptyFrame()): void {
  for (let i = 0; i < steps; i++) w.update(f);
}

describe('player movement', () => {
  it('reaches full speed in 6 steps and stops in 4', () => {
    const w = make();
    const f = emptyFrame();
    f.moveX = 1;
    run(w, 5, f);
    expect(w.player.vx).toBeLessThan(t.player.baseSpeed);
    run(w, 1, f);
    expect(w.player.vx).toBeCloseTo(t.player.baseSpeed);
    f.moveX = 0;
    run(w, 3, f);
    expect(w.player.vx).toBeGreaterThan(0);
    run(w, 1, f);
    expect(w.player.vx).toBeCloseTo(0);
  });

  it('diagonal speed equals straight speed', () => {
    const w = make();
    const f = emptyFrame();
    f.moveX = Math.SQRT1_2;
    f.moveY = Math.SQRT1_2;
    run(w, 10, f);
    expect(Math.hypot(w.player.vx, w.player.vy)).toBeCloseTo(t.player.baseSpeed);
  });

  it('cannot walk through walls', () => {
    const w = make();
    const f = emptyFrame();
    f.moveX = -1;
    run(w, 300, f);
    expect(w.player.x).toBeGreaterThanOrEqual(t.tileSize + t.player.radius - 0.01);
  });
});

describe('shooting', () => {
  it('fires at 2.7 shots per second while held, and tapping is not faster', () => {
    const w = make();
    w.god = true;
    let shots = 0;
    w.bus.on('shotFired', (e) => {
      if (e.owner === 'player') shots++;
    });
    const f = emptyFrame();
    f.shoot = 2;
    while (w.runSteps < 600) w.update(f); // 10 s of simulation (hit-stop steps don't count)
    expect(shots).toBeGreaterThanOrEqual(27);
    expect(shots).toBeLessThanOrEqual(28);

    const w2 = make();
    w2.god = true;
    let tapped = 0;
    w2.bus.on('shotFired', (e) => {
      if (e.owner === 'player') tapped++;
    });
    while (w2.runSteps < 600) {
      f.shoot = w2.runSteps % 4 < 2 ? 2 : 0; // mash
      w2.update(f);
    }
    expect(tapped).toBeLessThanOrEqual(shots);
  });

  it('shots inherit 30% of player velocity', () => {
    const w = make();
    const f = emptyFrame();
    f.moveY = 1;
    run(w, 10, f);
    f.shoot = 2;
    w.update(f);
    const s = w.shots.items.find((x) => x.active)!;
    expect(s.vx).toBeCloseTo(t.shots.baseSpeed);
    expect(s.vy).toBeCloseTo(w.player.vy * t.player.shotInheritance, 0);
  });

  it('shots live range / speed seconds', () => {
    const w = make();
    const f = emptyFrame();
    f.shoot = 1;
    w.update(f);
    const s = w.shots.items.find((x) => x.active)!;
    expect(s.maxLife).toBe(
      Math.round(((w.character.stats.range * t.tileSize) / t.shots.baseSpeed) * t.sim.hz),
    );
  });
});

describe('enemies and damage', () => {
  it('a Drip wobbles, then splits into 2 Droplets', () => {
    const w = make();
    const drip = w.spawnEnemy('drip', 200, 100, 0)!;
    w.killEnemy(drip);
    expect(drip.dying).toBeGreaterThan(0);
    expect(drip.tell).toBe('wobble');
    run(w, 25);
    const droplets = w.enemies.items.filter((x) => x.active && x.def.id === 'droplet');
    expect(droplets.length).toBe(2);
  });

  it('contact deals half a heart, then 1 s of invulnerability', () => {
    const w = make();
    const p = w.player;
    w.spawnEnemy('bellhop', p.x, p.y, 0);
    const start = p.health.totalHalves;
    w.update(emptyFrame());
    expect(p.health.totalHalves).toBe(start - 1);
    expect(p.invuln).toBe(t.player.invulnSteps);
    run(w, 30);
    expect(p.health.totalHalves).toBe(start - 1);
  });

  it('hit-stop freezes the simulation and never stacks', () => {
    const w = make();
    w.requestHitStop(3);
    w.requestHitStop(2);
    expect(w.hitStop).toBe(3);
    const before = w.runSteps;
    run(w, 3);
    expect(w.runSteps).toBe(before);
    run(w, 1);
    expect(w.runSteps).toBe(before + 1);
  });

  it('the Bellhop glows before firing a single shot (Steve, after M8: one shot per attack)', () => {
    const w = make();
    const events: string[] = [];
    w.bus.on('enemyTell', (e) => events.push(`tell:${e.kind}`));
    w.bus.on('shotFired', (e) => {
      if (e.owner === 'enemy') events.push('shot');
    });
    w.god = true;
    w.spawnEnemy('bellhop', 40, 40, 0);
    run(w, 400);
    const first = events.indexOf('tell:glow');
    expect(first).toBeGreaterThanOrEqual(0);
    expect(events.slice(first + 1, first + 3)).toEqual(['shot', 'tell:glow']);
  });

  it('the Puddlejumper crouches, hops, and fires 4 shots on landing', () => {
    const w = make();
    const events: string[] = [];
    w.bus.on('enemyTell', (e) => events.push(`tell:${e.kind}`));
    w.bus.on('enemyAttack', (e) => events.push(e.kind));
    w.god = true;
    w.spawnEnemy('puddlejumper', 40, 40, 0);
    run(w, 200);
    const i = events.indexOf('tell:crouch');
    expect(events.slice(i, i + 3)).toEqual(['tell:crouch', 'hop', 'ring']);
  });

  it('dying ends the run after the death animation', () => {
    const w = make();
    let ended = false;
    w.bus.on('runEnded', () => (ended = true));
    for (let i = 0; i < 6; i++) {
      w.player.invuln = 0;
      w.hurtPlayer(1, 'Drip', w.player.x + 5, w.player.y);
    }
    expect(w.player.state).toBe('dying');
    run(w, t.player.deathSteps + 5);
    expect(ended).toBe(true);
    expect(w.over).toBe(true);
  });
});

describe('code review fixes', () => {
  it('Droplets scatter immediately when a Drip splits, while still frozen', () => {
    const w = make();
    const drip = w.spawnEnemy('drip', 200, 100, 0)!;
    w.killEnemy(drip);
    run(w, 21); // wobble ends, Droplets spawn frozen
    const [a, b] = w.enemies.items.filter((x) => x.active && x.def.id === 'droplet');
    expect(a!.freeze).toBeGreaterThan(0);
    const before = Math.hypot(a!.x - b!.x, a!.y - b!.y);
    run(w, 4);
    expect(a!.freeze).toBeGreaterThan(0);
    expect(Math.hypot(a!.x - b!.x, a!.y - b!.y)).toBeGreaterThan(before + 2);
  });

  it('presses made during hit-stop are still buffered', () => {
    const w = make();
    w.requestHitStop(3);
    const f = emptyFrame();
    f.pressed = 1;
    w.update(f);
    expect(w.player.buffer[0]).toBe(t.player.inputBufferSteps);
  });

  it('enemyLanded fires when a hop lands, not on ring attacks', () => {
    const w = make();
    w.god = true;
    const seq: string[] = [];
    w.bus.on('enemyLanded', () => seq.push('landed'));
    w.bus.on('enemyAttack', (e) => seq.push(e.kind));
    w.spawnEnemy('puddlejumper', 40, 40, 0);
    run(w, 200);
    const i = seq.indexOf('hop');
    expect(seq.slice(i, i + 3)).toEqual(['hop', 'landed', 'ring']);
    expect(seq.filter((s) => s === 'landed').length).toBe(
      seq.filter((s) => s === 'hop').length - (seq.at(-1) === 'hop' ? 1 : 0),
    );
  });

  it('tapFireBonus speeds up tapping but not held fire', () => {
    const count = (bonus: number, tap: boolean): number => {
      const tuning = structuredClone(data.tuning);
      tuning.player.tapFireBonus = bonus;
      const w = new World({ seed: 'TESTSEED', data: { ...data, tuning }, testRoom: TEST_ROOM });
      w.god = true; // no enemies, so no hit-stop
      let n = 0;
      w.bus.on('shotFired', (e) => {
        if (e.owner === 'player') n++;
      });
      const f = emptyFrame();
      let since = 0;
      for (let i = 0; i < 600; i++) {
        // Tapper releases for one step right after each shot.
        f.shoot = tap && since === 1 ? 0 : 2;
        const before = n;
        w.update(f);
        since = n > before ? 1 : since + 1;
      }
      return n;
    };
    expect(count(0.2, false)).toBe(count(0, false));
    expect(count(0.2, true)).toBeGreaterThan(count(0, true));
  });

  it('a mirrored spawn never lands on a rock', () => {
    // A room where the spawn at tile (2,2) mirrors onto a rock at (14,8).
    const tpl = structuredClone(data.templates.get(TEST_ROOM)!);
    tpl.collision[(8 - 1) * 15 + (14 - 1)] = 'rock';
    const templates = new Map(data.templates).set(tpl.id, tpl);
    const w = new World({ seed: 'TESTSEED', data: { ...data, templates }, testRoom: TEST_ROOM });
    w.player.x = 2 * 16 + 8; // Wick stands right on the spawn, so it wants to mirror
    w.player.y = 2 * 16 + 8;
    const out = { x: 0, y: 0 };
    w.findSpawnSpot(2 * 16 + 8, 2 * 16 + 8, [], out);
    expect(w.room.circleHits(out.x, out.y, 6, MASK_ENEMY)).toBe(false);
    expect(Math.hypot(out.x - w.player.x, out.y - w.player.y)).toBeGreaterThanOrEqual(
      t.arena.minSpawnDistance,
    );
  });
});

describe('second-pass review fixes', () => {
  it('spawns never stack on each other or land near Wick', () => {
    const w = make();
    // Spawns at (2,2) and (14,8) mirror onto each other. Stand on (2,2).
    w.player.x = 2 * 16 + 8;
    w.player.y = 2 * 16 + 8;
    const taken: { x: number; y: number }[] = [];
    for (const [tx, ty] of [
      [2, 2],
      [14, 8],
      [8, 5],
    ] as const) {
      const out = { x: 0, y: 0 };
      w.findSpawnSpot(tx * 16 + 8, ty * 16 + 8, taken, out);
      taken.push(out);
    }
    for (const a of taken) {
      expect(Math.hypot(a.x - w.player.x, a.y - w.player.y)).toBeGreaterThanOrEqual(t.arena.minSpawnDistance);
      for (const b of taken) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(16);
    }
  });

  it('a Puddlejumper aiming at a rock lands beside it and its ring shots fly', () => {
    const w = make();
    w.god = true;
    // Rock at tile (4,3) sits between the jumper and Wick.
    w.player.x = 4 * 16 + 8;
    w.player.y = 3 * 16 - 4;
    const pj = w.spawnEnemy('puddlejumper', 4 * 16 + 8, 5 * 16 + 8, 0)!;
    let landedShots = -1;
    w.bus.on('enemyLanded', () => {
      expect(w.room.circleHits(pj.x, pj.y, pj.radius - 0.5, MASK_ENEMY)).toBe(false);
    });
    w.bus.on('enemyAttack', (e) => {
      if (e.kind === 'ring') landedShots = 0;
    });
    for (let i = 0; i < 200 && landedShots < 0; i++) w.update(emptyFrame());
    w.update(emptyFrame());
    landedShots = w.shots.items.filter((s) => s.active && s.owner === 1).length;
    expect(landedShots).toBe(4);
  });
});
