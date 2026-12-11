import { describe, expect, it } from 'vitest';
import { emptyFrame, type InputFrame } from '../src/core/input';
import { loadGameData, RAW_DATA, validateAll } from '../src/schema';
import type { Side, TutorialDef } from '../src/schema/types';
import { linkKey, SIDE_DX, SIDE_DY, slotTo } from '../src/systems/floorGen';
import { TILE_MARKED } from '../src/systems/roomLoader';
import { World } from '../src/systems/world';

const data = loadGameData();
const t = data.tuning;
const T = t.tileSize;
const def = data.tutorial;

function tutorial(): World {
  const w = new World({ seed: 'TUTORIAL', data, tutorial: true });
  w.cutscene = null;
  return w;
}

function run(w: World, steps: number, f: InputFrame = emptyFrame()): void {
  for (let i = 0; i < steps; i++) w.update(f);
}

function gotoCleared(w: World, index: number): void {
  w.roomStates[index]!.cleared = true;
  expect(w.debugGoto(index)).toBe(true);
  w.cutscene = null;
}

function inFrontOf(w: World, slot: number): { x: number; y: number } {
  const d = w.room.slotTile(slot);
  const side: Side = w.room.slots[slot]!.side;
  return { x: (d.tx + 0.5 - SIDE_DX[side]) * T, y: (d.ty + 0.5 - SIDE_DY[side]) * T };
}

function moveTo(w: World, x: number, y: number): void {
  const p = w.player;
  p.x = p.px = x;
  p.y = p.py = y;
  p.vx = p.vy = 0;
}

/** A frame that walks Wick out through the given door slot of the live room. */
function through(w: World, slot: number): InputFrame {
  const side = w.room.slots[slot]!.side;
  const f = emptyFrame();
  f.moveX = SIDE_DX[side];
  f.moveY = SIDE_DY[side];
  const at = inFrontOf(w, slot);
  moveTo(w, at.x, at.y);
  return f;
}

function broken(change: (d: TutorialDef) => void): string {
  const bad = structuredClone(RAW_DATA.tutorial) as TutorialDef;
  change(bad);
  return validateAll({ ...RAW_DATA, tutorial: bad }).join('\n');
}

describe('the tutorial floor (§30)', () => {
  it('is its rooms in a row, start first and trapdoor last, whatever the seed', () => {
    for (const seed of ['TUTORIAL', 'OTHER']) {
      const w = new World({ seed, data, tutorial: true });
      expect(w.tutorial).toBe(def);
      expect(w.floorName()).toBe(def.name);
      expect(w.character.id).toBe(def.character);
      expect(w.omen).toBeNull();
      const L = w.layout;
      expect(L.rooms.map((r) => r.templateId)).toEqual(def.rooms.map((r) => r.template));
      expect(L.startIndex).toBe(0);
      expect(L.bossIndex).toBe(def.rooms.length - 1);
      expect(w.roomIndex).toBe(0);
      L.rooms.forEach((r, i) => {
        expect(r.cx).toBe(L.rooms[0]!.cx + i);
        expect(r.cy).toBe(L.rooms[0]!.cy);
        expect(r.links.filter((n) => n >= 0).sort()).toEqual(
          [i - 1, i + 1].filter((n) => n >= 0 && n < L.rooms.length),
        );
      });
    }
  });

  it('starts quiet, then shuts the doors on the fight room until its enemies are out', () => {
    const w = tutorial();
    expect(w.enemies.inUse).toBe(0);
    const east = slotTo(w.layout.rooms[0]!, 1);
    expect(w.room.isDoorOpen(east)).toBe(true);
    run(w, 60, through(w, east));
    expect(w.roomIndex).toBe(1);
    w.cutscene = null;
    run(w, 5);
    const want = data.templates.get(def.rooms[1]!.template)!.objects.filter((o) => o.enemy).length;
    expect(want).toBeGreaterThan(0);
    expect(w.enemies.inUse).toBe(want);
    const on = slotTo(w.layout.rooms[1]!, 2);
    expect(w.room.isDoorOpen(on)).toBe(false);
    w.debugKillAll();
    run(w, 30);
    expect(w.roomStates[1]!.cleared).toBe(true);
    expect(w.room.isDoorOpen(on)).toBe(true);
  });

  it('lays out each lesson: the flare, the key, and the item on its pedestal', () => {
    const w = tutorial();
    def.rooms.forEach((lesson, i) => {
      gotoCleared(w, i);
      const loose = w.pickups.items.filter((p) => p.active).map((p) => p.def.id);
      expect(loose.sort()).toEqual((lesson.pickups ?? []).map((p) => p.pickup).sort());
      expect(w.pedestals.map((p) => p.itemId)).toEqual(lesson.item ? [lesson.item] : []);
    });
    expect(def.rooms.some((r) => r.pickups?.some((p) => data.pickups.get(p.pickup)?.kind === 'key'))).toBe(
      true,
    );
    expect(def.rooms.some((r) => r.item)).toBe(true);
  });

  it('the locked room needs the key from the room before it, and is open from inside', () => {
    const w = tutorial();
    const lockedAt = def.rooms.findIndex((r) => r.locked);
    expect(lockedAt).toBeGreaterThan(0);
    gotoCleared(w, lockedAt - 1);
    const slot = slotTo(w.layout.rooms[lockedAt - 1]!, lockedAt);
    expect(w.room.door(slot)?.locked).toBe(true);
    // The way back is never locked.
    expect(w.room.door(slotTo(w.layout.rooms[lockedAt - 1]!, lockedAt - 2))?.locked).toBe(false);

    let refused = 0;
    let unlocked = 0;
    w.bus.on('doorLocked', () => refused++);
    w.bus.on('doorUnlocked', () => unlocked++);
    expect(w.inventory.keys).toBe(0);
    const f = through(w, slot);
    run(w, 30, f);
    expect(refused).toBe(1);
    expect(w.roomIndex).toBe(lockedAt - 1);

    // Pick up the lesson's key by walking onto it.
    const key = w.pickups.items.find((p) => p.active && p.def.kind === 'key')!;
    moveTo(w, key.x, key.y);
    run(w, 3);
    expect(w.inventory.keys).toBe(1);
    run(w, 60, through(w, slot));
    expect(unlocked).toBe(1);
    expect(w.inventory.keys).toBe(0);
    expect(w.roomIndex).toBe(lockedAt);
    expect(w.unlockedLinks.has(linkKey(lockedAt - 1, lockedAt))).toBe(true);
    w.cutscene = null;
    for (const n of [lockedAt - 1, lockedAt + 1]) {
      if (n >= def.rooms.length) continue;
      expect(w.room.door(slotTo(w.layout.rooms[lockedAt]!, n))?.locked).toBe(false);
    }
    // And the room after it isn't locked out when you walk back.
    if (lockedAt + 1 < def.rooms.length) {
      gotoCleared(w, lockedAt + 1);
      expect(w.room.door(slotTo(w.layout.rooms[lockedAt + 1]!, lockedAt))?.locked).toBe(false);
    }
  });

  it('has no chance drops: the marked rock holds what its lesson says', () => {
    const w = tutorial();
    const at = def.rooms.findIndex((r) => r.hidden);
    expect(at).toBeGreaterThanOrEqual(0);
    gotoCleared(w, at);
    const before = w.pickups.items.filter((p) => p.active).length;
    w.dropFromTable('marked_rock', 60, 60);
    w.dropFromTable('room_clear', 60, 60);
    expect(w.pickups.items.filter((p) => p.active).length).toBe(before);
    let mx = -1;
    let my = -1;
    for (let ty = 0; ty < w.room.rows; ty++)
      for (let tx = 0; tx < w.room.cols; tx++) if (w.room.at(tx, ty) === TILE_MARKED) [mx, my] = [tx, ty];
    expect(mx).toBeGreaterThan(0);
    moveTo(w, w.room.width - 2 * T, w.room.height - 2 * T);
    w.explode((mx + 0.5) * T, (my + 1.5) * T);
    run(w, 2);
    expect(w.room.at(mx, my)).not.toBe(TILE_MARKED);
    const now = w.pickups.items.filter((p) => p.active).map((p) => p.def.id);
    expect(now.filter((id) => id === def.rooms[at]!.hidden).length).toBe(1);
    expect(now.length).toBe(before + 1);
  });

  it('taking the item works as in a run', () => {
    const w = tutorial();
    const at = def.rooms.findIndex((r) => r.item);
    gotoCleared(w, at);
    const pd = w.pedestals[0]!;
    // The jump lands on the pedestal, which doesn't count: step off, then walk into it.
    moveTo(w, pd.x, pd.y + 40);
    run(w, 2);
    expect(w.inventory.has(def.rooms[at]!.item!)).toBe(false);
    moveTo(w, pd.x, pd.y + 4);
    run(w, 3);
    expect(w.inventory.has(def.rooms[at]!.item!)).toBe(true);
    expect(pd.itemId).toBeNull();
  });

  it('its trapdoor ends the tutorial instead of leading to floor 2', () => {
    const w = tutorial();
    const last = def.rooms.length - 1;
    expect(w.debugGoto(last)).toBe(true);
    w.cutscene = null;
    run(w, 5);
    expect(w.enemies.inUse).toBeGreaterThan(0);
    expect(w.room.trapdoorOpen).toBe(false);
    let ended: { won: boolean; ending: string; floor: number } | null = null;
    w.bus.on('runEnded', (e) => (ended = e));
    w.debugKillAll();
    run(w, t.rooms.trapdoorDelaySteps + 30);
    expect(w.room.trapdoorOpen).toBe(true);
    expect(ended).toBeNull();
    const td = w.room.trapdoor!;
    moveTo(w, (td.tx + 0.5) * T, (td.ty + 2.5) * T);
    run(w, 2);
    const f = emptyFrame();
    f.moveY = -1;
    run(w, 60, f);
    expect(ended).toEqual(expect.objectContaining({ won: false, ending: 'tutorial', floor: 1 }));
    expect(w.floor).toBe(1);
  });

  it('plays the same from the same inputs', () => {
    const play = (): string => {
      const w = tutorial();
      const f = emptyFrame();
      f.moveX = 1;
      f.shoot = 2;
      run(w, 600, f);
      return w.stateHash();
    };
    expect(play()).toBe(play());
  });
});

describe('tutorial.json checks', () => {
  it('passes as shipped', () => {
    expect(validateAll(RAW_DATA)).toEqual([]);
  });

  it('names what is wrong', () => {
    expect(broken((d) => (d.rooms[0]!.template = 'nope'))).toMatch(/no room template "nope"/);
    expect(broken((d) => (d.rooms[0]!.template = 'belfry_four_stones'))).toMatch(/rooms\/tutorial\//);
    expect(broken((d) => (d.rooms[0]!.locked = true))).toMatch(/first room can't be locked/);
    expect(broken((d) => (d.rooms[1]!.item = 'not_an_item'))).toMatch(/unknown item/);
    expect(broken((d) => (d.rooms[0]!.item = 'bellows'))).toMatch(/no pedestal point/);
    expect(broken((d) => d.rooms.reverse())).toMatch(/needs a trapdoor/);
    expect(broken((d) => (d.character = 'nobody'))).toMatch(/unknown character/);
    expect(broken((d) => (d.rooms[2]!.hidden = 'nothing'))).toMatch(/unknown pickup "nothing"/);
    expect(broken((d) => (d.rooms.length = 1))).toMatch(/2 to 9 rooms/);
    expect(broken((d) => (d.rooms[2]!.hintPad = ['lower case']))).toMatch(/hintPad\[0\].*capitals/);
  });
});
