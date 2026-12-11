/**
 * The Pair (the seventh character): a second flame that moves and shoots mirrored, left for right, with hearts
 * of its own. World keeps it in `twin` and swaps it into `player` (asTwin) for the shared code: shooting,
 * hurting, healing from pickups. Only the first flame uses doors, actives, flares and consumables.
 */
import type { InputFrame, ShootDir } from '../core/input';
import type { Player } from '../entities/player';
import { isSlotKind } from './consumables';
import { useExtraLife } from './omens';
import { MASK_PLAYER, MASK_PLAYER_FLYING, TILE_DOOR_OPEN } from './roomLoader';
import type { World } from './world';

/** The second flame stays in the room: an open doorway is a wall to it. */
const TWIN_MASK = MASK_PLAYER | (1 << TILE_DOOR_OPEN);
const TWIN_MASK_FLYING = MASK_PLAYER_FLYING | (1 << TILE_DOOR_OPEN);

/** Left for right; up and down stay. */
export function mirrorDir(d: ShootDir): ShootDir {
  return d === 2 ? 4 : d === 4 ? 2 : d;
}

/** One step of the second flame, after the first has moved. */
export function updateTwin(w: World, input: InputFrame): void {
  const tw = w.twin;
  if (!tw) return;
  if (tw.state === 'dying') {
    tw.deathTimer--;
    tw.vx *= 0.8;
    tw.vy *= 0.8;
    if (tw.deathTimer > 0) return;
    if (w.asTwin(() => useExtraLife(w))) return;
    tw.state = 'dead';
    w.endRun(false, tw.cause, 'death');
    return;
  }
  if (tw.state === 'dead') return;
  w.asTwin(() => {
    if (tw.soak > 0) tw.soak--;
    if (tw.slow > 0) tw.slow--;
    moveTwin(w, tw, -input.moveX, input.moveY);
    if (tw.invuln > 0) tw.invuln--;
    if (tw.recoil > 0) tw.recoil--;
    w.updateShooting(mirrorDir(input.shoot));
    touchPickups(w, tw);
  });
}

function moveTwin(w: World, p: Player, mx: number, my: number): void {
  const tp = w.tuning.player;
  const waterproof = w.perks.has('waterImmune');
  p.onWater = w.room.isWater(p.x, p.y);
  const inInk = !w.canFly && w.room.isInk(p.x, p.y);
  const full = tp.baseSpeed * w.stats.speed;
  const max =
    full *
    (p.onWater && !waterproof ? 1 - w.tuning.terrain.waterSlow : 1) *
    (inInk ? 1 - w.tuning.terrain.inkSlow : 1) *
    (p.slow > 0 && !waterproof ? w.tuning.status.playerSlowMult : 1);
  const moving = mx !== 0 || my !== 0;
  const rate = full / (moving ? tp.accelSteps : tp.decelSteps);
  let dx = mx * max - p.vx;
  let dy = my * max - p.vy;
  const dl = Math.hypot(dx, dy);
  if (dl > rate) {
    dx = (dx / dl) * rate;
    dy = (dy / dl) * rate;
  }
  p.vx += dx;
  p.vy += dy;
  let kx = 0;
  let ky = 0;
  if (p.kbSteps > 0) {
    const f = p.kbSteps / tp.knockbackDecaySteps;
    kx = p.kbx * f;
    ky = p.kby * f;
    p.kbSteps--;
  }
  p.x += (p.vx + kx) / w.hz;
  p.y += (p.vy + ky) / w.hz;
  if (w.room.resolveCircle(p, p.radius, w.canFly ? TWIN_MASK_FLYING : TWIN_MASK)) {
    const ax = p.x - (p.px + (p.vx + kx) / w.hz);
    const ay = p.y - (p.py + (p.vy + ky) / w.hz);
    if (Math.abs(ax) > 0.01 && Math.sign(ax) !== Math.sign(p.vx)) p.vx = 0;
    if (Math.abs(ay) > 0.01 && Math.sign(ay) !== Math.sign(p.vy)) p.vy = 0;
  }
}

/** Hearts, gears, keys and flares on the floor: the second flame picks them up too (not shop stock or chests). */
function touchPickups(w: World, p: Player): void {
  if (p.state !== 'alive') return;
  const tp = w.tuning.pickups;
  for (const pk of w.pickups.items) {
    if (!pk.active || pk.price > 0 || pk.def.kind === 'chest' || isSlotKind(pk.def.kind)) continue;
    if (pk.delay > 0 || pk.z >= tp.touchHeight) continue;
    if (Math.hypot(pk.x - p.x, pk.y - p.y) >= p.radius + tp.radius) continue;
    if (!w.canUse(pk.def)) continue;
    w.collect(pk.def, pk.x, pk.y);
    w.pickups.release(pk);
  }
}

/** On entering a room: the second flame stands mirrored across the room from the first. */
export function placeTwin(w: World): void {
  const tw = w.twin;
  if (!tw) return;
  const p = w.player;
  const T = w.room.tile;
  const W = w.room.cols * T;
  // Standing in the middle (a new floor, a jump): step apart, so the two flames don't start on top of each other.
  const gap = w.tuning.player.twinGapTiles * T;
  if (Math.abs(W - 2 * p.x) < gap) {
    const nx = (W - gap) / 2;
    if (
      w.room.isOpenFloor(Math.floor(nx / T), Math.floor(p.y / T)) &&
      w.room.isOpenFloor(Math.floor((W - nx) / T), Math.floor(p.y / T))
    )
      p.x = p.px = nx;
  }
  const x = W - p.x;
  const y = p.y;
  const tx = Math.floor(x / T);
  const ty = Math.floor(y / T);
  if (w.room.isOpenFloor(tx, ty)) {
    tw.x = x;
    tw.y = y;
  } else w.placeNear(tx, ty, tw);
  tw.vx = tw.vy = 0;
  tw.kbSteps = 0;
  tw.charge = 0;
  tw.dash = 0;
  tw.px = tw.x;
  tw.py = tw.y;
}
