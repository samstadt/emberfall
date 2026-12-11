# Milestone 4 report — Synergies

**Play it:** https://claude.ai/artifact/36yy1BvmWTEiiGbjeUT5d9 (click the game once so it gets keyboard focus).
Locally: `npm install && npm run dev`, then open http://localhost:5173. The plan this followed is
[milestone-4-plan.md](milestone-4-plan.md), and every decision listed there was kept.

## What was built

All the new combat code is in `src/systems/combat/`, so `world.ts` only wires it together.

- **Hooks (§11)** in `hooks.ts`: all 13 hooks (onFire, onHit, onKill, onRoomClear, onPlayerHurt, onPickup and the
  rest). Handlers run in pickup order. A hook can nest inside itself once, then stops, so two "on hit, explode"
  items can't loop forever. A handler that throws is skipped and logged instead of ending the run. Items name an
  effect in JSON and give its numbers there; the code for each effect is in `effects.ts`.
- **Shot composition (§11)** in `volley.ts`: a pure function from held items to a list of shots. Weapon by
  priority (beam > blade > lob > orbit > spark), then multiplicity, then behaviours, then final modifiers. Tints
  from several items mix. Counts add, so Prism Lens with Twin Flame gives 5 shots across the widest spread.
- **Conversions:** when a behaviour makes no sense for a weapon it turns into something that does, and the item's
  description in the pause menu says so. Beam + bounce becomes +1 Range. Beam + acceleration or boomerang becomes
  +0.5 Range. Lob + pierce becomes a 25% bigger blast. Pierce on a beam or a blade says "already passes through".
- **Five weapon types:**
  - **Spark:** the normal shot.
  - **Beam:** hold to charge (an arc fills around Wick and blinks when full), release to fire. It pierces, ticks
    3 times, bends with homing, splits into branches, and explodes or leaves a puddle at its far end.
  - **Lob:** arcs over rocks and enemies, bounces once, and explodes where it lands. Homing pulls the landing spot.
  - **Orbit:** shots circle Wick once, then fly off the way you're shooting.
  - **Blade:** flies out to your Range, bursts at the far point if it can, and comes back to Wick.
- **Status effects** in `status.ts`: burn, freeze (a frozen enemy you kill shatters into shards), slow, fear,
  charm and stun. Bosses resist: shorter durations, and freeze becomes a short slow. Wick can be soaked (slower
  firing) and slowed. A charmed enemy attacks the others, its shots hurt them and not Wick, and the others go
  after it.
- **Ground areas** in `areas.ts` (up to 64): fire puddles, soot clouds, the Oil Flask's fire pool, Tidewalker's
  trail and Sootborn's burning embers.
- **Familiars** in `familiars.ts`: Clockwork Orbit cogs (block shots, hurt on touch), moths (up to 6, shared by
  Moth Swarm and Mothkin) and the Lantern Ghost. They stay with Wick between rooms.
- **30 new items** (40 in total, plus the Hollow Relic), with original names:
  - **20 passives:** Prism Lens, Twin Flame, Lodestone, Glass Bead, Rubber Seal, Pitch Pot, Frost Candle, Smolder (beam),
    Cinder Core, Clockwork Orbit, Moth Swarm, Oil Reservoir, Sooty Lungs, Melting Point, Spiral Spring, Echo
    Chime, Alcove Seal, Lantern Ghost, Fuse Chain and Wet Wick.
  - **10 actives:** Pocket Sundial, Bell of Waking, Gear Reroller, Oil Flask, Candle Snuffer, Blueprint, Tallow
    Pact, Spare Spring (dash), Glass Jar and Ferry Bell.
- **Active items** in `actives.ts`: one slot, used with Space (right trigger). Four charge types: room (clearing a
  room gives 1, a boss room 2), timed, single-use and none. Oil pickups (small = 2 charges, full = a full bar)
  drop from rooms, chests and shops, and the charged key gives 2 oil. Picking up a new active leaves the old one
  on a pedestal with its charge.
- **Transformations** in `transformations.ts`: holding 3 items from a set (actives you've had count too) changes
  Wick's look, shows a banner and gives a bonus:
  - **Clockheart** (clockwork set): faster, and every 8 s time slows around Wick for 1 s.
  - **Mothkin** (moth set): flight over pits, and every kill releases a moth (up to the 6-moth limit).
  - **Sootborn** (soot set): 2 soot hearts, immune to your own blasts, and flares leave burning ground.
  - **Tidewalker** (water set): water doesn't slow you, and you leave a trail that slows enemies.
  - **Belltoller** (bell set): every 10th volley becomes a ring that hits and knocks back everything nearby.
- **HUD:** the active slot sits left of the minimap with its charge bar (segments for room charge, a fill for
  timed), a "SPACE" label, and a flash when it's full. Status icons float over enemies.
- **Pause menu:** shows the active item, marks it "(ACTIVE)", lists your transformations, and appends each
  conversion note to the item's description.
- **Sound:** placeholder voices for the beam, beam ready, blasts, chain zaps, freezing, active use, full charge,
  the bell, the dash, transforming and the blade's whoosh.

**Tests:** 226 pass (up from 146; 245 after the three review passes). Lint, typecheck and Prettier are clean. `gen-check` still reports 0 invalid
floors. The release build has no debug console or handle.

Acceptance checks:

- **20+ combination tests:** `tests/combos.test.ts` has 27, including every pair §11 names: beam + homing, beam +
  split, beam + multiplicity, lob + bounce, blade + explode and orbit + pierce. `hooks`, `volley`, `status`,
  `actives` and `transformations` have their own suites.
- **2,000 random 5-item combinations × 10 s of firing, no crash:** `npm run combo-check`. 0 failures, about 5 ms
  per run, worst 59 ms. A 200-combination version runs inside `npm test`.
- **150 shots on screen at 60 fps:** in the browser playtest, 150 shots held 60–61 fps, and about 300 shots while
  firing still held 60.

The browser playtest also fired every weapon type, applied every status, took a transformation, used an active,
opened the pause menu, and re-ran the Milestone 2 and 3 playtests (full two-floor run, shop, secret room, locked
door) with no errors.

## What to try

1. Open the console (backtick) and type `give smolder`. Hold an arrow key until the arc around Wick blinks, then
   let go. Then `give lodestone` and `give prism_lens` and fire again.
2. `weapon lob`, `weapon orbit` and `weapon blade` let you try the other weapons, since no item gives them yet.
   `weapon off` goes back. Add `give rubber_seal`, `give cinder_core` or `give glass_bead` to each.
3. `give frost_candle`, `give pitch_pot` and `give cinder_core` together, then `spawn drip 6`.
4. Get a transformation: `give pitch_pot`, `give sooty_lungs`, `give fuse_chain` for Sootborn, then drop a flare.
5. `give bell_of_waking`, `spawn bellhop 3`, then press Space. `charge` refills it. Try `give spare_spring` and
   dash over a pit.
6. Play a normal run and see what turns up. The treasure room, shop and boss now draw from all 40 items.

## Known issues

- No item gives lob, orbit or blade yet, and no item applies fear or charm. They are built and tested, and the
  `weapon` and `status` commands let you try them. Later items and enemies will use them.
- **Blueprint** (needs consumables) and **Alcove Seal** (needs alcoves) are out of every pool until Milestone 6.
  They work under `give`. Blueprint says "nothing to change" and keeps its charge.
- Pocket Sundial and Ferry Bell only work in a cleared room, so they can't skip a fight. In the first room of a
  floor the Sundial does nothing and keeps its charge.
- Items, familiars and transformation costumes are placeholder shapes until real art in Milestone 8.
  Transformations show as a coloured costume over Wick.
- With a lot of shots on screen the minimap is see-through, so shots behind it show faintly.

## Tuning values I guessed (all in `src/data/tuning.json` and `items.json`)

| Value                    | Now                                                         | Question                               |
| ------------------------ | ----------------------------------------------------------- | -------------------------------------- |
| Beam                     | 1.2 s charge (faster with Fire Rate), 3 ticks of Damage × 3 | Charge too slow?                       |
| Beam split               | 2 branches at 35°, half length, half damage                 |                                        |
| Lob                      | 28 px arc, 1-tile blast, one bounce                         |                                        |
| Orbit                    | 1.5 tiles out, one lap in 0.6 s                             |                                        |
| Blade                    | comes back 1.2× faster, hits each enemy every 10 steps      |                                        |
| Burn                     | 3 s, 20% of your damage each 0.5 s (at least 1)             |                                        |
| Freeze                   | 1.5 s, then 2 s immune; 4 shards at 50% damage              |                                        |
| Slow / fear / charm      | 2 s at 60% speed / 2 s / 4 s                                |                                        |
| Bosses                   | status lasts 30% as long; freeze becomes a 0.3 s slow       | Too resistant?                         |
| Cogs                     | 6 damage, every 0.25 s, half a lap per second               |                                        |
| Moths / Lantern Ghost    | 4 damage, up to 6 / 3.5 damage once a second                |                                        |
| Active charge            | room 1 per clear, boss room 2; oil small 2, full fills      |                                        |
| Transformation threshold | 3 items from a set                                          | §13 says 3; actives you've had count   |
| Clockheart time slow     | every 8 s, 1 s at half speed, 4 tiles around Wick           |                                        |
| Belltoller ring          | every 10th shot, 2.5 tiles, Damage × 2                      | Strong enough to be worth the set?     |
| Sootborn embers          | 1.5 tiles, 3 damage every 0.25 s for 3 s                    |                                        |
| Item effect numbers      | as written in each item's description                       | Pitch Pot and Sooty Lungs feel strong? |

## Debug commands

F1 overlay as before. The backtick console has everything from Milestones 1–3, plus:

- `weapon <spark|beam|lob|orbit|blade|off>`: force a weapon type.
- `status <burn|freeze|slow|fear|charm>`: apply it to every enemy in the room.
- `charge [n]`: fill the active item, or add n charges.
- `shots <n>`: fire n sparks in a ring (the performance test).
- `give`, `take` and `items` now include actives. `items` shows the active slot.
- `npm run combo-check`: the 2,000-combination stress test.

## Code review fixes (2026-12-10)

All 10 findings are fixed, with 8 more tests (234 total). The tests for the first four fail when their fix is taken out.

- An enemy that reuses a pool slot starts with no statuses. Before, one left behind in another room could pass
  its charm, freeze or burn on.
- Spare Spring can no longer leave Wick hanging over a pit. A dash stopped by a wall above a pit lands him on the
  nearest open floor.
- Beam chain lightning skips charmed allies, like spark chains do.
- Gear Reroller gives a rerolled pedestal a fresh charge, and leaves a pedestal alone if no pool has anything
  left.
- Item rewards for clearing a room (Oil Reservoir, Moth Swarm) pay out on the first clear only, not again after
  an ambush.
- Pocket Sundial no longer refunds what you bought. The second pass below finished this change.
- An `onShotHit` hook's damage now officially means that one hit. Follow-up effects use `shot.damage`, and the
  hook's comment says so.
- An Oil Flask carries its fire pool's numbers with it, so using another active mid-throw can't change them.
- A caught boomerang shot and a timed-out blade end like other shots (puddle, `onShotExpire`). A caught blade
  runs `onShotExpire` too; its puddle already dropped at the far point.
- More numbers moved to `tuning.json`:
  - `weapons.beam`: `knockbackMult`, `bigWidthMult`, `spiralAmpMult` and `spiralPeriodMult`.
  - `weapons.lob.flaskRadiusPx`.
  - `hooks.tickSteps`.
  - `actives`: `dashStuckPx` and `roomHistoryMax`.
- Effect numbers have no hidden fallbacks in code. The validator now requires each hook and active effect to give
  exactly the numbers it uses (`EFFECT_PARAMS` in `validate.ts`).

## Second code review fixes (2026-12-10)

All 10 findings are fixed, with 6 more tests (240 total). Four were checked to fail with their fix taken out.

- A split beam's branches skip the enemy they split from, which used to take about double damage.
- A blade that times out on its way back no longer drops a second puddle. This was a regression from the first
  round of fixes.
- Gear Reroller follows the shop's rules: never an item you hold, never the empty-pool relic, and a shop slot's
  price follows its new item. If nothing is left to draw, the pedestal keeps its item.
- **Pocket Sundial has one simple rule now:** it takes you back to the previous room and gives back any health you
  lost since you entered it. It never takes anything away. Containers, ember and soot you gained are kept.
  Gilded rims stay as they are now, so a burst rim can't be farmed. Past the 12-heart cap, extras are left out,
  never wax. Gears, flares and keys don't change: what they bought is kept, so giving them back would make it
  free, and taking them would remove gifts. Its description says so.
- The 24-puddle limit in `tuning.json` (`shotFx.puddleMax`) is now enforced, and the oldest puddle makes way.
  When all 64 ground patches are in use, a new one replaces a trail, or else the patch closest to running out,
  so an Oil Flask pool or Sootborn embers never vanish.
- Bell of Waking and Candle Snuffer leave charmed enemies alone, like every other friendly source.
- A lob with acceleration becomes +0.5 Range, with a note in the pause menu, as a beam already did. (The lob did
  already follow the corkscrew.)
- `weapons.lob.minArcSteps` and `weapons.lob.wallProbePx` moved to `tuning.json`.

## Third code review fixes (2026-12-11)

All 5 findings are fixed, with 5 more tests (245 total). Four were checked to fail with their fix taken out.

- A soot heart's burst leaves charmed enemies alone, like every other friendly source.
- A corkscrew beam (Smolder + Spiral Spring) now waves evenly across the line you aim along, at the size tuning
  gives (`spiralAmpMult`). Before, the wave piled up to one side and came out about 3× too big.
- A single-use active that gets used up takes its hooks, stats and set count with it.
- `shotFx.puddleMax` set to 0 means no shot puddles, and never removes another patch.
- How many recent hits shots and familiars remember now comes from `shotFx.maxHitList`. The unused
  `shotFx.chainDelaySteps` and `shotFx.chainRangeTiles` were removed: chains are instant, and their range comes
  from the item.
