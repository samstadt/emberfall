import { describe, expect, it } from 'vitest';
import { MemoryStore, SaveError, unwrap } from '../src/core/save';
import { defaultBindings } from '../src/core/input';
import { metaRecord, recordRun, type RunRecord } from '../src/meta/meta';
import { Saves } from '../src/meta/saves';
import { newTally } from '../src/meta/tally';
import { World } from '../src/systems/world';
import { data } from './combatKit';
import { computeZoom } from '../src/config';

const saves = (store = new MemoryStore()): Saves => new Saves(0.7, 0.25, store);

/** A save written by version 1 of the progress record (the first draft's format). */
const VERSION_1 = {
  game: 'emberfall',
  kind: 'progress',
  version: 1,
  data: {
    unlocks: ['gearworks'],
    runs: [
      {
        seed: 'ABCD2345',
        character: 'wick',
        floor: 2,
        won: false,
        cause: 'Bellhop',
        seconds: 300,
        items: 'bellows,flint_shard',
      },
      {
        seed: 'EFGH6789',
        character: 'tallow',
        floor: 9,
        won: true,
        cause: '',
        seconds: 1800,
        items: 'smolder',
      },
    ],
    totals: { runs: 2, wins: 1, playSeconds: 2100, gearsSpent: 40 },
  },
};

function record(over: Partial<RunRecord> = {}): RunRecord {
  return {
    date: '2026-12-11T00:00:00.000Z',
    seed: 'SEEDSEED',
    character: 'wick',
    mode: 'normal',
    floor: 3,
    floorName: 'The Gearworks I',
    won: false,
    ending: 'death',
    cause: 'Rustcrawler',
    seconds: 400,
    items: ['bellows'],
    score: 0,
    ...over,
  };
}

describe('save records (§4)', () => {
  it('a new save starts empty, and settings start at their defaults', () => {
    const s = saves();
    expect(s.meta.unlocks).toEqual([]);
    expect(s.meta.history).toEqual([]);
    expect(s.settings.bindings).toEqual(defaultBindings());
    expect(s.settings.screenShake).toBe(0.7);
    expect(s.hasRun()).toBe(false);
  });

  it('loads an older-version save through its migration', () => {
    const store = new MemoryStore();
    store.setItem(metaRecord.key, JSON.stringify(VERSION_1));
    const s = saves(store);
    expect(s.problems).toEqual([]);
    expect(s.meta.unlocks).toEqual(['gearworks']);
    expect(s.meta.history.map((r) => r.items)).toEqual([['bellows', 'flint_shard'], ['smolder']]);
    expect(s.meta.history[1]!.ending).toBe('undertow');
    expect(s.meta.relics.sort()).toEqual(['bellows', 'flint_shard', 'smolder']);
    expect(s.meta.stats).toMatchObject({ runs: 2, wins: 1, deaths: 1, playSeconds: 2100, gearsSpent: 40 });
    // Saved again, it is written as the current version.
    s.saveMeta();
    expect(JSON.parse(store.getItem(metaRecord.key)!).version).toBe(metaRecord.version);
  });

  it('a save from a newer game, or a broken one, is kept as a backup and the game starts fresh', () => {
    for (const text of [
      JSON.stringify({ ...VERSION_1, version: 99 }),
      '{ not json',
      JSON.stringify({ hi: 1 }),
    ]) {
      const store = new MemoryStore();
      store.setItem(metaRecord.key, text);
      const s = saves(store);
      expect(s.problems.length).toBe(1);
      expect(s.meta.unlocks).toEqual([]);
      expect(store.getItem(`${metaRecord.key}.backup`)).toBe(text);
    }
    expect(() => unwrap(metaRecord, { ...VERSION_1, version: 99 })).toThrow(SaveError);
  });

  it('settings: wrong or missing values fall back to defaults, the rest are kept', () => {
    const store = new MemoryStore();
    store.setItem(
      'emberfall.settings',
      JSON.stringify({
        game: 'emberfall',
        kind: 'settings',
        version: 1,
        data: {
          masterVolume: 2,
          sfxVolume: 0.3,
          autoFire: 'yes',
          bindings: { keyboard: { flare: ['KeyF'] } },
        },
      }),
    );
    const s = saves(store).settings;
    expect(s.masterVolume).toBe(1);
    expect(s.sfxVolume).toBe(0.3);
    expect(s.autoFire).toBe(false);
    expect(s.bindings.keyboard.flare).toEqual(['KeyF']);
    expect(s.bindings.keyboard.active).toEqual(defaultBindings().keyboard.active);
  });

  it('export then import gives back exactly the same save (§30)', () => {
    const a = saves();
    a.settings.sfxVolume = 0.4;
    a.settings.bindings.keyboard.flare = ['KeyF'];
    a.saveSettings();
    recordRun(a.meta, {
      record: record(),
      tally: newTally(),
      lore: ['note_01'],
      debt: 1,
      grace: 0,
      counts: true,
    });
    a.meta.unlocks.push('gearworks');
    a.saveMeta();
    const w = new World({ seed: 'EXPORT01', data });
    a.saveRun({
      seed: w.seed,
      character: 'wick',
      savedAt: 'x',
      floorName: 'f',
      checkpoint: w.lastCheckpoint!,
      options: {},
    });
    const text = a.exportText(new Date('2026-12-11T00:00:00Z'));

    const b = saves();
    b.importText(text);
    expect(b.settings).toEqual(a.settings);
    expect(b.meta).toEqual(a.meta);
    expect(b.loadRun()).toEqual(a.loadRun());
    expect(b.exportText(new Date('2026-12-11T00:00:00Z'))).toBe(text);
    for (const key of a.store instanceof MemoryStore ? a.store.map.keys() : [])
      expect((b.store as MemoryStore).getItem(key)).toBe(a.store.getItem(key));
  });

  it('a bad import changes nothing', () => {
    const a = saves();
    a.meta.unlocks.push('gearworks');
    a.saveMeta();
    const before = a.exportText(new Date(0));
    for (const text of [
      'nope',
      '{}',
      JSON.stringify({
        game: 'emberfall',
        records: { progress: { game: 'emberfall', kind: 'progress', version: 99, data: {} } },
      }),
    ])
      expect(() => a.importText(text)).toThrow(SaveError);
    expect(a.exportText(new Date(0))).toBe(before);
  });

  it('a finished run: history (newest first, 50 at most), totals and the Journal', () => {
    const s = saves();
    const t = newTally();
    t.kills = { drip: 3, sexton: 1 };
    t.relics = ['bellows'];
    t.gearsSpent = 12;
    for (let i = 0; i < 55; i++)
      recordRun(s.meta, {
        record: record({ seed: `S${i}` }),
        tally: t,
        lore: [],
        debt: 0,
        grace: 1,
        counts: true,
      });
    expect(s.meta.history.length).toBe(50);
    expect(s.meta.history[0]!.seed).toBe('S54');
    expect(s.meta.stats).toMatchObject({ runs: 55, deaths: 55, gearsSpent: 660, graces: 55, kills: 220 });
    expect(s.meta.deathsBy['Rustcrawler']).toBe(55);
    expect(s.meta.kills['drip']).toBe(165);
    // A seeded run fills the Journal but adds nothing toward unlocks.
    recordRun(s.meta, {
      record: record({ mode: 'seeded' }),
      tally: t,
      lore: ['n1'],
      debt: 0,
      grace: 1,
      counts: false,
    });
    expect(s.meta.stats.gearsSpent).toBe(660);
    expect(s.meta.lore).toEqual(['n1']);
  });

  it('the saved run: saved, found, loaded and cleared', () => {
    const s = saves();
    const w = new World({ seed: 'RUNSAVE1', data });
    s.saveRun({
      seed: w.seed,
      character: 'wick',
      savedAt: 'now',
      floorName: w.floorName(),
      checkpoint: w.lastCheckpoint!,
      options: { mode: 'normal' },
    });
    expect(s.hasRun()).toBe(true);
    const r = s.loadRun()!;
    const back = new World({ seed: r.seed, data, resume: r.checkpoint });
    expect(back.stateHash()).toBe(w.stateHash());
    s.clearRun();
    expect(s.hasRun()).toBe(false);
  });
});

describe('FILL scaling (after M8)', () => {
  const v1 = (scale: number): MemoryStore => {
    const store = new MemoryStore();
    store.setItem(
      'emberfall.settings',
      JSON.stringify({ game: 'emberfall', kind: 'settings', version: 1, data: { scale } }),
    );
    return store;
  };

  it('a version 1 save on the old default (FIT) moves to FILL; a chosen size stays', () => {
    expect(saves(v1(0)).settings.scale).toBe(-1);
    expect(saves(v1(3)).settings.scale).toBe(3);
    expect(saves().settings.scale).toBe(-1);
  });

  it('FILL zooms to the largest size that fits, not rounded down', () => {
    const g = globalThis as { innerWidth?: number | undefined; innerHeight?: number | undefined };
    const before = [g.innerWidth, g.innerHeight] as const;
    g.innerWidth = 800;
    g.innerHeight = 600;
    expect(computeZoom(-1)).toBeCloseTo(800 / 272);
    expect(computeZoom(0)).toBe(2);
    expect(computeZoom(1)).toBe(1);
    [g.innerWidth, g.innerHeight] = before;
  });
});
