/**
 * The Bound Librarian's attacks (§19): teleporting between lecterns, lines of letters across the room, and the
 * ring of pages that turns and tightens with one gap.
 */
import type { Enemy } from '../../../entities/enemy';
import type { LineShotDef, PageRingDef, TeleportDef, TellDef } from '../../../schema/types';
import { beginTell, tickTell } from '../movers';
import type { AiWorld } from '../types';

const TIMER = 0;
const PHASE = 1;
const SPOT = 2;
const DEG = Math.PI / 180;

function ready(e: Enemy, s: number, w: AiWorld, d: { tell: TellDef }): boolean {
  const a = e.ai;
  if ((a[s + TIMER] as number) > 0) a[s + TIMER]! -= 1;
  if ((a[s + TIMER] as number) > 0 || e.busy !== 0 || e.hidden || e.fade < 1) return false;
  if (!w.targetOf(e).alive) return false;
  a[s + PHASE] = 1;
  beginTell(e, s, d.tell, w);
  return true;
}

export function bossIntervalInit(e: Enemy, s: number, interval: number, w: AiWorld): void {
  e.ai[s + TIMER] = w.aiRng.int(Math.min(40, interval), interval);
  e.ai[s + PHASE] = 0;
  e.ai[s + SPOT] = -1;
}

/** The room's lecterns, or four spots near the corners when it has none. */
function lecterns(w: AiWorld): { x: number; y: number }[] {
  const room = w.room;
  const T = room.tile;
  if (room.lecterns.length) return room.lecterns.map((l) => ({ x: (l.tx + 0.5) * T, y: (l.ty + 0.5) * T }));
  const x0 = 3.5 * T;
  const y0 = 3 * T;
  const x1 = room.width - 3.5 * T;
  const y1 = room.height - 3 * T;
  return [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x0, y: y1 },
    { x: x1, y: y1 },
  ];
}

// ---------------------------------------------------------------- teleport

const FADE_IN_STEPS = 20;

export function teleportUpdate(e: Enemy, d: TeleportDef, s: number, w: AiWorld): void {
  const a = e.ai;
  const phase = a[s + PHASE];
  if (phase === 0) {
    ready(e, s, w, d);
    return;
  }
  if (phase === 1) {
    // Fading out: the tell. She can still be hit.
    e.state = 'teleport:out';
    const done = tickTell(e, s, d.tell);
    e.fade = done ? 0 : 1 - e.tellProgress;
    if (!done) return;
    e.hidden = true;
    a[s + PHASE] = 2;
    a[s + TIMER] = d.goneSteps;
    w.emitAttack(e, 'teleport');
    return;
  }
  if (phase === 2) {
    e.state = 'teleport:gone';
    if ((a[s + TIMER]! -= 1) > 0) return;
    // The next lectern along (never the one she left), so where she'll be is never a surprise.
    const spots = lecterns(w);
    const now = a[s + SPOT] as number;
    const t = w.targetOf(e);
    let pick = (now + 1 + w.aiRng.int(0, spots.length - 2)) % spots.length;
    // Not right on top of Wick.
    for (let k = 0; k < spots.length; k++) {
      const p = spots[pick]!;
      if (pick !== now && Math.hypot(p.x - t.x, p.y - t.y) > 2.5 * w.room.tile) break;
      pick = (pick + 1) % spots.length;
    }
    const p = spots[pick]!;
    const f = w.freeSpotNear(p.x, p.y, e);
    e.x = e.px = f.x;
    e.y = e.py = f.y;
    a[s + SPOT] = pick;
    e.hidden = false;
    a[s + PHASE] = 3;
    a[s + TIMER] = FADE_IN_STEPS;
    return;
  }
  e.state = 'teleport:in';
  e.fade = 1 - Math.max(0, (a[s + TIMER]! -= 1) / FADE_IN_STEPS);
  if ((a[s + TIMER] as number) > 0) return;
  e.fade = 1;
  e.busy = 0;
  a[s + PHASE] = 0;
  a[s + TIMER] = Math.max(1, d.interval - d.tell.steps - d.goneSteps - FADE_IN_STEPS);
}

// ---------------------------------------------------------------- lineShot

/** A line of letters across the whole room through the boss, square to Wick, moving at him. One gap. */
export function lineShotUpdate(e: Enemy, d: LineShotDef, s: number, w: AiWorld): void {
  const a = e.ai;
  if (a[s + PHASE] === 0) {
    ready(e, s, w, d);
    return;
  }
  e.state = 'line:tell';
  if (!tickTell(e, s, d.tell)) return;
  const room = w.room;
  const T = room.tile;
  const t = w.targetOf(e);
  const aim = Math.atan2(t.y - e.y, t.x - e.x);
  // Snap to the nearest of 8 directions, so lines are easy to read.
  const dir = Math.round(aim / (Math.PI / 4)) * (Math.PI / 4);
  const px = -Math.sin(dir);
  const py = Math.cos(dir);
  const step = d.spacingTiles * T;
  const reach = Math.hypot(room.width, room.height);
  const spots: { x: number; y: number }[] = [];
  for (let k = -reach; k <= reach; k += step) {
    const x = e.x + px * k;
    const y = e.y + py * k;
    if (x < T * 1.25 || y < T * 1.25 || x > room.width - T * 1.25 || y > room.height - T * 1.25) continue;
    spots.push({ x, y });
  }
  const gapAt = spots.length > d.gap ? w.aiRng.int(0, spots.length - d.gap) : 0;
  spots.forEach((p, i) => {
    if (i >= gapAt && i < gapAt + d.gap) return;
    const shot = w.fireEnemyShot(e, dir, d.speed, d.color);
    if (!shot) return;
    shot.x = shot.px = p.x;
    shot.y = shot.py = p.y;
    shot.blockedByObstacles = false;
  });
  w.emitAttack(e, 'line');
  e.busy = 0;
  a[s + PHASE] = 0;
  a[s + TIMER] = Math.max(1, d.interval - d.tell.steps);
}

// ---------------------------------------------------------------- pageRing

/** Pages circle the room's middle in a ring that turns and slowly tightens, with one gap to slip through. */
export function pageRingUpdate(e: Enemy, d: PageRingDef, s: number, w: AiWorld): void {
  const a = e.ai;
  if (a[s + PHASE] === 0) {
    ready(e, s, w, d);
    return;
  }
  e.state = 'pages:tell';
  if (!tickTell(e, s, d.tell)) return;
  const room = w.room;
  const T = room.tile;
  const cx = room.width / 2;
  const cy = room.height / 2;
  const r = d.radiusTiles * T;
  const dr = (d.shrinkTilesPerSec * T) / w.hz;
  const gapAt = w.aiRng.int(0, d.count - 1);
  const base = w.aiRng.range(0, Math.PI * 2);
  for (let i = 0; i < d.count; i++) {
    if ((i - gapAt + d.count) % d.count < d.gap) continue;
    const ang = base + (i / d.count) * Math.PI * 2;
    const shot = w.fireEnemyShot(e, ang, 'slow', d.color);
    if (!shot) continue;
    shot.ox = cx;
    shot.oy = cy;
    shot.a = ang;
    shot.ringR = r;
    shot.ringDR = dr;
    shot.ringW = (d.spinDegPerSec * DEG) / w.hz;
    shot.vx = shot.vy = 0;
    shot.x = shot.px = cx + Math.cos(ang) * r;
    shot.y = shot.py = cy + Math.sin(ang) * r;
    shot.blockedByObstacles = false;
    shot.life = shot.maxLife = Math.ceil(r / dr);
  }
  w.emitAttack(e, 'pages');
  e.busy = 0;
  a[s + PHASE] = 0;
  a[s + TIMER] = Math.max(1, d.interval - d.tell.steps);
}
