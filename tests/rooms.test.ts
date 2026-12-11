import { describe, expect, it } from 'vitest';
import { emptyFrame, type InputFrame } from '../src/core/input';
import { loadGameData } from '../src/schema';
import type { Side } from '../src/schema/types';
import { neighborOn, OPPOSITE, SIDE_DX, SIDE_DY, visibleDoors } from '../src/systems/floorGen';
import { DOOR_TILE, enemyMask } from '../src/systems/roomLoader';
import { World } from '../src/systems/world';

const data = loadGameData();
const t = data.tuning;
const T = t.tileSize;

function run(w: World, steps: number, f: InputFrame = emptyFrame()): void {
  for (let i = 0; i < steps; i++) w.update(f);
}

/** Puts Wick 2.5 tiles in front of a door (shifted sideways by `off` px) and walks at it. */
function walkThrough(w: World, side: Side, off = 0, maxSteps = 120): number {
  const d = DOOR_TILE[side];
  const p = w.player;
  p.x = (d.tx + 0.5) * T - SIDE_DX[side] * T * 2.5 + (SIDE_DX[side] === 0 ? off : 0);
  p.y = (d.ty + 0.5) * T - SIDE_DY[side] * T * 2.5 + (SIDE_DY[side] === 0 ? off : 0);
  p.vx = p.vy = 0;
  let moved = false;
  const off1 = w.bus.on('roomTransition', () => (moved = true));
  const f = emptyFrame();
  f.moveX = SIDE_DX[side];
  f.moveY = SIDE_DY[side];
  let steps = -1;
  for (let i = 0; i < maxSteps; i++) {
    w.update(f);
    if (moved) {
      steps = i + 1;
      break;
    }
  }
  off1();
  return steps;
}

const startSides = (w: World): Side[] => w.room.doors.map((d) => d.side);

describe('rooms and doors', () => {
  it('a run starts in the start room: no enemies, doors open, Wick in the middle', () => {
    const w = new World({ seed: 'START123', data });
    expect(w.roomIndex).toBe(w.layout.startIndex);
    expect(w.currentRoom.type).toBe('start');
    expect(w.enemies.inUse).toBe(0);
    expect(w.room.doorsOpen).toBe(true);
    expect(w.room.doors.length).toBeGreaterThan(0);
    expect(w.player.x).toBe(8.5 * T);
    expect(w.player.y).toBe(5.5 * T);
  });

  it('walking into an open door slides into the neighbouring room', () => {
    const w = new World({ seed: 'DOORS123', data });
    w.god = true;
    const side = startSides(w)[0]!;
    const target = neighborOn(w.currentRoom, side);
    let ev: { from: number; to: number; side: Side } | null = null;
    w.bus.on('roomTransition', (e) => (ev = e));
    expect(walkThrough(w, side)).toBeGreaterThan(0);
    expect(ev).toMatchObject({ from: w.layout.startIndex, to: target, side, steps: t.rooms.transitionSteps });
    expect(w.roomIndex).toBe(target);
    expect(w.cutscene).toBe('transition');
    // Wick stands just inside the opposite door, carrying half his speed.
    const d = DOOR_TILE[OPPOSITE[side]];
    expect(Math.hypot(w.player.x - (d.tx + 0.5) * T, w.player.y - (d.ty + 0.5) * T)).toBeLessThan(T * 1.5);
    expect(Math.hypot(w.player.vx, w.player.vy)).toBeLessThanOrEqual(
      t.player.baseSpeed * t.rooms.entryMomentum + 1e-6,
    );
    expect(w.room.circleHits(w.player.x, w.player.y, w.player.radius, 1)).toBe(false);
    // The slide lasts 0.3 s, then play resumes.
    run(w, t.rooms.transitionSteps);
    expect(w.cutscene === 'transition').toBe(false);
  });

  it('no doorway snags: from any lane offset, Wick walks straight through', () => {
    for (const seed of ['LANEAAAA', 'LANEBBBB', 'LANECCCC']) {
      const probe = new World({ seed, data });
      for (const side of startSides(probe)) {
        for (let off = -14; off <= 14; off += 2) {
          const w = new World({ seed, data });
          const steps = walkThrough(w, side, off);
          expect(steps, `${seed} ${side} offset ${off}`).toBeGreaterThan(0);
          expect(steps, `${seed} ${side} offset ${off}`).toBeLessThan(60);
        }
      }
    }
  });

  it('pushing diagonally along the wall still takes the door', () => {
    for (const dir of [-1, 1]) {
      const w = new World({ seed: 'DIAGONAL', data });
      const side = startSides(w)[0]!;
      const d = DOOR_TILE[side];
      const p = w.player;
      // Start beside the door against its wall, sliding along toward it.
      const along = SIDE_DX[side] === 0 ? 'x' : 'y';
      p.x = (d.tx + 0.5) * T - SIDE_DX[side] * (T + 6);
      p.y = (d.ty + 0.5) * T - SIDE_DY[side] * (T + 6);
      p[along] -= dir * 3 * T;
      let moved = false;
      w.bus.on('roomTransition', () => (moved = true));
      const f = emptyFrame();
      f.moveX = SIDE_DX[side] !== 0 ? SIDE_DX[side] * Math.SQRT1_2 : dir * Math.SQRT1_2;
      f.moveY = SIDE_DY[side] !== 0 ? SIDE_DY[side] * Math.SQRT1_2 : dir * Math.SQRT1_2;
      for (let i = 0; i < 90 && !moved; i++) w.update(f);
      expect(moved, `${side} sliding ${dir}`).toBe(true);
    }
  });

  it('a fresh room shuts its doors and freezes its enemies for 0.5 s; clearing it opens the doors', () => {
    // Find a seed whose start room has a neighbour with enemies.
    let w!: World;
    let side!: Side;
    for (let i = 0; ; i++) {
      w = new World({ seed: `FIGHT${i}`, data });
      const s = startSides(w).find((x) => w.layout.rooms[neighborOn(w.currentRoom, x)]!.spawns.length > 0);
      if (s) {
        side = s;
        break;
      }
    }
    w.god = true;
    const events: string[] = [];
    w.bus.on('doorsChanged', (e) => events.push(e.open ? 'open' : 'shut'));
    w.bus.on('roomCleared', () => events.push('cleared'));
    expect(walkThrough(w, side)).toBeGreaterThan(0);
    expect(w.enemies.inUse).toBeGreaterThan(0);
    expect(w.room.doorsOpen).toBe(false);
    run(w, t.rooms.transitionSteps);
    for (const e of w.enemies.items) if (e.active) expect(e.freeze).toBe(t.combat.spawnFreezeSteps);
    // The door Wick came in by is shut: pushing into it goes nowhere.
    const back = OPPOSITE[side];
    expect(walkThrough(w, back, 0, 90)).toBe(-1);
    const p = w.player;
    expect(p.x).toBeGreaterThan(T);
    expect(p.y).toBeGreaterThan(T);
    expect(p.x).toBeLessThan(w.room.width - T);
    expect(p.y).toBeLessThan(w.room.height - T);
    // Clear it.
    w.debugKillAll();
    w.update(emptyFrame());
    expect(events).toEqual(['shut', 'cleared', 'open']);
    expect(w.room.doorsOpen).toBe(true);
    expect(w.roomState.cleared).toBe(true);
    // Leave and come back: it stays cleared.
    const room = w.roomIndex;
    expect(walkThrough(w, back)).toBeGreaterThan(0);
    run(w, t.rooms.transitionSteps);
    expect(walkThrough(w, side)).toBeGreaterThan(0);
    expect(w.roomIndex).toBe(room);
    expect(w.enemies.inUse).toBe(0);
    expect(w.room.doorsOpen).toBe(true);
  });

  it('every spawn lands on open floor, clear of walls and away from Wick, whichever door he uses', () => {
    for (let i = 0; i < 25; i++) {
      for (const floor of [1, 2]) {
        const w = new World({ seed: `SPAWN${i}`, data, floor });
        for (const r of w.layout.rooms) {
          if (!r.spawns.length || r.hidden) continue;
          for (const d of visibleDoors(w.layout, r)) {
            w.roomStates[r.index]!.cleared = false;
            w.enterRoom(r.index, d.slot);
            const p = w.player;
            let n = 0;
            for (const e of w.enemies.items) {
              if (!e.active) continue;
              n++;
              expect(w.room.circleHits(e.x, e.y, e.radius - 0.5, enemyMask(e.def)), `${r.templateId}`).toBe(
                false,
              );
              expect(Math.hypot(e.x - p.x, e.y - p.y)).toBeGreaterThanOrEqual(t.arena.minSpawnDistance);
            }
            expect(n).toBe(r.spawns.length);
          }
        }
      }
    }
  });

  it('hidden rooms have no door until they are opened', () => {
    for (let i = 0; i < 100; i++) {
      const w = new World({ seed: `HIDE${i}`, data });
      for (const r of w.layout.rooms) {
        const slots = visibleDoors(w.layout, r).map((d) => d.slot);
        r.links.forEach((n, slot) => {
          if (w.layout.rooms[n]?.hidden) expect(slots).not.toContain(slot);
        });
      }
    }
  });

  it('enemy HP scales with the floor', () => {
    const w = new World({ seed: 'SCALE123', data, floor: 2 });
    const r = w.layout.rooms.find((x) => x.type === 'ordinary' && x.spawns.length)!;
    w.debugGoto(r.index);
    const e = w.enemies.items.find((x) => x.active)!;
    expect(e.maxHp).toBeCloseTo(e.def.hp * t.floorScaling.enemyHp[1]!);
  });
});

describe('the boss and the trapdoor', () => {
  it('the boss room shows a name card, then the Sexton wakes at full health', () => {
    const w = new World({ seed: 'BOSSROOM', data });
    let intro = '';
    w.bus.on('bossIntro', (e) => (intro = e.name));
    w.debugGoto(w.layout.bossIndex);
    expect(intro).toBe('The Sexton');
    expect(w.cutscene).toBe('bossIntro');
    const boss = w.enemies.items.find((x) => x.active && x.def.boss)!;
    expect(boss.maxHp).toBe(data.enemies.get('sexton')!.hp);
    expect(w.room.doorsOpen).toBe(false);
    const x = boss.x;
    run(w, t.rooms.bossIntroSteps);
    expect(w.cutscene).toBe(null);
    expect(boss.x).toBe(x); // nothing moved during the card
  });

  it('beating each boss opens a trapdoor to the next floor; the last floor leads to the finale, which ends the run', () => {
    const w = new World({ seed: 'TRAPDOOR', data });
    w.god = true;
    const log: string[] = [];
    w.bus.on('trapdoorOpened', () => log.push('trapdoor'));
    w.bus.on('floorStarted', (e) => log.push(`floor ${e.floor} ${e.name}`));
    let won: boolean | null = null;
    w.bus.on('runEnded', (e) => (won = e.won));
    for (let floor = 1; floor <= t.rooms.lastFloor; floor++) {
      w.debugGoto(w.layout.bossIndex);
      run(w, t.rooms.bossIntroSteps);
      const trap = w.room.trapdoor!;
      w.player.y = (trap.ty + 2.5) * T; // the debug jump drops Wick in the middle, right where it opens
      w.debugKillAll();
      run(w, t.rooms.trapdoorDelaySteps);
      expect(log.at(-1)).toBe('trapdoor');
      // Step onto it.
      w.player.x = (trap.tx + 0.5) * T;
      w.player.y = (trap.ty + 0.5) * T;
      w.update(emptyFrame());
      if (floor === 1) expect(log.at(-1)).toBe('floor 2 The Flooded Belfry II');
      expect(w.floor).toBe(floor + 1);
      expect(w.cutscene).toBe('floorCard');
      expect(w.roomIndex).toBe(w.layout.startIndex);
      run(w, t.rooms.floorCardSteps);
    }
    // Below the last floor: the Great Lantern, one room, the Undertow already there.
    expect(w.floor).toBe(t.rooms.finaleFloor);
    expect(log.at(-1)).toBe('floor 9 The Great Lantern');
    expect(w.layout.rooms.length).toBe(1);
    expect(w.layout.bossIndex).toBe(w.layout.startIndex);
    run(w, t.rooms.bossIntroSteps);
    expect(w.enemies.items.some((e) => e.active && e.def.id === 'undertow')).toBe(true);
    expect(won).toBe(null);
    w.debugKillAll();
    run(w, 2);
    expect(w.cutscene).toBe('ending');
    expect(w.room.trapdoor).toBe(null);
    run(w, t.finale.endingSteps);
    expect(won).toBe(true);
    expect(w.over).toBe(true);
  });

  it("standing where the trapdoor opens doesn't drop Wick until he steps off and back on", () => {
    const w = new World({ seed: 'STANDING', data });
    w.god = true;
    w.debugGoto(w.layout.bossIndex);
    run(w, t.rooms.bossIntroSteps);
    w.debugKillAll();
    const trap = w.room.trapdoor!;
    w.player.x = (trap.tx + 0.5) * T;
    w.player.y = (trap.ty + 0.5) * T;
    run(w, t.rooms.trapdoorDelaySteps + 10);
    expect(w.room.trapdoorOpen).toBe(true);
    expect(w.floor).toBe(1);
    w.player.x += T;
    w.update(emptyFrame());
    w.player.x -= T;
    w.update(emptyFrame());
    expect(w.floor).toBe(2);
  });

  it('a floor is the same however the previous floor went', () => {
    const a = new World({ seed: 'SAMEFLOR', data });
    const f = emptyFrame();
    f.moveX = 1;
    f.shoot = 2;
    run(a, 300, f);
    a.debugFloor(2);
    const b = new World({ seed: 'SAMEFLOR', data, floor: 2 });
    const print = (w: World): string => JSON.stringify({ g: Array.from(w.layout.grid), r: w.layout.rooms });
    expect(print(a)).toBe(print(b));
  });
});

describe('third review fixes', () => {
  it('the boss keeps its listed HP on floor 2 while ordinary enemies scale', () => {
    const w = new World({ seed: 'BOSSFL2X', data, floor: 2 });
    w.debugGoto(w.layout.bossIndex);
    const boss = w.enemies.items.find((x) => x.active && x.def.boss)!;
    expect(boss.maxHp).toBe(boss.def.hp);
  });

  it("a debug jump into a beaten boss room lands beside the trapdoor's trigger, not through it", () => {
    const w = new World({ seed: 'JUMPBACK', data });
    w.god = true;
    w.debugGoto(w.layout.bossIndex);
    run(w, t.rooms.bossIntroSteps);
    w.player.y += 2 * T;
    w.debugKillAll();
    run(w, t.rooms.trapdoorDelaySteps + 2);
    expect(w.room.trapdoorOpen).toBe(true);
    w.debugGoto(w.layout.startIndex);
    w.debugGoto(w.layout.bossIndex); // lands in the middle, on the trapdoor
    run(w, 10);
    expect(w.floor).toBe(1);
  });

  it('nothing hurts Wick while the Lantern relights after the Undertow falls', () => {
    const w = new World({ seed: 'LASTDROP', data, floor: t.rooms.finaleFloor });
    let hurt = 0;
    w.bus.on('playerHurt', () => hurt++);
    run(w, t.rooms.floorCardSteps + t.rooms.bossIntroSteps);
    // One of its shots is about to land on Wick as it dies: the flood's shots go with it.
    const shot = w.shots.acquire()!;
    shot.owner = 1;
    shot.x = shot.px = w.player.x;
    shot.y = shot.py = w.player.y;
    shot.vx = shot.vy = 0;
    shot.radius = 3;
    shot.damage = 1;
    shot.life = shot.maxLife = 1000;
    shot.blockedByObstacles = true;
    shot.source = 'The Undertow';
    w.debugKillAll();
    hurt = 0;
    run(w, t.finale.endingSteps + 5);
    expect(w.won).toBe(true);
    expect(hurt).toBe(0);
    expect(w.player.state).toBe('alive');
  });

  it('a debug jump into a hidden room opens its walls first, so Wick is never sealed in', () => {
    const w = new World({ seed: 'HIDDENJMP', data });
    const secret = w.layout.rooms.find((r) => r.hidden)!;
    expect(w.debugGoto(secret.index)).toBe(true);
    expect(w.roomIndex).toBe(secret.index);
    expect(w.room.doors.length).toBeGreaterThan(0);
  });

  it('a hop waits for another warning to finish instead of covering it', () => {
    const def = structuredClone(data.enemies.get('puddlejumper')!);
    def.id = 'hopper_test';
    def.behaviors.push({
      kind: 'burstShot',
      interval: 70,
      count: 2,
      spacing: 6,
      speed: 'slow',
      tell: { kind: 'glow', steps: 40 },
    });
    const enemies = new Map(data.enemies).set(def.id, def);
    const w = new World({ seed: 'HOPWAIT1', data: { ...data, enemies }, testRoom: 'belfry_four_stones' });
    w.god = true;
    const e = w.spawnEnemy('hopper_test', 3 * T, 8 * T, 0)!;
    const seq: string[] = [];
    w.bus.on('enemyTell', (x) => seq.push(`tell:${x.kind}`));
    w.bus.on('enemyAttack', (x) => seq.push(x.kind));
    let last = '';
    let clobbered = false;
    for (let i = 0; i < 1500; i++) {
      w.update(emptyFrame());
      if (last && e.tell && e.tell !== last) clobbered = true;
      last = e.tell;
    }
    expect(clobbered).toBe(false);
    // Each attack's most recent warning is its own (the landing ring has no warning of its own).
    let lastTell = '';
    for (const x of seq) {
      if (x.startsWith('tell:')) lastTell = x;
      else if (x === 'burst') expect(lastTell).toBe('tell:glow');
      else if (x === 'hop') expect(lastTell).toBe('tell:crouch');
    }
    expect(seq.filter((x) => x === 'hop').length).toBeGreaterThan(3);
    expect(seq.filter((x) => x === 'burst').length).toBeGreaterThan(3);
  });
});

describe('fourth review fixes', () => {
  /** Runs an enemy built from `behaviors` and counts steps where two attacks overlap. */
  function overlaps(behaviors: unknown[]): { overlap: number; seq: string[] } {
    const def = structuredClone(data.enemies.get('bellhop')!);
    def.id = 'combo_test';
    def.speed = 20;
    def.behaviors = behaviors as typeof def.behaviors;
    const enemies = new Map(data.enemies).set(def.id, def);
    const w = new World({ seed: 'OVERLAP1', data: { ...data, enemies }, testRoom: 'belfry_four_stones' });
    w.god = true;
    const e = w.spawnEnemy('combo_test', 3 * T, 8 * T, 0)!;
    const seq: string[] = [];
    // The burst's phase slot: 1 while it glows, 2 while it fires.
    const phase = behaviors.findIndex((b) => (b as { kind: string }).kind === 'burstShot') * 8 + 1;
    const burstBusy = (): boolean => e.ai[phase] !== 0;
    let overlap = 0;
    w.bus.on('enemyTell', (x) => {
      if (x.kind === 'crouch' && burstBusy()) overlap++;
      seq.push(`tell:${x.kind}`);
    });
    w.bus.on('enemyAttack', (x) => {
      if (x.kind === 'ring' && burstBusy()) overlap++;
      seq.push(x.kind);
    });
    for (let i = 0; i < 2000; i++) w.update(emptyFrame());
    return { overlap, seq };
  }
  const burst = {
    kind: 'burstShot',
    interval: 90,
    count: 4,
    spacing: 8,
    speed: 'slow',
    tell: { kind: 'glow', steps: 20 },
  };
  const ring = { kind: 'ringShot', on: 'interval', interval: 50, count: 6, speed: 'slow' };

  it('attacks never overlap, whatever order the behaviors are listed in', () => {
    const ringTell = { ...ring, tell: { kind: 'crouch', steps: 20 } };
    for (const list of [
      [burst, ringTell],
      [burst, { kind: 'chase' }, ringTell],
      [ringTell, { kind: 'chase' }, burst],
    ]) {
      const r = overlaps(list);
      expect(r.overlap).toBe(0);
      expect(r.seq.filter((x) => x === 'ring').length).toBeGreaterThan(5);
      expect(r.seq.filter((x) => x === 'burst').length).toBeGreaterThan(5);
    }
  });

  it('a ring with no warning waits for a burst to finish', () => {
    const r = overlaps([burst, ring]);
    expect(r.overlap).toBe(0);
    expect(r.seq.filter((x) => x === 'ring').length).toBeGreaterThan(5);
  });

  it('debug jumps do nothing once the run is over', () => {
    const w = new World({ seed: 'AFTERWIN', data });
    w.over = true;
    const room = w.roomIndex;
    expect(w.debugFloor(1)).toBe(false);
    expect(w.debugGoto(w.layout.bossIndex)).toBe(false);
    expect(w.roomIndex).toBe(room);
  });

  it("the boss card line comes from the boss's data", () => {
    const w = new World({ seed: 'BOSSLINE', data });
    const lines: string[] = [];
    w.bus.on('bossIntro', (e) => lines.push(e.line));
    w.debugGoto(w.layout.bossIndex);
    expect(lines).toEqual([data.enemies.get('sexton')!.introLine]);
  });
});
