import { describe, expect, it } from 'vitest';
import type { GameData } from '../src/schema';
import type { NpcDef } from '../src/schema/types';
import { cupPosition, type Fixture } from '../src/systems/fixtures';
import { World } from '../src/systems/world';
import { data, step } from './combatKit';

/** A run on `floor` whose layout has a room of `type` (forced), with Wick standing in it. */
function inRoom(type: string, floor: number, seed = 'SPECIAL', d: GameData = data): World {
  const w = new World({ seed, data: d });
  w.start();
  w.god = true;
  w.debugChances = { [type]: 1 };
  w.debugFloor(floor);
  w.debugChances = {};
  const r = w.layout.rooms.find((x) => x.type === type);
  if (!r) throw new Error(`no ${type} on floor ${floor}`);
  w.debugGoto(r.index);
  step(w, 2);
  return w;
}

/** A plain run with Wick in the (empty) start room. */
function startRoom(seed = 'NPCS', d: GameData = data): World {
  const w = new World({ seed, data: d });
  w.start();
  w.god = true;
  return w;
}

/** Walks Wick onto a fixture (and keeps him there for `steps`). */
function touch(w: World, f: { x: number; y: number }, steps = 1): void {
  for (let i = 0; i < steps; i++) {
    w.player.x = f.x;
    w.player.y = f.y;
    step(w, 1);
  }
}

function away(w: World): void {
  w.player.x = w.room.width / 2;
  w.player.y = w.room.tile * 2;
  if (w.fixtures.some((f) => Math.hypot(f.x - w.player.x, f.y - w.player.y) < 20))
    w.player.y = w.room.height - w.room.tile * 2;
  step(w, 1);
}

const pickupsOf = (w: World, id: string): number =>
  w.pickups.items.filter((p) => p.active && p.def.id === id).length;

function withNpc(id: string, change: Partial<NpcDef>): GameData {
  const npcs = new Map(data.npcs);
  npcs.set(id, { ...data.npcs.get(id)!, ...change });
  return { ...data, npcs };
}

function fixture(w: World, id: string): Fixture {
  const f = w.fixtures.find((x) => x.id === id);
  if (!f) throw new Error(`no ${id} here`);
  return f;
}

describe('item pools for special rooms (§20)', () => {
  it('Bargain, Grace, Book, Star and Beggar pools all hold items, by what each is for', () => {
    const inPool = (pool: string): string[] =>
      [...data.items.values()].filter((i) => (i.pools[pool] ?? 0) > 0).map((i) => i.id);
    for (const pool of ['bargain', 'grace', 'book', 'star', 'beggar'])
      expect(inPool(pool).length).toBeGreaterThan(4);
    for (const id of inPool('book')) expect(data.items.get(id)!.type).toBe('active');
    for (const id of inPool('star')) expect(data.items.get(id)!.quality).toBeGreaterThanOrEqual(3);
    for (const id of inPool('beggar')) expect(data.items.get(id)!.quality).toBe(1);
  });
});

describe('special rooms (§15)', () => {
  it('Library: one item from the Book pool (an active)', () => {
    const w = inRoom('library', 3);
    expect(w.pedestals.length).toBe(1);
    expect(data.items.get(w.pedestals[0]!.itemId!)!.type).toBe('active');
  });

  it('Observatory: one item from the Star pool (Quality 3+)', () => {
    const w = inRoom('observatory', 3);
    expect(w.pedestals.length).toBe(1);
    expect(data.items.get(w.pedestals[0]!.itemId!)!.quality).toBeGreaterThanOrEqual(3);
  });

  it('Vault: 4–6 locked chests', () => {
    const w = inRoom('vault', 4);
    const n = pickupsOf(w, 'chest_locked');
    expect(n).toBeGreaterThanOrEqual(4);
    expect(n).toBeLessThanOrEqual(6);
  });

  it('Workshop: a Tinker and a Gear Press', () => {
    const w = inRoom('workshop', 4);
    expect(w.fixtures.map((f) => f.id).sort()).toEqual(['gear_press', 'tinker']);
  });

  it('Sacrifice: a spike altar', () => {
    const w = inRoom('sacrifice', 3);
    expect(w.fixtures.map((f) => f.kind)).toEqual(['altar']);
  });

  it('optional rooms keep to their floors', () => {
    for (const t of data.roomTypes.filter((r) => r.placement === 'optional')) {
      const w = startRoom(`FLOORS-${t.id}`);
      w.debugChances = { [t.id]: 1 };
      for (let f = 1; f <= 8; f++) {
        w.debugFloor(f);
        const has = w.layout.rooms.some((r) => r.type === t.id);
        expect(has, `${t.id} on floor ${f}`).toBe(f >= t.minFloor && f <= t.maxFloor);
      }
    }
  });
});

describe('challenge rooms (§15)', () => {
  it('2 waves on floors 2–4, 3 on floors 5–7', () => {
    for (const [floor, waves] of [
      [2, 2],
      [4, 2],
      [5, 3],
      [7, 3],
    ] as const) {
      const w = inRoom('challenge', floor, `WAVES${floor}`);
      expect(w.currentRoom.waves?.length, `floor ${floor}`).toBe(waves);
    }
  });

  it('the door opens only at full wax health', () => {
    const w = inRoom('challenge', 3);
    const r = w.layout.rooms.find((x) => x.type === 'challenge')!;
    w.roomState.cleared = false;
    w.debugKillAll();
    w.debugGoto(w.layout.startIndex);
    expect(w.roomStates[r.index]!.cleared).toBe(false);
    expect(w.challengeBarred(r.index)).toBe(false);
    w.god = false;
    w.player.health.damage(1);
    expect(w.challengeBarred(r.index)).toBe(true);
  });

  it('waves come one after another, the doors stay shut, then a Treasure item', () => {
    const w = inRoom('challenge', 5);
    const waves: number[] = [];
    w.bus.on('challengeWave', (e) => waves.push(e.wave));
    expect(w.enemies.inUse).toBeGreaterThan(0);
    expect(w.room.doorsOpen).toBe(false);
    for (let i = 0; i < 3; i++) {
      w.debugKillAll();
      step(w, w.tuning.specialRooms.challengeWaveDelaySteps + 10);
    }
    expect(waves).toEqual([2, 3]);
    expect(w.roomState.cleared).toBe(true);
    expect(w.room.doorsOpen).toBe(true);
    expect(w.pedestals.length).toBe(1);
  });
});

describe('sacrifice altar (§15)', () => {
  it('half a heart a touch, rewards climbing; never the last half heart', () => {
    const w = inRoom('sacrifice', 3);
    w.god = false;
    const altar = w.fixtures[0]!;
    const uses: number[] = [];
    w.bus.on('altarUsed', (e) => uses.push(e.uses));
    const hp = w.player.health.totalHalves;
    // Wick arrived standing on it: nothing until he steps off and back on.
    touch(w, altar, 5);
    expect(uses).toEqual([]);
    away(w);
    touch(w, altar, 5);
    expect(uses).toEqual([1]);
    expect(w.player.health.totalHalves).toBe(hp - 1);
    // Topped up so the ladder can run.
    for (let i = 2; i <= 6; i++) {
      w.player.health.fill();
      w.player.health.addEmber(4);
      away(w);
      touch(w, altar);
    }
    expect(uses).toEqual([1, 2, 3, 4, 5, 6]);
    expect(pickupsOf(w, data.altar.chestPickup)).toBeGreaterThanOrEqual(3);
    // The 6th touch always gives an Alcove-pool item.
    expect(w.pedestals.length).toBeGreaterThanOrEqual(1);
    for (const pd of w.pedestals) expect(data.items.get(pd.itemId!)!.pools['bargain']).toBeGreaterThan(0);
    // Down to half a heart: the altar takes nothing.
    const h = w.player.health;
    while (h.totalHalves > 1) h.damage(1);
    away(w);
    touch(w, altar);
    expect(h.totalHalves).toBe(1);
    expect(uses.length).toBe(6);
  });

  it('every item reward gets its own spot (here with an item on each of touches 3–6)', () => {
    const t = JSON.parse(JSON.stringify(data.tuning)) as GameData['tuning'];
    t.specialRooms.sacrificeItemChance = 1;
    const w = inRoom('sacrifice', 3, 'SPECIAL', { ...data, tuning: t });
    const altar = w.fixtures[0]!;
    for (let i = 1; i <= 6; i++) {
      w.player.health.fill();
      w.player.health.addEmber(4);
      away(w);
      touch(w, altar);
    }
    expect(w.pedestals.length).toBe(4);
    for (const a of w.pedestals)
      for (const b of w.pedestals)
        if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(w.room.tile);
  });

  it('from the 7th touch, sometimes straight to the boss room', () => {
    let sent = 0;
    for (let s = 0; s < 6; s++) {
      const w = inRoom('sacrifice', 3, `ALTAR${s}`);
      const altar = w.fixtures[0]!;
      for (let i = 0; i < 12 && w.roomIndex !== w.layout.bossIndex; i++) {
        w.player.health.fill();
        w.player.health.addEmber(4);
        away(w);
        touch(w, altar);
      }
      if (w.roomIndex === w.layout.bossIndex) sent++;
    }
    expect(sent).toBeGreaterThan(0);
  });
});

describe('observatory chance (§15)', () => {
  it('+15% per floor whose treasure room was skipped, at most 60%; entering one resets it', () => {
    const w = startRoom('OBS');
    const t = w.tuning.specialRooms;
    expect(w.observatoryChance).toBeCloseTo(t.observatoryBase);
    w.debugFloor(2);
    expect(w.observatoryChance).toBeCloseTo(t.observatoryBase + t.observatoryPerSkip);
    // Visit this floor's treasure room: no rise.
    const tr = w.layout.rooms.find((r) => r.type === 'treasure')!;
    w.debugGoto(tr.index);
    w.debugFloor(3);
    expect(w.observatoryChance).toBeCloseTo(t.observatoryBase + t.observatoryPerSkip);
    for (let f = 4; f <= 8; f++) w.debugFloor(f);
    expect(w.observatoryChance).toBeCloseTo(t.observatoryMax);
    const o = inRoom('observatory', 3);
    expect(o.observatoryChance).toBeCloseTo(t.observatoryBase);
  });
});

describe('beggars and machines (§21)', () => {
  it('a Tinker takes a gear a bump, refuses with none, and pays out now and then', () => {
    const w = startRoom();
    w.debugFixture('tinker');
    const f = fixture(w, 'tinker');
    w.inventory.gears = 30;
    const used: boolean[] = [];
    w.bus.on('npcUsed', (e) => used.push(e.paid));
    touch(w, f, w.tuning.npcs.useCooldownSteps * 30);
    // Some payouts are gears, picked straight back up.
    expect(used.length).toBeGreaterThanOrEqual(30 - w.inventory.gears);
    expect(w.inventory.gears).toBeLessThan(30);
    expect(used.some((p) => p)).toBe(true);
    expect(used.some((p) => !p)).toBe(true);
    w.inventory.gears = 0;
    const refused: string[] = [];
    w.bus.on('npcRefused', (e) => refused.push(e.id));
    away(w);
    touch(w, f, 2);
    if (f.alive) expect(refused).toEqual(['tinker']);
  });

  it('a beggar that pays out an item leaves, with the item on a pedestal', () => {
    const d = withNpc('tinker', { payChance: 1, payouts: [{ weight: 1, item: 'beggar' }] });
    const w = startRoom('LEAVE', d);
    w.debugFixture('tinker');
    const f = fixture(w, 'tinker');
    w.inventory.gears = 5;
    touch(w, f);
    expect(f.alive).toBe(false);
    expect(w.pedestals.length).toBe(1);
    expect(d.items.get(w.pedestals[0]!.itemId!)!.quality).toBe(1);
  });

  it('Keyfinder: Rusted Ring once; after that, keys instead', () => {
    const d = withNpc('keyfinder', {
      payChance: 1,
      payouts: [
        { weight: 1, itemId: 'rusted_ring' },
        { weight: 0, pickup: 'key_single' },
      ],
    });
    const w = startRoom('RING', d);
    w.itemPools.seen.add('rusted_ring');
    w.debugFixture('keyfinder');
    w.inventory.gears = 5;
    touch(w, fixture(w, 'keyfinder'));
    expect(w.pedestals.length).toBe(0);
    expect(pickupsOf(w, 'key_single')).toBe(1);
  });

  it('Waxmonger and Wax Font take half a wax heart, never the last', () => {
    const w = startRoom('WAX');
    w.god = false;
    w.debugFixture('wax_font');
    const f = fixture(w, 'wax_font');
    const h = w.player.health;
    const before = h.waxHalves;
    touch(w, f);
    expect(h.waxHalves).toBe(before - 1);
    while (h.totalHalves > 1) h.damage(1);
    away(w);
    touch(w, f, w.tuning.npcs.useCooldownSteps + 2);
    expect(h.totalHalves).toBe(1);
  });

  it('a flare kills a beggar (nothing dropped, Alcove chance −10%) and breaks a machine (it spills)', () => {
    const w = startRoom('FLARE');
    w.debugFixture('flarewright');
    const b = fixture(w, 'flarewright');
    w.debugFixture('wax_font');
    const m = w.fixtures[1]!;
    m.x = b.x;
    m.y = b.y + 4;
    w.player.x = b.x - 60;
    w.inventory.flares = 1;
    // Drop the flare right between them.
    w.flares.push({ x: b.x, y: b.y + 2, fuse: 1 } as (typeof w.flares)[number]);
    step(w, 3);
    expect(b.alive).toBe(false);
    expect(w.alcovePenalty).toBeCloseTo(0.1);
    expect(m.broken).toBe(true);
    expect(pickupsOf(w, 'wax_half')).toBe(3);
    // A broken machine takes nothing.
    w.inventory.gears = 5;
    touch(w, m, 5);
    expect(w.inventory.gears).toBe(5);
  });

  it('Gear Press: mostly nothing, sometimes gears, pickups, gnats or an item', () => {
    const w = startRoom('PRESS');
    w.debugFixture('gear_press');
    const f = fixture(w, 'gear_press');
    w.inventory.gears = 99;
    const paid: boolean[] = [];
    w.bus.on('npcUsed', (e) => paid.push(e.paid));
    for (let i = 0; i < 60 && w.enemies.inUse === 0; i++) {
      touch(w, f, w.tuning.npcs.useCooldownSteps);
      w.inventory.gears = 99;
    }
    const share = paid.filter((p) => !p).length / paid.length;
    expect(share).toBeGreaterThan(0.3);
    expect(paid.some((p) => p)).toBe(true);
  });

  it('Fortune Clock: a hint about the secret room, or a whisper', () => {
    const d = withNpc('fortune_clock', { payouts: [{ weight: 1, hint: true }] });
    const w = startRoom('FORTUNE', d);
    w.debugFixture('fortune_clock');
    const texts: string[] = [];
    w.bus.on('fortune', (e) => texts.push(e.text));
    w.inventory.gears = 10;
    touch(w, fixture(w, 'fortune_clock'), w.tuning.npcs.useCooldownSteps * 6);
    expect(texts.length).toBeGreaterThan(3);
    for (const t of texts) expect(t.length).toBeGreaterThan(5);
    expect(texts.some((t) => t.includes('hollow wall'))).toBe(true);
  });

  it('Shell Swap: follow the spark through a fair shuffle, pick its cup and win; pick another and lose', () => {
    for (const pickRight of [true, false]) {
      const w = startRoom(`CUPS${pickRight}`);
      w.debugFixture('shell_swap');
      const f = fixture(w, 'shell_swap');
      w.inventory.gears = 5;
      const results: boolean[] = [];
      w.bus.on('cupsResult', (e) => results.push(e.won));
      touch(w, f);
      expect(f.game?.phase).toBe('show');
      // Watch: the cup with the spark is followed by where it moves, not by its index.
      const g = f.game!;
      const start = g.slot[g.ball];
      let s = start!;
      for (const [a, b] of g.swaps) s = s === a ? b : s === b ? a : s;
      away(w);
      const n = w.tuning.npcs;
      step(w, n.cupShowSteps + n.cupSwaps * n.cupSwapSteps + 2);
      expect(f.game?.phase).toBe('pick');
      expect(f.game!.slot[g.ball]).toBe(s);
      const cup = pickRight ? g.ball : (g.ball + 1) % 3;
      const at = { x: 0, y: 0 };
      cupPosition(w, f, cup, at);
      touch(w, at);
      expect(results).toEqual([pickRight]);
      // The prize pops out of the cup.
      expect(w.pickups.items.some((p) => p.active)).toBe(pickRight);
      step(w, n.cupRevealSteps + 2);
      expect(f.game).toBe(null);
    }
  });
});

describe('secret rooms and lore notes (§15)', () => {
  it('secret rooms sometimes hold a beggar or a lore note', () => {
    let npc = 0;
    let note = 0;
    for (let s = 0; s < 60; s++) {
      const w = startRoom(`SECRET${s}`);
      const r = w.layout.rooms.find((x) => x.type === 'secret')!;
      w.debugGoto(r.index);
      if (w.fixtures.length) npc++;
      if (pickupsOf(w, 'lore_note')) note++;
    }
    expect(npc).toBeGreaterThan(0);
    expect(note).toBeGreaterThan(0);
  });

  it('a lore note shows a line not read before, and is kept with the run', () => {
    const w = startRoom('LORE');
    const read: string[] = [];
    w.bus.on('loreFound', (e) => read.push(e.id));
    for (let i = 0; i < 3; i++) {
      w.debugDrop('lore_note');
      for (const p of w.pickups.items) if (p.active) [p.x, p.y] = [w.player.x, w.player.y];
      step(w, 40);
    }
    expect(read.length).toBe(3);
    expect(new Set(read).size).toBe(3);
    expect(w.loreFound).toEqual(read);
  });
});
