/**
 * Effects that item hooks name in items.json (`hooks: [{ on, effect, params }]`). Each takes the World,
 * the item's numbers and the hook's context. Add new effects here and to HOOK_EFFECTS in validate.ts.
 */
import type { HookName } from '../../schema/types';
import type { World } from '../world';
import { addFamiliar } from './familiars';
import type { HookContexts } from './hooks';
import { shotBlast } from './shots';

type Effect = (w: World, params: Record<string, number>, ctx: HookContexts[HookName]) => void;

export const EFFECTS: Record<string, Effect> = {
  /** Moth Swarm: friendly moths (shared cap). */
  spawnMoth(w, params) {
    for (let i = 0; i < params['count']!; i++)
      if (addFamiliar(w, 'moth')) w.bus.emit('mothSpawned', { x: w.player.x, y: w.player.y });
  },
  /** Oil Reservoir: extra active charge. */
  chargeActive(w, params) {
    w.chargeActive(params['amount']!);
  },
  /** Sooty Lungs: a soot cloud around Wick that hurts enemies. */
  sootCloud(w, params) {
    const p = w.player;
    w.addArea(
      'soot',
      p.x,
      p.y,
      params['radiusTiles']! * w.tuning.tileSize,
      Math.round(params['seconds']! * w.hz),
      params['damage']! * w.fixedDamageScale,
      params['tickSteps']!,
      0,
    );
    w.bus.emit('sootCloud', { x: p.x, y: p.y });
  },
  /** Hungry Flame: a kill sometimes gives ember. */
  emberOnKill(w, params) {
    if (!w.dropRng.chance(params['chance']!)) return;
    if (w.player.health.addEmber(params['halves']!) > 0)
      w.bus.emit('playerHealed', { hpHalves: w.player.health.totalHalves });
  },
  /** Cinder Tithe: being hurt costs gears. */
  loseGears(w, params) {
    const inv = w.inventory;
    const n = Math.min(inv.gears, params['amount']!);
    if (n > 0) inv.spend('gears', n);
  },
  /** Mended Wick: heals at the start of each floor. */
  healPlayer(w, params) {
    const h = w.player.health;
    if (h.heal(params['halves']!) > 0) w.bus.emit('playerHealed', { hpHalves: h.totalHalves });
  },
  /** Votive Glass, part 1: each room starts with its shield up. */
  roomShield(w) {
    w.roomShield = 1;
  },
  /** Votive Glass, part 2: the shield takes the room's first hit. */
  blockHit(w, _params, ctx) {
    const c = ctx as HookContexts['onPlayerHurt'];
    if (w.roomShield <= 0 || c.cancel || c.halves <= 0) return;
    w.roomShield = 0;
    c.cancel = true;
    w.player.invuln = w.tuning.player.invulnSteps;
    w.bus.emit('sealBroke', { x: w.player.x, y: w.player.y });
  },
  /** Hearth Bell: a cleared room sometimes leaves half a wax heart. */
  waxOnClear(w, params) {
    if (w.dropRng.chance(params['chance']!)) w.spawnPickup('wax_half', w.player.x, w.player.y);
  },
  /** Kindling Purse: a kill sometimes drops a gear where the enemy fell. */
  gearOnKill(w, params, ctx) {
    const c = ctx as HookContexts['onKill'];
    if (w.dropRng.chance(params['chance']!)) w.spawnPickup('gear_copper', c.x, c.y);
  },
  /** Moth Lamp: a kill sometimes calls a friendly moth (shared cap). */
  mothOnKill(w, params) {
    if (!w.combatRng.chance(params['chance']!)) return;
    if (addFamiliar(w, 'moth')) w.bus.emit('mothSpawned', { x: w.player.x, y: w.player.y });
  },
  /** Death Knell: a kill stuns the enemies near it. */
  knell(w, params, ctx) {
    const c = ctx as HookContexts['onKill'];
    const r = params['radiusTiles']! * w.tuning.tileSize;
    const steps = Math.round(params['seconds']! * w.hz);
    let any = false;
    for (const e of w.enemies.items) {
      if (!e.active || e.dying >= 0 || e.hidden || e.charm > 0 || e === c.enemy) continue;
      if (Math.hypot(e.x - c.x, e.y - c.y) >= r + e.radius) continue;
      e.stun = Math.max(e.stun, e.def.boss ? Math.round(steps * w.tuning.status.bossDurationMult) : steps);
      any = true;
    }
    if (any) w.bus.emit('ringWave', { x: c.x, y: c.y, radius: r });
  },
  /** Grudge Coal: being hurt throws a blast out from Wick. */
  hurtBlast(w, params) {
    const p = w.player;
    const r = params['radiusTiles']! * w.tuning.tileSize;
    w.bus.emit('ringWave', { x: p.x, y: p.y, radius: r });
    shotBlast(w, null, p.x, p.y, r, params['damage']! * w.fixedDamageScale, params['knockback']!);
  },
  /** Flare Pouch: a cleared room sometimes leaves a flare. */
  flareOnClear(w, params) {
    if (w.dropRng.chance(params['chance']!)) w.spawnPickup('flare_single', w.player.x, w.player.y);
  },
  /**
   * Burning Soles: while Wick is moving, the ground he crosses burns for a moment. A patch goes down each time he
   * has moved `spacingTiles` from the last one, so the trail is unbroken however fast he runs, and patches only
   * just overlap (an enemy standing on the trail is in one or two of them).
   */
  fireTrail(w, params) {
    const p = w.player;
    if (p.state !== 'alive' || w.enemies.inUse === 0) return;
    if (Math.hypot(p.vx, p.vy) < params['minSpeed']!) return;
    const T = w.tuning.tileSize;
    if (Math.hypot(p.x - w.soleX, p.y - w.soleY) < params['spacingTiles']! * T) return;
    w.soleX = p.x;
    w.soleY = p.y;
    w.addArea(
      'embers',
      p.x,
      p.y,
      params['radiusTiles']! * T,
      Math.round(params['seconds']! * w.hz),
      params['damage']! * w.fixedDamageScale,
      params['tickSteps']!,
      0,
    );
  },
};
