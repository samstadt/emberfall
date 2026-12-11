/**
 * The room-clearing bot (PROMPT.md §30, Milestone 5: "no softlocks"). Wick walks to the
 * nearest enemy along a tile path, lines up on a row or column and fires until the room is clear.
 * Against a shielded enemy (the Lampjack) it only picks firing spots off to the side of the shield.
 * Wick takes hits as usual (knockback, i-frames) but his hearts refill every step, so he never dies.
 * Shared by `npm run room-check` (every template on every floor of its biome) and the quick version in
 * `npm test`.
 */
import { snapToDir, type InputFrame, type ShootDir } from '../src/core/input';
import type { Enemy } from '../src/entities/enemy';
import { baseShot } from '../src/systems/combat/volley';
import { MASK_PLAYER, MASK_PLAYER_FLYING, MASK_SHOT, SHOT_BREAKABLE } from '../src/systems/roomLoader';

/** What stops Wick's feet: pits and deep water don't stop a flying Wick (Ghostlight, flight items). */
const walkMask = (w: World): number => (w.canFly ? MASK_PLAYER_FLYING : MASK_PLAYER);
import type { World } from '../src/systems/world';
import { shieldBehavior } from '../src/systems/ai';

export interface RoomRun {
  floor: number;
  index: number;
  templateId: string;
  type: string;
  cleared: boolean;
  steps: number;
  error: string | null;
  /** Hits Wick took (he can't die: his hearts refill every step). */
  hits: number;
  /** What was left when time ran out. */
  left: string[];
}

const DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

function blocked(w: World, tx: number, ty: number, mask: number): boolean {
  const r = w.room;
  if (tx < 0 || ty < 0 || tx >= r.cols || ty >= r.rows) return true;
  return ((1 << r.tiles[ty * r.cols + tx]!) & mask) !== 0;
}

/**
 * Tile steps from every tile to (gx, gy), over tiles Wick can walk on or shoot his way through,
 * going around the tile `avoid` (the shielded enemy he is flanking), if given.
 */
function distanceField(w: World, gx: number, gy: number, out: Int32Array, avoid = -1): void {
  const r = w.room;
  const canBreak = !w.loadout.mods.spectral;
  out.fill(-1);
  const q: number[] = [gy * r.cols + gx];
  out[q[0]!] = 0;
  for (let h = 0; h < q.length; h++) {
    const i = q[h]!;
    const x = i % r.cols;
    const y = (i - x) / r.cols;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx;
      const ny = y + dy;
      // Crates, urns and barrels are in the way only until they're shot (spectral shots pass them by).
      if (blocked(w, nx, ny, walkMask(w)) && (!canBreak || !blocked(w, nx, ny, SHOT_BREAKABLE))) continue;
      const j = ny * r.cols + nx;
      if (out[j]! >= 0 || j === avoid) continue;
      out[j] = out[i]! + 1;
      q.push(j);
    }
  }
}

/** The enemy the bot went for last step: it sticks with it unless another is a tile closer. */
let lastTarget = -1;

function nearestTarget(w: World): Enemy | null {
  const p = w.player;
  let best: Enemy | null = null;
  let bestD = Infinity;
  for (const e of w.enemies.items) {
    if (!e.active || e.dying >= 0 || e.hidden) continue;
    // Like a player would, go for summoners first.
    const summoner = e.behaviors.some((b) => b.kind === 'summon');
    // Two enemies about as far away would have it turn back and forth between them for ever.
    const d =
      Math.hypot(e.x - p.x, e.y - p.y) -
      (summoner ? 6 * w.room.tile : 0) -
      (e.id === lastTarget ? w.room.tile : 0);
    if (d < bestD) {
      bestD = d;
      best = e;
    }
  }
  lastTarget = best?.id ?? -1;
  return best;
}

/** Jumps to room `index` of the world's floor and clears it. */
/** Wick's hearts back to full; characters without wax (Spark, Soot, Ghostlight) are topped up to 2 hearts. */
function refill(w: World): void {
  // The Pair's second flame refills too.
  if (w.twin) w.twin.health.fill();
  const h = w.player.health;
  h.fill();
  if (!h.noWax && h.waxContainers > 0) return;
  const short = 4 - h.totalHalves;
  if (short <= 0) return;
  if (h.only === 'soot') h.addSoot(short);
  else h.addEmber(short);
}

/** Steps on a firing spot with nothing hurt before the bot tries another, and what the old one then costs. */
const STALL_STEPS = 150;
const STALL_COST = 40;

export function clearRoom(w: World, index: number, maxSteps: number): RoomRun {
  const fr = w.layout.rooms[index]!;
  const run: RoomRun = {
    floor: w.floor,
    index,
    templateId: fr.templateId,
    type: fr.type,
    cleared: false,
    steps: 0,
    error: null,
    hits: 0,
    left: [],
  };
  // Counted only while this room runs: the listener goes even when the room throws.
  const offHits = w.bus.on('playerHurt', () => run.hits++);
  // When nothing has been hurt for a while (corkscrew shots weaving past a small enemy, or clipping the shelf
  // beside the lane), the bot stops favouring the tile it has been firing from, as a person would shift.
  let step = 0;
  let lastHurt = 0;
  const shunned = new Set<number>();
  const offHurt = w.bus.on('enemyHurt', () => {
    lastHurt = step;
    shunned.clear();
  });
  const off = (): void => {
    offHits();
    offHurt();
  };
  try {
    w.debugGoto(index);
    // Not god mode: hits knock Wick back and give him i-frames, as in play. His hearts refill instead.
    w.god = false;
    const T = w.room.tile;
    const fromWick = new Int32Array(w.room.cols * w.room.rows);
    const toGoal = new Int32Array(w.room.cols * w.room.rows);
    const f: InputFrame = { moveX: 0, moveY: 0, shoot: 0, pressed: 0 };
    let lastCharge = 0;
    for (let i = 0; i < maxSteps; i++) {
      step = i;
      if (w.roomState.cleared && w.enemies.inUse === 0) {
        run.cleared = true;
        run.steps = i;
        break;
      }
      const p = w.player;
      const e = nearestTarget(w);
      f.moveX = f.moveY = 0;
      f.shoot = 0;
      if (e) {
        const dx = e.x - p.x;
        const dy = e.y - p.y;
        const cols = w.room.cols;
        const ptx = Math.floor(p.x / T);
        const pty = Math.floor(p.y / T);
        const etx = Math.min(cols - 1, Math.max(0, Math.floor(e.x / T)));
        const ety = Math.min(w.room.rows - 1, Math.max(0, Math.floor(e.y / T)));
        const dist = Math.hypot(dx, dy);
        let breakDir: ShootDir = 0;
        // The finale's rite: the Undertow can't be hurt until Wick has stood on the Great Lantern.
        const rite = w.finale.lantern && !w.finale.lit && w.finale.goal > 0 ? w.finale.lantern : null;
        const riteTile = rite ? Math.floor(rite.y / T) * cols + Math.floor(rite.x / T) : -1;
        if (rite && riteTile === pty * cols + ptx) {
          f.moveX = Math.max(-1, Math.min(1, (rite.x - p.x) / (T / 4)));
          f.moveY = Math.max(-1, Math.min(1, (rite.y - p.y) / (T / 4)));
        } else if (rite) {
          distanceField(w, riteTile % cols, Math.floor(riteTile / cols), toGoal);
          let bx = 0;
          let by = 0;
          let bd = toGoal[pty * cols + ptx]! < 0 ? Infinity : toGoal[pty * cols + ptx]!;
          for (const [ox, oy] of DIRS) {
            const d = toGoal[(pty + oy) * cols + ptx + ox];
            if (d !== undefined && d >= 0 && d < bd) {
              bd = d;
              bx = ox;
              by = oy;
            }
          }
          f.moveX = bx === 0 && by === 0 ? Math.sign(rite.x - p.x) : ((ptx + bx + 0.5) * T - p.x) / (T / 3);
          f.moveY = bx === 0 && by === 0 ? Math.sign(rite.y - p.y) : ((pty + by + 0.5) * T - p.y) / (T / 3);
        } else if (dist < (e.def.anchored ? 0.6 : 1.2) * T) {
          // On top of Wick (or a chaser close by): step to the open neighbouring tile farthest from it.
          let best = -Infinity;
          for (let oy = -1; oy <= 1; oy++)
            for (let ox = -1; ox <= 1; ox++) {
              if ((ox === 0 && oy === 0) || blocked(w, ptx + ox, pty + oy, walkMask(w))) continue;
              // A diagonal step needs both sides open, or Wick snags on the corner.
              if (
                ox &&
                oy &&
                (blocked(w, ptx + ox, pty, walkMask(w)) || blocked(w, ptx, pty + oy, walkMask(w)))
              )
                continue;
              const cx = (ptx + ox + 0.5) * T;
              const cy = (pty + oy + 0.5) * T;
              const d = Math.hypot(cx - e.x, cy - e.y);
              if (d > best) {
                best = d;
                f.moveX = (cx - p.x) / (T / 3);
                f.moveY = (cy - p.y) / (T / 3);
              }
            }
        } else {
          // Pick a firing spot: a tile in the enemy's row or column, 2–6 tiles away with a clear line.
          // A shield blocks shots that come from in front of it, so flank it: skip spots inside its arc
          // (plus a margin, since it keeps turning toward Wick).
          const shield = shieldBehavior(e);
          const shieldHalf = shield ? ((shield.arcDeg / 2 + 25) * Math.PI) / 180 : 0;
          // Walk around a shielded enemy, not through its front, to get behind it.
          const avoid = shield && ety * cols + etx !== pty * cols + ptx ? ety * cols + etx : -1;
          distanceField(w, ptx, pty, fromWick, avoid);
          let spot = -1;
          let spotCost = Infinity;
          // No farther than the shots reach: a short Range, or shots that turn back halfway (boomerang).
          const lo = w.loadout;
          const reach =
            (w.stats.range + lo.rangeBonus) * (lo.mods.boomerang ? w.tuning.shotFx.boomerangTurnFraction : 1);
          const maxK = lo.weapon === 'lob' ? 6 : Math.max(1, Math.min(6, Math.floor(reach - 0.5)));
          for (const [ox, oy] of DIRS) {
            for (let k = 1; k <= maxK; k++) {
              const tx = etx + ox * k;
              const ty = ety + oy * k;
              if (blocked(w, tx, ty, MASK_SHOT & ~SHOT_BREAKABLE)) break;
              if (blocked(w, tx, ty, walkMask(w))) continue;
              const d = fromWick[ty * cols + tx]!;
              if (d < 0) continue;
              if (shield) {
                let diff = Math.atan2(oy, ox) - e.face;
                while (diff > Math.PI) diff -= Math.PI * 2;
                while (diff < -Math.PI) diff += Math.PI * 2;
                if (Math.abs(diff) <= shieldHalf) continue;
              }
              const cost = d + (k === 1 ? 4 : 0) + (shunned.has(ty * cols + tx) ? STALL_COST : 0);
              if (cost < spotCost) {
                spotCost = cost;
                spot = ty * cols + tx;
              }
            }
          }
          if (spot < 0 && shield) {
            // Backed into a corner with its shield toward every spot: walk to the middle of the
            // room so it follows Wick out, and flank it there.
            let best = Infinity;
            const mx = cols / 2;
            const my = w.room.rows / 2;
            for (let i = 0; i < fromWick.length; i++) {
              if (fromWick[i]! < 0) continue;
              const d = Math.hypot((i % cols) + 0.5 - mx, Math.floor(i / cols) + 0.5 - my);
              if (d < best) {
                best = d;
                spot = i;
              }
            }
          }
          const goal = spot >= 0 ? spot : ety * cols + etx;
          if (goal === pty * cols + ptx) {
            if (i - lastHurt > STALL_STEPS) {
              shunned.add(goal);
              lastHurt = i;
            }
            // On the spot: slide along it until lined up with the enemy, staying inside the tile.
            const gx = Math.floor(goal % cols);
            const gy = Math.floor(goal / cols);
            // Line up with the enemy, but keep the whole shot inside the tile's lane, so a big shot doesn't clip a
            // rock beside the line.
            const shotR = w.tuning.shots.baseRadius * baseShot(w.stats, w.tuning).sizeMult * w.shotSizeMult;
            const m = Math.min(T / 2, shotR + 1);
            if (gx === etx) f.moveX = (Math.min((gx + 1) * T - m, Math.max(gx * T + m, e.x)) - p.x) / 3;
            else f.moveY = (Math.min((gy + 1) * T - m, Math.max(gy * T + m, e.y)) - p.y) / 3;
          } else {
            distanceField(w, goal % cols, Math.floor(goal / cols), toGoal, avoid);
            const here = toGoal[pty * cols + ptx]!;
            let bx = 0;
            let by = 0;
            let bd = here < 0 ? Infinity : here;
            for (const [ox, oy] of DIRS) {
              const d = toGoal[(pty + oy) * cols + ptx + ox];
              if (d !== undefined && d >= 0 && d < bd) {
                bd = d;
                bx = ox;
                by = oy;
              }
            }
            if (bx === 0 && by === 0) {
              // No path (the enemy is over a pit or walled in by rocks): head straight at it.
              f.moveX = Math.sign(dx);
              f.moveY = Math.sign(dy);
            } else if (blocked(w, ptx + bx, pty + by, walkMask(w))) {
              // A crate or urn in the way: line up on it and shoot it.
              f.moveX = bx === 0 ? ((ptx + 0.5) * T - p.x) / (T / 3) : 0;
              f.moveY = by === 0 ? ((pty + 0.5) * T - p.y) / (T / 3) : 0;
              breakDir = snapToDir(bx, by);
            } else {
              // Aim for the centre of the next tile so Wick doesn't snag on corners.
              f.moveX = ((ptx + bx + 0.5) * T - p.x) / (T / 3);
              f.moveY = ((pty + by + 0.5) * T - p.y) / (T / 3);
            }
          }
        }
        f.moveX = Math.max(-1, Math.min(1, f.moveX));
        f.moveY = Math.max(-1, Math.min(1, f.moveY));
        f.shoot = breakDir || snapToDir(dx, dy);
        // A beam fires when the button is let go: let go once it stops charging, and only when it would hit
        // (knocked off the line, a person holds the charge until they're back on it).
        if (w.loadout.weapon === 'beam' && p.charge > 0 && p.charge === lastCharge) {
          const offLine = f.shoot === 1 || f.shoot === 3 ? Math.abs(dx) : Math.abs(dy);
          if (breakDir || offLine <= e.radius) f.shoot = 0;
        }
        lastCharge = p.charge;
      }
      refill(w);
      w.update(f);
      if (w.hooks.errors.length) throw new Error(w.hooks.errors.join('; '));
      if (!Number.isFinite(w.player.x) || !Number.isFinite(w.player.y))
        throw new Error('Wick left the world');
      if (w.roomIndex !== index) throw new Error(`Wick left the room (now in ${w.roomIndex})`);
    }
    if (!run.cleared) {
      run.steps = maxSteps;
      for (const e of w.enemies.items)
        if (e.active)
          run.left.push(
            `${e.def.id}${e.champion ? `(${e.champion})` : ''} at ${(e.x / T).toFixed(1)},${(e.y / T).toFixed(1)} hp ${e.hp.toFixed(1)} ${e.state}${e.hidden ? ' hidden' : ''}`,
          );
    }
  } catch (err) {
    run.error = err instanceof Error ? (err.stack ?? err.message) : String(err);
  } finally {
    off();
  }
  return run;
}
