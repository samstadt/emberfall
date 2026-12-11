import type { Enemy } from '../../entities/enemy';
import type { ChaseDef } from '../../schema/types';
import type { AiWorld } from './types';

/** Walk straight at the player. Walls and rocks slide it along. */
export function chaseUpdate(e: Enemy, d: ChaseDef, w: AiWorld): void {
  const p = w.targetOf(e);
  if (!p.alive) return;
  const dx = p.x - e.x;
  const dy = p.y - e.y;
  const len = Math.hypot(dx, dy);
  if (len < 0.5) return;
  const speed = e.def.speed * (d.speedScale ?? 1);
  e.vx += (dx / len) * speed;
  e.vy += (dy / len) * speed;
  e.aimX = dx / len;
  e.aimY = dy / len;
  e.state = 'chase';
}
