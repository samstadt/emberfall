import { describe, expect, it } from 'vitest';
import { PALETTE } from '../src/art/palette';
import type { ItemDef } from '../src/schema/types';
import { buildVolley, composeLoadout, mixColors, pickWeapon } from '../src/systems/combat/volley';
import { data, testItem } from './combatKit';

const t = data.tuning;
const items = (...ids: string[]): ItemDef[] => ids.map((id) => data.items.get(id)!);
const stats = { speed: 1, fireRate: 2.7, damage: 3.5, range: 6.5, shotSpeed: 1, luck: 0 };

describe('shot composition (§11)', () => {
  it('a plain spark from the stats', () => {
    const lo = composeLoadout([], t);
    expect(lo.weapon).toBe('spark');
    const v = buildVolley(lo, stats, t, 0, 1);
    expect(v).toHaveLength(1);
    expect(v[0]!.damage).toBe(3.5);
    expect(v[0]!.sizeMult).toBeCloseTo(1);
    expect(lo.color).toBe(-1);
  });

  it('weapon type: the highest priority held wins, and a debug override beats it', () => {
    const lob = testItem('lobber', { weapon: 'lob' });
    expect(pickWeapon([lob, ...items('smolder')], t.weapons.priority, null)).toBe('beam');
    expect(pickWeapon([lob], t.weapons.priority, null)).toBe('lob');
    expect(pickWeapon(items('smolder'), t.weapons.priority, 'blade')).toBe('blade');
  });

  it('multiplicity: counts add, spread uses the widest, parallel offsets apply', () => {
    const lo = composeLoadout(items('prism_lens', 'twin_flame'), t);
    expect(lo.count).toBe(5);
    expect(lo.spreadDeg).toBe(20);
    expect(lo.parallelPx).toBe(6);
    const v = buildVolley(lo, stats, t, 0, 1);
    expect(v).toHaveLength(5);
    const deg = v.map((s) => Math.round((s.angle * 180) / Math.PI));
    expect(Math.min(...deg)).toBe(-10);
    expect(Math.max(...deg)).toBe(10);
    expect(v.map((s) => s.offset)).toEqual([-12, -6, 0, 6, 12]);
  });

  it('several shots with no spread get a default sideways gap', () => {
    const lo = composeLoadout([testItem('triple', { multiplicity: { count: 3 } })], t);
    expect(lo.parallelPx).toBe(t.shotFx.defaultParallelPx);
  });

  it('collects movement, collision and on-hit behaviours', () => {
    const lo = composeLoadout(
      items('lodestone', 'glass_bead', 'rubber_seal', 'cinder_core', 'frost_candle', 'pitch_pot'),
      t,
    );
    expect(lo.mods.homing?.strength).toBe(0.08);
    expect(lo.mods.pierce).toBe(2);
    expect(lo.mods.bounce).toBe(2);
    expect(lo.mods.explode?.radius).toBe(t.tileSize);
    expect(lo.mods.status[0]?.effect).toBe('freeze');
    expect(lo.mods.puddle?.steps).toBe(90);
  });

  it('pierce from two items adds up', () => {
    const lo = composeLoadout(
      [...items('glass_bead'), testItem('bead2', { behaviors: [{ kind: 'pierce', count: 1 }] })],
      t,
    );
    expect(lo.mods.pierce).toBe(3);
  });

  it('every nth volley is bigger and stronger (Echo Chime)', () => {
    const lo = composeLoadout(items('echo_chime'), t);
    for (let n = 1; n <= 12; n++) {
      const v = buildVolley(lo, stats, t, 0, n)[0]!;
      if (n % 6 === 0) {
        expect(v.big).toBe(true);
        expect(v.damage).toBeCloseTo(10.5);
        expect(v.sizeMult).toBeCloseTo(2);
      } else expect(v.big).toBe(false);
    }
  });

  it('mixes the tints of held items', () => {
    expect(mixColors([0xff0000, 0x0000ff])).toBe(0x800080);
    const lo = composeLoadout(items('lodestone', 'glass_bead'), t);
    expect(lo.color).toBe(mixColors([PALETTE.violet, PALETTE.silver]));
  });

  it("behaviours a weapon can't use become stat bonuses, and say so", () => {
    const beam = composeLoadout(items('smolder', 'rubber_seal'), t);
    expect(beam.mods.bounce).toBe(0);
    expect(beam.rangeBonus).toBe(t.weapons.beam.bounceRangeBonus);
    expect(beam.notes.get('rubber_seal')).toContain('+1 Range');
    const lob = composeLoadout(items('glass_bead'), t, { weapon: 'lob' });
    expect(lob.mods.pierce).toBe(0);
    expect(lob.blastMult).toBeCloseTo(t.weapons.conversions.lobPierceBlastMult);
    expect(lob.notes.get('glass_bead')).toContain('bigger');
  });
});
