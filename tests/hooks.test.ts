import { describe, expect, it } from 'vitest';
import { HOOK_NAMES } from '../src/schema/types';
import { Hooks, MAX_HOOK_DEPTH } from '../src/systems/combat/hooks';
import { arena, data, step, testItem, withItems } from './combatKit';

describe('hooks (§11)', () => {
  it('runs handlers in the order they were added (pickup order)', () => {
    const h = new Hooks();
    const order: string[] = [];
    h.add('onTick', 'a', () => order.push('a'));
    h.add('onTick', 'b', () => order.push('b'));
    h.add('onTick', 'c', () => order.push('c'));
    h.run('onTick', { step: 0 });
    expect(order).toEqual(['a', 'b', 'c']);
  });

  it('lets handlers change the context', () => {
    const h = new Hooks();
    h.add('onPlayerHurt', 'halve', (c) => (c.halves = 1));
    h.add('onPlayerHurt', 'cancel', (c) => {
      if (c.source === 'Flare') c.cancel = true;
    });
    expect(h.run('onPlayerHurt', { halves: 2, source: 'Drip', cancel: false })).toEqual({
      halves: 1,
      source: 'Drip',
      cancel: false,
    });
    expect(h.run('onPlayerHurt', { halves: 2, source: 'Flare', cancel: false }).cancel).toBe(true);
  });

  it('lets a hook nest only once inside itself (recursion guard)', () => {
    const h = new Hooks();
    let calls = 0;
    // A handler that fires its own hook again, forever if allowed.
    h.add('onShotExpire', 'loop', (c) => {
      calls++;
      h.run('onShotExpire', c);
    });
    h.run('onShotExpire', { shot: null as never, wall: false });
    expect(MAX_HOOK_DEPTH).toBe(2);
    expect(calls).toBe(2);
    // The guard resets after the event: the next event gets its nested run too.
    h.run('onShotExpire', { shot: null as never, wall: false });
    expect(calls).toBe(4);
  });

  it('guards errors: a broken handler is logged and the others still run', () => {
    const logged: string[] = [];
    const h = new Hooks((m) => logged.push(m));
    const ran: string[] = [];
    h.add('onKill', 'broken', () => {
      throw new Error('boom');
    });
    h.add('onKill', 'fine', () => ran.push('fine'));
    expect(() => h.run('onKill', { enemy: null as never, x: 0, y: 0 })).not.toThrow();
    expect(ran).toEqual(['fine']);
    expect(logged[0]).toContain('onKill (broken): boom');
    expect(h.errors.length).toBe(1);
  });

  it('has all 13 hooks', () => {
    expect(HOOK_NAMES.length).toBe(13);
  });

  it('the World calls every hook at its moment', () => {
    const w = arena(['oil_flask']);
    const seen = new Set<string>();
    for (const name of HOOK_NAMES) w.hooks.add(name, 'spy', () => seen.add(name));
    // onFloorStart and onRoomEnter: a new floor.
    w.debugFloor(1);
    w.cutscene = null;
    w.god = true;
    const e = w.spawnEnemy('dummy', w.player.x + 40, w.player.y, 0)!;
    e.hp = 1;
    w.roomState.cleared = false;
    // onFire, onShotUpdate, onShotHit, onShotExpire, onKill, onRoomClear
    w.hooks.add('onShotUpdate', 'spy2', () => seen.add('onShotUpdate'));
    step(w, 40, { moveX: 0, moveY: 0, shoot: 2, pressed: 0 });
    step(w, 60);
    // onActiveUse
    step(w, 1, { moveX: 0, moveY: 0, shoot: 0, pressed: 1 });
    // onPlayerHurt, onPlayerHeal, onPickup
    w.god = false;
    w.hurtPlayer(1, 'test', w.player.x, w.player.y);
    w.player.invuln = 0;
    w.debugDrop('wax_half');
    step(w, 60);
    for (const name of HOOK_NAMES) expect(seen.has(name), name).toBe(true);
  });

  it('item hooks run in pickup order', () => {
    const a = testItem('hook_a', undefined);
    a.hooks = [{ on: 'onRoomClear', effect: 'chargeActive', params: { amount: 1 } }];
    const b = testItem('hook_b', undefined);
    b.hooks = [{ on: 'onRoomClear', effect: 'spawnMoth', params: { count: 1 } }];
    const w = arena([], null, withItems(a, b));
    w.debugGive('hook_b');
    w.debugGive('hook_a');
    const owners = (w.hooks as unknown as { handlers: Map<string, { owner: string }[]> }).handlers
      .get('onRoomClear')!
      .map((x) => x.owner);
    expect(owners).toEqual(['hook_b', 'hook_a']);
  });

  it('a throwing item effect does not end the run', () => {
    const w = arena(['moth_swarm']);
    w.hooks.add('onTick', 'broken', () => {
      throw new Error('bad item');
    });
    expect(() => step(w, 61)).not.toThrow();
    expect(w.hooks.errors.length).toBe(2);
    expect(w.over).toBe(false);
    expect(data.items.has('moth_swarm')).toBe(true);
  });
});
