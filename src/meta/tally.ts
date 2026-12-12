/**
 * What a run adds to meta progression (§23): kills, bosses, secrets found, gears spent and so on. The World keeps
 * the tally as it plays, and it is part of the run's saved state, so a saved run never counts anything twice.
 * The Run scene adds it to the save when the run ends.
 */
import type { World } from '../systems/world';
import { trackPlayLog, type FightLog, type OpenFight } from './playlog';

export interface RunTally {
  /** Kills by enemy id (the Bestiary). */
  kills: Record<string, number>;
  /** Bosses beaten this run, and the ones beaten without a hit in their fight. */
  bosses: string[];
  hitlessBosses: string[];
  /** Items, charms and consumables taken (the Relics tab). */
  relics: string[];
  /** Transformations gained. */
  transformations: string[];
  gearsSpent: number;
  flaresUsed: number;
  secretRooms: number;
  machinesBroken: number;
  challengesWon: number;
  /** The most passive items held at once. */
  mostItems: number;
  /** Gears picked up, and half hearts of damage taken (the Daily score, §24). */
  gearsGained: number;
  damageHalves: number;
  // For the run summary after a game over (after M8):
  /** Items gained, in order, with the floor each was found on. */
  itemLog: { id: string; floor: number }[];
  /** Damage dealt to enemies (no overkill). */
  damageDealt: number;
  roomsCleared: number;
  /** The run step each floor started on, by floor number. */
  floorStarts: Record<number, number>;
  /** Rooms entered on the current floor, in the order Wick went through them. */
  route: number[];
  // Run stats from real play (playlog.ts):
  fights: FightLog[];
  fight: OpenFight | null;
  /** Half hearts lost to each source, and on each floor. */
  hitSources: Record<string, number>;
  floorHits: Record<number, number>;
}

export function newTally(): RunTally {
  return {
    kills: {},
    bosses: [],
    hitlessBosses: [],
    relics: [],
    transformations: [],
    gearsSpent: 0,
    flaresUsed: 0,
    secretRooms: 0,
    machinesBroken: 0,
    challengesWon: 0,
    mostItems: 0,
    gearsGained: 0,
    damageHalves: 0,
    itemLog: [],
    damageDealt: 0,
    roomsCleared: 0,
    floorStarts: {},
    route: [],
    fights: [],
    fight: null,
    hitSources: {},
    floorHits: {},
  };
}

const addOnce = (list: string[], id: string): void => {
  if (!list.includes(id)) list.push(id);
};

/** Keeps `w.tally` up to date from the World's own events. */
export function trackTally(w: World): void {
  const bus = w.bus;
  trackPlayLog(w);
  bus.on('enemyKilled', (e) => {
    const t = w.tally;
    t.kills[e.defId] = (t.kills[e.defId] ?? 0) + 1;
    if (!w.data.enemies.get(e.defId)?.boss) return;
    addOnce(t.bosses, e.defId);
    if (!w.bossHit) addOnce(t.hitlessBosses, e.defId);
  });
  bus.on('itemGained', (e) => {
    w.tally.itemLog.push({ id: e.id, floor: w.floor });
    addOnce(w.tally.relics, e.id);
    w.tally.mostItems = Math.max(w.tally.mostItems, w.inventory.items.length);
  });
  bus.on('consumableGained', (e) => addOnce(w.tally.relics, `${e.kind}:${e.id}`));
  bus.on('transformed', (e) => addOnce(w.tally.transformations, e.id));
  bus.on('purchased', (e) => (w.tally.gearsSpent += e.price));
  bus.on('gearsPaid', (e) => (w.tally.gearsSpent += e.gears));
  bus.on('flareDropped', () => w.tally.flaresUsed++);
  bus.on('pickupCollected', (e) => {
    if (e.kind === 'gear') w.tally.gearsGained += w.data.pickups.get(e.defId)?.amount ?? 0;
  });
  bus.on('playerHurt', (e) => (w.tally.damageHalves += e.halves));
  bus.on('machineBroken', () => w.tally.machinesBroken++);
  bus.on('enemyHurt', (e) => (w.tally.damageDealt += e.damage + Math.min(0, e.hp)));
  bus.on('floorStarted', (e) => {
    if (w.replayingStart) return;
    w.tally.floorStarts[e.floor] = w.runSteps;
    w.tally.route = [];
  });
  bus.on('roomEntered', (e) => {
    if (w.replayingStart) return;
    // Each move between rooms (a long run's route is cut short at its start).
    const r = w.tally.route;
    if (r[r.length - 1] !== e.index) r.push(e.index);
    if (r.length > 300) r.shift();
    if (e.firstVisit && (e.type === 'secret' || e.type === 'deepSecret')) w.tally.secretRooms++;
  });
  bus.on('roomCleared', (e) => {
    if (e.first) w.tally.roomsCleared++;
    if (e.first && e.type === 'challenge') w.tally.challengesWon++;
  });
}
