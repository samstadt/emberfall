import { describe, expect, it } from 'vitest';
import { emptyFrame } from '../src/core/input';
import { MemoryStore } from '../src/core/save';
import { Saves } from '../src/meta/saves';
import { playLogReport, playLogTotals } from '../src/meta/playlogReport';
import { addPlayLog, finishPlayLog, playLogRecord, PLAYLOG_MAX, type PlayLogRun } from '../src/meta/playlog';
import { World } from '../src/systems/world';
import { data } from './combatKit';

function run(seed: string): World {
  const w = new World({ seed, data });
  w.start();
  w.cutscene = null;
  w.god = true;
  return w;
}

/** Into a neighbouring room that still has enemies. */
function intoFight(w: World): number {
  const n = w.currentRoom.links.find((i) => i >= 0 && w.layout.rooms[i]!.type === 'ordinary')!;
  w.debugGoto(n);
  w.cutscene = null;
  return n;
}

const end = {
  game: 'test',
  date: '2026-12-12T00:00:00Z',
  mode: 'normal',
  won: false,
  ending: 'death',
  cause: 'a Drip',
  floor: 1,
  seconds: 10,
  cheated: false,
};

describe('run stats from real play (after M8)', () => {
  it('times a fight from coming in to the room being cleared, with the hits it cost', () => {
    const w = run('PLAYLOG1');
    const n = intoFight(w);
    expect(w.tally.fight?.index).toBe(n);
    for (let i = 0; i < 120; i++) w.update(emptyFrame());
    w.god = false;
    w.player.invuln = 0;
    w.hurtPlayer(1, 'a Drip', w.player.x + 4, w.player.y);
    w.debugKillAll();
    for (let i = 0; i < 5; i++) w.update(emptyFrame());
    expect(w.tally.fight).toBeNull();
    const f = w.tally.fights[0]!;
    expect(f).toMatchObject({ floor: 1, type: 'ordinary', cleared: true, hits: 1 });
    expect(f.secs).toBeGreaterThanOrEqual(2);
    expect(f.secs).toBeLessThan(2.5);
    expect(w.tally.hitSources['a Drip']).toBe(1);
    expect(w.tally.floorHits[1]).toBe(1);
  });

  it('a fight left or lost is kept as not cleared; cleared rooms are not fights', () => {
    const w = run('PLAYLOG2');
    const n = intoFight(w);
    w.debugGoto(w.layout.startIndex);
    expect(w.tally.fights.at(-1)).toMatchObject({ cleared: false });
    expect(w.tally.fight).toBeNull(); // the start room is clear
    w.debugGoto(n);
    w.endRun(false, 'test', 'death');
    expect(w.tally.fights.length).toBe(2);
    expect(w.tally.fights.at(-1)!.cleared).toBe(false);
  });

  it('a boss fight names its boss', () => {
    const w = run('PLAYLOG3');
    w.debugGoto(w.layout.bossIndex);
    w.cutscene = null;
    for (let i = 0; i < 30; i++) w.update(emptyFrame());
    w.debugKillAll();
    for (let i = 0; i < 5; i++) w.update(emptyFrame());
    const f = w.tally.fights.at(-1)!;
    expect(f.type).toBe('boss');
    expect(f.boss).toBe(w.bossDef!.id);
    expect(f.cleared).toBe(true);
    // The next floor's boss room names its own boss, not the one just beaten.
    w.debugFloor(2);
    w.cutscene = null;
    w.debugGoto(w.layout.bossIndex);
    const want = w.layout.rooms[w.layout.bossIndex]!.spawns[0]!.enemy;
    expect(w.tally.fight?.boss).toBe(want);
    expect(want).not.toBe(f.boss);
  });

  it('the report sums fights by floor, bosses by boss, and what ended runs', () => {
    const base = { ...end, v: 1 as const, seed: 'S', character: 'wick', floorSecs: {}, items: 3 };
    const runs: PlayLogRun[] = [
      {
        ...base,
        floorHits: { 1: 3 },
        hitSources: { 'a Drip': 3 },
        fights: [
          { floor: 1, type: 'ordinary', tpl: 'a', secs: 10, hits: 1, cleared: true, items: 0 },
          { floor: 1, type: 'ordinary', tpl: 'b', secs: 20, hits: 2, cleared: false, items: 0 },
          { floor: 1, type: 'boss', tpl: 'c', boss: 'sexton', secs: 40, hits: 0, cleared: false, items: 1 },
        ],
      },
      { ...base, cheated: true, floorHits: {}, hitSources: {}, fights: [] },
    ];
    const t = playLogTotals(runs);
    expect(t.runs).toBe(1);
    expect(t.rooms).toEqual([{ floor: 1, n: 2, medianSecs: 10, meanHits: 1.5, leftPct: 50 }]);
    expect(t.bosses).toEqual([{ id: 'sexton', tries: 1, wins: 0, medianSecs: 0, meanHits: 0 }]);
    expect(t.deathsByFloor).toEqual({ 1: 1 });
    expect(t.causes).toEqual([['a Drip', 1]]);
    expect(playLogReport(runs)).toContain('| 1 | 2 | 10.0 | 0.8 | 50% |');
  });

  it('times only Normal runs; Easy and Hard runs are counted beside the tables', () => {
    const base = {
      ...end,
      v: 1 as const,
      seed: 'S',
      character: 'wick',
      floorSecs: {},
      items: 3,
      floorHits: {},
      hitSources: {},
    };
    const fight = (secs: number) => ({
      floor: 1,
      type: 'ordinary',
      tpl: 'a',
      secs,
      hits: 0,
      cleared: true,
      items: 0,
    });
    const runs: PlayLogRun[] = [
      { ...base, fights: [fight(10)] },
      { ...base, mode: 'easy', difficulty: 'easy', fights: [fight(4)] },
      { ...base, mode: 'hard', fights: [fight(30)] }, // an older log, before the difficulty field
      { ...base, mode: 'seeded', difficulty: 'hard', fights: [fight(30)] },
    ];
    expect(playLogTotals(runs).rooms[0]!.medianSecs).toBe(10);
    expect(playLogTotals(runs, 'easy').runs).toBe(1);
    expect(playLogTotals(runs, 'hard').runs).toBe(2);
    const report = playLogReport(runs);
    expect(report).toContain(
      'The tables below use the 1 Normal run only; also played: 1 on Easy (0 won), 2 on Hard (0 won).',
    );
    expect(report).toContain('wick (seeded, hard)');
    expect(report).toContain('wick (easy)');
    const w = run('PLAYLOG7');
    expect(finishPlayLog(w, end).difficulty).toBe('normal');
  });

  it('a finished run becomes one log, kept in its own record, newest PLAYLOG_MAX', () => {
    const w = run('PLAYLOG4');
    intoFight(w);
    w.endRun(false, 'test', 'death');
    const log = finishPlayLog(w, end);
    expect(log).toMatchObject({ v: 1, seed: 'PLAYLOG4', character: 'wick', floor: 1, won: false });
    expect(log.fights.length).toBe(1);
    expect(Object.keys(log.floorSecs)).toEqual(['1']);
    const saves = new Saves(1, 0.25, new MemoryStore());
    saves.addPlayLog(log);
    saves.addPlayLog(log);
    expect(saves.playLogCount()).toBe(2);
    const file = JSON.parse(saves.playLogText()) as { kind: string; runs: PlayLogRun[] };
    expect(file.kind).toBe('playlog');
    expect(file.runs[0]!.fights.length).toBe(1);
    const state = playLogRecord.fresh();
    for (let i = 0; i < PLAYLOG_MAX + 5; i++) addPlayLog(state, { ...log, seconds: i });
    expect(state.runs.length).toBe(PLAYLOG_MAX);
    expect(state.runs[0]!.seconds).toBe(5);
    // A bad entry in a stored record is dropped, not the whole record.
    expect(playLogRecord.check({ runs: [log, { v: 9 }] }).runs.length).toBe(1);
    saves.resetProgress();
    expect(saves.playLogCount()).toBe(0);
  });

  it('counting runs reads the log once, not every time the Settings hint asks', () => {
    const store = new MemoryStore();
    let reads = 0;
    const counting = {
      getItem: (k: string) => {
        if (k === playLogRecord.key) reads++;
        return store.getItem(k);
      },
      setItem: (k: string, v: string) => store.setItem(k, v),
      removeItem: (k: string) => store.removeItem(k),
    };
    const saves = new Saves(1, 0.25, counting);
    const log = finishPlayLog(run('PLAYLOG5'), end);
    saves.addPlayLog(log);
    reads = 0;
    for (let i = 0; i < 60; i++) expect(saves.playLogCount()).toBe(1);
    expect(reads).toBe(1);
    saves.addPlayLog(log);
    expect(saves.playLogCount()).toBe(2);
  });

  it('full storage never stops the end of a run: older runs go first, then the run goes unlogged', () => {
    const store = new MemoryStore();
    let limit = Infinity;
    const small = {
      getItem: (k: string) => store.getItem(k),
      setItem: (k: string, v: string) => {
        if (v.length > limit) throw new DOMException('full', 'QuotaExceededError');
        store.setItem(k, v);
      },
      removeItem: (k: string) => store.removeItem(k),
    };
    const saves = new Saves(1, 0.25, small);
    const log = finishPlayLog(run('PLAYLOG6'), end);
    for (let i = 0; i < 10; i++) expect(saves.addPlayLog({ ...log, seconds: i })).toBe(true);
    // Room for about 8 runs: the older half goes, the newest run is kept.
    limit = (store.getItem(playLogRecord.key)!.length * 8) / 10;
    expect(saves.addPlayLog({ ...log, seconds: 10 })).toBe(true);
    expect(saves.playLogCount()).toBe(6);
    const runs = (JSON.parse(saves.playLogText()) as { runs: PlayLogRun[] }).runs;
    expect(runs.at(-1)!.seconds).toBe(10);
    // No room at all: nothing thrown, nothing kept, the old log untouched.
    limit = 10;
    expect(() => saves.addPlayLog({ ...log, seconds: 11 })).not.toThrow();
    expect(saves.addPlayLog({ ...log, seconds: 12 })).toBe(false);
    expect(saves.playLogCount()).toBe(6);
  });
});
