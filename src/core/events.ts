/** Typed event bus. Systems emit; the HUD, audio, juice and (later) item hooks listen. */

export type Handler<T> = (payload: T) => void;

export class EventBus<E extends object> {
  private handlers: { [K in keyof E]?: Handler<E[K]>[] } = {};

  /** Subscribe. Returns an unsubscribe function. */
  on<K extends keyof E>(type: K, fn: Handler<E[K]>): () => void {
    // Copy-on-write so emit() can iterate without allocating and without breaking on unsubscribe.
    const list = this.handlers[type];
    this.handlers[type] = list ? [...list, fn] : [fn];
    return () => this.off(type, fn);
  }

  off<K extends keyof E>(type: K, fn: Handler<E[K]>): void {
    const list = this.handlers[type];
    if (!list) return;
    this.handlers[type] = list.filter((h) => h !== fn);
  }

  emit<K extends keyof E>(type: K, payload: E[K]): void {
    const list = this.handlers[type];
    if (!list) return;
    for (let i = 0; i < list.length; i++) (list[i] as Handler<E[K]>)(payload);
  }

  clear(): void {
    this.handlers = {};
  }
}

export type Owner = 'player' | 'enemy';

/** Every gameplay event. Add new ones here so listeners stay typed. */
export interface GameEvents {
  /** A floor begins: the run's first floor, or after dropping through a trapdoor. */
  floorStarted: { floor: number; seed: string; biome: string; name: string; whisper: string; omen: string };
  /**
   * Wick walked through a door. Sent just before the switch (world.room is still the room being left);
   * roomEntered follows in the same step. The renderer slides for `steps`.
   */
  roomTransition: { from: number; to: number; side: 'N' | 'E' | 'S' | 'W'; slot: number; steps: number };
  roomEntered: { index: number; type: string; firstVisit: boolean };
  /** `first` is false when a room is cleared again (a mimic or a chest's ambush after the real fight). */
  roomCleared: { index: number; type: string; first: boolean };
  doorsChanged: { open: boolean };
  bossIntro: { defId: string; name: string; line: string; steps: number };
  /** `hatch`: the alternate path's hatch, opening with the trapdoor (null if this room has none). */
  trapdoorOpened: { x: number; y: number; hatch: { x: number; y: number; biome: string } | null };
  /** `branch`: the alternate biome Wick dropped into through the hatch (null: the trapdoor). */
  trapdoorEntered: { floor: number; branch: string | null };
  shotFired: { x: number; y: number; dirX: number; dirY: number; owner: Owner };
  shotHit: { x: number; y: number; damage: number; owner: Owner };
  /** vx, vy: the shot's velocity when it ended (px per second), for the view. */
  shotExpired: { x: number; y: number; vx: number; vy: number; wall: boolean; owner: Owner };
  enemySpawned: { id: number; defId: string; x: number; y: number };
  enemyHurt: { id: number; defId: string; x: number; y: number; damage: number; hp: number; maxHp: number };
  enemyKilled: { id: number; defId: string; x: number; y: number; color: number; big: boolean };
  /** A boss moved on to its next phase (2 or 3). */
  bossPhase: { id: number; x: number; y: number; phase: number };
  /** A leeching champion healed an enemy near it. */
  enemyHealed: { id: number; x: number; y: number };
  enemyTell: { id: number; defId: string; kind: string; x: number; y: number };
  enemyAttack: { id: number; defId: string; kind: string; x: number; y: number };
  enemyLanded: { id: number; x: number; y: number };
  /** `twin`: it was The Pair's second flame that was hit. */
  playerHurt: { x: number; y: number; halves: number; hpHalves: number; source: string; twin?: boolean };
  playerHealed: { hpHalves: number };
  playerDied: { source: string; x: number; y: number };
  hitStop: { steps: number };
  // Milestone 3: economy and items.
  pickupCollected: { defId: string; kind: string; x: number; y: number };
  itemGained: { id: string; name: string; tagline: string };
  statsChanged: { before: Record<string, number>; after: Record<string, number> };
  heartsFull: { x: number; y: number };
  gildedBurst: { x: number; y: number; gears: number };
  sootBurst: { x: number; y: number; steps: number };
  pedestalSpawned: { x: number; y: number; itemId: string };
  cantAfford: { x: number; y: number; price: number };
  purchased: { x: number; y: number; price: number };
  /** Gears paid to a beggar or a machine. */
  gearsPaid: { gears: number };
  chestOpened: { x: number; y: number; defId: string; mimic: boolean };
  chestLocked: { x: number; y: number; needs: 'key' | 'flares' };
  doorLocked: { side: 'N' | 'E' | 'S' | 'W'; x: number; y: number };
  doorUnlocked: { side: 'N' | 'E' | 'S' | 'W'; slot: number };
  teleported: { from: number; to: number };
  flareDropped: { x: number; y: number };
  flareExploded: { x: number; y: number; radius: number };
  rockBroken: { x: number; y: number };
  wallOpened: { side: 'N' | 'E' | 'S' | 'W'; slot: number; to: number };
  // Milestone 5: obstacles and hazards.
  /** A crate, urn, barrel, marked rock or bookshelf broke (tile code from roomLoader). */
  obstacleBroken: { x: number; y: number; tile: number };
  /** A shot hit a crate that didn't break yet. */
  obstacleHit: { x: number; y: number };
  /** A bell tile in the room rang: cracked walls show. */
  bellTileRung: { x: number; y: number };
  lanternLit: { x: number; y: number };
  lanternsDoused: { x: number; y: number };
  /** Lampjack's shield (or another front shield) stopped a shot. */
  shieldBlock: { x: number; y: number };
  /** The Margin Wraith's look-alikes crumble; the Librarian fades between lecterns. */
  enemyVanish: { x: number; y: number; id: number };
  /** The finale: the water took an edge of the arena; a water hand rose; the Great Lantern burns again. */
  waterRose: { side: 'N' | 'E' | 'S' | 'W' };
  handRose: { x: number; y: number };
  greatLanternLit: { x: number; y: number };
  /** The Undertow is beaten: the Lantern relights (the ending plays, then the run ends). */
  finaleEnding: { steps: number };
  pistonSlam: { x: number; y: number };
  steamBurst: { x: number; y: number; radius: number };
  leakDrip: { x: number; y: number };
  statueDestroyed: { x: number; y: number; gears: number };
  /** The live room's tiles or doors changed (rocks, walls): redraw it. */
  roomChanged: { index: number };
  // Milestone 4: synergies.
  shotBounced: { x: number; y: number };
  shotExploded: { x: number; y: number; radius: number };
  shotBlocked: { x: number; y: number };
  chainZap: { x1: number; y1: number; x2: number; y2: number };
  bladeCaught: { x: number; y: number };
  beamCharged: { x: number; y: number };
  beamFired: { x: number; y: number; count: number };
  ringWave: { x: number; y: number; radius: number };
  statusApplied: { id: number; effect: string; x: number; y: number };
  enemyShattered: { x: number; y: number };
  flaskBurst: { x: number; y: number };
  sootCloud: { x: number; y: number };
  mothSpawned: { x: number; y: number };
  timeSlow: { steps: number; radius: number };
  transformed: { id: string; name: string; tagline: string };
  activeCharged: { charge: number; max: number; full: boolean };
  activeUsed: { id: string; effect: string };
  activeFailed: { reason: string };
  rewound: { to: number };
  bellRung: { x: number; y: number };
  snuffed: { x: number; y: number };
  dashed: { x: number; y: number };
  jarCaptured: { shots: number; gears: number };
  // Milestone 6: consumables and charms.
  alcoveRolled: { chance: number; opened: boolean };
  alcoveChoice: { kind: 'bargain' | 'grace'; debt: number; grace: number };
  pedestalCrumbled: { x: number; y: number };
  bargainRefused: { x: number; y: number };
  graceLightHit: { x: number; y: number; hits: number };
  revived: { item: string; name: string; x: number; y: number };
  omenRedirect: { from: number; to: number };
  npcUsed: { id: string; x: number; y: number; paid: boolean };
  npcRefused: { id: string; x: number; y: number };
  npcLeft: { id: string; x: number; y: number };
  npcKilled: { id: string; x: number; y: number };
  machineBroken: { id: string; x: number; y: number };
  fortune: { text: string; x: number; y: number };
  cupsStarted: { x: number; y: number };
  cupsResult: { won: boolean; x: number; y: number };
  altarUsed: { uses: number; x: number; y: number; hpHalves: number };
  loreFound: { id: string; text: string; count: number };
  challengeWave: { wave: number; of: number };
  doorBarred: { side: 'N' | 'E' | 'S' | 'W'; reason: string };
  consumableGained: { kind: 'tincture' | 'card' | 'charm'; id: string; name: string; description: string };
  consumableUsed: {
    kind: 'tincture' | 'card';
    id: string;
    name: string;
    description: string;
    named: boolean;
  };
  consumableFailed: { reason: string };
  consumableSwapped: { id: string };
  timeStopped: { steps: number };
  criticalHit: { x: number; y: number };
  mapForgotten: Record<string, never>;
  mapRevealed: Record<string, never>;
  sealBroke: { x: number; y: number };
  keySaved: { x: number; y: number };
  /** The run is over: Wick's flame went out (`won` false) or the demo's last floor was finished. */
  /** `ending`: 'death', 'undertow' (won), 'blocked' (the way down isn't open yet), later the alternate finales. */
  runEnded: { won: boolean; cause: string; ending: string; steps: number; floor: number; kills: number };
}
