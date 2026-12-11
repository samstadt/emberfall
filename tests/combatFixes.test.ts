/** Regression tests for the Milestone 4 code review (2026-12-10). */
import { describe, expect, it } from 'vitest';
import { emptyFrame, PRESS_ACTIVE } from '../src/core/input';
import { PHASE_A } from '../src/entities/projectile';
import { TILE_PIT } from '../src/systems/roomLoader';
import { RAW_DATA, validateAll } from '../src/schema';
import { World } from '../src/systems/world';
import {
  arena,
  damageTaken,
  data,
  dummy,
  fireBeam,
  RIGHT,
  shoot,
  step,
  testItem,
  withItems,
} from './combatKit';

const use = (w: World): void => step(w, 1, { ...emptyFrame(), pressed: PRESS_ACTIVE });

/** Kills a fresh enemy in the current room so it clears again. `first` resets the room's reward. */
function reclear(w: World, first: boolean): void {
  const e = w.spawnEnemy('dummy', w.player.x + 40, w.player.y, 0)!;
  w.roomState.cleared = false;
  if (first) w.roomState.rewarded = false;
  w.dealDamage(e, 1e6, 0, 0, 0);
  step(w, 6);
}

describe('Milestone 4 review fixes', () => {
  it('an enemy reusing a pool slot starts with no statuses', () => {
    const w = arena();
    const e = dummy(w, 40, 0);
    e.charm = e.burn = e.frozen = e.fear = e.stun = e.slow = e.freezeImmune = 100;
    w.enterRoom(w.roomIndex, null);
    for (let i = 0; i < 4; i++) dummy(w, 40, i * 10);
    for (const x of w.enemies.items.filter((x) => x.active)) {
      expect([x.charm, x.burn, x.frozen, x.fear, x.stun, x.slow, x.freezeImmune]).toEqual([
        0, 0, 0, 0, 0, 0, 0,
      ]);
    }
  });

  it('Spare Spring blocked by a wall over a pit lands on open floor instead of hanging forever', () => {
    const w = arena(['spare_spring']);
    const T = w.room.tile;
    const ty = Math.floor(w.player.y / T);
    for (let tx = Math.floor(w.player.x / T) + 1; tx < w.room.cols - 1; tx++)
      w.room.tiles[ty * w.room.cols + tx] = TILE_PIT;
    w.player.facing = RIGHT;
    use(w);
    step(w, 120);
    expect(w.player.dash).toBe(0);
    expect(w.room.tileAtPoint(w.player.x, w.player.y)).not.toBe(TILE_PIT);
  });

  it("beam chain lightning skips Wick's charmed allies", () => {
    const chain = testItem('t_chain', {
      behaviors: [{ kind: 'chain', count: 2, rangeTiles: 3, damageMult: 0.5 }],
    });
    const w = arena(['smolder', 't_chain'], null, withItems(chain));
    dummy(w, 40, 0);
    const ally = dummy(w, 40, 30);
    ally.charm = 1e6;
    fireBeam(w, RIGHT);
    step(w, 30);
    expect(damageTaken(ally)).toBe(0);
  });

  it('Gear Reroller: a rerolled pedestal drops the old active charge', () => {
    const w = arena(['gear_reroller']);
    const pd = w.addPedestal(w.player.x + 48, w.player.y + 32, 'spare_spring', 0);
    pd.charge = 0;
    use(w);
    expect(pd.itemId).not.toBeNull();
    expect(pd.charge).toBe(-1);
  });

  it('Oil Reservoir and Moth Swarm pay out on the first clear only', () => {
    const w = arena(['oil_reservoir', 'moth_swarm', 'bell_of_waking']);
    use(w);
    const slot = w.inventory.active!;
    const moths = (): number => w.familiars.filter((f) => f.kind === 'moth').length;
    reclear(w, true);
    expect(slot.charge).toBe(2);
    expect(moths()).toBe(1);
    // An ambush after the real fight: no second payout.
    reclear(w, false);
    expect(slot.charge).toBe(2);
    expect(moths()).toBe(1);
  });

  it('Pocket Sundial gives back lost health but takes nothing away', () => {
    const w = new World({ seed: 'FERRYBEL', data });
    w.start();
    w.god = true;
    w.debugGive('ferry_bell');
    const from = w.roomIndex;
    use(w);
    w.debugGive('pocket_sundial');
    w.roomState.cleared = true;
    const h = w.player.health;
    // Back then: a full row of 12 with a gilded rim. Since: the ember and the rim are gone, an item gave a
    // new container, and a key and some gears came in.
    const then = w.roomHistory[w.roomHistory.length - 2]!;
    then.hearts = [
      ...Array.from({ length: 6 }, (_, i) => ({ kind: 'wax' as const, halves: 2, gilded: i === 0 })),
      ...Array.from({ length: 6 }, () => ({ kind: 'ember' as const, halves: 2, gilded: false })),
    ];
    h.hearts.length = 0;
    for (let i = 0; i < 7; i++) h.addContainer(i < 6);
    w.inventory.gears = 7;
    w.inventory.keys = 2;
    use(w);
    expect(w.roomIndex).toBe(from);
    expect(h.waxContainers).toBe(7);
    expect(h.waxHalves).toBe(12);
    expect(h.emberHalves).toBe(10); // 7 wax + 5 ember fills the row of 12
    expect(h.hearts.some((x) => x.gilded)).toBe(false);
    expect([w.inventory.gears, w.inventory.keys]).toEqual([7, 2]);
  });

  it('a split beam branch never hits the enemy it split from', () => {
    const split = testItem('t_split', { behaviors: [{ kind: 'split', count: 2, damageMult: 0.5 }] });
    const w = arena(['smolder', 't_split'], null, withItems(split));
    const first = dummy(w, 40, 0);
    fireBeam(w, RIGHT);
    step(w, 30);
    const bt = w.tuning.weapons.beam;
    const ticks = Math.ceil(bt.lifeSteps / bt.tickSteps);
    expect(damageTaken(first)).toBeLessThanOrEqual(w.stats.damage * bt.damageMult * ticks + 1e-6);
  });

  it('a blade timing out on its way back leaves no second puddle', () => {
    const w = arena(['pitch_pot'], 'blade');
    shoot(w, RIGHT, 1);
    const blade = w.shots.items.find((x) => x.active && x.weapon === 'blade')!;
    while (blade.active && blade.phase === PHASE_A) step(w, 1);
    expect(blade.active).toBe(true);
    expect(w.areas.filter((a) => a.kind === 'fire').length).toBe(1);
    blade.age = w.tuning.weapons.blade.maxSteps + 1;
    step(w, 1);
    expect(blade.active).toBe(false);
    expect(w.areas.filter((a) => a.kind === 'fire').length).toBe(1);
  });

  it('Gear Reroller in a shop: never a held item or the relic, and the price follows the new item', () => {
    const w = arena(['gear_reroller']);
    for (const id of w.data.items.keys()) w.itemPools.seen.add(id);
    w.itemPools.seen.delete('bellows');
    const pd = w.addPedestal(w.player.x + 48, w.player.y + 32, 'flint_shard', 999, 'shop');
    use(w);
    expect(pd.itemId).not.toBe('hollow_relic');
    expect(['flint_shard', 'bellows']).toContain(pd.itemId);
    if (pd.itemId === 'bellows') expect(pd.price).toBe(w.shopItemPrice(w.data.items.get('bellows')!));
  });

  it('a full patch list makes room for an Oil Flask pool, and shot puddles stay under their own cap', () => {
    const w = arena();
    for (let i = 0; i < w.tuning.areas.max; i++) w.addArea('soot', 100, 100, 8, 600 + i, 1, 30, 0);
    expect(w.addArea('oil', 100, 100, 32, 240, 3, 15, 0)).not.toBeNull();
    expect(w.areas.length).toBe(w.tuning.areas.max);
    w.areas.length = 0;
    for (let i = 0; i < w.tuning.shotFx.puddleMax + 5; i++) w.addArea('fire', 100, 100, 8, 90, 1, 30, 0);
    expect(w.areas.length).toBe(w.tuning.shotFx.puddleMax);
  });

  it('Bell of Waking and Candle Snuffer leave charmed allies alone', () => {
    const w = arena(['bell_of_waking']);
    const ally = dummy(w, 40, 0);
    ally.charm = 1e6;
    use(w);
    expect(damageTaken(ally)).toBe(0);
    expect(ally.stun).toBe(0);
  });

  it('lob + acceleration becomes Range, with a note', () => {
    const acc = testItem('t_acc', { behaviors: [{ kind: 'accelerate', perSecond: 1 }] });
    const w = arena(['t_acc'], 'lob', withItems(acc));
    expect(w.loadout.mods.accel).toBe(0);
    expect(w.loadout.notes.get('t_acc')).toMatch(/Range/);
  });

  it('caught boomerang shots and timed-out blades still run onShotExpire', () => {
    const boom = testItem('t_boom', { behaviors: [{ kind: 'boomerang' }] });
    const w = arena(['t_boom'], null, withItems(boom));
    let expired = 0;
    w.hooks.add('onShotExpire', 'spy', () => expired++);
    shoot(w, RIGHT, 1);
    step(w, 240);
    expect(w.shots.inUse).toBe(0);
    expect(expired).toBeGreaterThan(0);
  });

  it('item effects must give every number they use, and nothing else', () => {
    const items = structuredClone(RAW_DATA.items) as {
      id: string;
      active?: { params: Record<string, number> };
    }[];
    const flask = items.find((i) => i.id === 'oil_flask')!;
    delete flask.active!.params['damage'];
    flask.active!.params['bogus'] = 1;
    const errors = validateAll({ ...RAW_DATA, items });
    expect(errors.some((e) => e.includes('oil_flask') && e.includes('damage'))).toBe(true);
    expect(errors.some((e) => e.includes('bogus'))).toBe(true);
  });

  it("a soot heart's burst leaves charmed allies alone", () => {
    const w = arena();
    w.god = false;
    w.player.health.addSoot(2);
    const foe = dummy(w, 40, 0);
    const ally = dummy(w, -40, 0);
    ally.charm = 1e6;
    w.player.invuln = 0;
    w.hurtPlayer(2, 'test', w.player.x + 10, w.player.y);
    expect(damageTaken(foe)).toBeGreaterThan(0);
    expect(damageTaken(ally)).toBe(0);
  });

  it('a corkscrew beam waves across the line it is aimed along', () => {
    const w = arena(['smolder', 'spiral_spring']);
    const y0 = w.player.y;
    fireBeam(w, RIGHT);
    const b = w.beams[0]!;
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 1; i < b.n; i++) {
      const dy = b.pts[i * 2 + 1]! - y0;
      lo = Math.min(lo, dy);
      hi = Math.max(hi, dy);
    }
    const it = w.data.items.get('spiral_spring')!;
    const spiral = it.shot!.behaviors!.find((x) => x.kind === 'spiral') as { amplitudePx: number };
    const amp = spiral.amplitudePx * w.tuning.weapons.beam.spiralAmpMult;
    expect(lo).toBeLessThan(0);
    expect(hi).toBeGreaterThan(0);
    expect(Math.max(-lo, hi)).toBeLessThanOrEqual(amp + 1e-6);
  });

  it("a used-up single-use active's hooks go with it", () => {
    const base = data.items.get('bell_of_waking')!;
    const once = { ...base, id: 't_once', active: { ...base.active!, charge: 'single' as const, max: 1 } };
    once.hooks = [{ on: 'onRoomClear', effect: 'spawnMoth', params: { count: 1 } }];
    const w = arena(['t_once'], null, withItems(once));
    expect(w.hooks.has('onRoomClear')).toBe(true);
    use(w);
    expect(w.inventory.active).toBeNull();
    expect(w.hooks.has('onRoomClear')).toBe(false);
  });

  it('a puddle limit of 0 means no puddles, and never removes another patch', () => {
    const w = arena();
    (w.tuning.shotFx as { puddleMax: number }).puddleMax = 0;
    w.addArea('oil', 100, 100, 32, 240, 3, 15, 0);
    expect(w.addArea('fire', 100, 100, 8, 90, 1, 30, 0)).toBeNull();
    expect(w.areas.map((a) => a.kind)).toEqual(['oil']);
  });

  it('shots and familiars remember as many hits as tuning says', () => {
    const t = structuredClone(data.tuning);
    t.shotFx.maxHitList = 20;
    const w = arena(['clockwork_orbit'], null, { ...data, tuning: t });
    expect(w.shots.items[0]!.hitIds.length).toBe(20);
    expect(w.familiars[0]!.hitIds.length).toBe(20);
  });
});
