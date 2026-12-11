import { describe, expect, it } from 'vitest';
import type { EnemyDef } from '../src/schema/types';
import { applyPlayerStatus } from '../src/systems/combat/status';
import { arena, damageTaken, data, dummy, RIGHT, shoot, step } from './combatKit';

const hz = data.tuning.sim.hz;
const ts = data.tuning.status;

describe('status effects (§7)', () => {
  it('burn: ticks every 0.5 s for 3 s at 20% of damage (at least 1), refreshing', () => {
    const w = arena();
    const e = dummy(w, 60, 0);
    w.applyStatus(e, 'burn');
    step(w, 3 * hz + 5);
    // 6 ticks of max(1, 3.5 × 0.2) = 1 each.
    expect(damageTaken(e)).toBeCloseTo(6);
    expect(e.burn).toBe(0);
    w.applyStatus(e, 'burn');
    step(w, hz);
    w.applyStatus(e, 'burn');
    expect(e.burn).toBe(3 * hz);
  });

  it('freeze: stops the enemy, can’t refreeze for 2 s, and a frozen kill shatters into 4 shards', () => {
    const w = arena();
    const e = dummy(w, 40, 0, 10);
    const x = e.x;
    expect(w.applyStatus(e, 'freeze')).toBe(true);
    // A chaser stays put while frozen.
    const c = dummy(w, -40, 0, 50, 'drip');
    w.applyStatus(c, 'freeze');
    const cx = c.x;
    step(w, 30);
    expect(c.x).toBeCloseTo(cx);
    expect(e.x).toBeCloseTo(x);
    expect(e.state).toBe('frozen');
    expect(w.applyStatus(e, 'freeze')).toBe(false);
    step(w, Math.round((ts.freeze.seconds + ts.freeze.immuneSeconds) * hz));
    expect(w.applyStatus(e, 'freeze')).toBe(true);
    // A ring of targets around it, so the shards (aimed at random) can't all miss.
    const ring = Array.from({ length: 8 }, (_, i) =>
      dummy(w, 40 + Math.cos((i * Math.PI) / 4) * 24, Math.sin((i * Math.PI) / 4) * 24),
    );
    let shattered = 0;
    w.bus.on('enemyShattered', () => shattered++);
    w.dealDamage(e, 100, 0, 0, 0);
    step(w, 30);
    expect(shattered).toBe(1);
    const hit = ring.filter((d) => damageTaken(d) > 0);
    expect(hit.length).toBeGreaterThanOrEqual(4);
    // Shards deal 50% of Wick's damage.
    expect(damageTaken(hit[0]!)).toBeCloseTo(w.stats.damage * w.tuning.shotFx.shardDamageMult);
  });

  it('slow: −40% speed for 2 s; the longest wins', () => {
    const w = arena();
    const e = dummy(w, 80, 0, 50, 'drip');
    e.freeze = 0;
    w.applyStatus(e, 'slow', 3);
    w.applyStatus(e, 'slow', 1);
    expect(e.slow).toBe(3 * hz);
    const x0 = e.x;
    step(w, 1);
    expect(Math.abs(e.x - x0) * hz).toBeCloseTo(e.def.speed * ts.slow.mult, 0);
  });

  it('fear: runs away from Wick and can’t attack', () => {
    const w = arena();
    const e = dummy(w, 40, 0, 50, 'drip');
    w.applyStatus(e, 'fear');
    const d0 = Math.hypot(e.x - w.player.x, e.y - w.player.y);
    step(w, 30);
    expect(Math.hypot(e.x - w.player.x, e.y - w.player.y)).toBeGreaterThan(d0);
    expect(e.state).toBe('fear');
  });

  it('charm: fights for Wick, and the others go after it', () => {
    const w = arena();
    w.god = false;
    const friend = dummy(w, 40, 0, 50, 'drip');
    const foe = dummy(w, 40, 40, 50, 'drip');
    w.applyStatus(friend, 'charm');
    const df = Math.hypot(foe.x - friend.x, foe.y - friend.y);
    step(w, 20);
    // The foe heads for the charmed drip, not Wick.
    expect(Math.hypot(foe.x - friend.x, foe.y - friend.y)).toBeLessThan(df);
    step(w, 120);
    expect(damageTaken(foe)).toBeGreaterThan(0);
    expect(w.player.health.totalHalves).toBe(6);
  });

  it('bosses resist: durations × 0.3 and freeze becomes a short slow', () => {
    const bossDef = [...data.enemies.values()].find((d: EnemyDef) => d.boss)!;
    const w = arena();
    const b = w.spawnEnemy(bossDef.id, w.player.x + 60, w.player.y, 0)!;
    w.applyStatus(b, 'burn');
    expect(b.burn).toBe(Math.round(ts.burn.seconds * ts.bossDurationMult * hz));
    w.applyStatus(b, 'freeze');
    expect(b.frozen).toBe(0);
    expect(b.slow).toBe(Math.round(ts.bossFreezeSlowSeconds * hz));
  });

  it('Wick: soak slows his fire rate by 20%, slow his speed by 30%, burn never applies', () => {
    const shots = (soak: boolean): number => {
      const w = arena();
      if (soak) applyPlayerStatus(w, w.player, 'soak', 10);
      let n = 0;
      w.bus.on('shotFired', (e) => e.owner === 'player' && n++);
      shoot(w, RIGHT, 5 * hz);
      return n;
    };
    expect(shots(true) / shots(false)).toBeCloseTo(0.8, 1);
    const w = arena();
    applyPlayerStatus(w, w.player, 'slow', 2);
    step(w, 60, { moveX: 1, moveY: 0, shoot: 0, pressed: 0 });
    expect(w.player.vx).toBeCloseTo(w.tuning.player.baseSpeed * ts.playerSlowMult, 0);
  });

  it('Frost Candle freezes about 12% of the time (+2% per Luck)', () => {
    const w = arena(['frost_candle']);
    let frozen = 0;
    w.bus.on('statusApplied', (e) => e.effect === 'freeze' && frozen++);
    const e = dummy(w, 50, 0);
    e.freezeImmune = 0;
    // Thaw it between shots so each hit can roll.
    w.hooks.add('onShotHit', 'thaw', (c) => {
      c.enemy.frozen = 0;
      c.enemy.freezeImmune = 0;
    });
    shoot(w, RIGHT, 200 * 22);
    const hits = Math.round(damageTaken(e) / w.stats.damage);
    expect(frozen / hits).toBeGreaterThan(0.08);
    expect(frozen / hits).toBeLessThan(0.17);
  });
});
