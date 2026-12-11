/**
 * The run summary after a game over (after M8): totals, each floor with its time and the items found there, and
 * the last floor's map with the way Wick went. Built from the World's tally when the run ends.
 */
import type { World } from '../systems/world';

/** What the Summary page shows: totals, each floor with its time and the items found there, the last floor's map. */
export interface RunSummary {
  damageDealt: number;
  hitsHalves: number;
  roomsCleared: number;
  gearsGained: number;
  gearsSpent: number;
  flaresUsed: number;
  secrets: number;
  bosses: number;
  floors: { floor: number; name: string; steps: number; items: string[] }[];
  /** The last floor: its rooms on the map grid, and the order Wick went through them. */
  map: { rooms: { cx: number; cy: number; cw: number; ch: number; type: string }[]; route: number[] };
}

/** The summary of a run that has just ended. */
export function buildSummary(w: World): RunSummary {
  const t = w.tally;
  const floors: RunSummary['floors'] = [];
  const starts = Object.entries(t.floorStarts)
    .map(([f, step]) => [Number(f), step] as const)
    .sort((a, b) => a[0] - b[0]);
  if (!starts.some(([f]) => f === 1) && !w.tutorial) starts.unshift([1, 0]);
  starts.forEach(([floor, step], i) => {
    const next = starts[i + 1]?.[1] ?? w.runSteps;
    floors.push({
      floor,
      name: w.floorName(floor),
      steps: Math.max(0, next - step),
      items: t.itemLog.filter((it) => it.floor === floor).map((it) => it.id),
    });
  });
  const layout = w.layout;
  const route = [...t.route];
  // Floor 1's start room is where the run began, before the tally was listening.
  if (w.floor === 1 && route[0] !== layout.startIndex) route.unshift(layout.startIndex);
  return {
    damageDealt: Math.round(t.damageDealt),
    hitsHalves: t.damageHalves,
    roomsCleared: t.roomsCleared,
    gearsGained: t.gearsGained,
    gearsSpent: t.gearsSpent,
    flaresUsed: t.flaresUsed,
    secrets: t.secretRooms,
    bosses: t.bosses.length,
    floors,
    map: {
      // Hidden rooms show only if Wick went in.
      rooms: layout.rooms.map((r) =>
        r.hidden && !route.includes(r.index)
          ? { cx: r.cx, cy: r.cy, cw: 0, ch: 0, type: r.type }
          : { cx: r.cx, cy: r.cy, cw: r.cw, ch: r.ch, type: r.type },
      ),
      route,
    },
  };
}
