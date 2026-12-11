import type { Poolable } from '../core/pool';
import type { PickupDef } from '../schema/types';

/** A pickup or chest lying in the room. Plain data; the World moves it. */
export class Pickup implements Poolable {
  active = false;
  poolIndex = 0;
  def!: PickupDef;
  x = 0;
  y = 0;
  px = 0;
  py = 0;
  vx = 0;
  vy = 0;
  /** Height of the pop-out arc (visual), and its vertical speed. */
  z = 0;
  vz = 0;
  /** Shop price in gears before the run's price multiplier; 0 when free. */
  price = 0;
  /** Steps before it can be collected (so a fresh drop is seen first). */
  delay = 0;
  /** Steps the price flashes red after a failed purchase. */
  deny = 0;
  /** Wick was touching it last step (so feedback fires once per touch). */
  touching = false;
}

/** An item on a pedestal. Stays in its room; `itemId` is null once taken. */
export interface Pedestal {
  x: number;
  y: number;
  itemId: string | null;
  /** Gears before the run's price multiplier; 0 when free. */
  price: number;
  deny: number;
  touching: boolean;
  /** The pool it was drawn from (the Gear Reroller draws again from it). */
  pool?: string;
  /** An active item put down by Wick keeps its charge here; -1 when fresh (full). */
  charge?: number;
  /** An Alcove pedestal (§16): a Bargain costs health, a Grace is free. */
  alcove?: 'bargain' | 'grace';
  /** Pedestals of one group: taking one makes the others crumble. */
  group?: number;
  /** The Grace pedestal's light: times Wick's shots have hit it. */
  lightHits?: number;
}

/** A dropped flare counting down. */
export interface Flare {
  x: number;
  y: number;
  fuse: number;
}

/** The shop's statue. */
export interface Statue {
  x: number;
  y: number;
  alive: boolean;
}

/** A pickup as remembered by a room Wick has left. */
export interface SavedPickup {
  defId: string;
  x: number;
  y: number;
  price: number;
}
