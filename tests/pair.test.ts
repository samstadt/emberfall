import { describe, expect, it } from 'vitest';
import { emptyFrame, type InputFrame, type ShootDir } from '../src/core/input';
import { OWNER_PLAYER } from '../src/entities/projectile';
import { Rng } from '../src/core/rng';
import { mirrorDir } from '../src/systems/pair';
import { bargainPrice, payBargain } from '../src/systems/alcoves';
import type { RoomCheckpoint } from '../src/systems/runSave';
import { World } from '../src/systems/world';
import { data, dummy, LEFT, RIGHT, UP } from './combatKit';
import { testItem, withItems } from './combatKit';

function pair(seed = 'PAIR', testRoom?: string): World {
  const w = new World({ seed, data, character: 'pair', ...(testRoom ? { testRoom } : {}) });
  w.start();
  w.cutscene = null;
  return w;
}

function frame(moveX: number, moveY: number, shoot: ShootDir = 0): InputFrame {
  return { ...emptyFrame(), moveX, moveY, shoot };
}

describe('The Pair (after M8)', () => {
  it('only The Pair has a second flame', () => {
    const w = new World({ seed: 'PAIRW', data, character: 'wick' });
    expect(w.twin).toBeNull();
    expect(pair().twin).not.toBeNull();
  });

  it('starts mirrored across the room, on open floor', () => {
    const w = pair('PAIR', 'special_empty');
    const p = w.player;
    const t = w.twin!;
    const T = w.room.tile;
    expect(t.y).toBe(p.y);
    expect(t.x).toBeCloseTo(w.room.cols * T - p.x, 5);
    expect(w.room.isOpenFloor(Math.floor(t.x / T), Math.floor(t.y / T))).toBe(true);
  });

  it('moves mirrored: left for right, up and down the same', () => {
    const w = pair('PAIR', 'special_empty');
    const p = w.player;
    const t = w.twin!;
    const [px, py, tx, ty] = [p.x, p.y, t.x, t.y];
    for (let i = 0; i < 30; i++) w.update(frame(1, -1));
    expect(p.x).toBeGreaterThan(px + 10);
    expect(t.x).toBeLessThan(tx - 10);
    expect(p.y).toBeLessThan(py - 10);
    expect(t.y).toBeLessThan(ty - 10);
    expect(p.x - px).toBeCloseTo(tx - t.x, 3);
  });

  it('shoots mirrored: shooting right sends the second flame’s shots left', () => {
    expect(mirrorDir(RIGHT)).toBe(LEFT);
    expect(mirrorDir(LEFT)).toBe(RIGHT);
    expect(mirrorDir(UP)).toBe(UP);
    const w = pair('PAIR', 'special_empty');
    w.god = true;
    for (let i = 0; i < 6; i++) w.update(frame(0, 0, RIGHT));
    const shots = w.shots.items.filter((s) => s.active && s.owner === OWNER_PLAYER);
    expect(shots.some((s) => s.vx > 0)).toBe(true);
    expect(shots.some((s) => s.vx < 0)).toBe(true);
  });

  it('the second flame hits enemies on its own side', () => {
    const w = pair('PAIR', 'special_empty');
    w.god = true;
    const t = w.twin!;
    // An enemy to the second flame's left: the stick says right, its shots go left.
    const e = dummy(w, 0, 0);
    e.x = t.x - 40;
    e.y = t.y;
    const hp = e.hp;
    for (let i = 0; i < 90; i++) w.update(frame(0, 0, RIGHT));
    expect(e.hp).toBeLessThan(hp);
  });

  it('has hearts of its own, and the run ends when either flame goes out', () => {
    const w = pair('PAIR', 'special_empty');
    const p = w.player;
    const t = w.twin!;
    const mine = p.health.totalHalves;
    expect(w.asTwin(() => w.hurtPlayer(1, 'test', t.x + 5, t.y))).toBe(true);
    expect(t.health.totalHalves).toBe(mine - 1);
    expect(p.health.totalHalves).toBe(mine);
    // Out it goes: the run ends once the death plays out.
    t.invuln = 0;
    w.asTwin(() => w.killPlayer('test'));
    expect(t.state).toBe('dying');
    for (let i = 0; i < w.tuning.player.deathSteps + 5 && !w.over; i++) w.update(emptyFrame());
    expect(w.over).toBe(true);
    expect(p.state).toBe('alive');
  });

  it('enemy shots and touching enemies hurt the second flame', () => {
    const w = pair('PAIR', 'special_empty');
    const t = w.twin!;
    const before = t.health.totalHalves;
    const e = dummy(w, 0, 0);
    e.x = t.x;
    e.y = t.y;
    w.update(emptyFrame());
    expect(t.health.totalHalves).toBeLessThan(before);
  });

  it('heart containers from items reach both flames', () => {
    const w = pair('PAIR', 'special_empty');
    const item = [...data.items.values()].find(
      (i) => (i.onGain.waxContainers ?? 0) > 0 && i.type !== 'active',
    );
    expect(item).toBeDefined();
    const a = w.player.health.waxContainers;
    const b = w.twin!.health.waxContainers;
    w.debugGive(item!.id);
    expect(w.player.health.waxContainers).toBeGreaterThan(a);
    expect(w.twin!.health.waxContainers).toBeGreaterThan(b);
  });

  it('a saved run keeps the second flame’s hearts and carries on the same', () => {
    const a = new World({ seed: 'PAIRSAVE', data, character: 'pair' });
    a.start();
    a.god = true;
    a.twin!.health.damage(1);
    const n = a.currentRoom.links.find((i) => i >= 0)!;
    a.debugGoto(n);
    const saved = JSON.parse(JSON.stringify(a.lastCheckpoint)) as RoomCheckpoint;
    const b = new World({ seed: a.seed, data, character: 'pair', resume: saved });
    b.start();
    b.god = true;
    expect(b.twin!.health.totalHalves).toBe(a.twin!.health.totalHalves);
    const r1 = Rng.fromString('pair-in');
    const r2 = Rng.fromString('pair-in');
    const f1 = emptyFrame();
    const f2 = emptyFrame();
    for (let i = 0; i < 600; i++) {
      if (i % 20 === 0) {
        f1.moveX = r1.next() * 2 - 1;
        f1.moveY = r1.next() * 2 - 1;
        f1.shoot = r1.int(0, 4) as ShootDir;
        f2.moveX = r2.next() * 2 - 1;
        f2.moveY = r2.next() * 2 - 1;
        f2.shoot = r2.int(0, 4) as ShootDir;
      }
      a.update(f1);
      b.update(f2);
    }
    expect(b.stateHash()).toBe(a.stateHash());
    expect(b.capturePersistent()).toEqual(a.capturePersistent());
  });
});

describe('The Pair: code review fixes', () => {
  it('a hit on the second flame says so, so the right flame flashes', () => {
    const w = pair('PAIR', 'special_empty');
    const seen: (boolean | undefined)[] = [];
    w.bus.on('playerHurt', (e) => seen.push(e.twin));
    const t = w.twin!;
    w.asTwin(() => w.hurtPlayer(1, 'test', t.x + 5, t.y));
    w.player.invuln = 0;
    w.hurtPlayer(1, 'test', w.player.x + 5, w.player.y);
    expect(seen).toEqual([true, false]);
  });

  it('Pocket Sundial gives back what both flames lost', () => {
    const w = new World({ seed: 'PAIRSUN', data, character: 'pair' });
    w.start();
    w.cutscene = null;
    w.god = true;
    const n = w.currentRoom.links.find((i) => i >= 0)!;
    w.debugGoto(n);
    w.roomState.cleared = true;
    w.debugGive('pocket_sundial');
    const mine = w.player.health.totalHalves;
    const theirs = w.twin!.health.totalHalves;
    w.player.health.damage(1);
    w.twin!.health.damage(2);
    w.player.buffer[0] = 5;
    w.update(emptyFrame());
    expect(w.player.health.totalHalves).toBe(mine);
    expect(w.twin!.health.totalHalves).toBe(theirs);
  });

  it('a Bargain takes hearts from both flames, and both must be able to pay', () => {
    const w = pair('PAIR', 'special_empty');
    const item = [...data.items.values()].find((i) => i.quality === 2)!;
    const p = w.player.health;
    const t = w.twin!.health;
    p.addContainer(true);
    t.addContainer(true);
    const price = bargainPrice(w, item)!;
    expect(price.twin).toEqual({ containers: 1, emberHalves: 0 });
    const [pc, tc] = [p.waxContainers, t.waxContainers];
    payBargain(w, price);
    expect(p.waxContainers).toBe(pc - 1);
    expect(t.waxContainers).toBe(tc - 1);
    // The second flame down to its last container: no deal, even though the first could pay.
    p.addContainer(true);
    while (t.waxContainers > 1) t.removeContainer();
    expect(bargainPrice(w, item)).toBe(null);
  });

  it("the second flame's boomerang shots come back to it", () => {
    const boom = testItem('t_boom', { behaviors: [{ kind: 'boomerang' }] });
    const d = withItems(boom);
    const w = new World({ seed: 'PAIRBOOM', data: d, character: 'pair', testRoom: 'special_empty' });
    w.start();
    w.cutscene = null;
    w.god = true;
    w.debugGive('t_boom');
    w.update(frame(0, 0, UP));
    const mine = w.shots.items.filter((s) => s.active && s.owner === OWNER_PLAYER && s.fromTwin);
    expect(mine.length).toBeGreaterThan(0);
    const t = w.twin!;
    let closest = Infinity;
    for (let i = 0; i < 240; i++) {
      w.update(emptyFrame());
      for (const s of mine) if (s.active) closest = Math.min(closest, Math.abs(s.x - t.x));
    }
    // Caught by the second flame: it came back to its x, not the first flame's across the room.
    expect(closest).toBeLessThan(6);
    expect(Math.abs(t.x - w.player.x)).toBeGreaterThan(30);
  });
});
