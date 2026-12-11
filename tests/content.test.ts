/** Milestone 5: obstacles, hazards, big rooms, champions, darkness, the new enemies and the bosses of floors 1–8. */
import { describe, expect, it } from 'vitest';
import { emptyFrame } from '../src/core/input';
import { RngStreams } from '../src/core/rng';
import { doorSlots, slotWallTile, templateSize } from '../src/schema/shapes';
import { CHAMPION_TRAITS } from '../src/schema/types';
import { isShrouded } from '../src/systems/champions';
import {
  entrySlot,
  generateFloor,
  linkSlots,
  slotSide,
  validateFloor,
  type FloorLayout,
} from '../src/systems/floorGen';
import {
  TILE_BARREL,
  TILE_BELL,
  TILE_CONV_E,
  TILE_CRATE,
  TILE_FLOOR,
  TILE_LANTERN,
  TILE_MARKED,
  TILE_SPIKES,
  TILE_URN,
} from '../src/systems/roomLoader';
import { hazardPhase, shotHitsObstacle, type Hazard } from '../src/systems/terrain';
import { World } from '../src/systems/world';
import { arena, data, dummy, RIGHT, shoot, step } from './combatKit';
import { clearRoom } from '../scripts/room-harness';
import { shieldBlocks } from '../src/systems/ai/archive';
import { TILE_DEEP } from '../src/systems/roomLoader';
import { lightGreatLantern } from '../src/systems/finale';

const t = data.tuning;

/** Would a shot travelling (vx, vy) hit the front of a Lampjack's shield? */
function shieldBlocksFrom(e: Parameters<typeof shieldBlocks>[0], vx: number, vy: number): boolean {
  const d = e.def.behaviors.find((b) => b.kind === 'frontShield') as Parameters<typeof shieldBlocks>[1];
  return shieldBlocks(e, d, vx, vy);
}
const T = t.tileSize;

/** Puts a tile at an offset (in tiles) from Wick's tile; returns its tile index. */
function genFloor(seed: string, floor: number): FloorLayout {
  const s = new RngStreams(seed);
  s.reseedFloor(floor);
  return generateFloor(s, floor, data);
}

function putTile(w: World, dx: number, dy: number, code: number): number {
  const tx = Math.floor(w.player.x / T) + dx;
  const ty = Math.floor(w.player.y / T) + dy;
  const i = ty * w.room.cols + tx;
  w.room.tiles[i] = code;
  return i;
}

function hazard(w: World, kind: Hazard['kind'], dx: number, dy: number): Hazard {
  const tx = Math.floor(w.player.x / T) + dx;
  const ty = Math.floor(w.player.y / T) + dy;
  const h: Hazard = {
    kind,
    tx,
    ty,
    x: (tx + 0.5) * T,
    y: (ty + 0.5) * T,
    t: 0,
    period:
      kind === 'piston'
        ? t.hazards.piston.periodSteps
        : kind === 'leak'
          ? t.hazards.leak.periodSteps
          : t.hazards.steamVent.periodSteps,
    manual: false,
    cue: 0,
  };
  w.hazards.push(h);
  return h;
}

describe('obstacles (§14)', () => {
  it('a crate takes three shots, an urn one; a barrel blows up a moment later', () => {
    const w = arena();
    const crate = putTile(w, 3, 0, TILE_CRATE);
    for (let i = 0; i < t.obstacles.crateHits - 1; i++) expect(shotHitsObstacle(w, crate)).toBe(true);
    expect(w.room.tiles[crate]).toBe(TILE_CRATE);
    shotHitsObstacle(w, crate);
    expect(w.room.tiles[crate]).toBe(TILE_FLOOR);
    expect(w.roomState.brokenTiles).toContain(crate);
    const urn = putTile(w, -3, 0, TILE_URN);
    shotHitsObstacle(w, urn);
    expect(w.room.tiles[urn]).toBe(TILE_FLOOR);
    const barrel = putTile(w, 0, 3, TILE_BARREL);
    let blasts = 0;
    w.bus.on('flareExploded', () => blasts++);
    shotHitsObstacle(w, barrel);
    expect(blasts).toBe(0);
    step(w, t.obstacles.barrelFuseSteps);
    expect(blasts).toBe(1);
  });

  it("Wick's sparks break a crate in the way", () => {
    const w = arena();
    const crate = putTile(w, 3, 0, TILE_CRATE);
    shoot(w, RIGHT, 90);
    expect(w.room.tiles[crate]).toBe(TILE_FLOOR);
  });

  it('a flare breaks marked rocks (always a drop) and anything breakable in reach', () => {
    const w = arena();
    const marked = putTile(w, 2, 0, TILE_MARKED);
    const before = w.pickups.items.filter((p) => p.active).length;
    w.explode((Math.floor(w.player.x / T) + 2.5) * T, w.player.y);
    expect(w.room.tiles[marked]).toBe(TILE_FLOOR);
    expect(w.pickups.items.filter((p) => p.active).length).toBeGreaterThan(before);
  });

  it('broken obstacles stay broken when Wick comes back', () => {
    const w = arena();
    const crate = putTile(w, 3, 0, TILE_CRATE);
    w.room.obstacleHp.set(crate, 1);
    shotHitsObstacle(w, crate);
    w.enterRoom(w.roomIndex, null);
    expect(w.room.tiles[crate]).not.toBe(TILE_CRATE);
  });

  it('a shot bell shows the cracked walls in its room', () => {
    const w = arena();
    const bell = putTile(w, 2, 0, TILE_BELL);
    expect(w.room.revealed).toBe(false);
    shotHitsObstacle(w, bell);
    expect(w.room.revealed).toBe(true);
    expect(w.roomState.revealed).toBe(true);
  });
});

describe('hazards and floor tiles (§2)', () => {
  it('spikes cost half a heart, but not while flying', () => {
    const w = arena();
    w.god = false;
    putTile(w, 0, 0, TILE_SPIKES);
    const before = w.player.health.totalHalves;
    step(w, 1);
    expect(w.player.health.totalHalves).toBe(before - t.terrain.spikeHalves);
    const f = arena();
    f.perks.add('flight');
    f.god = false;
    putTile(f, 0, 0, TILE_SPIKES);
    const fb = f.player.health.totalHalves;
    step(f, 1);
    expect(f.player.health.totalHalves).toBe(fb);
  });

  it('conveyors carry Wick along', () => {
    const w = arena();
    putTile(w, 0, 0, TILE_CONV_E);
    const x = w.player.x;
    step(w, 10);
    expect(w.player.x).toBeGreaterThan(x + 4);
  });

  it('a piston hisses for 0.75 s, then slams the tile it sits on', () => {
    const w = arena();
    w.god = false;
    const h = hazard(w, 'piston', 0, 0);
    const p = t.hazards.piston;
    const before = w.player.health.totalHalves;
    step(w, p.periodSteps - p.upSteps - p.hissSteps + 1);
    expect(hazardPhase(w, h)).toBe('tell');
    expect(p.hissSteps).toBe(45);
    expect(w.player.health.totalHalves).toBe(before);
    step(w, p.hissSteps);
    expect(hazardPhase(w, h)).toBe('active');
    expect(w.player.health.totalHalves).toBe(before - p.halves);
  });

  it('a steam vent warns, then bursts around itself', () => {
    const w = arena();
    w.god = false;
    const h = hazard(w, 'steam_vent', 1, 0);
    const v = t.hazards.steamVent;
    let bursts = 0;
    w.bus.on('steamBurst', () => bursts++);
    step(w, v.periodSteps - v.burstSteps - v.tellSteps + 1);
    expect(hazardPhase(w, h)).toBe('tell');
    const before = w.player.health.totalHalves;
    step(w, v.tellSteps);
    expect(bursts).toBe(1);
    expect(w.player.health.totalHalves).toBeLessThan(before);
  });

  it('a leak drips, wets the floor around it for a while (Wick wades), then it dries', () => {
    const w = arena();
    const h = hazard(w, 'leak', 0, 0);
    const l = t.hazards.leak;
    step(w, h.period + 1);
    expect(w.room.isWater(w.player.x, w.player.y)).toBe(true);
    step(w, l.wetSteps);
    expect(w.room.isWater(w.player.x, w.player.y)).toBe(false);
  });
});

describe('big rooms (§14)', () => {
  it('shapes have the right size and door slots', () => {
    expect(templateSize('2x1')).toEqual({ w: 32, h: 9 });
    expect(templateSize('2x2')).toEqual({ w: 32, h: 20 });
    expect(doorSlots('2x2').length).toBe(8);
    expect(doorSlots('1x2').length).toBe(6);
    // A one-cell room's doors are where they always were.
    expect(slotWallTile('1x1', doorSlots('1x1')[0]!)).toEqual({ tx: 8, ty: 0 });
  });

  it('floors from 2 on have big rooms; never floor 1 or special rooms; every door leads back', () => {
    let big = 0;
    for (let i = 0; i < 300; i++) {
      for (const floor of [1, 2, 3, 4]) {
        const l = genFloor(`BIG${i}`, floor);
        expect(validateFloor(l, data)).toEqual([]);
        for (const r of l.rooms) {
          if (r.shape === '1x1') continue;
          big++;
          expect(floor).toBeGreaterThanOrEqual(t.floorGen.bigRoomFromFloor);
          expect(r.type).toBe('ordinary');
          expect(data.templates.get(r.templateId)!.shape).toBe(r.shape);
          for (const s of linkSlots(r)) {
            const to = l.rooms[r.links[s]!]!;
            expect(to.links[entrySlot(l, r, s, to)]).toBe(r.index);
          }
        }
      }
    }
    expect(big).toBeGreaterThan(300);
  });

  it('walking out of every door of a big room arrives at the matching door next door', () => {
    let checked = 0;
    for (let i = 0; i < 40 && checked < 6; i++) {
      const probe = new World({ seed: `WALKBIG${i}`, data, floor: 3 });
      const room = probe.layout.rooms.find((r) => r.shape !== '1x1' && !r.hidden);
      if (!room) continue;
      for (const slot of linkSlots(room)) {
        const to = probe.layout.rooms[room.links[slot]!]!;
        if (to.hidden) continue;
        const w = new World({ seed: `WALKBIG${i}`, data, floor: 3 });
        w.god = true;
        w.roomStates[room.index]!.cleared = true;
        w.debugGoto(room.index);
        w.cutscene = null;
        const side = slotSide(room, slot);
        const d = w.room.slotTile(slot);
        const dx = side === 'E' ? 1 : side === 'W' ? -1 : 0;
        const dy = side === 'S' ? 1 : side === 'N' ? -1 : 0;
        w.player.x = w.player.px = (d.tx + 0.5 - dx * 2.5) * T;
        w.player.y = w.player.py = (d.ty + 0.5 - dy * 2.5) * T;
        w.room.setDoorsOpen(true);
        if (w.room.door(slot)?.locked) continue;
        let to2 = -1;
        w.bus.on('roomEntered', (e) => (to2 = e.index));
        step(w, 90, { ...emptyFrame(), moveX: dx, moveY: dy });
        expect(to2, `${room.templateId} slot ${slot}`).toBe(to.index);
        expect(w.entrySlot).toBe(entrySlot(w.layout, room, slot, to));
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});

describe('champions (§18)', () => {
  it('none on floor 1; some from floor 2 on, more on deeper floors; the same seed gives the same ones', () => {
    const count = (floor: number): number => {
      let n = 0;
      for (let i = 0; i < 200; i++) {
        const l = genFloor(`CHAMP${i}`, floor);
        for (const r of l.rooms) for (const s of r.spawns) if (s.champion) n++;
      }
      return n;
    };
    expect(count(1)).toBe(0);
    const f2 = count(2);
    const f4 = count(4);
    expect(f2).toBeGreaterThan(0);
    expect(f4).toBeGreaterThan(f2);
    const a = genFloor('SAMECHMP', 4);
    const b = genFloor('SAMECHMP', 4);
    expect(JSON.stringify(a.rooms.map((r) => r.spawns))).toBe(JSON.stringify(b.rooms.map((r) => r.spawns)));
  });

  it('hardened doubles HP; shielded shrugs off hits for a second; shrouded fades on a cycle', () => {
    const w = arena();
    const h = w.debugChampion('hardened', 'puddlejumper')!;
    expect(h.maxHp).toBeCloseTo(
      data.enemies.get('puddlejumper')!.hp * w.enemyHpScale * t.champions.hardenedHpMult,
    );
    const s = w.debugChampion('shielded', 'puddlejumper')!;
    w.dealDamage(s, 1, 0, 0, 0);
    const hp = s.hp;
    w.dealDamage(s, 1, 0, 0, 0);
    expect(s.hp).toBe(hp);
    step(w, t.champions.shieldedSteps + 1);
    w.dealDamage(s, 1, 0, 0, 0);
    expect(s.hp).toBe(hp - 1);
    const sh = w.debugChampion('shrouded', 'drip')!;
    let hidden = 0;
    for (let i = 0; i < t.champions.shroudPeriodSteps; i++) {
      w.update(emptyFrame());
      if (isShrouded(w, sh)) hidden++;
    }
    expect(hidden).toBe(t.champions.shroudSteps);
  });

  it('volatile explodes without hurting other enemies; splitting leaves two half-size copies; gilded drops gears', () => {
    const w = arena();
    const v = dummy(w, 40, 0, 5);
    v.champion = 'volatile';
    const other = dummy(w, 48, 0);
    let blasts = 0;
    w.bus.on('flareExploded', () => blasts++);
    w.dealDamage(v, 10, 0, 0, 0);
    step(w, 2);
    expect(blasts).toBe(1);
    expect(other.hp).toBe(other.maxHp);

    const sp = w.debugChampion('splitting', 'puddlejumper')!;
    const n0 = w.enemies.items.filter((e) => e.active && e.def.id === 'puddlejumper').length;
    w.dealDamage(sp, 1000, 0, 0, 0);
    step(w, 2);
    const kids = w.enemies.items.filter((e) => e.active && e.def.id === 'puddlejumper');
    expect(kids.length).toBe(n0 - 1 + t.champions.splitCount);
    for (const k of kids) {
      expect(k.champion).toBe('');
      expect(k.maxHp).toBeCloseTo(sp.maxHp * t.champions.splitHpMult);
    }

    const g = w.debugChampion('gilded', 'puddlejumper')!;
    const before = w.pickups.items.filter((p) => p.active).length;
    w.dealDamage(g, 1000, 0, 0, 0);
    // The extra champion drop, and 3–5 gears.
    expect(w.pickups.items.filter((p) => p.active).length - before).toBeGreaterThanOrEqual(
      1 + t.champions.gildedGearsMin,
    );
    expect(CHAMPION_TRAITS.length).toBe(8);
  });
});

describe('Milestone 5 enemies (§18)', () => {
  it('a Rustcrawler goes under, can’t be hit, and comes up where Wick was a second ago', () => {
    const w = arena();
    const e = w.spawnEnemy('rustcrawler', w.player.x + 40, w.player.y, 0)!;
    let wentUnder = false;
    let hitWhileHidden = false;
    for (let i = 0; i < 400; i++) {
      w.update(emptyFrame());
      if (e.hidden) {
        wentUnder = true;
        const hp = e.hp;
        w.dealDamage(e, 1, 0, 0, 0);
        if (e.hp !== hp) hitWhileHidden = true;
      }
    }
    expect(wentUnder).toBe(true);
    expect(hitWhileHidden).toBe(false);
  });

  it('a Pressure Valve hisses when low and bursts into 8 shots when it dies', () => {
    const w = arena();
    const e = w.spawnEnemy('pressure_valve', w.player.x + 60, w.player.y, 0)!;
    e.hp = e.maxHp * 0.25;
    step(w, 2);
    expect(e.tell).toBe('hiss');
    const before = w.shots.items.filter((s) => s.active && s.owner !== 0).length;
    w.dealDamage(e, 1000, 0, 0, 0);
    expect(w.shots.items.filter((s) => s.active && s.owner !== 0).length - before).toBe(8);
  });

  it('a Barnacle Cluster bulges, then spawns Drips, never more than 3 alive', () => {
    const w = arena();
    const e = w.spawnEnemy('barnacle_cluster', w.player.x + 60, w.player.y, 0)!;
    const tells: string[] = [];
    w.bus.on('enemyTell', (x) => tells.push(x.kind));
    step(w, 1800);
    expect(tells).toContain('bulge');
    expect(w.minions(e)).toBe(3);
  });

  it('Gnat Gears come in groups of 3–5', () => {
    let groups = 0;
    for (let i = 0; i < 100; i++) {
      const l = genFloor(`GNAT${i}`, 3);
      for (const r of l.rooms) {
        const at = new Map<string, number>();
        for (const s of r.spawns)
          if (s.enemy === 'gnat_gear') at.set(`${s.tx},${s.ty}`, (at.get(`${s.tx},${s.ty}`) ?? 0) + 1);
        for (const n of at.values()) {
          expect(n).toBeGreaterThanOrEqual(3);
          expect(n).toBeLessThanOrEqual(5);
          groups++;
        }
      }
    }
    expect(groups).toBeGreaterThan(0);
  });
});

describe('the Archive and the Lantern Well (§2, §18)', () => {
  it('an Inkblot leaves ink that slows Wick (not while flying), and the ink dries', () => {
    const w = arena();
    const e = w.spawnEnemy('inkblot', w.player.x + 30, w.player.y, 0)!;
    step(w, 60);
    const tx = Math.floor(e.x / T);
    const ty = Math.floor(e.y / T);
    expect(w.room.isInk(e.x, e.y)).toBe(true);
    w.dealDamage(e, 1e6, 0, 0, 0);
    // Wick walks right across a strip of ink, then across plain floor: ink is slower.
    const walk = (inked: boolean, fly = false): number => {
      const v = arena();
      if (fly) v.perks.add('flight');
      if (inked) for (let dx = 0; dx < 6; dx++) v.room.stain(v.player.x + dx * T, v.player.y, 600);
      const x = v.player.x;
      step(v, 40, { ...emptyFrame(), moveX: 1 });
      return v.player.x - x;
    };
    expect(walk(true)).toBeLessThan(walk(false) * 0.9);
    expect(walk(true, true)).toBeCloseTo(walk(false, true), 0);
    step(w, 600);
    expect(w.room.inked[ty * w.room.cols + tx]).toBe(0);
  });

  it('a Hollow Choir fades out and back, drifts through rocks, and only sings while it can be seen', () => {
    const def = data.enemies.get('hollow_choir')!;
    expect(def.ghost).toBe(true);
    const w = arena();
    const e = w.spawnEnemy('hollow_choir', w.player.x + 4 * T, w.player.y, 0)!;
    // A wall of rocks between them does not stop it.
    for (let dy = -3; dy <= 3; dy++) putTile(w, 2, dy, 2);
    let hidden = false;
    let firedHidden = false;
    let fired = 0;
    w.bus.on('enemyAttack', (x) => {
      if (x.id !== e.id) return;
      fired++;
      if (e.hidden || e.fade < 1) firedHidden = true;
    });
    const x0 = e.x;
    for (let i = 0; i < 900; i++) {
      w.update(emptyFrame());
      if (e.hidden) hidden = true;
    }
    expect(hidden).toBe(true);
    expect(fired).toBeGreaterThan(0);
    expect(firedHidden).toBe(false);
    expect(e.x).toBeLessThan(x0 - 2 * T);
  });

  it("a Lampjack's lantern shield stops shots from the front but not from behind", () => {
    const front = arena();
    const a = front.spawnEnemy('lampjack', front.player.x + 3 * T, front.player.y, 0)!;
    let blocks = 0;
    front.bus.on('shieldBlock', () => blocks++);
    step(front, 120);
    a.x = front.player.x + 3 * T;
    a.y = front.player.y;
    const hp = a.hp;
    for (let i = 0; i < 60; i++) {
      a.x = front.player.x + 3 * T;
      a.y = front.player.y;
      shoot(front, RIGHT, 1);
    }
    expect(blocks).toBeGreaterThan(0);
    expect(a.hp).toBe(hp);
    // From behind: it faces Wick on the left; a shot from its right side hits.
    const back = arena();
    const b = back.spawnEnemy('lampjack', back.player.x + 3 * T, back.player.y, 0)!;
    b.face = Math.PI;
    expect(shieldBlocksFrom(b, 1, 0)).toBe(true);
    expect(shieldBlocksFrom(b, -1, 0)).toBe(false);
  });

  it('a shot lights a lantern, and the room remembers it', () => {
    const w = arena();
    const lan = putTile(w, 3, 0, TILE_LANTERN);
    let lit = 0;
    w.bus.on('lanternLit', () => lit++);
    shoot(w, RIGHT, 60);
    expect(lit).toBe(1);
    expect(w.room.lit.has(lan)).toBe(true);
    expect(w.roomState.lit).toContain(lan);
    expect(w.room.tiles[lan]).toBe(TILE_LANTERN);
  });

  it('the Lantern Well is dark and the Archive is not', () => {
    const b = new Map(data.biomes.map((x) => [x.id, x]));
    expect(b.get('well')!.dark).toBe(true);
    expect(b.get('archive')!.dark ?? false).toBe(false);
    for (const f of [5, 6, 7, 8]) {
      const l = genFloor(`DEEP${f}`, f);
      expect(l.biome).toBe(f <= 6 ? 'archive' : 'well');
      expect(validateFloor(l, data)).toEqual([]);
    }
  });

  it("the Margin Wraith's decoys crumble at one hit and all go when their time is up", () => {
    const w = new World({ seed: 'DECOYTST', data, testRoom: 'special_boss_archive' });
    w.start();
    w.god = true;
    const boss = w.spawnEnemy('margin_wraith', 8.5 * T, 3.5 * T, 0)!;
    let most = 0;
    for (let i = 0; i < 600 && most === 0; i++) {
      w.update(emptyFrame());
      most = w.minions(boss);
    }
    expect(most).toBeGreaterThan(0);
    const decoy = w.enemies.items.find((e) => e.active && e.owner === boss.id)!;
    expect(decoy.maxHp).toBe(1);
    step(w, 900);
    expect(w.minions(boss)).toBe(0);
  });

  it("the Bound Librarian's page ring always leaves a gap to slip through", () => {
    const w = new World({ seed: 'PAGERING', data, testRoom: 'special_boss_archive' });
    w.start();
    w.god = true;
    const boss = w.spawnEnemy('bound_librarian', 8.5 * T, 3.5 * T, 0)!;
    w.debugBossHp(0.6);
    let rings = 0;
    w.bus.on('enemyAttack', (x) => {
      if (x.id !== boss.id || x.kind !== 'pages') return;
      rings++;
      const pages = w.shots.items.filter((s) => s.active && s.ringR > 0);
      const def = data.enemies.get('bound_librarian')!;
      const ring = def.phases![0]!.behaviors.find((b) => b.kind === 'pageRing') as {
        count: number;
        gap: number;
      };
      // Count the pages fired in this burst (they share the starting radius).
      const r0 = Math.max(...pages.map((s) => s.ringR));
      expect(pages.filter((s) => s.ringR === r0).length).toBe(ring.count - ring.gap);
    });
    step(w, 1800);
    expect(rings).toBeGreaterThan(0);
  });

  it('Wickless mirrors Wick across the room, but keeps its distance when he stands in the middle', () => {
    const w = new World({ seed: 'MIRRORTS', data, testRoom: 'special_boss_well' });
    w.start();
    w.god = true;
    const boss = w.spawnEnemy('wickless', 3.5 * T, 3.5 * T, 0)!;
    w.player.x = w.room.width / 2;
    w.player.y = w.room.height / 2;
    for (let i = 0; i < 400; i++) {
      w.update(emptyFrame());
      w.player.x = w.room.width / 2;
      w.player.y = w.room.height / 2;
    }
    expect(Math.hypot(boss.x - w.player.x, boss.y - w.player.y)).toBeGreaterThan(2.5 * T);
    w.player.x = 3.5 * T;
    for (let i = 0; i < 400; i++) {
      w.update(emptyFrame());
      w.player.x = 3.5 * T;
      w.player.y = w.room.height / 2;
    }
    expect(Math.abs(boss.x - (w.room.width - 3.5 * T))).toBeLessThan(T);
  });

  it('the Glowmaw douses every lantern in its last phase', () => {
    const w = new World({ seed: 'DOUSETST', data, testRoom: 'special_boss_well' });
    w.start();
    w.god = true;
    w.room.tiles.forEach((c, i) => c === TILE_LANTERN && w.room.lit.add(i));
    expect(w.room.lit.size).toBeGreaterThan(0);
    let doused = 0;
    w.bus.on('lanternsDoused', () => doused++);
    const boss = w.spawnEnemy('glowmaw', 8.5 * T, 3.5 * T, 0)!;
    w.debugBossHp(0.29);
    step(w, 120);
    expect(boss.phase).toBe(2);
    expect(doused).toBe(1);
    expect(w.room.lit.size).toBe(0);
  });
});

describe('bosses (§19)', () => {
  const BOSSES = [
    'sexton',
    'foreman_rivet',
    'matron_cistern',
    'gearwright',
    'margin_wraith',
    'wickless',
    'bound_librarian',
    'glowmaw',
    'undertow',
  ];
  const ARENA: Record<string, string> = {
    gearworks: 'special_boss_gearworks',
    archive: 'special_boss_archive',
    well: 'special_boss_well',
    lantern: 'special_finale',
  };

  /** Fights a boss in its arena with god mode on, stepping it down through its phases. */
  function fight(id: string): { w: World; log: string[]; phases: number[] } {
    const def = data.enemies.get(id)!;
    const arenaId = ARENA[def.biomes[0]!] ?? 'special_boss_arena';
    const w = new World({ seed: `FIGHT${id}`, data, testRoom: arenaId });
    w.start();
    w.god = true;
    w.player.y += 3 * T;
    const boss = w.spawnEnemy(id, 8.5 * T, 3.5 * T, 0)!;
    const log: string[] = [];
    const phases: number[] = [];
    w.bus.on('enemyTell', (e) => e.id === boss.id && log.push(`tell:${e.kind}`));
    w.bus.on('enemyAttack', (e) => e.id === boss.id && log.push(e.kind));
    w.bus.on('bossPhase', (e) => phases.push(e.phase));
    const marks = [1, ...(def.phases ?? []).map((p) => p.below - 0.01)];
    for (const m of marks) {
      w.debugBossHp(m);
      step(w, 900);
    }
    return { w, log, phases };
  }

  for (const id of BOSSES) {
    it(`${id}: listed HP, every phase reached, and every attack follows its own tell`, () => {
      const def = data.enemies.get(id)!;
      const { log, phases } = fight(id);
      expect(phases).toEqual((def.phases ?? []).map((_, i) => i + 2));
      expect(log.filter((s) => !s.startsWith('tell:')).length).toBeGreaterThan(3);
      // Each attack needs a tell since the last attack of the same kind. Exceptions: the spiral ring
      // (no tell by design), the piston grid (its plates hiss instead) and a charge's wall slam (the
      // end of a charge that already had its tell).
      const lastSeen = new Map<string, number>();
      let lastTell = -1;
      log.forEach((s, i) => {
        if (s.startsWith('tell:')) {
          lastTell = i;
          return;
        }
        if (s !== 'ring' && s !== 'pistons' && s !== 'slam')
          expect(lastTell, `${id}: ${s} at ${i} without a tell`).toBeGreaterThan(lastSeen.get(s) ?? -1);
        lastSeen.set(s, i);
      });
    });
  }

  it("a phase change pauses the boss: it can't be hurt or attack for 0.75 s", () => {
    const w = new World({ seed: 'PHASEPAU', data, testRoom: 'special_boss_arena' });
    w.start();
    const boss = w.spawnEnemy('matron_cistern', 8.5 * T, 3.5 * T, 0)!;
    w.dealDamage(boss, boss.maxHp * 0.45, 0, 0, 0);
    expect(boss.phase).toBe(1);
    expect(t.bosses.phasePauseSteps).toBe(45);
    const hp = boss.hp;
    w.dealDamage(boss, 10, 0, 0, 0);
    expect(boss.hp).toBe(hp);
    step(w, t.bosses.phasePauseSteps + t.bosses.phaseHitStopSteps + 1);
    w.dealDamage(boss, 10, 0, 0, 0);
    expect(boss.hp).toBe(hp - 10);
  });

  it("the boss's bells, mines and pistons go when it dies", () => {
    const { w } = fight('gearwright');
    const boss = w.enemies.items.find((e) => e.active && e.def.boss)!;
    w.dealDamage(boss, 1e6, 0, 0, 0);
    step(w, 2);
    expect(w.enemies.items.filter((e) => e.active).length).toBe(0);
    expect(w.hazards.filter((h) => h.manual).length).toBe(0);
  });

  it('Matron Cistern floods the third of the room Wick is in, after ripples', () => {
    const w = new World({ seed: 'FLOODTST', data, testRoom: 'special_boss_arena' });
    w.start();
    w.god = true;
    const boss = w.spawnEnemy('matron_cistern', 8.5 * T, 3.5 * T, 0)!;
    w.debugBossHp(0.5);
    w.player.x = 2.5 * T;
    let warned = false;
    for (let i = 0; i < 900 && !w.room.isWater(w.player.x, w.player.y); i++) {
      w.update(emptyFrame());
      w.player.x = 2.5 * T;
      if (w.floodWarning) warned = true;
    }
    expect(warned).toBe(true);
    expect(w.room.isWater(w.player.x, w.player.y)).toBe(true);
    expect(w.room.isWater(w.room.width - 2.5 * T, w.player.y)).toBe(false);
    expect(boss.active).toBe(true);
  });

  it('the Gearwright throws gears that bounce twice, then roll to a stop', () => {
    const w = new World({ seed: 'GEARTHRW', data, testRoom: 'special_boss_gearworks' });
    w.start();
    w.god = true;
    w.spawnEnemy('gearwright', 8.5 * T, 3.5 * T, 0);
    let gear = null as null | (typeof w.shots.items)[number];
    for (let i = 0; i < 400 && !gear; i++) {
      w.update(emptyFrame());
      gear = w.shots.items.find((s) => s.active && s.roll > 0) ?? null;
    }
    expect(gear).not.toBeNull();
    expect(gear!.bounceLeft).toBe(2);
    step(w, 250);
    if (gear!.active) expect(Math.hypot(gear!.vx, gear!.vy)).toBeLessThan(5);
  });
});

describe('the finale: the Undertow in the Great Lantern (§19)', () => {
  /** The finale as Wick finds it: dropped in the middle, the Undertow at the top, its name card over. */
  function finale(seed: string): { w: World; boss: ReturnType<World['spawnEnemy']> & object } {
    const w = new World({ seed, data, floor: t.rooms.finaleFloor });
    w.start();
    w.god = true;
    step(w, t.rooms.floorCardSteps + t.rooms.bossIntroSteps + 1);
    const boss = w.enemies.items.find((e) => e.active && e.def.id === 'undertow')!;
    return { w, boss };
  }
  const open = (w: World): number => {
    let n = 0;
    for (let ty = 0; ty < w.room.rows; ty++)
      for (let tx = 0; tx < w.room.cols; tx++) if (w.room.isOpenFloor(tx, ty)) n++;
    return n;
  };

  it('is one room below floor 8, with the Undertow at full health, the Great Lantern and no trapdoor', () => {
    const { w, boss } = finale('FINALE01');
    expect(w.floorName()).toBe('The Great Lantern');
    expect(w.layout.rooms.length).toBe(1);
    expect(boss.maxHp).toBe(data.enemies.get('undertow')!.hp);
    expect(w.finale.lantern).not.toBeNull();
    expect(w.room.trapdoor).toBeNull();
    expect(w.room.doors.length).toBe(0);
  });

  it('a wave crosses from one side with a gap, and the foam shows where the gap is', () => {
    const { w, boss } = finale('FINALE02');
    let warned = false;
    let checked = false;
    w.bus.on('enemyAttack', (e) => {
      if (e.id !== boss.id || e.kind !== 'wave' || checked) return;
      checked = true;
      const fm = w.finale.foam.at(-1)!;
      const horizontal = fm.vx !== 0;
      const shots = w.shots.items.filter((s) => s.active && s.owner !== 0 && s.big);
      expect(shots.length).toBeGreaterThan(5);
      for (const s of shots) {
        expect(horizontal ? s.vx : s.vy).toBe(horizontal ? fm.vx : fm.vy);
        const along = horizontal ? s.y : s.x;
        expect(Math.abs(along - (horizontal ? fm.y : fm.x))).toBeGreaterThanOrEqual(fm.half - 0.01);
      }
    });
    for (let i = 0; i < 600 && !checked; i++) {
      w.update(emptyFrame());
      if (w.finale.wave) warned = true;
    }
    expect(warned).toBe(true);
    expect(checked).toBe(true);
  });

  it('a water hand rises where Wick stood, 0.7 s after the ripple starts', () => {
    const { w, boss } = finale('FINALE03');
    w.god = false;
    let hurtAt = -1;
    let rippleAt = -1;
    let i = 0;
    w.bus.on('enemyTell', (e) => {
      if (e.id === boss.id && e.kind === 'ripple' && rippleAt < 0) rippleAt = i;
    });
    w.bus.on('playerHurt', () => {
      if (hurtAt < 0) hurtAt = i;
    });
    // Keep the waves away: only the hands matter here.
    for (; i < 600 && hurtAt < 0; i++) {
      for (const s of w.shots.items) if (s.active && s.owner !== 0) w.shots.release(s);
      w.update(emptyFrame());
    }
    expect(rippleAt).toBeGreaterThanOrEqual(0);
    expect(hurtAt - rippleAt).toBeGreaterThanOrEqual(42);
  });

  it('in the second phase the water takes the edges (the arena shrinks by about a fifth), and whirlpools pull', () => {
    const { w, boss } = finale('FINALE04');
    const before = open(w);
    w.player.y = w.room.height - 1.5 * T;
    w.debugBossHp(0.6);
    expect(boss.phase).toBe(1);
    let pulled = false;
    for (let i = 0; i < 900; i++) {
      const wp = w.finale.whirls[0];
      if (wp && !pulled) {
        w.player.x = wp.x + wp.r * 0.5;
        w.player.y = wp.y;
        const d0 = Math.hypot(w.player.x - wp.x, w.player.y - wp.y);
        w.update(emptyFrame());
        if (Math.hypot(w.player.x - wp.x, w.player.y - wp.y) < d0) pulled = true;
        continue;
      }
      w.update(emptyFrame());
    }
    const after = open(w);
    expect(1 - after / before).toBeGreaterThan(0.15);
    expect(1 - after / before).toBeLessThan(0.3);
    expect(w.room.tileAtPoint(w.player.x, w.player.y)).not.toBe(TILE_DEEP);
    expect(pulled).toBe(true);
  });

  it("the Undertow can't be hurt until Wick stands on the Great Lantern for 3 s; then the water goes and it takes double", () => {
    const { w, boss } = finale('FINALE05');
    w.debugBossHp(0.6);
    step(w, 600);
    expect(w.finale.risen.size).toBeGreaterThan(0);
    w.debugBossHp(0.329);
    expect(boss.phase).toBe(2);
    // Standing on the Lantern during the phase-change pause doesn't count yet.
    step(w, t.bosses.phasePauseSteps + 2);
    expect(w.finale.progress).toBeLessThanOrEqual(2);
    w.player.x = 2 * T;
    w.player.y = 2 * T;
    step(w, 200);
    expect(w.finale.progress).toBe(0);
    const hp = boss.hp;
    w.dealDamage(boss, 50, 0, 0, 0);
    expect(boss.hp).toBe(hp);
    const at = w.finale.lantern!;
    let lit = 0;
    w.bus.on('greatLanternLit', () => lit++);
    for (let i = 0; i < 179; i++) {
      w.player.x = at.x;
      w.player.y = at.y;
      w.update(emptyFrame());
    }
    expect(lit).toBe(0);
    for (let i = 0; i < 5; i++) {
      w.player.x = at.x;
      w.player.y = at.y;
      w.update(emptyFrame());
    }
    expect(lit).toBe(1);
    expect(w.finale.risen.size).toBe(0);
    expect(w.room.tiles.includes(TILE_DEEP)).toBe(false);
    step(w, 3);
    const hp2 = boss.hp;
    w.dealDamage(boss, 10, 0, 0, 0);
    expect(hp2 - boss.hp).toBe(20);
  });

  /** The third phase, its pause over, with the water risen in the second. */
  function rite(seed: string): ReturnType<typeof finale> {
    const f = finale(seed);
    f.w.debugBossHp(0.6);
    step(f.w, 600);
    f.w.debugBossHp(0.329);
    step(f.w, t.bosses.phasePauseSteps + t.bosses.phaseHitStopSteps + 2);
    return f;
  }

  it("a stunned or scared Undertow still can't be hurt before the Lantern burns, and the rite goes on", () => {
    const { w, boss } = rite('FINALE06');
    const hp = boss.hp;
    boss.stun = 400;
    step(w, 30);
    w.dealDamage(boss, 50, 0, 0, 0);
    expect(boss.hp).toBe(hp);
    boss.stun = 0;
    boss.fear = 400;
    step(w, 30);
    w.dealDamage(boss, 50, 0, 0, 0);
    expect(boss.hp).toBe(hp);
    boss.fear = 0;
    boss.stun = 400;
    const at = w.finale.lantern!;
    for (let i = 0; i < 185; i++) {
      w.player.x = at.x;
      w.player.y = at.y;
      w.update(emptyFrame());
    }
    expect(w.finale.lit).toBe(true);
    w.dealDamage(boss, 10, 0, 0, 0);
    expect(hp - boss.hp).toBe(20);
  });

  it('if the Undertow falls before the Lantern burns, the water still goes back down', () => {
    const { w } = rite('FINALE07');
    expect(w.finale.risen.size).toBeGreaterThan(0);
    w.debugKillAll();
    expect(w.room.tiles.includes(TILE_DEEP)).toBe(false);
    expect(w.finale.riseWarning).toBeNull();
    expect(w.finale.wave).toBeNull();
  });

  it('a wave warning lasts exactly as long as its tell, even through a stun, and a phase change takes it away', () => {
    const { w, boss } = finale('FINALE08');
    let shown = 0;
    let fired = false;
    w.bus.on('enemyAttack', (e) => {
      if (e.id === boss.id && e.kind === 'wave') fired = true;
    });
    for (let i = 0; i < 600 && !w.finale.wave; i++) w.update(emptyFrame());
    expect(w.finale.wave).not.toBeNull();
    boss.stun = 200;
    for (let i = 0; i < 1000 && !fired; i++) {
      if (w.finale.wave) shown++;
      else expect(fired).toBe(false);
      w.update(emptyFrame());
    }
    expect(fired).toBe(true);
    expect(shown).toBeGreaterThan(200);
    // A phase change in the middle of the next warning: no wave is coming, so no warning either.
    for (let i = 0; i < 600 && !w.finale.wave; i++) w.update(emptyFrame());
    expect(w.finale.wave).not.toBeNull();
    w.debugBossHp(0.6);
    expect(w.finale.wave).toBeNull();
  });

  it('a dash never ends with Wick standing in the deep water', () => {
    const { w } = finale('FINALE09');
    w.floodEdge('S');
    w.floodEdge('W');
    const room = w.room;
    let tx = 0;
    let ty = 0;
    // The open floor tile nearest the bottom-left corner, beside the water.
    for (let y = room.rows - 2; y > 0 && !tx; y--)
      for (let x = 1; x < room.cols - 1; x++)
        if (room.isOpenFloor(x, y)) {
          tx = x;
          ty = y;
          break;
        }
    const p = w.player;
    p.x = (tx + 0.5) * T;
    p.y = (ty + 0.5) * T;
    p.dash = 4;
    p.dashVx = -200;
    p.dashVy = 200;
    step(w, 60);
    expect(room.tileAtPoint(p.x, p.y)).not.toBe(TILE_DEEP);
    expect(room.isOpenFloor(Math.floor(p.x / T), Math.floor(p.y / T))).toBe(true);
  });

  it('whirlpools never spawn close enough to the Great Lantern to stop the rite', () => {
    const { w } = finale('FINALE10');
    w.debugBossHp(0.6);
    const at = w.finale.lantern!;
    let seen = 0;
    for (let i = 0; i < 3000; i++) {
      w.player.x = 2 * T;
      w.player.y = 2 * T;
      w.update(emptyFrame());
      for (const wp of w.finale.whirls) {
        seen++;
        expect(Math.hypot(wp.x - at.x, wp.y - at.y)).toBeGreaterThanOrEqual(wp.r + 1.5 * T);
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  it("flares can't hurt the Undertow during the rite, and do double once the Lantern burns", () => {
    const { w, boss } = rite('FINALE11');
    const hp = boss.hp;
    w.explode(boss.x, boss.y);
    expect(boss.hp).toBe(hp);
    lightGreatLantern(w);
    step(w, 2);
    const hp2 = boss.hp;
    w.explode(boss.x, boss.y);
    expect(hp2 - boss.hp).toBeCloseTo(2 * t.flares.damage * w.fixedDamageScale);
  });

  it('no whirlpool comes after the Lantern burns, even one whose tell had started', () => {
    const { w, boss } = rite('FINALE12');
    for (let i = 0; i < 1200 && boss.state !== 'whirl:tell'; i++) {
      w.player.x = 2 * T;
      w.player.y = 2 * T;
      w.update(emptyFrame());
    }
    expect(boss.state).toBe('whirl:tell');
    lightGreatLantern(w);
    for (let i = 0; i < 120; i++) {
      w.update(emptyFrame());
      expect(w.finale.whirls.length).toBe(0);
    }
  });

  it('the bot beats the finale with base Wick (the full sweep is npm run room-check)', () => {
    const w = new World({ seed: 'QUICKFINALE', data, floor: t.rooms.finaleFloor });
    w.start();
    // A bare Wick against the finale: time in step with the last floor's enemy HP, as room-check gives it.
    const r = clearRoom(w, 0, Math.round(60 * 300 * (t.floorScaling.enemyHp.at(-1) ?? 1)));
    expect(r.error).toBeNull();
    expect(r.cleared, r.left.join('; ')).toBe(true);
  });
});

describe('boss fixes from the second Milestone 5 review', () => {
  it('a sweep always turns across Wick, whichever end it starts from', () => {
    const w = new World({ seed: 'SWEEPDIR', data, testRoom: 'special_boss_arena' });
    w.start();
    w.god = true;
    const boss = w.spawnEnemy('matron_cistern', 8.5 * T, 3.5 * T, 0)!;
    const fire = w.fireEnemyShot.bind(w);
    let closest: number[] = [];
    w.fireEnemyShot = (e, angle, ...rest) => {
      if (e === boss && boss.state === 'sweep:fire') {
        const toWick = Math.atan2(w.player.y - boss.y, w.player.x - boss.x);
        const diff = Math.abs(Math.atan2(Math.sin(angle - toWick), Math.cos(angle - toWick)));
        closest[closest.length - 1] = Math.min(closest.at(-1)!, diff);
      }
      return fire(e, angle, ...rest);
    };
    w.bus.on('enemyAttack', (x) => {
      if (x.id === boss.id && x.kind === 'sweep') closest.push(Infinity);
    });
    for (let i = 0; i < 3000; i++) {
      w.player.x = 8.5 * T;
      w.player.y = w.room.height - 2.5 * T;
      w.update(emptyFrame());
    }
    closest = closest.slice(0, -1); // the last may still be going
    expect(closest.length).toBeGreaterThanOrEqual(4);
    for (const c of closest) expect(c).toBeLessThan((15 * Math.PI) / 180);
  });

  it('the Bound Librarian hit mid-fade starts her next phase whole, and attacks again', () => {
    const w = new World({ seed: 'LIBFADE1', data, testRoom: 'special_boss_archive' });
    w.start();
    w.god = true;
    const boss = w.spawnEnemy('bound_librarian', 8.5 * T, 3.5 * T, 0)!;
    for (let i = 0; i < 900 && !(boss.fade > 0 && boss.fade < 0.9 && !boss.hidden); i++)
      w.update(emptyFrame());
    expect(boss.fade).toBeLessThan(0.9);
    w.dealDamage(boss, boss.hp - boss.maxHp * 0.6, 0, 0, 0);
    expect(boss.phase).toBe(1);
    expect(boss.fade).toBe(1);
    let attacks = 0;
    w.bus.on('enemyAttack', (x) => {
      if (x.id === boss.id) attacks++;
    });
    step(w, 900);
    expect(attacks).toBeGreaterThan(0);
  });

  it("Matron Cistern's flood ripples last as long as her tell, even through a stun, and go with a phase change", () => {
    const w = new World({ seed: 'FLOODSTN', data, testRoom: 'special_boss_arena' });
    w.start();
    w.god = true;
    const boss = w.spawnEnemy('matron_cistern', 8.5 * T, 3.5 * T, 0)!;
    w.debugBossHp(0.5);
    let flooded = false;
    w.bus.on('enemyAttack', (x) => {
      if (x.id === boss.id && x.kind === 'flood') flooded = true;
    });
    for (let i = 0; i < 900 && !w.floodWarning; i++) w.update(emptyFrame());
    expect(w.floodWarning).not.toBeNull();
    boss.stun = 120;
    let shown = 0;
    for (let i = 0; i < 600 && !flooded; i++) {
      expect(w.floodWarning).not.toBeNull();
      shown++;
      w.update(emptyFrame());
    }
    expect(flooded).toBe(true);
    expect(shown).toBeGreaterThan(120);
    for (let i = 0; i < 900 && !w.floodWarning; i++) w.update(emptyFrame());
    expect(w.floodWarning).not.toBeNull();
    w.debugBossHp(0.2);
    expect(boss.phase).toBe(2);
    expect(w.floodWarning).toBeNull();
  });

  it("the Margin Wraith's look-alikes go when she changes phase", () => {
    const w = new World({ seed: 'DECOYPHS', data, testRoom: 'special_boss_archive' });
    w.start();
    w.god = true;
    const boss = w.spawnEnemy('margin_wraith', 8.5 * T, 3.5 * T, 0)!;
    for (let i = 0; i < 900 && w.minions(boss) === 0; i++) w.update(emptyFrame());
    expect(w.minions(boss)).toBeGreaterThan(0);
    w.debugBossHp(0.4);
    expect(boss.phase).toBe(1);
    expect(w.minions(boss)).toBe(0);
  });
});

describe('no softlocks (§30)', () => {
  it('a shot hits an enemy pressed right up against Wick', () => {
    const w = arena();
    const e = dummy(w, 2, 0, 100, 'droplet');
    for (let i = 0; i < 30; i++) {
      e.x = w.player.x + 2;
      e.y = w.player.y;
      shoot(w, RIGHT, 1);
    }
    expect(e.hp).toBeLessThan(100);
  });

  it('the bot clears every room and the boss of a floor 3 and a floor 4 (the full sweep is npm run room-check)', () => {
    for (const floor of [3, 4]) {
      const w = new World({ seed: `QUICKROOMS${floor}`, data });
      w.start();
      w.debugFloor(floor);
      for (const fr of w.layout.rooms) {
        if (fr.type !== 'ordinary' && fr.type !== 'boss') continue;
        if (!fr.spawns.length) continue;
        const scale = t.floorScaling.enemyHp[floor - 1] ?? 1;
        const r = clearRoom(w, fr.index, Math.round((fr.type === 'boss' ? 60 * 300 : 60 * 90) * scale));
        expect(r.error, `${fr.templateId}`).toBeNull();
        expect(r.cleared, `${fr.templateId}: ${r.left.join('; ')}`).toBe(true);
      }
    }
  });
});
