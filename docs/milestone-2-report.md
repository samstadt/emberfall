# Milestone 2 report — Floors

**Play it:** https://claude.ai/artifact/36yy1BvmWTEiiGbjeUT5d9 (click the game once so it gets keyboard focus).
Locally: `npm install && npm run dev`, then open http://localhost:5173.

## What was built

- **Floor generation (§14)** in `src/systems/floorGen.ts`: 11 × 9 grid, start in the centre, breadth-first growth
  where a new room may touch only one existing room, 50% branching, `min(22, floor(3.2 × floor) + 6..8)` rooms,
  regenerate when there aren't enough dead ends. The boss takes the farthest dead end; treasure, shop and the
  rolled optional rooms take the others; the secret room goes on the empty cell touching the most rooms (not
  the boss); the deep secret on an empty cell touching exactly one ordinary room. Layout comes from the
  `floorGen` stream and templates/enemies from `roomContents`, both reseeded per floor, so a floor never
  depends on how the previous one was played.
- **Validation and gen-check:** `validateFloor` checks the §14 rules (one boss, treasure and shop on floors 1–7,
  reachability, secret room touches 2+, deep secret exactly 1, templates fit their doors, enemies exist).
  `npm run gen-check` runs 10,000 seeds per floor and also regenerates each one to prove it's identical:
  **0 invalid floors out of 10,000 on each floor, about 0.03 ms per floor** (limit 5 ms).
- **Room templates from Tiled:** 10 Belfry rooms (difficulty 1–5, including pits, water, rock lanes and two
  north–south corridors) plus start, empty special, and boss arena templates. The loader reads the `collision`
  and `objects` layers and the map properties; the validator checks size, tile types, door clear zones and enemy
  references. Tiled files are excluded from Prettier so re-saving in Tiled never breaks lint.
- **Rooms and doors:** a live room is the template plus walls and a door on each side with a neighbour. Doors
  shut when you enter a room with enemies and open (creak + chime) when it's cleared; cleared rooms stay
  cleared. Collision masks: Wick is stopped by walls, rocks, pits and shut doors; walking enemies never leave
  their room; shots fly over pits and water.
- **Transitions:** walking into an open door slides the camera to the next room over 0.3 s. Wick arrives just
  inside the opposite door with 50% of his speed, shots and particles are cleared, and the new room's enemies
  are frozen for 0.5 s after the slide. A small lane assist steers Wick into doorways so they never snag. Spawns
  that would land within 3 tiles of where Wick comes in move to the mirrored spot, then to the nearest clear tile.
- **Boss room:** iron clock-face boss door, a 1.5 s name card ("Big Bellhop") during which nothing moves, then
  a bottom-of-screen HP bar. The **Big Bellhop** has 150 HP: it glows before a 5-shot aimed burst and crouches
  before an 8-shot slow ring, and never starts one warning while another attack is still going.
- **Trapdoor:** 0.75 s after the boss dies a trapdoor opens. Step onto it to drop to floor 2, with a 1.5 s floor
  card ("The Flooded Belfry II" plus a tower whisper). Floor 2's trapdoor ends the demo on an end-of-demo screen
  with time, kills and seed; R (or Start) starts a new run.
- **Map:** minimap top right (5 × 5 window around you: visited rooms filled, the current one amber, neighbours of
  visited rooms outlined, special-room icons). Hold **Tab** (gamepad Select) for the full floor map.
- Enemy HP scales by floor (`floorScaling.enemyHp`), and room budgets by `floorScaling.roomBudget`.
- **Tests:** 91 passing at delivery (up from 66; 98 after the first review, 103 after the second, 111 after the third). New: floor validity over 500 seeds, determinism, room counts, boss placement,
  template fit, difficulty ramp, generation speed, validator catching broken floors; doors for all masks, pits;
  walking through doors from every lane offset and diagonally, shut doors holding, room clear opening doors,
  revisits staying cleared, every spawn on open floor and away from Wick for every entry door over 50 floors,
  hidden rooms having no door, floor HP scaling, the boss card, the trapdoor to floor 2 and the demo end,
  standing on the trapdoor as it opens, and the boss's tells.

## What to try

- [ ] Walk through a few doors. Does the slide feel smooth? Does the door shutting behind you read?
- [ ] Try to get stuck: hug walls into doorways, walk diagonally into them, push against shut doors.
- [ ] Clear a room and listen for the doors opening. Go back: it should stay empty.
- [ ] Hold Tab. Check the minimap keeps up as you move.
- [ ] Find the skull on the map and fight the Big Bellhop. Is every attack readable before it happens?
- [ ] Drop through the trapdoor to floor 2, then beat floor 2's boss to reach the end-of-demo screen.
- [ ] Restart with R a few times: each seed should give a different floor, and `seed <code>` the same one.

## Decisions the plan left open

- **Special rooms are empty for now.** Treasure, shop, challenge, sacrifice, library and observatory rooms are
  generated, placed and shown on the map, but have no contents until Milestone 3. Their doors work like normal
  doors (no keys exist yet).
- **Secret and deep secret rooms** are generated and validated, but sit behind plain wall until flares arrive in
  Milestone 3. The debug `reveal` command shows them on the map (violet outline).
- **Floor 1's boss:** §15 says odd floors get a mini-boss. The Belfry's only boss for now is the Big Bellhop, so it
  appears on both floors.
- **Floor card:** between floors it pauses play for 1.5 s as the plan says. At the start of a run it shows the same
  card but doesn't stop you moving, so restarts stay instant.
- **Door looks:** a door between two rooms takes the special room's style, so the boss door looks the same from
  both sides.
- **Template difficulty:** an ordinary room's target difficulty is `1 + round(distance / farthest × 4)`, picking
  among fitting templates within ±1 by weight.
- **The trapdoor** only takes you down when you step onto it; standing where it opens doesn't count.
- **The boss's ring attack** got a tell (a crouch), which needed a small addition to `ringShot`: an optional `tell`
  for interval rings. Attacks wait for each other, so warnings never overlap.
- **gen-check** runs through Vitest with its own config (`vitest.gencheck.config.ts`), so it needs no new
  dependency to run TypeScript.
- **Removed:** the Milestone 1 wave room and its looping waves; the WAVE counter in the HUD. The seed is still
  shown on the pause screen.

## Known issues

- Special rooms are empty and secret rooms can't be opened yet (Milestone 3).
- No room-clear rewards yet (Milestone 3).
- The Big Bellhop is a single-phase placeholder; real bosses with phases come in Milestone 6.
- Chasers still walk straight at you, so they can snag on rocks and pit edges (no pathfinding yet).
- The pause screen doesn't show the map yet; Tab does.
- The boss HP bar sits over the bottom wall and door.

## Tuning values I guessed (all in `src/data/tuning.json`, `biomes.json`, `bosses.json`)

| Value                    | Now                                                   | Question                                                                     |
| ------------------------ | ----------------------------------------------------- | ---------------------------------------------------------------------------- |
| Trapdoor delay           | 45 steps (0.75 s) after the boss dies                 |                                                                              |
| Door lane assist         | 40 px/s sideways pull toward the door's centre        | Too strong or too weak?                                                      |
| Enemy HP by floor        | ×1.0, 1.1, 1.25, 1.4, 1.6, 1.8, 2.0, 2.3              |                                                                              |
| Room budget by floor     | ×1.0, 1.1, 1.2 … 1.7                                  |                                                                              |
| Belfry budget            | 3, 4, 6, 8, 10 by template difficulty 1–5             | Rooms feel too full or too empty?                                            |
| Big Bellhop              | burst of 5 every ~2.2 s; slow 8-way ring every ~3.3 s | At 3.5 damage and 2.7 shots/s it takes about 16 s of steady hits. Too short? |
| Spawn distance from Wick | 48 px (3 tiles) when entering a room                  |                                                                              |

Values that come straight from the plan: 0.3 s slide, 50% entry momentum, 0.5 s spawn freeze, 1.5 s boss card,
1.5 s floor card, 50% branching, room-count formula.

## Debug commands

F1 overlay (now also shows the room index, type and template). Backtick console: everything from Milestone 1
plus `floor <1-2>` (start that floor), `room <index|start|boss|list>` (jump to a room), `boss` (jump to the boss
room), `reveal` (show the whole floor on the map, secret rooms included) and `spawn bellhop_big`.

## Code review fixes (2026-12-10)

All 10 findings fixed, with 7 more tests (98 total):

- The boss HP bar no longer flickers when you walk in. It appears once, when the fight starts.
- A debug jump into a beaten boss room no longer drops you through the trapdoor. Arriving on it doesn't count.
- Bosses keep their listed HP on every floor (the Big Bellhop is 150 on floor 2 too). Floor scaling applies only
  to ordinary enemies.
- Floor and boss cards now run on game time. They pause with the console and follow `speed`, so a card never
  fades while play is still frozen.
- The data check now requires the boss room's template to have a boss point and a trapdoor, whatever its tags.
- Room templates must use a whole-number difficulty from 1 to 5 and only N, E, S and W in `doors`.
- An enemy point's `pool` is used: it buys from the biome it names.
- The secret room prefers an empty cell touching 4 rooms over one touching 3, as §14 says.
- Only interval rings may have a `tell` (a landing ring's warning is the hop).
- The room-change event's comment now says it fires just before the switch.

The secret-room change means a given seed can place its secret room differently than before this fix.

## Second review fixes (2026-12-10)

All 10 findings fixed, with 5 more tests (103 total):

- After Wick drops through the last trapdoor the run stops. Nothing left in the room can hurt him on the end screen.
- The `room` debug command refuses hidden rooms, since they have no doors until flares arrive in milestone 3.
  The console says so.
- The minimap stays up while paused. It hides only while the big Tab map is open.
- Removed a stale HUD comment about fading cards by wall-clock time.
- Warnings no longer overlap on enemies with more than one attack. A hop waits while another warning shows or a
  burst is still firing, and a burst or ring waits while the enemy is in the air.
- The floor validator now rejects a deep secret room that touches anything but an ordinary room.
- Every special room template (boss, shop, treasure, secret and so on) must have all four doors.
- A room type's `mapIcon` must be empty or one of the icons the game draws. The icon list now lives in
  `src/art/mapIcons.ts` so the data check can read it without Phaser.
- Biome floors must be whole numbers from 1, and every floor up to the last one must belong to exactly one biome.
- `npm run gen-check` counts a generator crash as an invalid floor and lists its seed, instead of stopping the run.

## Third review fixes (2026-12-10)

All 9 findings fixed, with 8 more tests (111 total):

- An enemy now has one "busy" flag. Each attack takes it when its warning starts and gives it back when the attack
  is over, so attacks never overlap, whatever order the behaviors are listed in. Before, the check read a status
  label that chase and hop overwrite every step.
- A timed ring with no warning waits its turn too, instead of firing in the middle of another warning.
- The data check rejects a burst, hop or warned ring whose interval doesn't leave the enemy at least 2 free steps
  after its own warning and action. Otherwise its other attacks would never get a turn.
- A biome's `bosses` and `miniBosses` must be enemies with `"boss": true`, and `enemyPool` must not contain a
  boss. A room type's `maxFloor` can't be below its `minFloor`.
- Room templates must be walkable: every door, enemy, boss and trapdoor point has to be reachable on foot from the
  doors. All 13 current rooms pass.
- `floor`, `room` and `boss` say the run is over instead of jumping invisibly behind the end screen.
- The "SILENCED" banner counts game steps, so it holds while paused and follows `speed`.
- The boss card's second line comes from the boss's `introLine` in `bosses.json` (required for bosses).
- New tuning values: `rooms.trapdoorTriggerRadius` (0.45 tiles), `rooms.doorPushThreshold` (0.3),
  `feel.shakeBossDeathPx` / `feel.shakeBossDeathSteps` (6 px, 24 steps), and `feel.bannerSteps` /
  `feel.bannerFadeSteps` (84, 24; the old 1.4 s and 0.4 s).
