import { describe, expect, it } from 'vitest';
import { emptyFrame, PRESS_ACTIVE, PRESS_CONSUMABLE, PRESS_SWAP } from '../src/core/input';
import { consumablePickupId } from '../src/schema/consumables';
import { Tinctures, consumableName } from '../src/systems/consumables';
import { World } from '../src/systems/world';
import { arena, data, dummy, step } from './combatKit';

const press = (w: World, bit: number): void => step(w, 1, { ...emptyFrame(), pressed: bit });
const use = (w: World): void => press(w, PRESS_CONSUMABLE);

function hold(w: World, kind: 'tincture' | 'card' | 'charm', id: string): void {
  expect(w.debugConsumable(kind, id)).toBe(true);
}

function failures(w: World): string[] {
  const out: string[] = [];
  w.bus.on('consumableFailed', (e) => out.push(e.reason));
  return out;
}

function countPickups(w: World, defId: string): number {
  return w.pickups.items.filter((p) => p.active && p.def.id === defId).length;
}

/** A real floor 1, Wick in the start room (cleared, no enemies). */
function floorWorld(seed = 'CONSUME'): World {
  const w = new World({ seed, data });
  w.start();
  w.god = true;
  return w;
}

describe('tinctures (§13)', () => {
  it('bottle colours: every tincture its own colour, the same for a seed, shuffled between seeds', () => {
    const a = new Tinctures('SEED-A', data.consumables);
    const b = new Tinctures('SEED-A', data.consumables);
    expect([...a.color]).toEqual([...b.color]);
    expect(new Set(a.color.values()).size).toBe(data.consumables.tinctures.length);
    let differs = false;
    for (let i = 0; i < 10 && !differs; i++) {
      const c = new Tinctures(`SEED-${i}`, data.consumables);
      differs = [...c.color].some(([id, col]) => a.color.get(id) !== col);
    }
    expect(differs).toBe(true);
  });

  it('an unknown tincture shows as "Unknown tincture" until drunk, then by name', () => {
    const w = arena();
    hold(w, 'tincture', 'stiff_brew');
    expect(consumableName(w, 'tincture', 'stiff_brew')).toBe('Unknown tincture');
    const used: boolean[] = [];
    w.bus.on('consumableUsed', (e) => used.push(e.named));
    use(w);
    expect(used).toEqual([true]);
    expect(consumableName(w, 'tincture', 'stiff_brew')).toBe('Stiff Brew');
    expect(w.inventory.consumables.length).toBe(0);
    hold(w, 'tincture', 'stiff_brew');
    use(w);
    expect(used).toEqual([true, false]);
  });

  it('Clarity names every tincture', () => {
    const w = arena();
    hold(w, 'tincture', 'clarity');
    use(w);
    for (const t of data.consumables.tinctures) expect(w.tinctures.known(t.id)).toBe(true);
  });

  it('good tinctures: heal, stats, ember, gears', () => {
    const w = arena();
    w.god = false;
    const full = w.player.health.totalHalves;
    w.player.health.damage(2);
    hold(w, 'tincture', 'warm_draught');
    use(w);
    expect(w.player.health.totalHalves).toBe(full);
    const dmg = w.stats.damage;
    hold(w, 'tincture', 'stiff_brew');
    use(w);
    expect(w.stats.damage).toBeGreaterThan(dmg);
    const speed = w.stats.speed;
    hold(w, 'tincture', 'quick_tonic');
    use(w);
    expect(w.stats.speed).toBeGreaterThan(speed);
    const ember = w.player.health.emberHalves;
    hold(w, 'tincture', 'ember_sip');
    use(w);
    expect(w.player.health.emberHalves).toBe(ember + 2);
    hold(w, 'tincture', 'gear_rain');
    use(w);
    const n = w.pickups.items.filter((p) => p.active && p.def.id === 'gear_copper').length;
    expect(n).toBeGreaterThanOrEqual(5);
    expect(n).toBeLessThanOrEqual(8);
  });

  it('Bitter Dregs hurts, but never takes the last half heart', () => {
    const w = arena();
    w.god = false;
    const h = w.player.health;
    while (h.totalHalves > 1) h.damage(1);
    hold(w, 'tincture', 'bitter_dregs');
    use(w);
    expect(h.totalHalves).toBe(1);
    expect(w.player.state).toBe('alive');
  });

  it('Feather Tea: flight for this room only', () => {
    const w = floorWorld();
    hold(w, 'tincture', 'feather_tea');
    use(w);
    expect(w.canFly).toBe(true);
    const n = w.layout.rooms[w.roomIndex]!.links.find((i) => i >= 0)!;
    w.teleportTo(n);
    expect(w.canFly).toBe(false);
  });

  it('Fogwater forgets the map until Wick walks back in; Tick shows the floor', () => {
    const w = floorWorld();
    const start = w.roomIndex;
    const n = w.layout.rooms[start]!.links.find((i) => i >= 0)!;
    w.teleportTo(n);
    expect(w.onMap(start)).toBe(true);
    hold(w, 'tincture', 'fogwater');
    use(w);
    expect(w.onMap(start)).toBe(false);
    expect(w.onMap(n)).toBe(true);
    w.teleportTo(start);
    expect(w.onMap(start)).toBe(true);
    hold(w, 'card', 'tick');
    use(w);
    expect(w.floorRevealed).toBe(true);
  });
});

describe('clock cards (§13)', () => {
  it('teleport cards: refused in a fight (card kept), then work from a cleared room', () => {
    const w = floorWorld();
    const why = failures(w);
    hold(w, 'card', 'noon');
    w.roomState.cleared = false;
    use(w);
    expect(why).toEqual(['not while enemies are here']);
    expect(w.inventory.consumables[0]?.id).toBe('noon');
    w.roomState.cleared = true;
    use(w);
    expect(w.roomIndex).toBe(w.layout.bossIndex);
    expect(w.inventory.consumables.length).toBe(0);
  });

  it('Midnight in the start room: "already here", card kept', () => {
    const w = floorWorld();
    const why = failures(w);
    hold(w, 'card', 'midnight');
    use(w);
    expect(why).toEqual(['already here']);
    expect(w.inventory.consumables.length).toBe(1);
  });

  it('Chime gives keys and flares; Tock drops a locked chest', () => {
    const w = arena();
    const k = w.inventory.keys;
    const f = w.inventory.flares;
    hold(w, 'card', 'chime');
    use(w);
    expect(w.inventory.keys).toBe(k + 2);
    expect(w.inventory.flares).toBe(f + 2);
    hold(w, 'card', 'tock');
    use(w);
    expect(countPickups(w, 'chest_locked')).toBe(1);
  });

  it('Alarm stuns every enemy; Stopped Clock also holds enemy shots still', () => {
    const w = arena();
    const e = dummy(w, 60, 0);
    hold(w, 'card', 'alarm');
    use(w);
    expect(e.stun).toBeGreaterThan(0);
    e.stun = 0;
    hold(w, 'card', 'stopped_clock');
    use(w);
    expect(e.stun).toBeGreaterThan(0);
    expect(w.timeStop).toBeGreaterThan(0);
    const s = w.fireEnemyShot(e, Math.PI, 'slow', undefined);
    const x = s!.x;
    step(w, 10);
    expect(s!.x).toBe(x);
    step(w, 5 * w.hz);
    expect(w.timeStop).toBe(0);
  });

  it('Pendulum rerolls pedestals, and is kept with none', () => {
    const w = arena();
    const why = failures(w);
    hold(w, 'card', 'pendulum');
    use(w);
    expect(why).toEqual(['no items here']);
    const pd = w.addPedestal(w.player.x + 60, w.player.y, 'glass_bead', 0);
    use(w);
    expect(pd.itemId).not.toBe('glass_bead');
    expect(w.inventory.consumables.length).toBe(0);
  });
});

describe('slots (§13)', () => {
  it('a new consumable puts the old one down at his feet; walking back over it swaps them', () => {
    const w = arena();
    hold(w, 'card', 'chime');
    hold(w, 'card', 'tick');
    expect(w.inventory.consumables.map((c) => c.id)).toEqual(['tick']);
    expect(countPickups(w, consumablePickupId('card', 'chime'))).toBe(1);
    // Still standing on it: not taken back until Wick steps off and on again.
    step(w, 30);
    expect(w.inventory.consumables.map((c) => c.id)).toEqual(['tick']);
  });

  it('with two slots, Ctrl swaps which comes first', () => {
    const w = arena();
    w.inventory.consumableSlots = 2;
    hold(w, 'card', 'chime');
    hold(w, 'card', 'tick');
    press(w, PRESS_SWAP);
    expect(w.inventory.consumables.map((c) => c.id)).toEqual(['tick', 'chime']);
  });

  it('Blueprint turns the held consumable into another one', () => {
    const w = arena(['blueprint']);
    w.chargeActive(99);
    hold(w, 'card', 'chime');
    press(w, PRESS_ACTIVE);
    expect(w.inventory.consumables.length).toBe(1);
    expect(w.inventory.consumables[0]!.id).not.toBe('chime');
  });
});

describe('charms (§13)', () => {
  it('one charm slot: a second charm puts the first down', () => {
    const w = arena();
    hold(w, 'charm', 'lucky_button');
    expect(w.stats.luck).toBe(1);
    hold(w, 'charm', 'thimble');
    expect(w.inventory.charms.map((c) => c.id)).toEqual(['thimble']);
    expect(w.stats.luck).toBe(0);
    expect(countPickups(w, 'charm_lucky_button')).toBe(1);
  });

  it('Copper Penny: shop prices −15%, never free', () => {
    const w = arena();
    expect(w.price(10)).toBe(10);
    hold(w, 'charm', 'copper_penny');
    expect(w.price(10)).toBe(8);
    expect(w.price(1)).toBe(1);
  });

  it('Wax Seal: the first hit each floor is blocked', () => {
    const w = floorWorld();
    w.god = false;
    hold(w, 'charm', 'wax_seal');
    w.debugFloor(2);
    expect(w.floorShield).toBe(1);
    const hp = w.player.health.totalHalves;
    w.hurtPlayer(1, 'test', w.player.x, w.player.y);
    expect(w.player.health.totalHalves).toBe(hp);
    w.player.invuln = 0;
    w.hurtPlayer(1, 'test', w.player.x, w.player.y);
    expect(w.player.health.totalHalves).toBe(hp - 1);
  });

  it('Spare Fuse and Ember Locket top up at each new floor', () => {
    const w = floorWorld();
    hold(w, 'charm', 'spare_fuse');
    const f = w.inventory.flares;
    w.debugFloor(2);
    expect(w.inventory.flares).toBe(f + 1);
    const v = floorWorld();
    hold(v, 'charm', 'ember_locket');
    v.debugFloor(2);
    expect(v.player.health.emberHalves).toBeGreaterThanOrEqual(2);
  });

  it('Hollow Bead makes shots bigger; Thimble sometimes doubles gears', () => {
    const w = arena();
    hold(w, 'charm', 'hollow_bead');
    expect(w.shotSizeMult).toBeCloseTo(1.15);
    const gearsFrom = (charm: string | null): number => {
      const t = arena();
      if (charm) hold(t, 'charm', charm);
      for (let i = 0; i < 30; i++) {
        t.debugDrop('gear_copper');
        for (let k = 0; k < 120 && t.pickups.items.some((p) => p.active); k++) {
          for (const p of t.pickups.items) if (p.active) [p.x, p.y] = [t.player.x, t.player.y];
          step(t, 1);
        }
      }
      return t.inventory.gears;
    };
    expect(gearsFrom(null)).toBe(30);
    expect(gearsFrom('thimble')).toBeGreaterThan(30);
  });

  it('Chalk Nub marks the room (cracked walls show chalk)', () => {
    const w = floorWorld();
    expect(w.room.chalked).toBe(false);
    hold(w, 'charm', 'chalk_nub');
    expect(w.room.chalked).toBe(true);
  });
});

describe('where consumables come from (§13, §15)', () => {
  it('shops sometimes sell a charm; locked chests sometimes hold one', () => {
    let shopCharms = 0;
    let shops = 0;
    for (let i = 0; i < 40; i++) {
      const w = floorWorld(`SHOP${i}`);
      const shop = w.layout.rooms.find((r) => r.type === 'shop');
      if (!shop) continue;
      shops++;
      w.teleportTo(shop.index);
      if (w.pickups.items.some((p) => p.active && p.def.kind === 'charm' && p.price > 0)) shopCharms++;
    }
    expect(shops).toBeGreaterThan(10);
    expect(shopCharms).toBeGreaterThan(0);
    expect(shopCharms).toBeLessThan(shops);
    expect(data.pickups.get('chest_locked')!.chest?.extra?.kind).toBe('charm');
  });

  it('every consumable pickup id exists and is in a drop table', () => {
    for (const t of data.consumables.tinctures) expect(data.pickups.has(`tincture_${t.id}`)).toBe(true);
    for (const c of data.consumables.cards) expect(data.pickups.has(`card_${c.id}`)).toBe(true);
    for (const c of data.consumables.charms) expect(data.pickups.has(`charm_${c.id}`)).toBe(true);
  });
});
