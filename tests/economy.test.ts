import { describe, expect, it } from 'vitest';
import { emptyFrame, PRESS_FLARE, type InputFrame } from '../src/core/input';
import { loadGameData } from '../src/schema';
import type { Side } from '../src/schema/types';
import { linkKey, SIDE_DX, SIDE_DY, slotTo } from '../src/systems/floorGen';
import { TILE_PIT, TILE_WALL } from '../src/systems/roomLoader';
import { World } from '../src/systems/world';

const data = loadGameData();
const t = data.tuning;
const T = t.tileSize;

function run(w: World, steps: number, f: InputFrame = emptyFrame()): void {
  for (let i = 0; i < steps; i++) w.update(f);
}

/** Jumps to a room as if it had already been fought through (no enemies, doors open). */
function gotoCleared(w: World, index: number): void {
  w.roomStates[index]!.cleared = true;
  expect(w.debugGoto(index)).toBe(true);
  w.cutscene = null;
}

/** Floor tile just inside the live room's door slot, as a pixel position. */
function inFrontOf(w: World, slot: number): { x: number; y: number } {
  const d = w.room.slotTile(slot);
  const side: Side = w.room.slots[slot]!.side;
  return { x: (d.tx + 0.5 - SIDE_DX[side]) * T, y: (d.ty + 0.5 - SIDE_DY[side]) * T };
}

function moveTo(w: World, x: number, y: number): void {
  const p = w.player;
  p.x = p.px = x;
  p.y = p.py = y;
  p.vx = p.vy = 0;
}

const SEEDS = Array.from({ length: 30 }, (_, i) => `ECON${i}`);

describe('shops (§20)', () => {
  it('never sell an item you already hold, over many seeds', () => {
    const all = [...data.items.keys()].filter((id) => id !== data.pools.emptyRelic);
    for (const seed of SEEDS) {
      const w = new World({ seed, data });
      // Hold a few items, and forget they were seen, so only the held-item rule can keep them out.
      for (const id of all.filter((_, i) => (i + seed.length) % 3 === 0)) w.debugGive(id);
      w.itemPools.seen.clear();
      const shop = w.layout.rooms.find((r) => r.type === 'shop')!;
      gotoCleared(w, shop.index);
      const offered = w.pedestals.map((p) => p.itemId).filter((id): id is string => !!id);
      expect(offered.length).toBeGreaterThan(0);
      for (const id of offered) {
        expect(w.inventory.has(id)).toBe(false);
        expect(id).not.toBe(data.pools.emptyRelic);
      }
    }
  });

  it('sells pickups in place of items when every item is held', () => {
    const w = new World({ seed: 'SHOPFULL', data });
    for (const id of data.items.keys()) if (id !== data.pools.emptyRelic) w.debugGive(id);
    w.itemPools.seen.clear();
    // Only one active fits in the slot; the others count as already seen.
    for (const it of data.items.values()) if (it.type === 'active') w.itemPools.seen.add(it.id);
    gotoCleared(w, w.layout.rooms.find((r) => r.type === 'shop')!.index);
    expect(w.pedestals.length).toBe(0);
    expect(w.pickups.items.filter((p) => p.active && p.price > 0).length).toBeGreaterThan(0);
  });

  it("can't afford: nothing changes and the price flashes; with gears, the item is bought", () => {
    const w = new World({ seed: 'SHOPBUY', data });
    gotoCleared(w, w.layout.rooms.find((r) => r.type === 'shop')!.index);
    const pd = w.pedestals[0]!;
    const id = pd.itemId!;
    const cost = w.price(pd.price);
    expect(cost).toBeGreaterThan(0);
    let denied = 0;
    w.bus.on('cantAfford', () => denied++);
    w.debugSetResource('gears', 0);
    moveTo(w, pd.x, pd.y + 4);
    run(w, 3);
    expect(denied).toBe(1);
    expect(pd.itemId).toBe(id);
    expect(pd.deny).toBeGreaterThan(0);
    expect(w.inventory.has(id)).toBe(false);
    moveTo(w, pd.x, pd.y + 40);
    run(w, 2);
    w.debugSetResource('gears', 50);
    moveTo(w, pd.x, pd.y + 4);
    run(w, 2);
    expect(w.inventory.has(id)).toBe(true);
    expect(w.inventory.gears).toBe(50 - cost);
    expect(pd.itemId).toBeNull();
  });

  it('flaring the statue drops gears and raises every price', () => {
    const w = new World({ seed: 'STATUE', data });
    gotoCleared(w, w.layout.rooms.find((r) => r.type === 'shop')!.index);
    const s = w.statue!;
    expect(s.alive).toBe(true);
    moveTo(w, s.x, s.y + 60);
    const before = w.price(t.shop.itemPrice);
    const gearsBefore = w.pickups.items.filter((p) => p.active && p.def.kind === 'gear' && !p.price).length;
    w.explode(s.x, s.y + 10);
    expect(s.alive).toBe(false);
    expect(w.price(t.shop.itemPrice)).toBe(Math.round(t.shop.itemPrice * t.shop.statuePriceMult));
    expect(w.price(t.shop.itemPrice)).toBeGreaterThan(before);
    const gears = w.pickups.items.filter((p) => p.active && p.def.kind === 'gear' && !p.price).length;
    expect(gears - gearsBefore).toBeGreaterThanOrEqual(t.shop.statueGearsMin);
  });
});

describe('keys and locked doors', () => {
  it('a locked treasure door needs a key, then stays open from both sides', () => {
    const w = new World({ seed: 'KEYDOOR', data });
    expect(w.debugFloor(2)).toBe(true);
    const treasure = w.layout.rooms.find((r) => r.type === 'treasure')!;
    const outside = treasure.links.find((n) => n >= 0 && !w.layout.rooms[n]!.hidden)!;
    const back = slotTo(w.layout.rooms[outside]!, treasure.index);
    gotoCleared(w, outside);
    const backSide = w.room.slots[back]!.side;
    expect(w.room.door(back)?.locked).toBe(true);
    expect(w.room.isDoorOpen(back)).toBe(false);

    let locked = 0;
    let unlocked = 0;
    w.bus.on('doorLocked', () => locked++);
    w.bus.on('doorUnlocked', () => unlocked++);
    const f = emptyFrame();
    f.moveX = SIDE_DX[backSide];
    f.moveY = SIDE_DY[backSide];
    w.debugSetResource('keys', 0);
    const at = inFrontOf(w, back);
    moveTo(w, at.x, at.y);
    run(w, 30, f);
    expect(locked).toBe(1);
    expect(w.roomIndex).toBe(outside);
    expect(w.room.door(back)?.locked).toBe(true);

    w.debugSetResource('keys', 1);
    let entered = -1;
    w.bus.on('roomEntered', (e) => (entered = e.index));
    run(w, 60, f);
    expect(unlocked).toBe(1);
    expect(w.inventory.keys).toBe(0);
    expect(entered).toBe(treasure.index);
    expect(w.unlockedLinks.has(linkKey(outside, treasure.index))).toBe(true);
    // Coming back later, it's still open.
    gotoCleared(w, outside);
    expect(w.room.door(back)?.locked).toBe(false);
  });

  it('a locked chest needs a key', () => {
    const w = new World({ seed: 'KEYCHEST', data });
    w.cutscene = null;
    const c = { x: w.room.width / 2, y: w.room.height / 2 + 20 };
    w.spawnPickup('chest_locked', c.x, c.y, { still: true });
    let needs = '';
    let opened = 0;
    w.bus.on('chestLocked', (e) => (needs = e.needs));
    w.bus.on('chestOpened', () => opened++);
    w.debugSetResource('keys', 0);
    moveTo(w, c.x, c.y + 4);
    run(w, 2);
    expect(needs).toBe('key');
    expect(opened).toBe(0);
    moveTo(w, c.x, c.y + 60);
    run(w, 2);
    w.debugSetResource('keys', 2);
    moveTo(w, c.x, c.y + 4);
    run(w, 2);
    expect(opened).toBe(1);
    expect(w.inventory.keys).toBe(1);
  });
});

describe('flares and secret rooms', () => {
  it('a dropped flare costs one, explodes after its fuse and breaks rocks in reach', () => {
    const w = new World({ seed: 'FLAREROCK', data, testRoom: 'belfry_four_stones' });
    w.cutscene = null;
    w.debugKillAll();
    // A rock tile, and a floor tile next to it to stand on.
    let rock = { tx: -1, ty: -1 };
    for (let ty = 1; ty < w.room.rows - 1 && rock.tx < 0; ty++)
      for (let tx = 1; tx < w.room.cols - 1; tx++)
        if (w.room.at(tx, ty) === 2 && w.room.at(tx, ty + 1) === 1) {
          rock = { tx, ty };
          break;
        }
    expect(rock.tx).toBeGreaterThan(0);
    moveTo(w, (rock.tx + 0.5) * T, (rock.ty + 1.5) * T);
    const flares = w.inventory.flares;
    expect(flares).toBeGreaterThan(0);
    let exploded = 0;
    let broken = 0;
    w.bus.on('flareExploded', () => exploded++);
    w.bus.on('rockBroken', () => broken++);
    w.god = true;
    const f = emptyFrame();
    f.pressed = PRESS_FLARE;
    w.update(f);
    expect(w.inventory.flares).toBe(flares - 1);
    expect(w.flares.length).toBe(1);
    run(w, t.flares.fuseSteps - 2);
    expect(exploded).toBe(0);
    run(w, 3);
    expect(exploded).toBe(1);
    expect(broken).toBeGreaterThan(0);
    expect(w.room.at(rock.tx, rock.ty)).toBe(1);
  });

  it('every secret room is findable by flaring any wall it touches (many seeds, both floors)', () => {
    let checked = 0;
    for (const seed of SEEDS.slice(0, 15)) {
      for (const floor of [1, 2]) {
        const probe = new World({ seed, data });
        if (floor === 2) probe.debugFloor(2);
        for (const hidden of probe.layout.rooms.filter((r) => r.hidden)) {
          for (const n of hidden.links) {
            if (n < 0 || probe.layout.rooms[n]!.hidden) continue;
            // A fresh world for each wall, so one opened wall can't help another.
            const w = new World({ seed, data });
            if (floor === 2) w.debugFloor(2);
            const side = slotTo(w.layout.rooms[n]!, hidden.index);
            gotoCleared(w, n);
            expect(w.room.cracked).toContain(side);
            expect(w.room.hasDoor(side)).toBe(false);
            // Wick can stand right in front of the cracked wall.
            const at = inFrontOf(w, side);
            const tile = w.room.at(Math.floor(at.x / T), Math.floor(at.y / T));
            expect(tile).not.toBe(TILE_WALL);
            expect(tile).not.toBe(TILE_PIT);
            w.explode(at.x, at.y);
            expect(w.room.hasDoor(side)).toBe(true);
            expect(w.room.cracked).not.toContain(side);
            expect(w.room.isDoorOpen(side)).toBe(true);
            expect(w.openedLinks.has(linkKey(n, hidden.index))).toBe(true);
            checked++;
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(20);
  });
});

describe('room contents', () => {
  it('pickups, pedestals and broken rocks stay in a room when Wick leaves and comes back', () => {
    const w = new World({ seed: 'PERSIST', data });
    const start = w.layout.startIndex;
    const other = w.layout.rooms.find((r) => r.type === 'treasure')!;
    w.cutscene = null;
    w.spawnPickup('key_single', 100, 100, { still: true });
    w.spawnPickup('gear_brass', 140, 100, { still: true });
    gotoCleared(w, other.index);
    expect(w.pedestals.length).toBe(1);
    const item = w.pedestals[0]!.itemId;
    expect(w.pickups.items.filter((p) => p.active).length).toBe(0);
    gotoCleared(w, start);
    const back = w.pickups.items
      .filter((p) => p.active)
      .map((p) => [p.def.id, p.x, p.y])
      .sort((a, b) => String(a[0]).localeCompare(String(b[0])));
    expect(back).toEqual([
      ['gear_brass', 140, 100],
      ['key_single', 100, 100],
    ]);
    gotoCleared(w, other.index);
    expect(w.pedestals.map((p) => p.itemId)).toEqual([item]);
  });

  it('enemy drops and chest rolls are deterministic for a seed', () => {
    const play = (): string => {
      const w = new World({ seed: 'DROPDET', data, testRoom: 'belfry_four_stones' });
      w.cutscene = null;
      w.spawnPickup('chest_crate', 120, 90, { still: true });
      w.god = true;
      for (let i = 0; i < 60; i++) {
        expect(w.debugSpawn('drip', 3)).toBe(3);
        for (const e of w.enemies.items) if (e.active) w.killEnemy(e);
        run(w, 40);
        w.debugKillAll();
      }
      // Some enemies dropped something (§20's small chance, over 180 kills).
      expect(w.pickups.items.filter((p) => p.active && p.def.kind !== 'chest').length).toBeGreaterThan(0);
      moveTo(w, 120, 94);
      run(w, 30);
      return `${w.stateHash()}|${w.pickups.items
        .filter((p) => p.active)
        .map((p) => p.def.id)
        .join(',')}`;
    };
    expect(play()).toBe(play());
  });
});

describe('milestone 3 review fixes', () => {
  it('a second fight in the boss room is not a second boss defeat', () => {
    const w = new World({ seed: 'BOSSAMB', data });
    w.god = true;
    w.debugGoto(w.layout.bossIndex);
    w.cutscene = null;
    const cleared: boolean[] = [];
    w.bus.on('roomCleared', (e) => cleared.push(e.first));
    w.debugKillAll();
    run(w, 3);
    const peds = w.pedestals.length;
    // A trapped chest that turns out to be a mimic.
    let mimic = false;
    w.bus.on('chestOpened', (e) => (mimic ||= e.mimic));
    for (let i = 0; i < 40 && !mimic; i++) {
      const p = w.player;
      w.spawnPickup('chest_trapped', p.x, p.y + 12, { still: true });
      moveTo(w, p.x, p.y + 12);
      run(w, 2);
      moveTo(w, p.x, p.y - 40);
      run(w, 2);
    }
    expect(mimic).toBe(true);
    w.debugKillAll();
    run(w, 3);
    expect(cleared).toEqual([true, false]);
    expect(w.pedestals.length).toBe(peds);
  });

  it('arriving on top of an item or chest (jump or teleport) does not take or open it', () => {
    const w = new World({ seed: 'TJUMP', data });
    const t = w.layout.rooms.find((r) => r.type === 'treasure')!;
    gotoCleared(w, t.index);
    const pd = w.pedestals[0]!;
    expect(Math.hypot(pd.x - w.player.x, pd.y - w.player.y)).toBeLessThan(5);
    run(w, 3);
    expect(w.inventory.items.length).toBe(0);
    expect(pd.itemId).not.toBeNull();
    // Step off and back on: now it's taken.
    moveTo(w, pd.x, pd.y + 40);
    run(w, 2);
    moveTo(w, pd.x, pd.y + 4);
    run(w, 2);
    expect(w.inventory.items.length).toBe(1);
  });

  it('statue and gilded gears come from drop tables', () => {
    expect(data.dropTables['statue']?.length).toBeGreaterThan(0);
    expect(data.dropTables['gilded_burst']?.length).toBeGreaterThan(0);
  });
});
