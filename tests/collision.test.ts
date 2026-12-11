import { describe, expect, it } from 'vitest';
import { circleOverlapsBox, circlesOverlap, pushCircleOutOfBox } from '../src/systems/collision';
import { MASK_ENEMY, MASK_FLYER, MASK_PLAYER, MASK_SHOT, Room } from '../src/systems/roomLoader';
import { loadGameData } from '../src/schema';

describe('collision', () => {
  it('circle–circle', () => {
    expect(circlesOverlap(0, 0, 5, 9, 0, 5)).toBe(true);
    expect(circlesOverlap(0, 0, 5, 10, 0, 5)).toBe(false);
  });

  it('circle–box and push-out', () => {
    expect(circleOverlapsBox(20, 8, 6, 0, 0, 16, 16)).toBe(true);
    expect(circleOverlapsBox(23, 8, 6, 0, 0, 16, 16)).toBe(false);
    const out = { x: 0, y: 0 };
    expect(pushCircleOutOfBox(20, 8, 6, 0, 0, 16, 16, out)).toBe(true);
    expect(out.x).toBeCloseTo(2);
    expect(out.y).toBeCloseTo(0);
    // Center inside the box pushes out along the shallowest side.
    expect(pushCircleOutOfBox(14, 8, 6, 0, 0, 16, 16, out)).toBe(true);
    expect(out.x).toBeCloseTo(8);
  });

  it('the room keeps circles out of walls and rocks', () => {
    const data = loadGameData();
    const room = new Room(data.templates.get('belfry_four_stones')!, [], 16);
    const pos = { x: 10, y: 50 }; // inside the left wall
    room.resolveCircle(pos, 6, MASK_PLAYER);
    expect(pos.x).toBeGreaterThanOrEqual(16 + 6 - 1e-6);
    const rock = { x: 4 * 16 + 8, y: 3 * 16 + 2 }; // just inside the top of a rock
    room.resolveCircle(rock, 6, MASK_PLAYER);
    expect(room.circleHits(rock.x, rock.y, 5.9, MASK_PLAYER)).toBe(false);
  });

  it('doors: open ones let Wick through but not enemies or shots; closed ones stop everything', () => {
    const data = loadGameData();
    const room = new Room(
      data.templates.get('belfry_four_stones')!,
      [{ slot: 0, side: 'N', style: 'normal' }],
      16,
    );
    const inDoor = { x: 8 * 16 + 8, y: 8 }; // the middle of the north doorway
    expect(room.circleHits(inDoor.x, inDoor.y, 6, MASK_PLAYER)).toBe(false);
    expect(room.circleHits(inDoor.x, inDoor.y, 6, MASK_ENEMY)).toBe(true);
    expect(room.circleHits(inDoor.x, inDoor.y, 3, MASK_SHOT)).toBe(true);
    room.setDoorsOpen(false);
    expect(room.circleHits(inDoor.x, inDoor.y, 6, MASK_PLAYER)).toBe(true);
    // No door on the west: that's plain wall.
    expect(room.circleHits(8, 5 * 16 + 8, 6, MASK_PLAYER)).toBe(true);
  });

  it('pits block walking (not flying) and let shots over', () => {
    const data = loadGameData();
    const tpl = structuredClone(data.templates.get('belfry_four_stones')!);
    tpl.collision[4 * 15 + 2] = 'pit'; // template (2,4) → room (3,5)
    const room = new Room(tpl, [], 16);
    const x = 3 * 16 + 8;
    const y = 5 * 16 + 8;
    expect(room.circleHits(x, y, 4, MASK_PLAYER)).toBe(true);
    expect(room.circleHits(x, y, 4, MASK_ENEMY)).toBe(true);
    expect(room.circleHits(x, y, 4, MASK_FLYER)).toBe(false);
    expect(room.circleHits(x, y, 3, MASK_SHOT)).toBe(false);
  });
});
