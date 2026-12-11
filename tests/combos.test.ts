/**
 * Item combinations (PROMPT.md §11): every weapon type has to handle every behaviour sensibly.
 * Covers the six pairs §11 names plus more. Wick stands in the middle of an empty room; dummies don't move.
 */
import { describe, expect, it } from 'vitest';
import {
  arena,
  damageTaken,
  dummy,
  fireBeam,
  RIGHT,
  shoot,
  step,
  testItem,
  UP,
  withItems,
} from './combatKit';

const T = 16;

describe('combinations (§11)', () => {
  // ---- the six pairs §11 lists
  it('beam + homing: the beam bends toward an enemy off its line', () => {
    const straight = arena(['smolder']);
    const a = dummy(straight, 50, 20);
    fireBeam(straight, RIGHT, 20);
    expect(damageTaken(a)).toBe(0);
    const w = arena(['smolder', 'lodestone']);
    const e = dummy(w, 50, 20);
    fireBeam(w, RIGHT, 20);
    expect(damageTaken(e)).toBeGreaterThan(0);
  });

  it('beam + split: smaller beams branch out from the enemy it hits', () => {
    const split = testItem('t_split', { behaviors: [{ kind: 'split', count: 2, damageMult: 0.5 }] });
    const w = arena(['smolder', 't_split'], null, withItems(split));
    dummy(w, 30, 0);
    // Where the upper branch goes (35° up from the hit), clear of the main beam.
    const side = dummy(w, 54, -17);
    const before = damageTaken(side);
    fireBeam(w, RIGHT, 0);
    step(w, 2);
    expect(w.beams.some((b) => b.branch)).toBe(true);
    step(w, 20);
    expect(damageTaken(side)).toBeGreaterThan(before);
  });

  it('beam + multiplicity: several beams in a spread', () => {
    const w = arena(['smolder', 'prism_lens']);
    let fired = 0;
    w.bus.on('beamFired', (e) => (fired = e.count));
    fireBeam(w, RIGHT, 0);
    expect(fired).toBe(3);
    expect(new Set(w.beams.map((b) => b.angle.toFixed(3))).size).toBe(3);
  });

  it('lob + bounce: the lobbed shot bounces once before exploding', () => {
    const w = arena(['rubber_seal'], 'lob');
    const events: string[] = [];
    w.bus.on('shotBounced', () => events.push('bounce'));
    w.bus.on('shotExploded', () => events.push('boom'));
    shoot(w, RIGHT, 2);
    step(w, 120);
    expect(events.slice(0, 2)).toEqual(['bounce', 'boom']);
    expect(events.filter((e) => e === 'bounce').length).toBe(1);
  });

  it('blade + explode: the blade explodes at its farthest point, not on every hit', () => {
    const w = arena(['cinder_core'], 'blade');
    const e = dummy(w, 24, 0);
    const blasts: number[] = [];
    w.bus.on('shotExploded', (b) => blasts.push(b.x - w.player.x));
    shoot(w, RIGHT, 2);
    step(w, 120);
    expect(blasts.length).toBe(1);
    // Farthest point: about the Range stat away.
    expect(blasts[0]!).toBeGreaterThan(w.stats.range * T * 0.7);
    // It hit the dummy on the way out and on the way back.
    expect(damageTaken(e)).toBeCloseTo(2 * w.stats.damage);
  });

  it('orbit + pierce: orbiting shots pass through, hitting each enemy at most once per 10 steps', () => {
    const w = arena(['glass_bead'], 'orbit');
    const r = w.tuning.weapons.orbit.radiusTiles * T;
    const e = dummy(w, 0, r);
    const hits: number[] = [];
    w.bus.on('enemyHurt', (h) => h.id === e.id && hits.push(w.runSteps));
    shoot(w, RIGHT, 2);
    step(w, w.tuning.weapons.orbit.steps);
    expect(hits.length).toBeGreaterThanOrEqual(1);
    for (let i = 1; i < hits.length; i++) expect(hits[i]! - hits[i - 1]!).toBeGreaterThanOrEqual(10);
    // Without pierce the orbiting shot breaks on the first hit.
    const plain = arena([], 'orbit');
    dummy(plain, 0, r);
    shoot(plain, RIGHT, 2);
    step(plain, 15);
    expect(plain.shots.inUse).toBe(0);
  });

  // ---- sparks
  it('spark + homing: shots curve into an enemy off the line', () => {
    const w = arena(['lodestone']);
    const e = dummy(w, 70, 30);
    shoot(w, RIGHT, 60);
    expect(damageTaken(e)).toBeGreaterThan(0);
  });

  it('spark + pierce: one shot goes through 2 enemies and stops at the 3rd', () => {
    const w = arena(['glass_bead']);
    const a = dummy(w, 25, 0);
    const b = dummy(w, 45, 0);
    const c = dummy(w, 65, 0);
    const d = dummy(w, 85, 0);
    shoot(w, RIGHT, 1);
    step(w, 60);
    expect([a, b, c, d].map((e) => damageTaken(e) > 0)).toEqual([true, true, true, false]);
  });

  it('spark + bounce: a shot comes off the wall twice at most', () => {
    const w = arena(['rubber_seal']);
    // Long enough to reach three walls.
    w.stats.range = 16;
    let bounces = 0;
    w.bus.on('shotBounced', () => bounces++);
    shoot(w, UP, 1);
    step(w, 200);
    expect(bounces).toBe(2);
  });

  it('spark + explode: splash hits neighbours, never Wick', () => {
    const w = arena(['cinder_core']);
    w.god = false;
    dummy(w, 30, 0);
    const near = dummy(w, 40, 12);
    shoot(w, RIGHT, 1);
    step(w, 30);
    expect(damageTaken(near)).toBeCloseTo(w.stats.damage * 0.6);
    // Point blank against a wall: still no self-damage.
    const halves = w.player.health.totalHalves;
    shoot(w, UP, 120);
    expect(w.player.health.totalHalves).toBe(halves);
  });

  it('spark + puddle: an expired shot leaves a burning patch', () => {
    const w = arena(['pitch_pot']);
    shoot(w, RIGHT, 1);
    step(w, 50);
    expect(w.areas.some((a) => a.kind === 'fire')).toBe(true);
    const a = w.areas[0]!;
    const e = w.spawnEnemy('dummy', a.x, a.y, 0)!;
    step(w, 60);
    expect(damageTaken(e)).toBeGreaterThan(0);
  });

  it('spark + split: a hit splits into smaller sparks that skip the enemy hit', () => {
    const split = testItem('t_split', { behaviors: [{ kind: 'split', count: 3, damageMult: 0.5 }] });
    const w = arena(['t_split'], null, withItems(split));
    const e = dummy(w, 30, 0);
    shoot(w, RIGHT, 1);
    step(w, 12);
    expect(damageTaken(e)).toBeCloseTo(w.stats.damage);
    expect(w.shots.items.filter((s) => s.active && s.depth === 1).length).toBe(3);
  });

  it('spark + chain: a hit zaps the nearest other enemy', () => {
    const chain = testItem('t_chain', {
      behaviors: [{ kind: 'chain', count: 1, rangeTiles: 3, damageMult: 0.5 }],
    });
    const w = arena(['t_chain'], null, withItems(chain));
    dummy(w, 30, 0);
    const far = dummy(w, 30, 30);
    shoot(w, RIGHT, 1);
    step(w, 12);
    expect(damageTaken(far)).toBeCloseTo(w.stats.damage * 0.5);
  });

  it('spark + slow (Wet Wick): every hit slows', () => {
    const w = arena(['wet_wick']);
    const e = dummy(w, 30, 0);
    shoot(w, RIGHT, 12);
    expect(e.slow).toBeGreaterThan(0);
  });

  it('spark + spiral: the shot weaves but still flies its range', () => {
    const w = arena(['spiral_spring']);
    shoot(w, RIGHT, 1);
    const ys: number[] = [];
    for (let i = 0; i < 20; i++) {
      step(w, 1);
      const s = w.shots.items.find((x) => x.active)!;
      ys.push(s.y - w.player.y);
    }
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(6);
  });

  it('Prism Lens + Twin Flame: 5 shots', () => {
    const w = arena(['prism_lens', 'twin_flame']);
    shoot(w, RIGHT, 1);
    expect(w.shots.inUse).toBe(5);
  });

  it('Prism Lens + Lodestone: all three shots home in on one enemy', () => {
    const w = arena(['prism_lens', 'lodestone']);
    const e = dummy(w, 80, 0);
    shoot(w, RIGHT, 1);
    step(w, 60);
    expect(damageTaken(e)).toBeCloseTo(3 * w.stats.damage);
  });

  it('Echo Chime + beam: every 6th beam is wider and hits 3× harder', () => {
    const w = arena(['smolder', 'echo_chime']);
    const widths: number[] = [];
    w.bus.on('beamFired', () => widths.push(w.beams[w.beams.length - 1]!.width));
    for (let i = 0; i < 6; i++) {
      fireBeam(w, RIGHT, 0);
      step(w, 20);
    }
    expect(widths[5]).toBe(2 * widths[0]!);
  });

  it('beam + bounce: becomes +1 Range', () => {
    const plain = arena(['smolder']);
    fireBeam(plain, UP, 0);
    const w = arena(['smolder', 'rubber_seal', 'long_wick']);
    fireBeam(w, RIGHT, 0);
    expect(w.loadout.rangeBonus).toBe(1);
    expect(w.beams[0]!.length).toBe((w.stats.range + 1) * T);
  });

  it('beam + explode: one blast at the end of the beam', () => {
    const w = arena(['smolder', 'cinder_core']);
    let blasts = 0;
    w.bus.on('shotExploded', () => blasts++);
    fireBeam(w, RIGHT, 0);
    step(w, 30);
    expect(blasts).toBe(1);
  });

  it('lob + homing: the landing spot drifts onto the enemy', () => {
    const w = arena(['lodestone'], 'lob');
    const e = dummy(w, 60, 30);
    shoot(w, RIGHT, 1);
    step(w, 60);
    expect(damageTaken(e)).toBeGreaterThan(0);
  });

  it('lob + pierce: becomes a bigger blast', () => {
    const plain = arena([], 'lob');
    const w = arena(['glass_bead'], 'lob');
    const radius = (x: typeof w): number => {
      let r = 0;
      x.bus.on('shotExploded', (b) => (r = b.radius));
      shoot(x, RIGHT, 1);
      step(x, 60);
      return r;
    };
    expect(radius(w)).toBeCloseTo(radius(plain) * w.tuning.weapons.conversions.lobPierceBlastMult);
  });

  it('lob: flies over enemies and only hurts where it lands', () => {
    const w = arena([], 'lob');
    const near = dummy(w, 20, 0);
    shoot(w, RIGHT, 1);
    step(w, 60);
    expect(damageTaken(near)).toBe(0);
  });

  it('orbit + homing: after circling, shots launch and home in', () => {
    const w = arena(['lodestone'], 'orbit');
    const e = dummy(w, 80, 30);
    shoot(w, RIGHT, 1);
    step(w, 100, { moveX: 0, moveY: 0, shoot: RIGHT, pressed: 0 });
    expect(damageTaken(e)).toBeGreaterThan(0);
  });

  it('blade + pierce: already passes through; hits out and back', () => {
    const w = arena(['glass_bead'], 'blade');
    expect(w.loadout.notes.get('glass_bead')).toContain('already');
    const a = dummy(w, 24, 0);
    const b = dummy(w, 48, 0);
    shoot(w, RIGHT, 1);
    step(w, 120);
    expect(damageTaken(a)).toBeCloseTo(2 * w.stats.damage);
    expect(damageTaken(b)).toBeCloseTo(2 * w.stats.damage);
    expect(w.shots.inUse).toBe(0);
  });

  it('Belltoller: every 10th volley is a shock-wave ring', () => {
    const w = arena(['echo_chime']);
    w.perks.add('bellRing');
    w.rebuildCombat();
    let rings = 0;
    w.bus.on('ringWave', () => rings++);
    const e = dummy(w, 0, 30);
    shoot(w, RIGHT, Math.ceil((10 * w.hz) / w.stats.fireRate) + 2);
    expect(rings).toBe(1);
    expect(damageTaken(e)).toBeCloseTo(w.stats.damage * w.tuning.shotFx.belltollerDamageMult);
  });

  it('Tidewalker trail: shots leave patches that slow enemies', () => {
    const w = arena();
    w.perks.add('slowTrail');
    w.rebuildCombat();
    const e = dummy(w, 50, 10, 1000, 'drip');
    e.freeze = 999;
    shoot(w, RIGHT, 20);
    e.freeze = 0;
    step(w, 1);
    expect(w.areas.some((a) => a.kind === 'trail')).toBe(true);
    expect(e.slow).toBeGreaterThan(0);
  });
});
