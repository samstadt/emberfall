import { describe, expect, it } from 'vitest';
import type { GameData } from '../src/schema';
import {
  alcoveChance,
  bargainContainers,
  bargainLabel,
  bargainPrice,
  graceLight,
} from '../src/systems/alcoves';
import { pickOmen } from '../src/systems/omens';
import { World } from '../src/systems/world';
import { data, step } from './combatKit';

type Tuning = GameData['tuning'];

function tuned(change: (t: Tuning) => void): GameData {
  const t = JSON.parse(JSON.stringify(data.tuning)) as Tuning;
  change(t);
  return { ...data, tuning: t };
}

function run(seed = 'ALCOVE', d: GameData = data, floor = 1): World {
  const w = new World({ seed, data: d });
  w.start();
  w.god = true;
  w.debugOmen = null;
  if (floor > 1) w.debugFloor(floor);
  w.cutscene = null;
  return w;
}

/** Into the boss room, past the name card, and the boss beaten. */
function beatBoss(w: World): void {
  w.debugGoto(w.layout.bossIndex);
  w.cutscene = null;
  step(w, 2);
  w.debugKillAll();
  step(w, 3);
  w.cutscene = null;
}

/** Walks Wick onto a pedestal (stepping on from beside it). */
function takePedestal(w: World, pd: { x: number; y: number }): void {
  w.player.x = pd.x;
  w.player.y = pd.y + 30;
  step(w, 1);
  w.player.x = pd.x;
  w.player.y = pd.y;
  step(w, 2);
}

/** A floor-2 run standing in a fresh Alcove. */
function inAlcove(seed = 'CHAPEL', d: GameData = data): World {
  const w = run(seed, d, 2);
  beatBoss(w);
  if (!w.layout.rooms.some((r) => r.type === 'alcove')) w.debugAlcove();
  const a = w.layout.rooms.find((r) => r.type === 'alcove')!;
  w.debugGoto(a.index);
  step(w, 2);
  return w;
}

describe('Alcove chance (§16)', () => {
  it('follows the formula, and the HUD number is the one rolled', () => {
    const w = run('CHANCE');
    const t = w.tuning.alcoves;
    expect(alcoveChance(w)).toBe(0); // never on floor 1
    w.debugFloor(2);
    // Base, plus the hitless-boss and hitless-floor bonuses until Wick is hit.
    expect(alcoveChance(w)).toBeCloseTo(t.base + t.hitlessBoss + t.hitlessFloor);
    w.floorHits = 1;
    expect(alcoveChance(w)).toBeCloseTo(t.base + t.hitlessBoss);
    w.bossHit = true;
    expect(alcoveChance(w)).toBeCloseTo(t.base);
    w.alcoveMisses = 2;
    expect(alcoveChance(w)).toBeCloseTo(t.base + 2 * t.perMissedFloor);
    w.debugGive('alcove_seal');
    expect(alcoveChance(w)).toBeCloseTo(t.base + 2 * t.perMissedFloor + 0.2);
    w.debugConsumable('charm', 'tarnished_bell');
    expect(alcoveChance(w)).toBeCloseTo(t.base + 2 * t.perMissedFloor + 0.28);
    w.alcovePenalty = 0.1;
    expect(alcoveChance(w)).toBeCloseTo(t.base + 2 * t.perMissedFloor + 0.18);
    w.alcoveMisses = 9;
    expect(alcoveChance(w)).toBe(t.cap);
    // The roll uses exactly that number.
    const rolled: number[] = [];
    w.bus.on('alcoveRolled', (e) => rolled.push(e.chance));
    w.floorHits = 0;
    w.bossHit = false;
    w.alcoveMisses = 0;
    w.alcovePenalty = 0;
    const shown = alcoveChance(w);
    beatBoss(w);
    expect(rolled).toEqual([shown]);
    expect(alcoveChance(w)).toBe(0); // rolled for this floor
  });

  it('a hit in the boss fight loses the hitless-boss bonus; a miss raises the next floor', () => {
    const w = run(
      'MISS',
      tuned((t) => (t.alcoves.base = -1)),
      2,
    );
    w.debugGoto(w.layout.bossIndex);
    w.cutscene = null;
    w.god = false;
    w.player.invuln = 0;
    w.hurtPlayer(1, 'test', w.player.x, w.player.y);
    expect(w.bossHit).toBe(true);
    expect(w.floorHits).toBe(1);
    w.god = true;
    w.debugKillAll();
    step(w, 30);
    expect(w.alcoveMisses).toBe(1);
    expect(w.layout.rooms.some((r) => r.type === 'alcove')).toBe(false);
  });

  it('when it comes up, a door to the Alcove opens in the boss room', () => {
    const w = run(
      'OPEN',
      tuned((t) => {
        t.alcoves.base = 1;
        t.alcoves.cap = 1;
      }),
      2,
    );
    beatBoss(w);
    const a = w.layout.rooms.find((r) => r.type === 'alcove');
    expect(a).toBeDefined();
    expect(w.layout.rooms[w.layout.bossIndex]!.links).toContain(a!.index);
    expect(w.room.doors.some((d) => d.style === 'alcove')).toBe(true);
    expect(w.alcoveMisses).toBe(0);
  });
});

describe('inside the Alcove (§16)', () => {
  it('a Bargain pedestal and a Grace pedestal, from their pools', () => {
    const w = inAlcove();
    const b = w.pedestals.find((p) => p.alcove === 'bargain')!;
    const g = w.pedestals.find((p) => p.alcove === 'grace')!;
    expect(data.items.get(b.itemId!)!.pools['bargain']).toBeGreaterThan(0);
    expect(data.items.get(g.itemId!)!.pools['grace']).toBeGreaterThan(0);
  });

  it('Bargain cost: 1 wax container for Quality 0–2, 2 for 3–4; 3 ember hearts per container without wax', () => {
    const w = inAlcove();
    const q = (n: number) => [...data.items.values()].find((i) => i.quality === n)!;
    expect(bargainContainers(w, q(2))).toBe(1);
    expect(bargainContainers(w, q(3))).toBe(2);
    const h = w.player.health;
    expect(bargainPrice(w, q(2))).toEqual({ containers: 1, emberHalves: 0 });
    while (h.waxContainers > 1) h.removeContainer();
    // One container left, and it can't be the last of his health: no ember, no deal.
    expect(bargainPrice(w, q(2))).toBe(null);
    h.addEmber(6);
    expect(bargainPrice(w, q(2))).toEqual({ containers: 1, emberHalves: 0 });
    // Quality 3: the last container plus 3 ember hearts, which would leave nothing...
    expect(bargainPrice(w, q(3))).toBe(null);
    // ...but with one more ember heart there's something left.
    h.addEmber(2);
    expect(bargainPrice(w, q(3))).toEqual({ containers: 1, emberHalves: 6 });
  });

  it('the Bargain label shows the price as Wick would pay it: hearts, ember, or both', () => {
    const w = inAlcove();
    const q = (n: number) => [...data.items.values()].find((i) => i.quality === n)!;
    const h = w.player.health;
    expect(bargainLabel(w, q(2))).toBe('-1 HEART');
    expect(bargainLabel(w, q(3))).toBe('-2 HEARTS');
    while (h.waxContainers > 1) h.removeContainer();
    expect(bargainLabel(w, q(3))).toBe('-1 HEART -3 EMBER');
    h.removeContainer();
    expect(bargainLabel(w, q(2))).toBe('-3 EMBER');
    expect(bargainLabel(w, q(3))).toBe('-6 EMBER');
  });

  it('taking the Bargain costs health, adds Debt, and the Grace crumbles', () => {
    const w = inAlcove();
    const b = w.pedestals.find((p) => p.alcove === 'bargain')!;
    const g = w.pedestals.find((p) => p.alcove === 'grace')!;
    const item = data.items.get(b.itemId!)!;
    const containers = w.player.health.waxContainers;
    takePedestal(w, b);
    expect(w.inventory.has(item.id)).toBe(true);
    expect(w.player.health.waxContainers).toBe(containers - bargainContainers(w, item));
    expect(g.itemId).toBe(null);
    expect([w.debt, w.grace]).toEqual([1, 0]);
  });

  it('taking the Grace is free, adds Grace, and the Bargain crumbles', () => {
    const w = inAlcove('GRACE');
    const b = w.pedestals.find((p) => p.alcove === 'bargain')!;
    const g = w.pedestals.find((p) => p.alcove === 'grace')!;
    const hp = w.player.health.totalHalves;
    takePedestal(w, g);
    expect(w.player.health.totalHalves).toBe(hp);
    expect(b.itemId).toBe(null);
    expect([w.debt, w.grace]).toEqual([0, 1]);
  });

  it("a Bargain Wick can't pay for stays put", () => {
    const w = inAlcove('BROKE');
    const h = w.player.health;
    while (h.waxContainers > 1) h.removeContainer();
    const b = w.pedestals.find((p) => p.alcove === 'bargain')!;
    const id = b.itemId;
    const refused: number[] = [];
    w.bus.on('bargainRefused', (e) => refused.push(e.x));
    takePedestal(w, b);
    expect(refused.length).toBe(1);
    expect(b.itemId).toBe(id);
    expect(h.waxContainers).toBe(1);
  });

  it('shooting the Grace light twice can swap its item for a secret one (here at 100%)', () => {
    const d = tuned((t) => (t.alcoves.graceSecretChance = 1));
    const w = inAlcove('LIGHT', d);
    const g = w.pedestals.find((p) => p.alcove === 'grace')!;
    const before = g.itemId;
    const l = graceLight(w, g);
    // Fire straight up at it from below.
    for (let i = 0; i < 2; i++) {
      w.player.x = l.x;
      w.player.y = l.y + 40;
      for (let k = 0; k < 40 && (g.lightHits ?? 0) <= i; k++)
        step(w, 1, { moveX: 0, moveY: 0, shoot: 1, pressed: 0 });
      step(w, 30);
    }
    expect(g.lightHits).toBe(2);
    expect(g.itemId).not.toBe(before);
    expect(data.items.get(g.itemId!)!.pools['secret']).toBeGreaterThan(0);
  });
});

describe('omens (§17)', () => {
  it('about 1 floor in 5 from floor 2, none on floor 1; Doubled Floor only on odd floors', () => {
    let n = 0;
    let total = 0;
    const w = run('OMENS');
    for (let s = 0; s < 400; s++) {
      expect(pickOmen(Object.assign(Object.create(w), { seed: `S${s}` }), 1)).toBe(null);
      for (let f = 2; f <= 8; f++) {
        const o = pickOmen(Object.assign(Object.create(w), { seed: `S${s}` }), f);
        total++;
        if (o) n++;
        if (o?.id === 'doubled_floor') expect(f % 2).toBe(1);
      }
    }
    expect(n / total).toBeGreaterThan(0.15);
    expect(n / total).toBeLessThan(0.25);
  });

  it('the floor card names the omen', () => {
    const w = run('CARD');
    w.debugOmen = data.omens.find((o) => o.id === 'gloom')!;
    const names: string[] = [];
    w.bus.on('floorStarted', (e) => names.push(e.omen));
    w.debugFloor(3);
    expect(names).toEqual(['Gloom']);
    expect(w.omen?.id).toBe('gloom');
  });

  it('Doubled Floor: more rooms, the mini-boss then the next floor’s boss, two rewards, and a floor skipped', () => {
    const plain = run('DOUBLE', data, 3).layout.rooms.length;
    const w = run('DOUBLE');
    w.debugOmen = data.omens.find((o) => o.id === 'doubled_floor')!;
    w.debugFloor(3);
    expect(w.layout.rooms.length).toBeGreaterThan(plain);
    w.debugGoto(w.layout.bossIndex);
    w.cutscene = null;
    step(w, 2);
    const first = w.enemies.items.find((e) => e.active && e.def.boss)!.def.id;
    w.debugKillAll();
    step(w, 3);
    w.cutscene = null;
    const second = w.enemies.items.find((e) => e.active && e.def.boss);
    expect(second).toBeDefined();
    expect(second!.def.id).not.toBe(first);
    expect(w.room.doorsOpen).toBe(false);
    expect(w.pedestals.length).toBe(1);
    w.debugKillAll();
    step(w, 3);
    expect(w.pedestals.length).toBe(2);
    step(w, w.tuning.rooms.trapdoorDelaySteps + 5);
    const t = w.room.trapdoor!;
    w.player.x = w.room.tile * 2;
    w.player.y = w.room.tile * 2;
    step(w, 1);
    w.player.x = (t.tx + 0.5) * w.room.tile;
    w.player.y = (t.ty + 0.5) * w.room.tile;
    step(w, 2);
    expect(w.floor).toBe(5);
  });

  it('Doubled Floor: the second reward stands beside the first, not on it', () => {
    const w = run('DOUBLE');
    w.debugOmen = data.omens.find((o) => o.id === 'doubled_floor')!;
    w.debugFloor(3);
    w.debugGoto(w.layout.bossIndex);
    w.cutscene = null;
    step(w, 2);
    w.debugKillAll();
    step(w, 3);
    w.cutscene = null;
    w.debugKillAll();
    step(w, 3);
    const [a, b] = w.pedestals;
    expect(a!.itemId && b!.itemId).toBeTruthy();
    expect(Math.hypot(a!.x - b!.x, a!.y - b!.y)).toBeGreaterThanOrEqual(w.room.tile);
  });

  it('Doubled Floor: dying to the second boss with Second Wick, the second boss is still there', () => {
    const w = run('DOUBLE');
    w.debugOmen = data.omens.find((o) => o.id === 'doubled_floor')!;
    w.debugFloor(3);
    const n = w.currentRoom.links.find((i) => i >= 0)!;
    w.debugGoto(n);
    w.debugKillAll();
    step(w, 3);
    w.debugGoto(w.layout.bossIndex);
    w.cutscene = null;
    step(w, 2);
    w.debugKillAll();
    step(w, 3);
    w.cutscene = null;
    const second = w.enemies.items.find((e) => e.active && e.def.boss)!.def.id;
    w.debugGive('second_wick');
    w.god = false;
    w.killPlayer('test');
    step(w, w.tuning.player.deathSteps + 2);
    expect(w.roomIndex).not.toBe(w.layout.bossIndex);
    w.god = true;
    w.debugGoto(w.layout.bossIndex);
    w.cutscene = null;
    step(w, 2);
    expect(w.enemies.items.filter((e) => e.active && e.def.boss).map((e) => e.def.id)).toEqual([second]);
    // Beating it pays its one reward: two item pedestals in all, not three.
    w.debugKillAll();
    step(w, 3);
    w.cutscene = null;
    expect(w.enemies.items.some((e) => e.active && e.def.boss)).toBe(false);
    expect(w.pedestals.filter((p) => p.itemId).length).toBe(2);
  });

  it('Restless Doors: a door sometimes leads to another room next door, never the boss room', () => {
    const d = tuned((t) => (t.omens.restlessChance = 1));
    let redirected = 0;
    for (let s = 0; s < 20; s++) {
      const w = run(`RESTLESS${s}`, d);
      w.debugOmen = d.omens.find((o) => o.id === 'restless_doors')!;
      w.debugFloor(2);
      w.cutscene = null;
      const fr = w.currentRoom;
      const open = w.room.doors.filter((x) => !x.locked);
      if (open.length < 2) continue;
      const door = open[0]!;
      const meant = fr.links[door.slot]!;
      const moves: number[] = [];
      w.bus.on('omenRedirect', (e) => moves.push(e.to));
      // Walk out through the door.
      const T = w.room.tile;
      const tile = w.room.slotTile(door.slot);
      w.player.x = (tile.tx + 0.5) * T;
      w.player.y = (tile.ty + 0.5) * T;
      const dx = door.side === 'E' ? 1 : door.side === 'W' ? -1 : 0;
      const dy = door.side === 'S' ? 1 : door.side === 'N' ? -1 : 0;
      step(w, 3, { moveX: dx, moveY: dy, shoot: 0, pressed: 0 });
      if (moves.length) {
        redirected++;
        expect(w.roomIndex).not.toBe(meant);
        expect(w.roomIndex).not.toBe(w.layout.bossIndex);
      }
    }
    expect(redirected).toBeGreaterThan(0);
  });
});

describe('extra lives (§12)', () => {
  it('Second Wick: back in the previous room with 2 wax hearts, used up', () => {
    const w = run('WICK', data, 2);
    w.debugGive('second_wick');
    const start = w.roomIndex;
    const n = w.currentRoom.links.find((i) => i >= 0 && w.layout.rooms[i]!.type === 'ordinary')!;
    w.debugGoto(n);
    w.cutscene = null;
    w.god = false;
    w.killPlayer('test');
    step(w, w.tuning.player.deathSteps + 2);
    w.cutscene = null;
    expect(w.over).toBe(false);
    expect(w.player.state).toBe('alive');
    expect(w.roomIndex).toBe(start);
    expect(w.player.health.waxHalves).toBeGreaterThanOrEqual(4);
    expect(w.inventory.has('second_wick')).toBe(false);
  });

  it('Spare Ember: up where he fell with an ember heart, and every enemy takes 50', () => {
    const w = run('EMBER', data, 2);
    w.debugGive('spare_ember');
    w.debugSpawn('bellhop', 2);
    const e = w.enemies.items.find((x) => x.active)!;
    e.hp = e.maxHp = 500;
    const room = w.roomIndex;
    w.god = false;
    const h = w.player.health;
    while (h.totalHalves > 0) h.damage(1);
    w.killPlayer('test');
    step(w, w.tuning.player.deathSteps + 2);
    expect(w.over).toBe(false);
    expect(w.roomIndex).toBe(room);
    expect(h.emberHalves).toBe(2);
    expect(e.hp).toBeLessThanOrEqual(450);
    expect(w.inventory.has('spare_ember')).toBe(false);
  });

  it('Spare Ember with every heart slot taken still leaves Wick an ember heart', () => {
    const w = run('EMBER', data, 2);
    w.debugGive('spare_ember');
    const h = w.player.health;
    while (h.addContainer(false));
    expect(h.isFull).toBe(true);
    w.god = false;
    while (h.totalHalves > 0) h.damage(1);
    w.killPlayer('test');
    step(w, w.tuning.player.deathSteps + 2);
    expect(w.over).toBe(false);
    expect(h.emberHalves).toBe(w.tuning.extraLives.spareEmberHalves);
    expect(h.isDead).toBe(false);
  });

  it('both are in the pools as §12 says', () => {
    expect(Object.keys(data.items.get('second_wick')!.pools).sort()).toEqual(['grace', 'secret', 'treasure']);
    expect(Object.keys(data.items.get('spare_ember')!.pools).sort()).toEqual(['bargain', 'secret']);
  });
});
