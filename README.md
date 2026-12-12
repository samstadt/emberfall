# EMBERFALL

An original roguelike room-based shooter. You are Wick, a tiny candle flame, sinking through a
flooded clock tower. The full design is in [PROMPT.md](PROMPT.md).

**Current build: Milestone 8 — Polish, the last one.** Eight floors across four biomes and then the finale, 89 items,
six characters, 30 unlocks, Easy, Normal and Hard, seeded runs, the Daily Run, five Trials, two alternate finales, a tutorial,
generated art and music. Reports for each milestone are in `docs/`; the latest is
[docs/milestone-8-report.md](docs/milestone-8-report.md). Added since: 34 more items and a balance pass,
[docs/more-items.md](docs/more-items.md), a fuller story and intro, [docs/story.md](docs/story.md), and fixes from the UX and QA review,
[docs/qa-review-fixes.md](docs/qa-review-fixes.md). Then FILL scaling, a gentler first floor, a run summary, new boss
music and The Pair: [docs/features-update.md](docs/features-update.md). Then run stats you can export from your own
play, [docs/run-stats.md](docs/run-stats.md), and the Chandlery (an alternate path off the Gearworks, with its own
enemies and two bosses) plus an art pass on rooms and sprites: [docs/chandlery-and-art.md](docs/chandlery-and-art.md).

New here? Pick **How to play** on the title screen: six small rooms, about two minutes, and nothing in it counts.

## Run it

```sh
npm install
npm run dev        # http://localhost:5173
```

| Script                   | Does                                                                                  |
| ------------------------ | ------------------------------------------------------------------------------------- |
| `npm run dev`            | Vite dev server on port 5173                                                          |
| `npm run build`          | Typecheck, then production build to `dist/` (relative paths, works from any folder)   |
| `npm run build:playtest` | Same, with the F1 overlay and debug console switched on (the playable link uses this) |
| `npm run preview`        | Serve `dist/` locally                                                                 |
| `npm test`               | Vitest, run once                                                                      |
| `npm run test:watch`     | Vitest, watch mode                                                                    |
| `npm run typecheck`      | `tsc --noEmit`                                                                        |
| `npm run lint`           | ESLint (bans `Math.random`) + Prettier check                                          |
| `npm run validate-data`  | Runs every JSON data file through the hand-written validators                         |
| `npm run gen-check`      | Generates 10,000 seeds per floor, validates every floor and reports timing (§14)      |
| `npm run combo-check`    | 2,000 random 5-item loadouts × 10 s of firing each; fails on any crash (§11)          |
| `npm run room-check`     | A bot clears every room template, boss and finale path, and the tutorial's fights     |
| `npm run full-run`       | The bot plays a whole run with each character, floor 1 to the ending                  |
| `npm run balance`        | 20 bot runs set beside the §31 balance targets                                        |
| `npm run perf`           | Simulation step time in the §30 worst case                                            |
| `npm run make-rooms`     | Writes room templates from the layouts in `scripts/make-rooms.ts` (never overwrites)  |
| `npm run desktop`        | Builds the game and opens it in Electron (the desktop app)                            |
| `npm run dist:win`       | Builds the Windows app: a portable `.exe` and a zip in `release/desktop/`             |
| `npm run playlog`        | Reads an exported run-stats file (`PLAYLOG=file.json`) and prints the balance report  |

## Controls

| Action               | Keyboard                                           | Gamepad                        |
| -------------------- | -------------------------------------------------- | ------------------------------ |
| Move                 | W A S D                                            | Left stick / D-pad             |
| Shoot                | Arrow keys (last pressed wins)                     | Right stick (4-way) or Y/X/A/B |
| Drop a flare         | E                                                  | Left trigger                   |
| Active item          | Space                                              | Right trigger                  |
| Use tincture or card | Q                                                  | Right bumper                   |
| Swap the two slots   | Left Ctrl                                          | Left bumper                    |
| Map                  | Hold Tab                                           | Hold Select / Back             |
| Pause                | Esc (move or shoot keys pick an item to read)      | Start                          |
| Restart run          | Hold R for 1.5 s (instant on the game-over screen) | Start on the game-over screen  |
| Debug overlay        | F1                                                 | —                              |
| Debug console        | ` (backtick)                                       | —                              |

Every key and pad button can be changed in Settings → Controls.

The debug console is only in playtest builds (`npm run dev` and `npm run build:playtest`). Type `help` for the
full list. The ones used most: `god`, `heal`, `kill`, `floor <n>`, `room <index|type|start|boss|list>`, `boss`,
`give <itemId>`, `spawn <enemyId> [count]`, `stats`, `seed [code]`, `speed <multiplier>`, `reveal`,
`unlock <id|all|list>`, `music <track|auto|off|list>`, `sfx <name|list>` and `atlas export` (saves the drawn art
as atlas files; see [ART_GUIDE.md](ART_GUIDE.md)).

Shopping is by touch: walk onto a price. Keys open locked doors (treasure rooms and shops from floor 2) and locked
chests. A flare breaks rocks, hurts everything in reach (you too), and opens the faint cracked walls that hide
secret rooms. Blowing up the shop's statue drops gears but raises every price for the rest of the run.

Runs are saved by Pause → Save and quit, and also when the tab or window is closed mid-run. Continue on the title
screen picks the run up as Wick entered the room he was in.

## Where things are

- `docs/` — a plan and a report for each milestone, and [docs/desktop.md](docs/desktop.md) on making a desktop app.
- `ART_GUIDE.md` — how to replace any drawn sprite with your own file, and every frame name.
- `src/art/` — the drawn art and the atlas loader. `src/audio/` — the synth, the music sequencer and
  `src/data/music.json`.
- `src/scenes/` — Title, CharacterSelect, Run, Hud, Pause, GameOver, Settings, Journal, Daily, Trials, Story.
- `src/meta/` — saves, unlocks, the Daily, lifetime totals.

- `src/systems/world.ts` — the simulation. Phaser-free, fixed 60 Hz steps, seeded RNG only. Floors, rooms, doors,
  room clears, the boss and the trapdoor live here too.
- `src/systems/floorGen.ts` — floor generation (§14) and the floor validator used by tests and `gen-check`.
- `src/systems/roomLoader.ts` — turns a room template into a live 17 × 11 room with doors and collision masks.
- `src/scenes/Run.ts` — drives the world with the fixed-step loop and draws it with interpolation.
- `src/systems/stats.ts`, `health.ts`, `items.ts`, `pools.ts`, `drops.ts` — the stat pipeline (§8), hearts (§9),
  the inventory, item pools and drop tables (§20). Rewards, shops, chests and flares are in `world.ts`.
- `src/systems/combat/` — synergies (§11–13): hooks, shot composition (`volley.ts`), shots and weapons, beams,
  status effects, ground areas, familiars, active items and transformations. `world.ts` wires them together.
- `src/data/*.json` — all tuning and content. `tuning.json` holds every gameplay number. Items are in `items.json`
  (stats, on-gain effects and drop rules are data, not code), with `pools.json`, `transformations.json`, `pickups.json` (pickups, oil and
  chests), `dropTables.json` and `characters.json`. `roomTypes.json` says what each special room holds.
- `src/schema/` — the data types and hand-written validators.
- `src/data/rooms/<folder>/*.json` — room templates made in Tiled (see below).
- `tests/` — Vitest suites (RNG, loop, input, stats, hearts, collision, data, world rules, floors, rooms and
  doors, item pools and drop tables, economy: shops, keys, chests, flares and secret walls, replay determinism, hooks, volleys,
  status, item combinations, actives and transformations). `scripts/gen-check.ts` is the long floor stress test and
  `scripts/combo-check.ts` the long item-combination one.

## Making a room in Tiled

Rooms are Tiled maps saved as JSON in `src/data/rooms/<biome>/` (special rooms in `src/data/rooms/special/`, the
tutorial's in `src/data/rooms/tutorial/`).
Copy an existing one to start.

- **Size:** 15 × 9 tiles of 16 × 16 px. That's the floor inside the walls; the game adds the walls and doors.
- **Layers:** `tiles` (floor art, unused for now), `collision` (tile layer) and `objects` (object layer).
- **Collision tiles** come from the embedded `collision` tileset, whose tiles have the type `rock`, `pit` or
  `water`. Empty means floor. Pits block walking but not shots; rocks block both; water slows Wick by 25%.
- **Objects** are points: `enemy` with a property `enemy` (an id from `enemies.json`) or `pool` (a biome id: the
  generator buys enemies from that biome's pool with the room's budget), `boss`, `trapdoor`, and for special rooms
  `pedestal` (where an item appears), `shop_item`, `shop_pickup` and `statue`.
- **Map properties:** `doors` (sides that can have a door, e.g. `NESW` or `NS`), `difficulty` (1–5), `weight`,
  and `tags` (comma-separated, e.g. `no-enemies`).
- Keep the 2 tiles in front of every door side clear of rocks, pits and objects; `npm run validate-data` checks it.
- Every door and object must be reachable on foot from the doors (no rocks or pits cutting part of the room off);
  the same check catches it.
- Then run `npm test` and `npm run gen-check`.
