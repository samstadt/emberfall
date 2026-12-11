/**
 * Consumables and charms (§13): what Wick holds in his consumable and charm slots, the run's tincture bottle
 * colours and which ones he has named, and what each tincture and clock card does when used (Q).
 *
 * Every effect returns true, or why it can't happen now. A refused consumable stays in the slot, so nothing can
 * waste a teleport card in a fight or soft-lock the game (§30).
 */
import type { PaletteKey } from '../art/palette';
import { Rng } from '../core/rng';
import { consumablePickupId } from '../schema/consumables';
import type { CharmDef, CharmPerks, ConsumableEffect, ConsumablesDef, PickupDef } from '../schema/types';
import { rerollPedestals } from './combat/actives';
import type { World } from './world';

export type HeldKind = 'tincture' | 'card';

/** Pickups that go in a slot (and swap with what's there). */
export function isSlotKind(kind: string): kind is HeldKind | 'charm' {
  return kind === 'tincture' || kind === 'card' || kind === 'charm';
}

export interface HeldConsumable {
  kind: HeldKind;
  id: string;
}

/** The run's tincture bottles: a colour each, shuffled from the seed, and the ones Wick has named. */
export class Tinctures {
  readonly color = new Map<string, PaletteKey>();
  readonly identified = new Set<string>();

  constructor(seed: string, def: ConsumablesDef) {
    // Its own stream, so the shuffle never moves gameplay randomness.
    const rng = Rng.fromString(`${seed}|bottles`);
    const colors = [...def.bottleColors];
    for (let i = colors.length - 1; i > 0; i--) {
      const j = rng.int(0, i);
      [colors[i], colors[j]] = [colors[j]!, colors[i]!];
    }
    def.tinctures.forEach((t, i) => this.color.set(t.id, colors[i]!));
  }

  known(id: string): boolean {
    return this.identified.has(id);
  }
}

/** Sums (or, for multipliers, multiplies) one perk over the held charms. */
export function charmPerk(charms: readonly CharmDef[], key: keyof CharmPerks): number {
  const mult = key.endsWith('Mult');
  let v = mult ? 1 : 0;
  for (const c of charms) {
    const x = c.perks[key];
    if (x === undefined) continue;
    v = mult ? v * x : v + x;
  }
  return v;
}

/** What Wick sees for a held or lying consumable: its name, or "Tincture" until that colour is known. */
export function consumableName(w: World, kind: HeldKind | 'charm', id: string): string {
  if (kind === 'tincture') return w.tinctures.known(id) ? w.data.tinctures.get(id)!.name : 'Unknown tincture';
  if (kind === 'card') return w.data.cards.get(id)?.name ?? id;
  return w.data.charms.get(id)?.name ?? id;
}

export function consumableDescription(w: World, kind: HeldKind | 'charm', id: string): string {
  if (kind === 'tincture')
    return w.tinctures.known(id) ? w.data.tinctures.get(id)!.description : 'Drink it to find out.';
  if (kind === 'card') return w.data.cards.get(id)?.description ?? '';
  return w.data.charms.get(id)?.description ?? '';
}

/**
 * Wick takes a tincture, card or charm from the floor. A full slot puts the oldest one down where he stands,
 * still, so it isn't picked straight back up.
 */
export function takeConsumable(w: World, def: PickupDef, x: number, y: number): void {
  const inv = w.inventory;
  const id = def.consumable!;
  if (def.kind === 'charm') {
    const charm = w.data.charms.get(id);
    if (!charm) return;
    if (inv.charms.length >= inv.charmSlots) {
      const old = inv.charms.shift()!;
      w.putDown(consumablePickupId('charm', old.id), x, y);
    }
    inv.charms.push(charm);
    w.afterItemChange();
    w.bus.emit('consumableGained', { kind: 'charm', id, name: charm.name, description: charm.description });
    return;
  }
  const kind = def.kind as HeldKind;
  if (inv.consumables.length >= inv.consumableSlots) {
    const old = inv.consumables.shift()!;
    w.putDown(consumablePickupId(old.kind, old.id), x, y);
  }
  inv.consumables.push({ kind, id });
  w.bus.emit('consumableGained', {
    kind,
    id,
    name: consumableName(w, kind, id),
    description: consumableDescription(w, kind, id),
  });
}

/** Q: use the consumable in the first slot. Returns true if it was used up. */
export function useConsumable(w: World): boolean {
  const inv = w.inventory;
  const held = inv.consumables[0];
  if (!held) return false;
  const def = held.kind === 'tincture' ? w.data.tinctures.get(held.id) : w.data.cards.get(held.id);
  if (!def) return false;
  const result = applyEffect(w, def.effect);
  if (result !== true) {
    w.bus.emit('consumableFailed', { reason: result });
    return false;
  }
  inv.consumables.shift();
  let named = false;
  if (held.kind === 'tincture' && !w.tinctures.identified.has(held.id)) {
    w.tinctures.identified.add(held.id);
    named = true;
  }
  w.bus.emit('consumableUsed', {
    kind: held.kind,
    id: held.id,
    name: def.name,
    description: def.description,
    named,
  });
  return true;
}

/** Left Ctrl: with two consumables, the second one comes first. */
export function swapConsumables(w: World): boolean {
  const list = w.inventory.consumables;
  if (list.length < 2) return false;
  list.push(list.shift()!);
  w.bus.emit('consumableSwapped', { id: list[0]!.id });
  return true;
}

/** Blueprint: the held consumable becomes a different one (any tincture or card, by weight). */
export function changeConsumable(w: World): boolean {
  const inv = w.inventory;
  const held = inv.consumables[0];
  if (!held) return false;
  const all: { kind: HeldKind; id: string; weight: number }[] = [
    ...w.data.consumables.tinctures.map((t) => ({ kind: 'tincture' as const, id: t.id, weight: t.weight })),
    ...w.data.consumables.cards.map((c) => ({ kind: 'card' as const, id: c.id, weight: c.weight })),
  ].filter((c) => c.id !== held.id && c.weight > 0 && !w.locked.has(`${c.kind}:${c.id}`));
  const total = all.reduce((a, c) => a + c.weight, 0);
  let r = w.dropRng.next() * total;
  let pick = all[all.length - 1]!;
  for (const c of all) {
    r -= c.weight;
    if (r < 0) {
      pick = c;
      break;
    }
  }
  inv.consumables[0] = { kind: pick.kind, id: pick.id };
  w.bus.emit('consumableGained', {
    kind: pick.kind,
    id: pick.id,
    name: consumableName(w, pick.kind, pick.id),
    description: consumableDescription(w, pick.kind, pick.id),
  });
  return true;
}

function applyEffect(w: World, e: ConsumableEffect): true | string {
  const p = w.player;
  const h = p.health;
  switch (e.kind) {
    case 'fullHeal':
      h.fill();
      w.bus.emit('playerHealed', { hpHalves: h.totalHalves });
      return true;
    case 'stats':
      w.inventory.pickupStats.push(e.stats);
      w.recalcStats();
      return true;
    case 'ember':
      h.addEmber(e.halves);
      return true;
    case 'spawnPickups': {
      const n = w.dropRng.int(e.min, e.max);
      for (let i = 0; i < n; i++) w.spawnPickup(e.pickup, p.x, p.y);
      return true;
    }
    case 'identifyAll':
      for (const id of w.tinctures.color.keys()) w.tinctures.identified.add(id);
      return true;
    case 'roomFlight':
      w.roomFlight = true;
      w.recalcStats();
      return true;
    case 'forgetMap':
      w.forgetMap();
      return true;
    case 'hurt': {
      // Never the last half heart: a bad tincture can't end the run.
      const halves = Math.min(e.halves, h.totalHalves - 1);
      if (halves > 0) w.hurtPlayer(halves, 'Bitter Dregs', p.x, p.y);
      return true;
    }
    case 'teleport':
      return teleportCard(w, e.to);
    case 'revealMap':
      w.revealFloor();
      return true;
    case 'resources':
      if (e.keys) w.inventory.add('keys', e.keys);
      if (e.flares) w.inventory.add('flares', e.flares);
      if (e.gears) w.inventory.add('gears', e.gears);
      return true;
    case 'stunAll':
      stunEveryone(w, e.seconds);
      w.bus.emit('bellRung', { x: p.x, y: p.y });
      return true;
    case 'reroll':
      return rerollPedestals(w) > 0 ? true : 'no items here';
    case 'stopTime':
      stunEveryone(w, e.seconds);
      w.timeStop = Math.max(w.timeStop, Math.round(e.seconds * w.hz));
      w.bus.emit('timeStopped', { steps: w.timeStop });
      return true;
  }
}

/** Every enemy can't act for a while (bosses resist, as with every status). */
function stunEveryone(w: World, seconds: number): void {
  const steps = Math.round(seconds * w.hz);
  for (const e of w.enemies.items) {
    if (!e.active || e.dying >= 0 || e.hidden || e.charm > 0) continue;
    e.stun = Math.max(e.stun, e.def.boss ? Math.round(steps * w.tuning.status.bossDurationMult) : steps);
  }
}

/** The teleport cards follow the teleport actives' rule: only from a cleared room. */
function teleportCard(w: World, to: 'start' | 'boss' | 'treasure' | 'shop'): true | string {
  if (w.tuning.actives.teleportNeedsCleared && !w.roomState.cleared) return 'not while enemies are here';
  const l = w.layout;
  const target =
    to === 'start'
      ? l.startIndex
      : to === 'boss'
        ? l.bossIndex
        : (l.rooms.find((r) => r.type === to)?.index ?? -1);
  if (target < 0) return `no ${to === 'start' ? 'start' : to} room on this floor`;
  if (target === w.roomIndex) return 'already here';
  const from = w.roomIndex;
  w.teleportTo(target);
  w.bus.emit('teleported', { from, to: target });
  return true;
}
