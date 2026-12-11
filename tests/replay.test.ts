import { describe, expect, it } from 'vitest';
import { emptyFrame, type InputFrame, type ShootDir } from '../src/core/input';
import { InputPlayer, InputRecorder } from '../src/core/replay';
import { Rng } from '../src/core/rng';
import { loadGameData } from '../src/schema';
import { World } from '../src/systems/world';

const data = loadGameData();

/** The test room with some enemies (spawned from the seeded AI stream), so the run has fights in it. */
function makeWorld(seed: string): World {
  const w = new World({ seed, data, testRoom: 'belfry_four_stones' });
  w.god = true; // keep Wick alive so the whole run gets exercised
  w.debugSpawn('drip', 2);
  w.debugSpawn('puddlejumper', 1);
  w.debugSpawn('bellhop', 1);
  return w;
}

/** Plays `steps` of scripted-random input (from its own RNG) and records it. */
function playRandom(seed: string, inputSeed: string, steps: number): { world: World; log: InputRecorder } {
  const world = makeWorld(seed);
  const r = Rng.fromString(inputSeed);
  const log = new InputRecorder();
  const f: InputFrame = emptyFrame();
  for (let i = 0; i < steps; i++) {
    if (i % 20 === 0) {
      const a = r.next() * Math.PI * 2;
      const moving = r.chance(0.8);
      f.moveX = moving ? Math.cos(a) : 0;
      f.moveY = moving ? Math.sin(a) : 0;
      f.shoot = r.int(0, 4) as ShootDir;
    }
    f.pressed = r.chance(0.01) ? 1 : 0;
    log.record(f);
    world.update(f);
  }
  return { world, log };
}

describe('determinism and replays', () => {
  it('recorded inputs + seed reproduce the same final state', () => {
    const { world, log } = playRandom('REPLAY23', 'inputs-a', 3600);
    expect(world.kills).toBeGreaterThan(0); // the run actually did something
    const again = makeWorld('REPLAY23');
    const player = new InputPlayer(log.changes);
    const f = emptyFrame();
    for (let i = 0; i < log.steps; i++) {
      player.next(f);
      again.update(f);
    }
    expect(again.stateHash()).toBe(world.stateHash());
    expect(log.changes.length).toBeLessThan(log.steps); // only changes are stored
  });

  it('a different seed gives a different run', () => {
    const a = playRandom('SEEDAAAA', 'inputs-b', 1200).world.stateHash();
    const b = playRandom('SEEDBBBB', 'inputs-b', 1200).world.stateHash();
    expect(a).not.toBe(b);
  });
});
