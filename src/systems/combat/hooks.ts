/**
 * Item hooks (PROMPT.md §11). Items register handlers on named hooks; the World calls `run` at each hook point
 * with a context object that handlers may change.
 *
 * Rules:
 * - Handlers run in registration order, which is pickup order (the World rebuilds the list from the inventory).
 * - A hook can be re-entered from inside its own handlers at most once per event: a handler that fires the same
 *   hook again gets one nested run, and anything deeper is skipped (so a split shot can't split forever).
 * - Every handler runs inside a guard: an error is reported through `onError` and the run carries on.
 */
import type { Enemy } from '../../entities/enemy';
import type { Projectile } from '../../entities/projectile';
import type { HookName } from '../../schema/types';

/** One shot of a volley before it exists (see volley.ts). Handlers may add, remove or change these. */
export interface ShotSpec {
  angle: number;
  /** Sideways offset from the line of fire (parallel shots), in px. */
  offset: number;
  damage: number;
  sizeMult: number;
  /** Every-nth volley shot (Echo Chime). */
  big: boolean;
}

export interface HookContexts {
  onFire: { shots: ShotSpec[]; dirX: number; dirY: number; volley: number };
  onShotUpdate: { shot: Projectile };
  /**
   * `damage` is this one hit only. Follow-up effects (explosions, splits, chains, freeze shards) use the
   * shot's own `shot.damage`; a handler that wants to change those too changes `shot.damage`.
   */
  onShotHit: { shot: Projectile | null; enemy: Enemy; damage: number };
  onShotExpire: { shot: Projectile; wall: boolean };
  /** Before a hit lands: handlers may lower it or cancel it (a shield). Nothing has happened yet. */
  onPlayerHurt: { halves: number; source: string; cancel: boolean };
  /** After a hit has landed (it was not blocked): for things that answer being hurt. */
  onPlayerDamaged: { halves: number; source: string };
  onPlayerHeal: { halves: number };
  onKill: { enemy: Enemy; x: number; y: number };
  onRoomEnter: { index: number; first: boolean };
  onRoomClear: { index: number; type: string; first: boolean };
  onFloorStart: { floor: number };
  onPickup: { defId: string; kind: string; x: number; y: number };
  onActiveUse: { itemId: string };
  /** Every `tuning.hooks.tickSteps` steps. */
  onTick: { step: number };
  /** Every step: only for effects that must follow Wick closely (Burning Soles). */
  onStep: { step: number };
}

export type HookHandler<K extends HookName> = (ctx: HookContexts[K]) => void;

interface Entry {
  /** Item id (or a system name such as a transformation), for error messages. */
  owner: string;
  fn: (ctx: never) => void;
}

/** How many times a hook may be on the call stack at once: the event itself plus one nested run. */
export const MAX_HOOK_DEPTH = 2;

export class Hooks {
  private readonly handlers = new Map<HookName, Entry[]>();
  private readonly depth = new Map<HookName, number>();
  /** Errors caught by the guard, newest last (kept short). */
  readonly errors: string[] = [];

  constructor(private readonly onError: (msg: string) => void = () => {}) {}

  clear(): void {
    this.handlers.clear();
  }

  add<K extends HookName>(name: K, owner: string, fn: HookHandler<K>): void {
    const list = this.handlers.get(name);
    const e: Entry = { owner, fn: fn as (ctx: never) => void };
    if (list) list.push(e);
    else this.handlers.set(name, [e]);
  }

  has(name: HookName): boolean {
    return (this.handlers.get(name)?.length ?? 0) > 0;
  }

  /** Runs every handler for `name` in order and returns the (possibly changed) context. */
  run<K extends HookName>(name: K, ctx: HookContexts[K]): HookContexts[K] {
    const list = this.handlers.get(name);
    if (!list || list.length === 0) return ctx;
    const d = this.depth.get(name) ?? 0;
    if (d >= MAX_HOOK_DEPTH) return ctx;
    this.depth.set(name, d + 1);
    try {
      for (const h of list) {
        try {
          (h.fn as HookHandler<K>)(ctx);
        } catch (err) {
          const msg = `hook ${name} (${h.owner}): ${err instanceof Error ? err.message : String(err)}`;
          this.errors.push(msg);
          if (this.errors.length > 20) this.errors.shift();
          this.onError(msg);
        }
      }
    } finally {
      this.depth.set(name, d);
    }
    return ctx;
  }
}
