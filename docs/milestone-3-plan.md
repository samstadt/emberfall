# Milestone 3 plan — Economy and items

## Files

**New data** (`src/data/`)

- `characters.json` — Wick, using the §22 schema. Base stats and starting hearts move here from `tuning.character`.
- `items.json` — the 10 items (1–5, 17, 18, 22, 23, 28), plus Hollow Relic, the fallback when every pool is empty.
- `pools.json` — the item pools, with quality weights per pool.
- `pickups.json` — every pickup variant from §10, and the five chests.
- `dropTables.json` — room-clear rewards, `enemy_common`, chest contents, secret-room and shop stock tables.

**Changed data**

- `tuning.json` — new sections: `stats` (formula constants and caps), `drops`, `pickups`, `flares`, `shop` and `hud`.
- `enemies.json` — adds the Mimic (only from trapped chests).
- `roomTypes.json` — doors and contents rules.
- Special room templates — gain `pedestal`, `shopItem`, `shopPickup` and `statue` points.

**New code**

- `src/systems/stats.ts` — rewritten as the §8 pipeline.
- `src/systems/health.ts` — rewritten for all five heart types.
- `src/systems/items.ts` — inventory, gaining and losing items, and item effects.
- `src/systems/pools.ts` — pool draws and the seen-item rule.
- `src/systems/drops.ts` — drop tables, room-clear rewards and enemy drops.
- `src/systems/economy.ts` — shop stock, prices, buying, keys and locked doors.
- `src/systems/flares.ts` — fuse, blast, rocks, cracked walls.
- `src/entities/pickup.ts`, `src/entities/obstacle.ts` (chests, pedestals, statue) and `src/entities/flare.ts`.

**Changed code**

- `world.ts`, `roomLoader.ts`, `floorGen.ts` (room contents), the schema validators, `Hud.ts`, `Pause.ts`,
  `Run.ts`, `placeholders.ts` and `synth.ts`.

**Tests**

- `stats.test.ts`, `health.test.ts`, `pools.test.ts`, `drops.test.ts` and `economy.test.ts` (shops, keys, flares,
  secret rooms).
- Additions to `data.test.ts`, including a deliberately broken item file.

## Decisions the plan leaves open

1. **Item effects are data, not hooks.** Hooks arrive in Milestone 4, so the first 10 items use general
   mechanisms:
   - `stats` holds flats, points and multipliers.
   - `onGain` gives hearts, keys, flares and gears, or a full heal.
   - `mapReveal` is `special` or `all`, applied at every floor start.
   - `dropRules` handles conversions such as wax becoming ember, and pairs such as gears dropping in twos.
   - `lockedChestFreeChance` covers Rusted Ring.
2. **Stat keys.** Items use `speed`, `fireRatePoints`, `damagePoints`, `damageFlat`, `range`, `shotSpeed`, `luck`,
   `fireRateMult` and `damageMult`.
3. **Not in this milestone:**
   - Consumables (tinctures, clock cards) and charms.
   - Beggars, machines and lore notes.
   - Oil pickups, because no active items exist yet.

   Those drop-table entries are left out, not zeroed. They return with their systems. The shop has no charm slot
   yet, and a locked chest's 10% charm roll is skipped.

4. **Flares** use a 45-step fuse, 60 damage and a 2.5-tile radius, and cost Wick half a heart.
   - They break rocks whose centre is inside the blast. A rock hides a pickup 3% of the time.
   - They open a cracked wall when the blast reaches that wall's door tile.
   - A secret link opens from either side and stays open in both rooms.
5. **Locked doors** (shop and treasure from floor 2, library, workshop and vault) open when Wick walks into
   them holding a key. One key is spent, and the door stays open from both sides.
6. **Buying** is walking onto the item or pickup with enough gears. If you can't afford it, the price flashes
   red, a dull click plays, and the item stays put.
7. **Shop statue:** a flare destroys it, it drops 3–8 gears, and prices rise 50% for the rest of the run.
8. **Room contents:**
   - Treasure: one pedestal from the Treasure pool.
   - Boss: an item from the Boss pool appears on a pedestal when the boss dies.
   - Secret: 3–8 gears, a chest, or (25%) a Secret-pool item.
   - Deep secret: a Secret-pool item or a sealed coffer.
   - Challenge, sacrifice, library, workshop, observatory and vault rooms stay empty until their milestones.
9. **Chests:**
   - The trapped chest's 15% mimic is a new data-only enemy.
   - The ember chest's teleport goes to a random visited room, and its fight spawns 3 enemies from the biome pool.
10. **Randomness:** every roll uses the run-scoped `drops` and `itemPools` streams, rolled when a room is first
    entered or a chest is opened. A seed replays identically.
11. **Pickups stay in their room.** Each room remembers its pickups, broken rocks, opened walls, chests, shop
    slots and pedestals.
12. **The `give`, `take` and `items` debug commands** are listed for Milestone 4. I'm adding them now because
    the items can't be tested without them.
