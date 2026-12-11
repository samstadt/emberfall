import { describe, expect, it } from 'vitest';
import { emptyFrame, type InputFrame, type ShootDir } from '../src/core/input';
import { Rng } from '../src/core/rng';
import type { RoomCheckpoint } from '../src/systems/runSave';
import { World } from '../src/systems/world';
import { buildSummary } from '../src/meta/summary';
import { data } from './combatKit';

/** Scripted-random input, the same for every world given the same seed. */
class Inputs {
  private readonly r: Rng;
  private readonly f: InputFrame = emptyFrame();
  constructor(seed: string) {
    this.r = Rng.fromString(seed);
  }
  next(i: number): InputFrame {
    const r = this.r;
    if (i % 20 === 0) {
      const a = r.next() * Math.PI * 2;
      const moving = r.chance(0.8);
      this.f.moveX = moving ? Math.cos(a) : 0;
      this.f.moveY = moving ? Math.sin(a) : 0;
      this.f.shoot = r.int(0, 4) as ShootDir;
    }
    this.f.pressed = r.chance(0.02) ? 1 << r.int(0, 3) : 0;
    return this.f;
  }
}

/** A saved checkpoint, through JSON as it would be stored. */
function stored(w: World): RoomCheckpoint {
  return JSON.parse(JSON.stringify(w.lastCheckpoint)) as RoomCheckpoint;
}

/** Plays both worlds with the same inputs and checks they stay the same. */
function sameFuture(a: World, b: World, steps: number, seed: string): void {
  const ia = new Inputs(seed);
  const ib = new Inputs(seed);
  for (let i = 0; i < steps; i++) {
    a.update(ia.next(i));
    b.update(ib.next(i));
    if (i % 30 === 0) expect(b.stateHash(), `step ${i}`).toBe(a.stateHash());
  }
  expect(b.stateHash()).toBe(a.stateHash());
  expect(b.capturePersistent()).toEqual(a.capturePersistent());
}

/** Wick at a door of the live room, walking out through it. Returns false if the room has no open door. */
function walkOut(w: World): boolean {
  const d = w.room.doors.find((x) => !x.locked && (w.currentRoom.links[x.slot] ?? -1) >= 0);
  if (!d) return false;
  const T = w.room.tile;
  const t = w.room.slotTile(d.slot);
  const side = w.room.slots[d.slot]!.side;
  const dx = side === 'E' ? 1 : side === 'W' ? -1 : 0;
  const dy = side === 'S' ? 1 : side === 'N' ? -1 : 0;
  w.player.x = (t.tx + 0.5 - dx * 1.2) * T;
  w.player.y = (t.ty + 0.5 - dy * 1.2) * T;
  const f = emptyFrame();
  f.moveX = dx;
  f.moveY = dy;
  const before = w.roomIndex;
  for (let i = 0; i < 60 && w.roomIndex === before; i++) w.update(f);
  return w.roomIndex !== before;
}

function run(seed: string, floor = 1): World {
  const w = new World({ seed, data });
  w.start();
  w.god = true;
  if (floor > 1) w.debugFloor(floor);
  return w;
}

function resume(w: World): World {
  const b = new World({ seed: w.seed, data, resume: stored(w) });
  b.start();
  b.god = true;
  return b;
}

describe('save and quit (§30): a saved run carries on exactly as it would have', () => {
  it('at the start of a run', () => {
    const a = run('SAVEA');
    const b = resume(a);
    sameFuture(a, b, 900, 'in-a');
  });

  it('after a debug jump into a fight', () => {
    const a = run('SAVEB', 3);
    const n = a.currentRoom.links.find((i) => i >= 0)!;
    a.debugGoto(n);
    const b = resume(a);
    expect(b.enemies.inUse).toBe(a.enemies.inUse);
    sameFuture(a, b, 1200, 'in-b');
  });

  it('after walking through a door, several rooms and floors in', () => {
    for (const [seed, floor] of [
      ['SAVEC', 2],
      ['SAVED', 5],
      ['SAVEE', 7],
    ] as const) {
      const a = run(seed, floor);
      const ins = new Inputs(`${seed}-pre`);
      // Fight and wander a while, clearing rooms on the way, then walk out of a cleared room.
      for (let room = 0; room < 3; room++) {
        for (let i = 0; i < 240; i++) a.update(ins.next(i));
        a.debugKillAll();
        for (let i = 0; i < 30; i++) a.update(emptyFrame());
        if (!walkOut(a)) break;
      }
      expect(a.lastCheckpoint?.trailPending).toBe(true);
      const b = resume(a);
      sameFuture(a, b, 900, `${seed}-post`);
    }
  });

  it('with items, a charm, a consumable, an active and a transformation held', () => {
    const a = run('SAVEF', 4);
    for (const id of ['clockwork_orbit', 'lantern_ghost', 'twin_flame', 'pitch_pot', 'oil_flask'])
      a.debugGive(id);
    a.debugConsumable('charm', 'lucky_button');
    a.debugConsumable('card', 'tick');
    a.player.health.addEmber(4);
    const n = a.currentRoom.links.find((i) => i >= 0)!;
    a.debugGoto(n);
    const b = resume(a);
    expect(b.familiars.length).toBe(a.familiars.length);
    expect(b.stats).toEqual(a.stats);
    sameFuture(a, b, 900, 'in-f');
  });

  it('the save is plain JSON and the same after a round trip', () => {
    const a = run('SAVEG', 2);
    const text = JSON.stringify(a.lastCheckpoint);
    expect(JSON.stringify(JSON.parse(text))).toBe(text);
    const b = resume(a);
    expect(JSON.stringify(b.lastCheckpoint)).toBe(text);
  });
});

describe('run summary (after M8)', () => {
  it('lists items by the floor they were found on, the time per floor, and the way through the last floor', () => {
    const w = run('SUMMARY');
    w.debugGive('whetstone');
    for (let i = 0; i < 120; i++) w.update(emptyFrame());
    const n = w.currentRoom.links.find((i) => i >= 0)!;
    w.debugGoto(n);
    w.debugFloor(2);
    w.debugGive('bellows');
    for (let i = 0; i < 60; i++) w.update(emptyFrame());
    const m = w.currentRoom.links.find((i) => i >= 0)!;
    w.debugGoto(m);
    const s = buildSummary(w);
    expect(s.floors.map((f) => f.floor)).toEqual([1, 2]);
    expect(s.floors[0]!.items).toEqual(['whetstone']);
    expect(s.floors[1]!.items).toEqual(['bellows']);
    expect(s.floors[0]!.steps).toBeGreaterThanOrEqual(120);
    expect(s.map.route[s.map.route.length - 1]).toBe(m);
    expect(s.map.rooms).toHaveLength(w.layout.rooms.length);
    // A saved and resumed run keeps it.
    const b = resume(w);
    expect(buildSummary(b).floors).toEqual(s.floors);
  });
});
