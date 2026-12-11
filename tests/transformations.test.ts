import { describe, expect, it } from 'vitest';
import { emptyFrame, PRESS_FLARE } from '../src/core/input';
import { setCounts } from '../src/systems/combat/transformations';
import { arena, damageTaken, data, dummy, RIGHT, shoot, step } from './combatKit';

const bySet = (set: string): string[] =>
  [...data.items.values()].filter((i) => i.sets.includes(set)).map((i) => i.id);

describe('transformations (§11)', () => {
  it('every set has a transformation and at least 3 items', () => {
    for (const t of data.transformations) expect(bySet(t.set).length, t.set).toBeGreaterThanOrEqual(3);
  });

  it('3 items from a set trigger it once, with a banner and its bonus', () => {
    const w = arena();
    const got: string[] = [];
    w.bus.on('transformed', (e) => got.push(e.id));
    const speed = w.stats.speed;
    const [a, b, c, d] = bySet('clockwork');
    w.debugGive(a!);
    w.debugGive(b!);
    expect(got).toEqual([]);
    w.debugGive(c!);
    expect(got).toEqual(['clockheart']);
    expect(w.perks.has('timeSlow')).toBe(true);
    expect(w.stats.speed).toBeGreaterThan(speed);
    w.debugGive(d!);
    expect(got).toEqual(['clockheart']);
  });

  it('actives count toward their set, even after being swapped out', () => {
    const w = arena(['clockwork_orbit', 'lodestone', 'pocket_sundial']);
    expect(setCounts(w).get('clockwork')).toBe(3);
    expect(w.transformations.map((t) => t.id)).toEqual(['clockheart']);
  });

  it('Clockheart: enemies near Wick slow down for a moment every 8 s', () => {
    const w = arena();
    w.debugGive('lodestone');
    w.debugGive('spiral_spring');
    w.debugGive('clockwork_orbit');
    // Drop the cogs so they don't touch the drip.
    w.familiars.length = 0;
    const e = dummy(w, 50, 0, 1000, 'drip');
    // Hold it in place until the bubble starts.
    e.freeze = 9999;
    let slowed = 0;
    w.bus.on('timeSlow', () => slowed++);
    step(w, w.tuning.transformations.timeSlow.periodSteps - 1);
    e.freeze = 0;
    step(w, 1);
    expect(slowed).toBe(1);
    expect(w.timeSlowActive).toBe(true);
    const x0 = e.x;
    step(w, 10);
    // Half speed: 5 steps' worth of movement in 10.
    expect(Math.abs(e.x - x0)).toBeCloseTo((5 * e.def.speed) / w.hz, 0);
  });

  it('Mothkin: flight over pits and a moth on every kill (max 6)', () => {
    const w = arena(['moth_swarm', 'lantern_ghost', 'lamplighters_hat']);
    expect(w.perks.has('flight')).toBe(true);
    for (let i = 0; i < 10; i++) {
      const e = dummy(w, 40, 0, 1);
      w.dealDamage(e, 5, 0, 0, 0);
    }
    expect(w.familiars.filter((f) => f.kind === 'moth').length).toBe(6);
  });

  it('Sootborn: +1 soot heart, immune to flares, flares leave burning ground', () => {
    const w = arena();
    w.god = false;
    const soot = w.player.health.sootHalves;
    for (const id of ['pitch_pot', 'smolder', 'fuse_chain']) w.debugGive(id);
    expect(w.perks.has('blastImmune')).toBe(true);
    expect(w.player.health.sootHalves).toBe(soot + 2);
    const halves = w.player.health.totalHalves;
    step(w, 1, { ...emptyFrame(), pressed: PRESS_FLARE });
    step(w, 120);
    expect(w.player.health.totalHalves).toBe(halves);
    expect(w.areas.some((a) => a.kind === 'embers')).toBe(true);
  });

  it('Tidewalker: water no longer slows Wick', () => {
    const w = arena(['rubber_seal', 'frost_candle', 'wet_wick']);
    expect(w.perks.has('waterImmune')).toBe(true);
    expect(w.loadout.mods.trail).toBe(true);
  });

  it('Belltoller: reachable with one passive and two swapped actives', () => {
    const w = arena(['echo_chime', 'bell_of_waking', 'ferry_bell']);
    expect(w.inventory.active!.item.id).toBe('ferry_bell');
    expect(setCounts(w).get('bell')).toBe(3);
    expect(w.perks.has('bellRing')).toBe(true);
  });

  it('Fuse Chain: one flare explodes 3 times along a line', () => {
    const w = arena(['fuse_chain']);
    let booms = 0;
    w.bus.on('flareExploded', () => booms++);
    w.player.facing = RIGHT;
    step(w, 1, { ...emptyFrame(), pressed: PRESS_FLARE });
    step(w, 100);
    expect(booms).toBe(3);
  });
});

describe('familiars (§12)', () => {
  it('Clockwork Orbit: two cogs circle Wick, block shots and grind enemies', () => {
    const w = arena(['clockwork_orbit']);
    expect(w.familiars.filter((f) => f.kind === 'cog').length).toBe(2);
    const r = w.tuning.familiars.cog.radiusTiles * 16;
    const e = dummy(w, r, 0);
    step(w, 2 * w.hz);
    expect(damageTaken(e)).toBeGreaterThan(0);
    const hits = damageTaken(e) / (w.tuning.familiars.cog.damage * w.fixedDamageScale);
    expect(hits).toBeCloseTo(Math.round(hits));
  });

  it('Moth Swarm: a moth per room cleared; moths chase enemies', () => {
    const w = arena(['moth_swarm']);
    const e = dummy(w, 40, 0);
    w.roomState.cleared = false;
    w.roomState.rewarded = false;
    w.dealDamage(e, 1e6, 0, 0, 0);
    step(w, 6);
    expect(w.familiars.filter((f) => f.kind === 'moth').length).toBe(1);
    const t = dummy(w, 60, 30);
    step(w, 120);
    expect(damageTaken(t)).toBeGreaterThan(0);
  });

  it('Lantern Ghost: fires a 3.5-damage shot once per second while Wick shoots', () => {
    const w = arena(['lantern_ghost']);
    let shots = 0;
    w.bus.on('shotFired', () => shots++);
    shoot(w, RIGHT, 3 * w.hz);
    const own = Math.ceil(3 * w.stats.fireRate);
    expect(shots - own).toBeGreaterThanOrEqual(2);
    expect(shots - own).toBeLessThanOrEqual(3);
  });

  it('familiars follow Wick into the next room', () => {
    const w = arena(['clockwork_orbit', 'lantern_ghost']);
    w.enterRoom(w.roomIndex, null);
    expect(w.familiars.length).toBe(3);
  });
});
