/**
 * Effects that item hooks name in items.json (`hooks: [{ on, effect, params }]`). Each takes the World,
 * the item's numbers and the hook's context. Add new effects here and to HOOK_EFFECTS in validate.ts.
 */
import type { HookName } from '../../schema/types';
import type { World } from '../world';
import { addFamiliar } from './familiars';
import type { HookContexts } from './hooks';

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
      params['damage']!,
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
};
