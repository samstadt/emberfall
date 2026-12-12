/** Milestone 7c: Hard, Trials, the Daily Run and the alternate finales (§19, §24). */
import { describe, expect, it } from 'vitest';
import { emptyFrame } from '../src/core/input';
import { RngStreams } from '../src/core/rng';
import { dailyCharacter, dailyScore, dailySeed, utcDate } from '../src/meta/daily';
import { dailyPlayed, freshMeta, recordRun, startDaily, type RunRecord } from '../src/meta/meta';
import { newTally } from '../src/meta/tally';
import { alcoveChance } from '../src/systems/alcoves';
import { generateFloor } from '../src/systems/floorGen';
import { World } from '../src/systems/world';
import { arena, data, dummy, RIGHT, shoot, step } from './combatKit';

const t = data.tuning;
const T = t.tileSize;

describe('Hard mode (§24)', () => {
  it('has tougher enemies, dearer shops, fewer pickups and a lower Alcove base chance', () => {
    const n = new World({ seed: 'HARDHARD', data, floor: 3 });
    const h = new World({ seed: 'HARDHARD', data, floor: 3, hard: true });
    expect(h.enemyHpScale).toBeCloseTo(n.enemyHpScale * t.floorScaling.hardHpMult);
    expect(h.price(20)).toBe(Math.round(20 * t.modes.hardShopPriceMult));
    expect(n.price(20)).toBe(20);
    expect(h.pickupMult).toBe(t.modes.hardPickupMult);
    expect(n.pickupMult).toBe(1);
    n.bossHit = h.bossHit = true;
    n.floorHits = h.floorHits = 1;
    expect(alcoveChance(n)).toBeCloseTo(t.alcoves.base);
    expect(alcoveChance(h)).toBeCloseTo(t.modes.hardAlcoveBase);
  });

  it('floor scaling toughens enemies placed in a room, not what a summoner makes or anything with 1 HP', () => {
    for (const hard of [false, true]) {
      const w = new World({ seed: 'FODDERHP', data, floor: 6, hard });
      w.start();
      const mult = hard ? t.floorScaling.hardHpMult : 1;
      const drip = data.enemies.get('drip')!.hp;
      const cluster = w.spawnEnemy('barnacle_cluster', 8.5 * T, 3.5 * T, 0)!;
      expect(cluster.maxHp).toBeCloseTo(
        data.enemies.get('barnacle_cluster')!.hp * t.floorScaling.enemyHp[5]! * mult,
      );
      expect(w.spawnEnemy('drip', 5.5 * T, 3.5 * T, 0)!.maxHp).toBeCloseTo(
        drip * t.floorScaling.enemyHp[5]! * mult,
      );
      const made = w.spawnMinion(cluster, 'drip')!;
      expect(made.maxHp).toBeCloseTo(drip * mult);
      // What a summoned Drip splits into is as weak as it was.
      const before = new Set(w.enemies.items.filter((e) => e.active).map((e) => e.id));
      w.dealDamage(made, 999, 0, 0, 0);
      step(w, 60);
      const born = w.enemies.items.filter((e) => e.active && !before.has(e.id));
      expect(born.length).toBeGreaterThan(0);
      for (const e of born) expect(e.maxHp).toBeCloseTo(e.def.hp * mult);
      expect(w.spawnEnemy('margin_page', 6.5 * T, 3.5 * T, 0)!.maxHp).toBe(1);
      expect(w.spawnMinion(cluster, 'margin_page')!.maxHp).toBe(1);
    }
  });

  it('buys more enemies per room and more champions', () => {
    let normal = 0;
    let hard = 0;
    let champsN = 0;
    let champsH = 0;
    for (let i = 0; i < 40; i++)
      for (const [isHard, add] of [
        [false, (n: number, c: number) => ((normal += n), (champsN += c))],
        [true, (n: number, c: number) => ((hard += n), (champsH += c))],
      ] as const) {
        const s = new RngStreams(`HARDGEN${i}`);
        s.reseedFloor(5);
        const l = generateFloor(s, 5, data, {}, 1, isHard ? 'hard' : 'normal');
        let n = 0;
        let c = 0;
        for (const r of l.rooms)
          if (r.type === 'ordinary')
            for (const sp of r.spawns) {
              n++;
              if (sp.champion) c++;
            }
        add(n, c);
      }
    expect(hard).toBeGreaterThan(normal);
    expect(champsH).toBeGreaterThan(champsN);
  });
});

describe('Easy (difficulty levels, 2026-12-12)', () => {
  it('has weaker enemies, cheaper shops, more pickups, the usual Alcove chance and an extra heart', () => {
    const n = new World({ seed: 'EASYEASY', data, floor: 3 });
    const e = new World({ seed: 'EASYEASY', data, floor: 3, easy: true });
    expect(e.difficulty).toBe('easy');
    expect(n.difficulty).toBe('normal');
    expect(e.enemyHpScale).toBeCloseTo(n.enemyHpScale * t.floorScaling.easyHpMult);
    expect(e.price(20)).toBe(Math.round(20 * t.modes.easyShopPriceMult));
    expect(e.pickupMult).toBe(t.modes.easyPickupMult);
    n.bossHit = e.bossHit = true;
    n.floorHits = e.floorHits = 1;
    expect(alcoveChance(e)).toBeCloseTo(alcoveChance(n));
    expect(e.player.health.waxContainers).toBe(n.player.health.waxContainers + t.modes.easyExtraHearts);
    // Hard wins if both are asked for.
    expect(new World({ seed: 'EASYEASY', data, hard: true, easy: true }).difficulty).toBe('hard');
  });

  it('gives bosses less health on Easy', () => {
    const n = new World({ seed: 'EASYBOSS', data, floor: 2 });
    const e = new World({ seed: 'EASYBOSS', data, floor: 2, easy: true });
    n.start();
    e.start();
    const bn = n.spawnEnemy('sexton', 8.5 * T, 3.5 * T, 0)!;
    const be = e.spawnEnemy('sexton', 8.5 * T, 3.5 * T, 0)!;
    expect(be.maxHp).toBeCloseTo(bn.maxHp * t.floorScaling.easyBossHpMult);
  });

  it('gives flames without wax their extra heart in the hearts they live on', () => {
    for (const id of ['spark', 'soot', 'ghostlight']) {
      const n = new World({ seed: 'EASYHRTS', data, character: id });
      const e = new World({ seed: 'EASYHRTS', data, character: id, easy: true });
      expect(e.player.health.waxContainers, id).toBe(0);
      expect(e.player.health.totalHalves, id).toBe(n.player.health.totalHalves + 2 * t.modes.easyExtraHearts);
    }
  });

  it('buys fewer enemies per room, no champions, and never leaves a room empty', () => {
    let normal = 0;
    let easy = 0;
    let champs = 0;
    for (const floor of [1, 3, 5, 7])
      for (let i = 0; i < 12; i++)
        for (const diff of ['normal', 'easy'] as const) {
          const s = new RngStreams(`EASYGEN${floor}${i}`);
          s.reseedFloor(floor);
          const l = generateFloor(s, floor, data, {}, 1, diff);
          for (const r of l.rooms) {
            if (r.type !== 'ordinary') continue;
            const tpl = data.templates.get(r.templateId!);
            if (diff === 'easy' && !tpl?.tags.includes('no-enemies'))
              expect(r.spawns.length, r.templateId).toBeGreaterThan(0);
            for (const sp of r.spawns) {
              if (diff === 'easy') {
                easy++;
                if (sp.champion) champs++;
              } else normal++;
            }
          }
        }
    expect(easy).toBeLessThan(normal * 0.95);
    expect(champs).toBe(0);
  });
});

describe('Trials (§24)', () => {
  it('Dark Hours: Gloom on every floor', () => {
    const w = new World({ seed: 'TRIALDRK', data, trial: 'dark_hours', character: 'tallow' });
    // A Trial plays its own character.
    expect(w.character.id).toBe('wick');
    expect(w.omen?.id).toBe('gloom');
    w.debugFloor(4);
    expect(w.omen?.id).toBe('gloom');
  });

  it('Glass Flame: one ember heart, no wax, and Smolder', () => {
    const w = new World({ seed: 'TRIALGLS', data, trial: 'glass_flame' });
    const h = w.player.health;
    expect(h.waxContainers).toBe(0);
    expect(h.emberHalves).toBe(2);
    expect(w.inventory.items.map((i) => i.id)).toContain('smolder');
    expect(w.loadout.weapon).toBe('beam');
  });

  it('Penniless: no gears come out of anything', () => {
    const w = arena();
    const p = new World({ seed: 'TRIALPEN', data, trial: 'penniless' });
    expect(p.spawnPickup('gear_copper', p.player.x, p.player.y)).toBeNull();
    expect(p.spawnPickup('key_single', p.player.x, p.player.y)).not.toBeNull();
    expect(w.spawnPickup('gear_copper', w.player.x, w.player.y)).not.toBeNull();
  });

  it('Clockwork Only: pedestals only ever hold Clockwork items (then the empty-pool relic)', () => {
    const w = new World({ seed: 'TRIALCLK', data, trial: 'clockwork_only' });
    const seen = new Set<string>();
    for (let i = 0; i < 30; i++) seen.add(w.itemPools.draw('treasure') ?? '');
    for (const id of seen)
      expect(id === data.pools.emptyRelic || data.items.get(id)!.sets.includes('clockwork')).toBe(true);
    expect(seen.has(data.pools.emptyRelic)).toBe(true);
  });

  it("Flare Runner: Wick can't shoot, and starts with 99 flares and Fuse Chain", () => {
    const w = new World({ seed: 'TRIALFLR', data, trial: 'flare_runner' });
    expect(w.inventory.flares).toBe(99);
    expect(w.inventory.items.map((i) => i.id)).toContain('fuse_chain');
    let shots = 0;
    w.bus.on('shotFired', (e) => {
      if (e.owner === 'player') shots++;
    });
    shoot(w, RIGHT, 120);
    expect(shots).toBe(0);
    expect(w.player.facing).toBe(RIGHT);
  });

  it('Flare Runner: bosses have less health (only flares can hurt them); nothing else changes', () => {
    const mult = data.trials.get('flare_runner')!.bossHp!;
    expect(mult).toBeLessThan(1);
    const hp = (w: World, id: string): number => {
      const before = new Set(w.enemies.items.filter((e) => e.active));
      expect(w.debugSpawn(id, 1)).toBe(1);
      return w.enemies.items.find((e) => e.active && !before.has(e))!.maxHp;
    };
    const boss = data.enemies.get('undertow')!;
    const trial = new World({ seed: 'TRIALFLR', data, trial: 'flare_runner' });
    const plain = new World({ seed: 'TRIALFLR', data });
    expect(hp(trial, 'undertow')).toBeCloseTo(boss.hp * mult);
    expect(hp(plain, 'undertow')).toBe(boss.hp);
    expect(hp(trial, 'drip')).toBe(hp(plain, 'drip'));
    expect(hp(new World({ seed: 'TRIALFLR', data, trial: 'dark_hours' }), 'undertow')).toBe(boss.hp);
  });
});

describe('the Daily Run (§24)', () => {
  it('gives the same seed and character to the same UTC date, and another to the next day', () => {
    const ids = [...data.characters.keys()];
    const a = utcDate(new Date('2026-12-11T23:59:00Z'));
    const b = utcDate(new Date('2026-12-11T00:01:00-05:00'));
    expect(a).toBe('2026-12-11');
    expect(b).toBe('2026-12-11');
    expect(dailySeed(a)).toBe(dailySeed(b));
    expect(dailyCharacter(a, ids)).toBe(dailyCharacter(b, ids));
    const w1 = new World({ seed: dailySeed(a), data });
    const w2 = new World({ seed: dailySeed(b), data });
    expect(JSON.stringify(w1.layout.rooms.map((r) => r.templateId))).toBe(
      JSON.stringify(w2.layout.rooms.map((r) => r.templateId)),
    );
    expect(dailySeed('2026-12-12')).not.toBe(dailySeed(a));
    // Over a year every character comes up.
    const picked = new Set<string>();
    for (let d = 0; d < 365; d++)
      picked.add(dailyCharacter(utcDate(new Date(Date.UTC(2027, 0, 1 + d))), ids));
    expect(picked.size).toBe(ids.length);
  });

  it('scores floors × 1,000 + bosses × 500 + gears × 10 + time bonus − damage × 50', () => {
    const m = t.modes;
    const parts = { floor: 9, bosses: 5, gears: 120, damageHalves: 10, seconds: 1500, won: true };
    expect(dailyScore(parts, m)).toBe(9000 + 2500 + 1200 + 300 * 2 - 500);
    // No time bonus for a run that died, or one over 30 minutes; never below 0.
    expect(dailyScore({ ...parts, won: false }, m)).toBe(9000 + 2500 + 1200 - 500);
    expect(dailyScore({ ...parts, seconds: 2000 }, m)).toBe(9000 + 2500 + 1200 - 500);
    expect(dailyScore({ ...parts, floor: 1, bosses: 0, gears: 0, damageHalves: 100 }, m)).toBe(0);
  });

  it('the first try counts from its first step; later tries are practice', () => {
    const meta = freshMeta();
    expect(dailyPlayed(meta, '2026-12-11')).toBe(false);
    startDaily(meta, '2026-12-11', 'spark');
    expect(dailyPlayed(meta, '2026-12-11')).toBe(true);
    const record: RunRecord = {
      date: '2026-12-11T10:00:00Z',
      seed: dailySeed('2026-12-11'),
      character: 'spark',
      mode: 'daily',
      floor: 4,
      floorName: 'The Gearworks II',
      won: false,
      ending: 'death',
      cause: 'Rustcrawler',
      seconds: 900,
      items: [],
      score: 4321,
    };
    recordRun(meta, { record, tally: newTally(), lore: [], debt: 0, grace: 0, counts: true });
    expect(meta.dailyScores).toEqual([
      { date: '2026-12-11', character: 'spark', score: 4321, floor: 4, won: false, seconds: 900 },
    ]);
    expect(meta.stats.dailies).toBe(1);
    // Practice goes in the history but not the table or the totals.
    recordRun(meta, {
      record: { ...record, mode: 'practice', score: 9999 },
      tally: newTally(),
      lore: [],
      debt: 0,
      grace: 0,
      counts: false,
    });
    expect(meta.dailyScores[0]!.score).toBe(4321);
    expect(meta.history[0]!.mode).toBe('practice');
    expect(meta.stats.dailies).toBe(1);
  });

  it('a Daily played with debug commands keeps its line at 0', () => {
    const meta = freshMeta();
    startDaily(meta, '2026-12-12', 'spark');
    const record: RunRecord = {
      date: '2026-12-12T10:00:00Z',
      seed: dailySeed('2026-12-12'),
      character: 'spark',
      mode: 'daily',
      floor: 9,
      floorName: 'The Great Lantern',
      won: true,
      ending: 'undertow',
      cause: '',
      seconds: 900,
      items: [],
      score: 20000,
    };
    recordRun(meta, { record, tally: newTally(), lore: [], debt: 0, grace: 0, counts: false });
    expect(meta.dailyScores).toEqual([
      { date: '2026-12-12', character: 'spark', score: 0, floor: 1, won: false, seconds: 0 },
    ]);
    expect(meta.stats.dailies).toBe(0);
  });
});

describe('the alternate finales (§19)', () => {
  /** The finale with the Undertow's fight under way. */
  function finale(seed: string, grace: number, debt: number, locked: string[] = []): World {
    const w = new World({ seed, data, floor: t.rooms.finaleFloor, locked });
    w.start();
    w.god = true;
    w.grace = grace;
    w.debt = debt;
    step(w, t.rooms.floorCardSteps + t.rooms.bossIntroSteps + 1);
    return w;
  }
  const bossOf = (w: World): string | undefined =>
    w.enemies.items.find((e) => e.active && e.def.boss && e.dying < 0)?.def.id;
  function beatIt(w: World): string {
    let ending = '';
    w.bus.on('runEnded', (e) => (ending = e.ending));
    w.debugKillAll();
    step(w, t.finale.endingSteps + 10);
    return ending;
  }

  it('3+ Grace and no Debt: the Keeper of Hours rises where the Undertow fell, then the Keeper ending', () => {
    const w = finale('PATHKEEP', 3, 0);
    expect(bossOf(w)).toBe('undertow');
    w.debugKillAll();
    step(w, 2);
    expect(w.finalePath).toBe('keeper');
    expect(w.cutscene).toBe('bossIntro');
    expect(w.roomState.cleared).toBe(false);
    step(w, t.rooms.bossIntroSteps + 2);
    expect(bossOf(w)).toBe('keeper_of_hours');
    expect(beatIt(w)).toBe('keeper');
    expect(w.won).toBe(true);
  });

  it('3+ Debt: the Hollow Wick, then the Hollow ending', () => {
    const w = finale('PATHHOLL', 0, 3);
    w.debugKillAll();
    step(w, t.rooms.bossIntroSteps + 4);
    expect(bossOf(w)).toBe('hollow_wick');
    expect(beatIt(w)).toBe('hollow');
  });

  it('Second Wick in the Keeper fight brings back the Keeper, not the Undertow', () => {
    const w = finale('PATHKEEP', 3, 0);
    w.god = false;
    w.debugKillAll();
    step(w, t.rooms.bossIntroSteps + 4);
    expect(bossOf(w)).toBe('keeper_of_hours');
    w.debugGive('second_wick');
    w.killPlayer('a test');
    step(w, 200);
    expect(w.over).toBe(false);
    expect(bossOf(w)).toBe('keeper_of_hours');
    w.god = true;
    expect(beatIt(w)).toBe('keeper');
  });

  it('Grace with any Debt, too little of either, or a path the save has not opened: the Undertow ending', () => {
    expect(beatIt(finale('PATHNONE', 3, 1))).toBe('undertow');
    expect(beatIt(finale('PATHNON2', 2, 2))).toBe('undertow');
    expect(beatIt(finale('PATHNON3', 5, 0, ['path:keeper']))).toBe('undertow');
    expect(beatIt(finale('PATHNON4', 0, 4, ['path:hollow']))).toBe('undertow');
  });

  it("the Keeper's shots fly out, stop, and run back to where they were fired", () => {
    const w = finale('PATHKEEP', 3, 0);
    w.debugKillAll();
    step(w, t.rooms.bossIntroSteps + 4);
    const keeper = w.enemies.items.find((e) => e.active && e.def.id === 'keeper_of_hours')!;
    w.player.x = keeper.x;
    w.player.y = keeper.y + 6 * T;
    let shot = null as (typeof w.shots.items)[number] | null;
    for (let i = 0; i < 400 && !shot; i++) {
      w.update(emptyFrame());
      shot = w.shots.items.find((s) => s.active && s.rewind === 1) ?? null;
    }
    expect(shot).not.toBeNull();
    const sx = shot!.x;
    const sy = shot!.y;
    let held = 0;
    let farthest = 0;
    let back = false;
    let last = { x: sx, y: sy };
    for (let i = 0; i < 400 && shot!.active; i++) {
      w.update(emptyFrame());
      if (!shot!.active) break;
      if (shot!.rewind === 2) held++;
      if (shot!.rewind === 3) back = true;
      farthest = Math.max(farthest, Math.hypot(shot!.x - sx, shot!.y - sy));
      last = { x: shot!.x, y: shot!.y };
    }
    expect(held).toBeGreaterThan(10);
    expect(back).toBe(true);
    expect(farthest).toBeGreaterThan(2 * T);
    // It came back to (about) where it started.
    expect(Math.hypot(last.x - sx, last.y - sy)).toBeLessThan(T);
  });

  it("a Keeper's shot slowed on the way out still runs back to where it was fired", () => {
    const w = finale('PATHKEEP', 3, 0);
    w.debugKillAll();
    step(w, t.rooms.bossIntroSteps + 4);
    const keeper = w.enemies.items.find((e) => e.active && e.def.id === 'keeper_of_hours')!;
    w.player.x = keeper.x;
    w.player.y = keeper.y + 6 * T;
    let shot = null as (typeof w.shots.items)[number] | null;
    for (let i = 0; i < 400 && !shot; i++) {
      w.update(emptyFrame());
      shot = w.shots.items.find((s) => s.active && s.rewind === 1) ?? null;
    }
    expect(shot).not.toBeNull();
    const s = shot!;
    const sx = s.x;
    const sy = s.y;
    let last = { x: sx, y: sy };
    let farthest = 0;
    for (let i = 0; i < 600 && s.active; i++) {
      // Wick's slowing bubble covers the shot going out, and is gone on the way back.
      w.timeSlowLeft = s.rewind === 1 ? 1000 : 0;
      if (s.rewind === 1) {
        const sp = Math.hypot(s.vx, s.vy);
        w.player.x = s.x - (s.vy / sp) * 2.5 * T;
        w.player.y = s.y + (s.vx / sp) * 2.5 * T;
      }
      w.update(emptyFrame());
      if (!s.active) break;
      farthest = Math.max(farthest, Math.hypot(s.x - sx, s.y - sy));
      last = { x: s.x, y: s.y };
    }
    expect(farthest).toBeGreaterThan(T);
    expect(Math.hypot(last.x - sx, last.y - sy)).toBeLessThan(T / 2);
  });

  it("the Hollow Wick fires Wick's own volley: as many shots, with his homing and bounces", () => {
    const w = arena(['twin_flame']);
    const shots = (): number => w.shots.items.filter((s) => s.active && s.owner !== 0).length;
    const e = dummy(w, 5 * T, 0, 1000, 'hollow_wick');
    const before = shots();
    w.fireMirrorVolley(e, Math.PI, 0.8, 'violet');
    expect(shots() - before).toBe(w.loadout.count);
    expect(w.loadout.count).toBeGreaterThan(1);
  });
});
