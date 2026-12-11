import { describe, expect, it, vi } from 'vitest';
import { EventBus } from '../src/core/events';
import { FixedStepLoop } from '../src/core/loop';
import { Pool } from '../src/core/pool';
import { SpatialHash } from '../src/core/spatialHash';
import { CommandRegistry } from '../src/core/debug';

describe('fixed-step loop', () => {
  it('runs one step per 1/60 s and keeps the remainder', () => {
    const l = new FixedStepLoop(60, 5);
    expect(l.advance(1000 / 60)).toBe(1);
    expect(l.advance(8)).toBe(0);
    expect(l.advance(9)).toBe(1);
    expect(l.alpha).toBeGreaterThanOrEqual(0);
    expect(l.alpha).toBeLessThan(1);
  });

  it('caps catch-up at 5 steps', () => {
    const l = new FixedStepLoop(60, 5);
    expect(l.advance(200)).toBe(5);
    expect(l.advance(0)).toBe(0);
  });

  it('pausing stops the accumulator', () => {
    const l = new FixedStepLoop(60, 5);
    l.paused = true;
    expect(l.advance(1000)).toBe(0);
    l.paused = false;
    expect(l.advance(1000 / 60)).toBe(1);
  });

  it('speed multiplies simulated time', () => {
    const l = new FixedStepLoop(60, 5);
    l.speed = 2;
    expect(l.advance(1000 / 60)).toBe(2);
  });
});

describe('event bus', () => {
  interface Ev {
    ping: { n: number };
    pong: { s: string };
  }
  it('delivers typed payloads and unsubscribes', () => {
    const bus = new EventBus<Ev>();
    const fn = vi.fn();
    const off = bus.on('ping', fn);
    bus.emit('ping', { n: 1 });
    off();
    bus.emit('ping', { n: 2 });
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith({ n: 1 });
  });

  it('a handler unsubscribing during emit does not skip others', () => {
    const bus = new EventBus<Ev>();
    const calls: string[] = [];
    const offA = bus.on('pong', () => {
      calls.push('a');
      offA();
    });
    bus.on('pong', () => calls.push('b'));
    bus.emit('pong', { s: '' });
    bus.emit('pong', { s: '' });
    expect(calls).toEqual(['a', 'b', 'b']);
  });
});

describe('pool', () => {
  it('acquires up to capacity and reuses released items', () => {
    const p = new Pool(3, () => ({ active: false, poolIndex: 0, v: 0 }));
    const a = p.acquire();
    const b = p.acquire();
    const c = p.acquire();
    expect(p.acquire()).toBeNull();
    expect(p.inUse).toBe(3);
    p.release(b!);
    expect(p.inUse).toBe(2);
    expect(p.acquire()).toBe(b);
    p.release(a!);
    p.release(a!); // double release is ignored
    expect(p.inUse).toBe(2);
    expect(c!.active).toBe(true);
  });
});

describe('spatial hash', () => {
  it('finds nearby entries once, and not far ones', () => {
    const h = new SpatialHash(272, 176, 32, 256, 16);
    h.insert(1, 40, 40, 8);
    h.insert(2, 60, 40, 30); // spans several cells
    h.insert(3, 250, 160, 4);
    const out = new Int32Array(16);
    const n = h.query(50, 40, 4, out);
    const ids = Array.from(out.slice(0, n)).sort();
    expect(ids).toEqual([1, 2]);
    h.clear();
    expect(h.query(50, 40, 4, out)).toBe(0);
  });
});

describe('debug commands', () => {
  it('parses and runs commands, reports unknown ones', () => {
    const r = new CommandRegistry();
    r.register('spawn', 'spawn', (args) => `spawn ${args.join(',')}`);
    expect(r.exec('spawn drip 3')).toBe('spawn drip,3');
    expect(r.exec('  SPAWN   x ')).toBe('spawn x');
    expect(r.exec('nope')).toMatch(/unknown/);
    expect(r.exec('help')).toContain('spawn');
  });
});
