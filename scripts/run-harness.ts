/**
 * One whole run played by the room bot (room-harness.ts), floor 1 to the Undertow, with what happened on each
 * floor written down. `npm run full-run` uses it to prove runs can be finished; `npm run balance` uses it to
 * measure them against §31.
 *
 * The bot clears every ordinary room, takes the treasure room's and each boss's item, looks into every other
 * room, and drops through each trapdoor. Like room-check, Wick's hearts refill (the bot doesn't dodge), so its
 * hits are a ceiling on what a person would take, not an estimate of it.
 */
import { emptyFrame } from '../src/core/input';
import type { GameData } from '../src/schema';
import { TILE_FLOOR } from '../src/systems/roomLoader';
import { World, type WorldOptions } from '../src/systems/world';
import { clearRoom } from './room-harness';

/** Seconds to walk from one room to the next, through the door and the slide (measured in play: 2–4 s). */
export const WALK_S = 3;
/** Seconds spent on each item: walking to the pedestal, reading its name. */
export const ITEM_S = 4;

/** Where to step off a pedestal to, in tiles, tried in order. */
const STEP_OFF: readonly (readonly [number, number])[] = [
  [0, 3],
  [0, -3],
  [3, 0],
  [-3, 0],
  [0, 2],
  [0, -2],
  [2, 0],
  [-2, 0],
];

export interface RoomStats {
  templateId: string;
  seconds: number;
  hits: number;
}

export interface FloorStats {
  floor: number;
  biome: string;
  /** Ordinary rooms with enemies, in the order played. */
  rooms: RoomStats[];
  bossId: string;
  bossSeconds: number;
  /** The boss's full health, as it spawned on this floor. */
  bossHp: number;
  bossHits: number;
  /** Hits in ordinary rooms plus the boss. */
  hits: number;
  /** Half-hearts lost on this floor (refilled at once: see the note above). */
  halvesLost: number;
  /** Seconds fighting in ordinary rooms. */
  fightSeconds: number;
  /** Fighting, the boss, walking between rooms and picking up items. */
  seconds: number;
  itemsTaken: number;
  /** Items held when leaving the floor. */
  itemsHeld: number;
  /** Damage × Fire Rate when leaving the floor (the debug `stats` number). */
  sheetDps: number;
  /** Damage dealt on this floor ÷ seconds spent fighting on it. */
  dealtDps: number;
}

export interface RunStats {
  seed: string;
  character: string;
  won: boolean;
  ending: string;
  floors: FloorStats[];
  minutes: number;
  /** Half-hearts lost, by what dealt them. */
  hurtBy: Record<string, number>;
  failures: string[];
  /** Free items the bot stood on and didn't get (should stay empty). */
  missed: string[];
  world: World;
}

export interface PlayOptions {
  /** Drop through the alternate path's hatch where one opens (the Chandlery), not the trapdoor. */
  branch?: boolean;
  /** Extra World options (hard, locked…). */
  world?: Partial<WorldOptions>;
  /** Called once, before the first step: add listeners here. */
  onWorld?: (w: World) => void;
  /** Print the room when the bot fails to clear it. */
  dump?: boolean;
}

export function playRun(data: GameData, seed: string, character: string, opts: PlayOptions = {}): RunStats {
  const t = data.tuning;
  const w = new World({ seed, data, character, ...opts.world });
  const out: RunStats = {
    seed,
    character,
    won: false,
    ending: '',
    floors: [],
    minutes: 0,
    hurtBy: {},
    failures: [],
    missed: [],
    world: w,
  };
  opts.onWorld?.(w);
  let halves = 0;
  let dealt = 0;
  let bossHp = 0;
  w.bus.on('runEnded', (e) => {
    out.won = e.won;
    out.ending = e.ending;
  });
  w.bus.on('playerHurt', (e) => {
    halves += e.halves;
    out.hurtBy[e.source] = (out.hurtBy[e.source] ?? 0) + e.halves;
  });
  w.bus.on('enemyHurt', (e) => {
    dealt += e.damage;
    if (data.enemies.get(e.defId)?.boss) bossHp = Math.max(bossHp, e.maxHp);
  });
  w.start();
  let total = 0;
  let guard = 0;
  while (!w.over && guard++ < 12) {
    const floor = w.floor;
    const fs: FloorStats = {
      floor,
      biome: w.layout.biome,
      rooms: [],
      bossId: w.layout.rooms[w.layout.bossIndex]?.spawns[0]?.enemy ?? '?',
      bossSeconds: 0,
      bossHp: 0,
      bossHits: 0,
      hits: 0,
      halvesLost: 0,
      fightSeconds: 0,
      seconds: 0,
      itemsTaken: 0,
      itemsHeld: 0,
      sheetDps: 0,
      dealtDps: 0,
    };
    halves = 0;
    dealt = 0;
    bossHp = 0;
    let walk = 0;
    /** Passive items plus the active one. */
    const held = (): number => w.inventory.items.length + (w.inventory.active ? 1 : 0);
    const put = (x: number, y: number): void => {
      const p = w.player;
      p.x = p.px = x;
      p.y = p.py = y;
      p.vx = p.vy = 0;
      // A kill's hit-stop can still be running from the last fight: those steps simulate nothing.
      for (let i = 0; i < 30 && w.hitStop > 0; i++) w.update(emptyFrame());
      w.update(emptyFrame());
    };
    const take = (): void => {
      const T = w.room.tile;
      for (const pd of w.pedestals) {
        if (!pd.itemId || pd.price > 0 || pd.alcove) continue;
        const before = held();
        const was = pd.itemId;
        // An item Wick arrives on top of (a jump lands mid-room, or it appeared under him) isn't taken until
        // he steps off and back on. Step to the nearest open floor first.
        const off = STEP_OFF.find(([dx, dy]) => {
          const at = w.room.at(Math.floor((pd.x + dx * T) / T), Math.floor((pd.y + dy * T) / T));
          return at === TILE_FLOOR;
        }) ?? [0, 3];
        put(pd.x + off[0] * T, pd.y + off[1] * T);
        put(pd.x, pd.y + 1);
        if (held() > before || pd.itemId !== was) fs.itemsTaken++;
        else out.missed.push(`floor ${floor}: ${was}`);
      }
    };
    const order = w.layout.rooms
      .filter((r) => !r.hidden && r.index !== w.layout.bossIndex)
      .sort((a, b) => a.distance - b.distance);
    for (const fr of order) {
      walk += WALK_S;
      if (fr.type === 'ordinary' && fr.spawns.length) {
        const r = clearRoom(w, fr.index, 60 * 600);
        if (r.error || !r.cleared) {
          out.failures.push(`floor ${floor} room ${fr.templateId}: ${r.error ?? r.left.join('; ')}`);
          if (opts.dump) {
            const rows: string[] = [];
            for (let y = 0; y < w.room.rows; y++)
              rows.push(
                [...w.room.tiles.slice(y * w.room.cols, (y + 1) * w.room.cols)]
                  .map((c) => c.toString(36))
                  .join(''),
              );
            console.log(
              `${rows.join('\n')}\nWick ${(w.player.x / 16).toFixed(1)},${(w.player.y / 16).toFixed(1)} items ${w.inventory.items.map((i) => i.id).join(',')} hazards ${w.hazards.length}`,
            );
          }
        }
        fs.rooms.push({ templateId: fr.templateId, seconds: r.steps / 60, hits: r.hits });
        fs.fightSeconds += r.steps / 60;
        fs.hits += r.hits;
      } else if (fr.type === 'treasure') {
        w.debugGoto(fr.index);
        take();
      } else if (fr.type !== 'start') {
        // Look into every other room (shop, library, vault...) so its pedestals are rolled and seen.
        w.debugGoto(fr.index);
      }
    }
    for (const fr of w.layout.rooms.filter((r) => r.hidden)) w.debugGoto(fr.index);
    // The boss, its item, then the trapdoor (or, in the finale, the ending).
    walk += WALK_S;
    const r = clearRoom(w, w.layout.bossIndex, 60 * 900);
    if (r.error || !r.cleared) {
      const f = w.finale;
      const rite = f.lantern
        ? ` (Great Lantern ${f.lit ? 'lit' : `unlit, ${Math.round(f.progress)}/${f.goal}`})`
        : '';
      out.failures.push(
        `floor ${floor} boss: ${r.error ?? r.left.join('; ')}${rite}; Wick at ${(w.player.x / w.room.tile).toFixed(1)},${(w.player.y / w.room.tile).toFixed(1)} with ${w.inventory.items.map((i) => i.id).join(',')}`,
      );
      break;
    }
    fs.bossSeconds = r.steps / 60;
    fs.bossHits = r.hits;
    fs.bossHp = bossHp;
    fs.hits += r.hits;
    fs.halvesLost = halves;
    const fought = fs.fightSeconds + fs.bossSeconds;
    fs.dealtDps = fought > 0 ? dealt / fought : 0;
    w.god = true;
    let stuck = '';
    if (w.cutscene === 'ending') {
      for (let i = 0; i <= t.finale.endingSteps + 2 && !w.over; i++) w.update(emptyFrame());
    } else {
      for (let i = 0; i < 60 * 5 && w.room.trapdoor && !w.room.trapdoorOpen; i++) w.update(emptyFrame());
      take();
      const alcove = w.layout.rooms.find((x) => x.type === 'alcove');
      if (alcove) {
        // Look into the Alcove, then come back to the boss room for the trapdoor.
        w.debugGoto(alcove.index);
        w.debugGoto(w.layout.bossIndex);
      }
      const trap = (opts.branch ? w.room.hatch : null) ?? w.room.trapdoor;
      if (!trap) stuck = `floor ${floor}: no trapdoor`;
      else {
        // Read before the drop: the next floor's start changes nothing Wick holds, but keep it honest.
        fs.itemsHeld = held();
        fs.sheetDps = w.stats.damage * w.stats.fireRate;
        const T = w.room.tile;
        w.player.x = (trap.tx + 0.5) * T;
        w.player.y = (trap.ty + 2.5) * T;
        w.update(emptyFrame());
        w.player.y = (trap.ty + 0.5) * T;
        for (let i = 0; i < 10 && w.floor === floor; i++) w.update(emptyFrame());
        if (w.floor === floor) stuck = `floor ${floor}: the trapdoor didn't take Wick down`;
        w.cutscene = null;
      }
    }
    if (!fs.itemsHeld) {
      fs.itemsHeld = held();
      fs.sheetDps = w.stats.damage * w.stats.fireRate;
    }
    fs.seconds = fs.fightSeconds + fs.bossSeconds + walk + fs.itemsTaken * ITEM_S;
    total += fs.seconds;
    out.floors.push(fs);
    if (stuck) {
      out.failures.push(stuck);
      break;
    }
  }
  if (out.missed.length) out.failures.push(`items not taken: ${out.missed.join(', ')}`);
  if (!out.won) out.failures.push(`not won (floor ${w.floor})`);
  out.minutes = total / 60;
  return out;
}
