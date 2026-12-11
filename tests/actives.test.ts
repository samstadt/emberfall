import { describe, expect, it } from 'vitest';
import { emptyFrame, PRESS_ACTIVE } from '../src/core/input';
import { chargeFraction, isReady } from '../src/systems/combat/actives';
import { arena, damageTaken, data, dummy, step } from './combatKit';
import { World } from '../src/systems/world';

const use = (w: World): void => step(w, 1, { ...emptyFrame(), pressed: PRESS_ACTIVE });

/** Leaves the current (cleared) room for a neighbour and comes back cleared. */
function clearRoomCycle(w: World): void {
  const e = w.spawnEnemy('dummy', w.player.x + 40, w.player.y, 0)!;
  w.roomState.cleared = false;
  w.roomState.rewarded = false;
  w.dealDamage(e, 1e6, 0, 0, 0);
  // Past the big-hit stop.
  step(w, 6);
}

describe('active items (§11–§12)', () => {
  it('room charges: one per cleared room, two for a boss room, overcharge lost', () => {
    const w = arena(['bell_of_waking']);
    const slot = w.inventory.active!;
    expect(slot.charge).toBe(3);
    use(w);
    expect(slot.charge).toBe(0);
    clearRoomCycle(w);
    expect(slot.charge).toBe(1);
    w.layout.bossIndex = w.roomIndex;
    clearRoomCycle(w);
    expect(slot.charge).toBe(3);
    clearRoomCycle(w);
    expect(slot.charge).toBe(3);
  });

  it("can't be used until charged, and says why", () => {
    const w = arena(['bell_of_waking']);
    use(w);
    const why: string[] = [];
    w.bus.on('activeFailed', (e) => why.push(e.reason));
    use(w);
    expect(why).toEqual(['charging']);
    expect(isReady(w, w.inventory.active!)).toBe(false);
  });

  it('timed charges refill over time; Oil Reservoir adds a room charge', () => {
    const w = arena(['spare_spring']);
    const slot = w.inventory.active!;
    use(w);
    expect(chargeFraction(w, slot)).toBeLessThan(0.01);
    step(w, 3 * w.hz);
    expect(isReady(w, slot)).toBe(true);
    const r = arena(['oil_reservoir', 'bell_of_waking']);
    use(r);
    clearRoomCycle(r);
    expect(r.inventory.active!.charge).toBe(2);
  });

  it('oil pickups: small adds 2, full fills; they stay on the floor when not needed', () => {
    const w = arena(['ferry_bell']);
    const slot = w.inventory.active!;
    expect(w.canUse(data.pickups.get('oil_small')!)).toBe(false);
    slot.charge = 0;
    w.debugDrop('oil_small');
    step(w, 40);
    expect(slot.charge).toBe(2);
    w.debugDrop('oil_full');
    step(w, 40);
    expect(slot.charge).toBe(12);
  });

  it('picking up a new active drops the old one on the pedestal, keeping its charge', () => {
    const w = arena(['bell_of_waking']);
    use(w);
    w.inventory.active!.charge = 1;
    const pd = w.addPedestal(w.player.x + 30, w.player.y, 'gear_reroller', 0);
    w.player.x = pd.x;
    step(w, 2);
    expect(w.inventory.active!.item.id).toBe('gear_reroller');
    expect(pd.itemId).toBe('bell_of_waking');
    expect(pd.charge).toBe(1);
    // Step off and back on: the bell comes back with its 1 charge.
    w.player.x -= 40;
    step(w, 2);
    w.player.x = pd.x;
    step(w, 2);
    expect(w.inventory.active!.item.id).toBe('bell_of_waking');
    expect(w.inventory.active!.charge).toBe(1);
  });

  it('Bell of Waking: stuns every enemy for 2 s and deals 10 damage', () => {
    const w = arena(['bell_of_waking']);
    const e = dummy(w, 40, 0, 50, 'drip');
    use(w);
    expect(damageTaken(e)).toBeCloseTo(10 * w.fixedDamageScale);
    const x = e.x;
    step(w, 100);
    expect(e.x).toBeCloseTo(x);
    step(w, 60);
    expect(e.x).not.toBeCloseTo(x);
  });

  it('Candle Snuffer: kills non-bosses below 25% and hurts bosses by 40', () => {
    const w = arena(['candle_snuffer']);
    const weak = dummy(w, 40, 0, 100);
    weak.hp = 20;
    const strong = dummy(w, 40, 20, 100);
    const bossId = [...data.enemies.values()].find((d) => d.boss)!.id;
    const boss = w.spawnEnemy(bossId, w.player.x - 40, w.player.y, 0)!;
    use(w);
    expect(weak.active).toBe(false);
    expect(strong.hp).toBe(100);
    expect(damageTaken(boss)).toBeCloseTo(40 * w.fixedDamageScale);
  });

  it('Gear Reroller: every pedestal gets a new item from its pool', () => {
    const w = arena(['gear_reroller']);
    const pd = w.addPedestal(w.player.x + 60, w.player.y, 'lodestone', 0, 'treasure');
    use(w);
    expect(pd.itemId).not.toBe('lodestone');
    expect(data.items.get(pd.itemId!)?.pools['treasure']).toBeGreaterThan(0);
  });

  it('Oil Flask: thrown ahead, bursts into a fire pool', () => {
    const w = arena(['oil_flask']);
    const e = dummy(w, 64, 0);
    w.player.facing = 2;
    use(w);
    step(w, 40);
    expect(w.areas.some((a) => a.kind === 'oil')).toBe(true);
    step(w, 60);
    expect(damageTaken(e)).toBeGreaterThan(0);
  });

  it('Tallow Pact: half a wax heart for +2 Damage points until the room changes', () => {
    const w = arena(['tallow_pact']);
    const dmg = w.stats.damage;
    const halves = w.player.health.waxHalves;
    use(w);
    expect(w.player.health.waxHalves).toBe(halves - 1);
    expect(w.stats.damage).toBeGreaterThan(dmg);
    use(w);
    expect(w.player.health.waxHalves).toBe(halves - 2);
    w.enterRoom(w.roomIndex, null);
    expect(w.stats.damage).toBeCloseTo(dmg);
  });

  it('Spare Spring: dashes 3 tiles, invulnerable, over pits', () => {
    const w = arena(['spare_spring']);
    w.god = false;
    w.player.facing = 2;
    const x = w.player.x;
    use(w);
    expect(w.player.invuln).toBeGreaterThan(0);
    step(w, 12);
    expect(w.player.x - x).toBeGreaterThan(2.5 * 16);
  });

  it('Glass Jar: captures enemy shots, a gear per 8', () => {
    const w = arena(['glass_jar']);
    const e = dummy(w, 60, 0);
    for (let i = 0; i < 10; i++) w.fireEnemyShot(e, Math.PI, 'slow', 'cyan');
    const gears = w.inventory.gears;
    use(w);
    expect(w.shots.inUse).toBe(0);
    expect(w.inventory.gears).toBe(gears + 1);
    expect(w.jarShots).toBe(2);
  });

  it('Blueprint keeps its charge (no consumables until Milestone 6)', () => {
    const w = arena(['blueprint']);
    const why: string[] = [];
    w.bus.on('activeFailed', (e) => why.push(e.reason));
    use(w);
    expect(why).toEqual(['nothing to change']);
    expect(isReady(w, w.inventory.active!)).toBe(true);
  });

  it('Ferry Bell and Pocket Sundial: teleport, only from a cleared room', () => {
    const w = new World({ seed: 'FERRYBEL', data });
    w.start();
    w.god = true;
    w.debugGive('ferry_bell');
    const from = w.roomIndex;
    use(w);
    expect(w.roomIndex).not.toBe(from);
    const to = w.currentRoom;
    expect(['ordinary', 'start']).not.toContain(to.type);
    // Pocket Sundial: back to the room before, with the health lost since then; gears stay as they are.
    w.debugGive('pocket_sundial');
    const hearts = w.player.health.totalHalves;
    w.roomState.cleared = true;
    w.inventory.gears = 50;
    w.player.health.damage(1);
    use(w);
    expect(w.roomIndex).toBe(from);
    expect(w.player.health.totalHalves).toBe(hearts);
    expect(w.inventory.gears).toBe(50);
    // An uncleared room blocks it.
    w.inventory.active!.charge = 99;
    w.roomState.cleared = false;
    const why: string[] = [];
    w.bus.on('activeFailed', (e) => why.push(e.reason));
    use(w);
    expect(why[0]).toContain('enemies');
  });
});
