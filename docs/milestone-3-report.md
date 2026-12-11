# Milestone 3 report — Economy and items

**Play it:** https://claude.ai/artifact/36yy1BvmWTEiiGbjeUT5d9 (click the game once so it gets keyboard focus).
Locally: `npm install && npm run dev`, then open http://localhost:5173. The plan this followed is
[milestone-3-plan.md](milestone-3-plan.md).

## What was built

- **Stat pipeline (§8)** in `src/systems/stats.ts`. Each stat is the character's base, then every source's points,
  multipliers and flat bonuses, then caps. Fire rate has diminishing returns:
  `(base + 2.6 × (1 − e^(−0.35 × points))) × mult`. Damage is `base × √(1 + 0.6 × points) + flat`, times multipliers.
  Stats are recomputed whenever an item comes or goes. Every curve constant and cap is in `tuning.json` under
  `stats`. The `stats` console command prints each stat and every source that changed it.
- **Hearts (§9)** in `src/systems/health.ts`: wax containers, ember and soot hearts, cracked hearts and gilded
  rims, up to 12 in one row. Damage takes the last heart first, so ember and soot go before wax. Healing fills
  only wax. A lost gilded rim bursts into 3–7 gears. A lost soot heart darkens the room for a moment and hits
  every enemy for 40.
- **Pickups and resources (§10):** gears (copper, brass, silver and lucky, which also gives +1 luck), flares
  (single, bundle of 2, golden = free for the floor), keys (single, ring of 2, golden, charged), wax, ember and soot
  hearts, and gilded. Everything is capped at 99. Pickups pop out in a little arc, slide apart if they overlap, and
  wait a third of a second before you can grab them. Anything you can't use, like a heart at full health, gets
  nudged aside instead of picked up.
- **Chests:** crate (just touch it), locked (costs a key, and has a 5% chance of an item instead of pickups),
  trapped (hurts half a heart, and 15% of them are a mimic), ember (ember pickups, an item, a 3-enemy fight, or a
  teleport) and the secret coffer (costs 2 flares). The room's doors shut while a mimic or an ambush is alive.
- **Drop tables (§20)** in `dropTables.json`. A table entry names a pickup kind (then a variant is picked by its
  own weight) or one exact pickup. Rooms have a 35% clear-drop chance (+3% per luck, capped at 80%), and wax
  weighs double when you're at 1 heart or less. Enemies have a 4% drop chance (+0.5% per luck). Rocks broken by
  flares have a 3% chance.
- **Items:** a data-only schema and validator (`items.json`): stats, on-gain effects, map reveal, drop rules and a
  locked-chest chance. Effects are data, not code. These are the 10 stat items (§19 numbers 1–5, 17, 18, 22, 23
  and 28) under original names:
  - Tallow Core: +1 wax heart and a full heal.
  - Bellows: fire rate.
  - Flint Shard: damage.
  - Long Wick: range and shot speed.
  - Quickstep Gear: speed.
  - Lamplighter's Hat: shows the special rooms on the map.
  - Brass Compass: shows the whole layout on the map.
  - Wax Mold: 2 ember hearts, and some wax drops become ember.
  - Lucky Cog: luck, and gears sometimes come in pairs.
  - Rusted Ring: 5 keys, and locked chests sometimes open free.

  There is also the Hollow Relic, which shows up only when every pool is empty.

- **Item pools (§20)** in `pools.json` and `src/systems/pools.ts`: draws are weighted by pool weight times quality
  weight. Once an item has been on a pedestal it is gone from every pool for the run, even if you leave it. An
  empty pool falls back to the treasure pool, then to the Hollow Relic.
- **Treasure room:** an item on a pedestal, behind a locked door from floor 2. The boss now leaves an item too.
- **Shop:** 2 items (15 gears, or 20 for quality 3 and up) and 3–4 pickups (3–5 gears each), all bought by
  touch. If you can't afford something, its price flashes red, you get a buzz, and "NOT ENOUGH" floats up. A shop
  **never offers an item you hold**. If nothing is left to offer, the slot sells a pickup instead, never the
  relic. The statue is solid. A flare breaks it for 3–8 gears, and every price is ×1.5 for the rest of the run.
- **Keys and locked doors:** treasure rooms and shops are locked from floor 2. Walk into the padlocked door with
  a key and it opens for good from both sides. Without one, "NEED KEY" floats up.
- **Flares:** press E (left trigger) to drop one. It burns for 0.75 s, then deals 60 damage within 2.5 tiles.
  That includes you (half a heart), rocks, pickups (they get blown around), the shop statue and cracked walls.
- **Secret rooms:** the walls that hide one carry faint cracks. A flare next to one opens a door that stays open
  from both sides. The minimap shows the secret room once its wall is open. Deep secrets work the same way and
  touch only one room.
- **Rooms remember their state:** pickups, pedestals, broken rocks, the statue and opened walls all stay as you
  left them.
- **HUD:**
  - Hearts by kind, in two rows of 6, with gilded rims.
  - Gears, flares and keys down the left wall, with gold icons while a golden flare or key is held.
  - All six stats under the west door. A green or red arrow shows for 3 s after one changes.
  - The item name and tagline across the top for 2.5 s.
  - "FULL", "NEED KEY" and "NOT ENOUGH" float up where they happen.
- **Pause menu:** the seed and a grid of held items. Move or shoot keys pick one to read its name and
  description.
- **Sound:** placeholder voices for gears, keys, hearts, the item fanfare, the flare fuse, explosions, unlocking,
  denial, chests and buying.

**Tests:** 143 pass (up from 111). Lint, typecheck and Prettier are clean. `gen-check` reports 0 invalid floors out
of 10,000 per floor. The release build has no debug handle. A browser playtest did all of the following at
60 fps:

- Bought an item.
- Was refused with no gears.
- Flared the statue.
- Flared a cracked wall and walked into the secret room.
- Picked up a treasure item.
- Dropped every pickup kind.
- Opened the pause menu.
- Found a padlocked treasure door on floor 2.

Acceptance checks, each a test:

- Stats, hearts and pools: `tests/stats.test.ts`, `tests/health.test.ts` and `tests/pools.test.ts`.
- **Shops never sell an item you already hold:** 30 seeds, holding a third of the items. Each test then clears
  the "seen" list, so only the held-item rule can keep those items out.
- **Every secret room is findable by bombing the walls it touches:** 15 seeds × 2 floors. Each test starts from a
  fresh world for every wall, checks that the cracked wall is there and that you can stand in front of it, then
  sets off a flare there.
- **Data validation catches a deliberately broken item file:** a quality out of range, an unknown stat, an
  unknown pool, a missing description, a duplicate id and a bad drop-rule chance. A second test breaks pickups,
  drop tables and room contents.

## What to try

1. Start a run and find the shop (the coin on the map). Shopping costs gears, so clear a few rooms first, or type
   `gears 40` in the console.
2. Walk onto a shop price with too few gears, then with enough. Drop a flare by the statue (step back) and watch
   the prices go up.
3. Find the treasure room (crown on the map) and grab the item. Press Esc to read it in the pause menu.
4. Look for faint cracks on a wall next to an empty map cell. Drop a flare against it. `reveal` shows where secret
   rooms are, and `room <index>` jumps straight in.
5. Type `floor 2` and find the padlocked treasure door. Try it with `keys 0`, then `keys 1`.
6. Type `drop chest_trapped` a few times to meet a mimic. Then try `drop soot_full`, pick it up, and get hit.

## Known issues

- Consumables, charms, beggars, machines, lore notes, oil and active items are Milestone 4 and later, so some
  pools (`grace`, `book`, `star` and `beggar`) are defined but nothing draws from them yet.
- Charged keys and the `bargain` pool have no special behaviour yet. A charged key counts as a normal key.
- An item shows as a diamond with two letters until real art arrives in Milestone 8.
- Pickups use plain physics against walls. A gear blown hard into a corner can sit half inside a rock tile's
  outline. It can still be picked up.
- The stat readout sits on the left edge of the floor, over the first floor column. It's faded, but it is on the
  floor.
- You can leave a room while a flare is burning. The flare is gone when you come back.

## Tuning values I guessed (all in `src/data/tuning.json`, `pickups.json`, `dropTables.json` and `pools.json`)

| Value                           | Now                                       | Question                                |
| ------------------------------- | ----------------------------------------- | --------------------------------------- |
| Flare fuse, damage, radius      | 0.75 s, 60, 2.5 tiles                     | Radius big enough to open walls easily? |
| Flare self-damage               | half a heart                              |                                         |
| Shop prices                     | items 15 (20 for quality 3+), pickups 3–5 | Too cheap for gear income?              |
| Statue                          | 3–8 gears, prices ×1.5 after              | Worth it?                               |
| Enemy drop chance               | 4% + 0.5% per luck                        | Feels stingy?                           |
| Rock pickup chance              | 3%                                        |                                         |
| Locked chest item chance        | 5%                                        |                                         |
| Trapped chest mimic chance      | 15%                                       |                                         |
| Ember chest outcomes            | pickups 52, item 8, fight 25, teleport 15 |                                         |
| Soot burst                      | 40 damage to every enemy, 0.5 s darkness  |                                         |
| Gilded burst                    | 3–7 gears                                 |                                         |
| Pickup pop and collect delay    | 70 px/s out, 0.33 s before collectable    |                                         |
| Secret room contents            | gears 40, chest 35, item 25               |                                         |
| Locked treasure rooms and shops | from floor 2                              |                                         |
| Deep secret contents            | item 70, coffer 30                        |                                         |
| Item banner / stat arrows       | 2.5 s / 3 s                               |                                         |

Values that come straight from the plan:

- The fire rate and damage curves.
- The heart cap of 12.
- Resource caps of 99.
- The 35% room-clear chance, +3% per luck, capped at 80%.
- Double wax at low health.

## Debug commands

F1 overlay as before. The backtick console has everything from Milestones 1–2, plus:

- `give <itemId>`, `take <itemId>` and `items`.
- `gears [n]`, `flares [n]` and `keys [n]`. With no number, each shows the current count.
- `drop <pickupId>`: any pickup or chest at your feet.
- `stats`: each stat with its base and every source.
- `room <index>`: now jumps into hidden rooms too, opening their walls on the way in.
- `spawn mimic`.

## Code review fixes (2026-12-10)

All 6 findings are fixed, with 3 more tests (146 total):

- A second fight in the boss room (a mimic or a chest ambush) no longer plays the boss's defeat again. The
  `roomCleared` event now says whether it's the room's first clear.
- Arriving on top of an item or a chest by debug jump or chest teleport doesn't take or open it. Step off and back
  on to take it.
- The remaining numbers moved into `tuning.json`:
  - `pickups`: `denySteps`, `bounceMinSpeed`, `restSpeed` and `touchHeight`.
  - `flares.pickupLift`.
  - `rooms.lockedNoticeSteps`.
- The gears from the statue and from a gilded heart now come from the new `statue` and `gilded_burst` drop tables.
- A lost ember or soot heart cracks in place on the HUD before it disappears.
- A secret room you've opened shows on the map like any other room. Only `reveal` uses the darker outline.
- After a chest teleport, the new room starts on the next step, like walking through a door. The check and its
  comment now match.
