# Milestone 5 report — Content

**Play it:** https://claude.ai/artifact/36yy1BvmWTEiiGbjeUT5d9 (click the game once so it gets keyboard focus).
Locally: `npm install && npm run dev`, then open http://localhost:5173. The plan this followed is
[milestone-5-plan.md](milestone-5-plan.md). Every decision listed there was kept, and the few changes made along
the way are under "Decisions" below.

A run now goes from floor 1 to the Undertow: 8 floors in 4 biomes, a boss on every floor, then the finale and the
ending. It was built in three playable steps (5a, 5b, 5c).

## What was built

### 5a: floors 1–4 (the Flooded Belfry and the Gearworks)

- **Enemies (§18):** all 12 from the table are in `enemies.json`, made from reusable behaviours in
  `src/systems/ai/` (wander, dart, charge, burrow, circle dive, aimed shot, summon, explode on death, front shield,
  phase, trail, keep distance). New in 5a: Gnat Gear, Rustcrawler, Wick-Eater Moth, Clock Sentinel, Barnacle
  Cluster and Pressure Valve. Every attack has its tell, and a test checks that.
- **Champions:** all 8 traits (hardened, swift, volatile, splitting, shielded, leeching, shrouded, gilded), each
  with a tint, a faint aura and one extra drop.
- **Floor scaling (§18):** enemy HP, room budget and champion chance per floor, in `tuning.json`. Hard mode's
  extra scaling is in the data and stays off until Milestone 7.
- **Obstacles (§14):** crates, urns, oil barrels, marked rocks, bookshelves, bells and spikes.
- **Hazards:** Belfry leaks that leave short puddles, bells that ring when shot and show nearby secret walls,
  Gearworks pistons (3 s cycle, 0.75 s hiss), steam vents and conveyors. Flight ignores spikes, conveyors and ink.
  A room has at most 6 hazards (10 in a big room), and the validator enforces it.
- **Big rooms:** 1×2, 2×1 and 2×2 rooms with up to 8 doors, from floor 2, at most 2 per floor. The camera follows
  Wick inside them and the minimap draws them at their size. `gen-check` checks them.
- **Room templates:** 40 per biome, made by `npm run make-rooms` (`scripts/make-rooms.ts`). They are ordinary
  Tiled files, and the script never overwrites one that exists, so your Tiled edits are safe. Delete a file to
  make it again.
- **Boss phases in data:** HP thresholds with the attacks for each phase. A phase change gives hit-stop, a flash
  and a 0.75 s pause in which the boss can't be hurt.
- **Bosses:** the Sexton (floor 1), Matron Cistern (2), Foreman Rivet (3) and the Gearwright (4). The placeholder
  Big Bellhop is retired.

### 5b: floors 5–8 (the Drowned Archive and the Lantern Well)

- **Enemies:** Inkblot (leaves ink), Hollow Choir (fades in and out, sings rings) and Lampjack (front shield).
- **Archive hazards:** ink pools slow Wick by 30%. While Wick is inked his shots leave a harmless ink trail for
  3 s, as §2 says. Bookshelves block shots and break to flares.
- **Darkness (§27):** the Lantern Well is dark, with soft light around Wick (6 tiles), lit lanterns, glowing
  shots, fungus and fire. Lanterns light when you shoot them, and an unlit one glints faintly so you can find
  it. The light radius is one number, ready for the Gloom omen in Milestone 6.
- **Bosses:** the Margin Wraith (5, three pages, one real), the Bound Librarian (6, lecterns and a page ring with
  one gap), Wickless (7, a dark mirror of Wick that copies your shooting with a delay) and the Glowmaw (8, a lure
  that circles Wick, and in its last phase it douses the lanterns).

### 5c: the finale

- **The Great Lantern (floor 9):** one arena, no other rooms, dark until the Lantern burns.
- **The Undertow (2,000 HP), following §19:**
  - **Phase 1:** a wave crosses from one side with a foam-marked gap (the spray shows which side and where the gap
    is before it comes), and water hands rise under Wick after a 0.7 s ripple.
  - **Phase 2 (below 66%):** the water rises from three sides and the arena shrinks by about 20%. Whirlpools pull
    Wick, harder near their eye. The rise has its own warning ripples first.
  - **Phase 3 (below 33%):** the Undertow can't be hurt until Wick stands on the Great Lantern for 3 s while
    dodging. A ring round the Lantern shows the progress, which drains slowly if he steps off. Then the Lantern
    burns, the room lights, the water recedes, and the Undertow takes double damage while its attacks get
    faster.
  - **Ending:** when it falls, every shot and hand in the room is cleared, the Lantern glows for 4 s, and then the
    victory screen reads "THE LANTERN BURNS". The ending panels come with Milestone 7.
- **Full-run check:** `npm run full-run` (below).

**Tests:** 294 pass (up from 245 at the end of Milestone 4; 305 after two reviews). Lint, typecheck and Prettier are clean.

## Checks

| Check                 | Result                                                                                       |
| --------------------- | -------------------------------------------------------------------------------------------- |
| `npm test`            | 294 pass                                                                                     |
| `npm run gen-check`   | 10,000 floors, 0 invalid (big rooms included)                                                |
| `npm run combo-check` | 2,000 item loadouts, 0 failures                                                              |
| `npm run room-check`  | 0 problems: every template on every floor it appears on, every boss, and the finale 10 times |
| `npm run full-run`    | 5 of 5 runs won, floor 1 through the Undertow                                                |

**No softlocks.** `room-check` drops a bare Wick (no items) into every template of each biome on every floor that
uses it, plus every boss, with hearts refilling. The bot walks and shoots at the nearest enemy, flanks shields,
and stands on the Lantern in the finale. Every room was cleared. Ordinary rooms took, on average:

| Floor | Biome     | Average | Slowest |
| ----- | --------- | ------- | ------- |
| 1     | Belfry    | 5.6 s   | 17 s    |
| 2     | Belfry    | 5.9 s   | 20 s    |
| 3     | Gearworks | 10.4 s  | 55 s    |
| 4     | Gearworks | 11.8 s  | 61 s    |
| 5     | Archive   | 11.1 s  | 28 s    |
| 6     | Archive   | 13.7 s  | 37 s    |
| 7     | Well      | 21.9 s  | 71 s    |
| 8     | Well      | 27.0 s  | 108 s   |

That's inside §31's 8–25 s for most floors. Floors 1–2 are quick because the bot never misses. Floor 8 runs a
little long for a bare Wick, mostly Lampjack rooms, but by then a real run has items (see below).

**Bosses were played in the browser,** with screenshots of each tell and phase change: the name cards, every
attack's tell, the phase pauses, the Wickless mirror, the Glowmaw's lure and dousing, and all of the Undertow (wave
spray and foam gap, hand ripple and hand, water rising, whirlpools, the Lantern ring, the room lighting, the
ending and the victory screen). No console errors.

## Run length and boss times

I can't play like a person, so the 25–40 minute estimate comes from a bot. `npm run full-run` plays 5 whole runs
with god mode on: it clears every ordinary room, takes the treasure room and boss items, beats each boss and drops
through the trapdoor. The estimate is its fight time plus 3 s of walking per room and 4 s per item picked up.

**Result: 27–33 minutes a run (29 on average).** That's inside the 25–40 minute target. The bot skips shops and
secret rooms, so it reaches the finale with 6–7 items rather than §31's 12–18, and it never dodges, so its hit
counts don't mean much. Your own run is the real test.

Boss fight times, bare Wick (room-check) and with the bot's items (full-run), against §31:

| Boss            | Floor | HP    | Bare Wick | With items | Target    |
| --------------- | ----- | ----- | --------- | ---------- | --------- |
| The Sexton      | 1     | 180   | 23 s      | 22–24 s    | 30–60 s   |
| Matron Cistern  | 2     | 450   | 60 s      | 41–63 s    | 45–90 s   |
| Foreman Rivet   | 3     | 260   | 35 s      | 25–32 s    | 30–60 s   |
| The Gearwright  | 4     | 650   | 76 s      | 28–60 s    | 45–90 s   |
| Margin Wraith   | 5     | 320   | 50 s      | 16–29 s    | 30–60 s   |
| Bound Librarian | 6     | 850   | 139 s     | 36–95 s    | 45–90 s   |
| Wickless        | 7     | 400   | 47 s      | 17–33 s    | 30–60 s   |
| The Glowmaw     | 8     | 1,100 | 125 s     | 34–71 s    | 45–90 s   |
| The Undertow    | 9     | 2,000 | 189 s     | 61–110 s   | 120–180 s |

**I kept every HP at the §19 number.** The bot shoots every frame and never stops to dodge, so a person will be
slower than the "with items" column. Bare Wick is roughly the upper bound. Mini-bosses with items and the Undertow
with items are on the short side. If your run agrees, the first knobs are the mini-boss HP and the Undertow's
2,000 HP in `bosses.json`.

## What to try

1. Open the console (backtick) and type `floor 9` to go straight to the finale. `bosshp 0.6` and `bosshp 0.32`
   skip to phases 2 and 3. Stand on the Lantern in phase 3.
2. `floor 7` for the dark Lantern Well. Shoot the glinting lanterns.
3. `floor 5` and walk through ink, then shoot: the trail is harmless.
4. `champion volatile gnat_gear` (or any trait and enemy) to see champions.
5. `boss` on any floor jumps to its boss room.
6. Play a normal run from the title screen. It now ends after the Undertow.

## Decisions (kept or changed)

- **Kept:** three steps, boss HP from §19, obstacles in this milestone, the room generator in the repo, big rooms
  from floor 2 (never special rooms), no new items, hard-mode scaling off until Milestone 7.
- **Lampjack's radius went from 9 to 7.** At 9 it could wedge in a one-tile gap between lanterns and wall Wick
  off. The validator now requires a walking ordinary enemy to fit through a one-tile gap.
- **`room-check`'s time limit scales with floor enemy HP**, so a slow but fair floor 8 room isn't called a
  softlock.
- **Wickless keeps 3 tiles from Wick.** As a pure mirror it ended up standing on him in the room's centre.
- **The Glowmaw's lure circles Wick** (1.2 tiles, 50°/s) instead of sitting on him, where you couldn't see it.
- **The Undertow can't be hurt during the Lantern rite.** §19 makes the rite the scripted moment, so it has to
  happen. The rite starts at 33% and the desperate attacks at 32%, so the rite starts calmer.
- **The water rises from the south, west and east.** The north stays open so the Undertow keeps its place.
- **The ending is a 4 s glow and the victory screen** until the ending panels in Milestone 7.
- **Floors 1 and 8 have no optional special rooms** (as §2 places them on floors 2–7).

## Known issues and tuning notes

- Lampjack rooms are the slowest for a bare Wick on floor 8 (about 100 s in the worst one). They're much quicker
  with items, but they may want fewer Lampjacks or less HP.
- Two Barnacle Clusters in one room is a grind. Gearworks rooms take the bot about twice as long as Belfry rooms.
- Bosses with items may be short (above). I'd wait for your run before changing them.
- Lob, orbit, blade, fear and charm still have no item (as planned).
- Everything is still placeholder shapes and sounds until Milestone 8.

## Tuning values I guessed (all in `src/data/tuning.json` and `bosses.json`)

| Value                 | Now                                                                            | Question             |
| --------------------- | ------------------------------------------------------------------------------ | -------------------- |
| Enemy HP by floor     | ×1.0, 1.1, 1.25, 1.4, 1.6, 1.8, 2.0, 2.3                                       | From §18             |
| Champion chance       | 0% on floor 1, then 3% rising to 15% on floor 8                                | From §18             |
| Pistons / steam vents | 3 s cycle with 0.75 s hiss / 4 s cycle with 0.6 s tell                         |                      |
| Ink                   | 30% slow, 3 s stain, 3 s trail                                                 | From §2              |
| Darkness              | Wick 6 tiles, lanterns 4, fungus 1.4, glowing shots 2                          | Too dark?            |
| Undertow wave         | every 3.5 s at 3.75 tiles/s, 3-tile gap; every 2.2 s at 5.3 tiles/s at the end | Gap generous enough? |
| Undertow hands        | 0.7 s ripple, then up for 0.3 s                                                | From §19             |
| Whirlpools            | 3 tiles, up to 2, last 8 s                                                     | Pull too strong?     |
| Lantern rite          | 3 s on the Lantern, progress drains at half speed off it                       | From §19             |

## Debug commands

F1 overlay as before. The backtick console has everything from Milestones 1–4, plus:

- `floor <n>`: start floor n from its start room (1–9; 9 is the finale).
- `champion <trait> [enemyId]`: spawn a champion.
- `bosshp <0-1>`: set the boss to that share of its HP, to test phases.
- `npm run room-check`: a bare Wick clears every template, boss and the finale.
- `npm run full-run`: the bot plays 5 whole runs and estimates the run length.
- `npm run make-rooms`: make any missing room templates.

## Code review fixes (2026-12-11)

All 10 findings are fixed, with 5 more tests (299 total).

- Stunning, freezing or scaring the Undertow during the Lantern rite no longer lets Wick hurt it. The rite now runs
  in the finale itself, not in the boss's AI, so it also keeps counting while the boss is stunned. It starts
  counting once the phase-change pause is over.
- If the Undertow falls before the Lantern burns, the water still goes back down for the ending.
- The wave and rise warnings follow the Undertow's own tells: a stun pauses them with the attack, and a phase
  change takes away a warning for an attack that won't come.
- A Spare Spring dash runs on over deep water, as it does over a pit, so it never ends with Wick in the water.
- Whirlpools never spawn close enough to the Great Lantern to stop the rite. If there's no good spot, none spawns.
- A flood with no open floor in the next line skips it, rather than playing its shake with no water.
- A whirlpool no longer moves Wick in the step a water hand puts him down.
- The finale arena must be a one-cell room, and the validator says so.
- The test bot's hit counter is removed even when a room fails.
- The unused `finale.litLightTiles` tuning value is gone: the lit Lantern lights the whole room.

## Second code review fixes (2026-12-11)

All 7 findings are fixed, with 6 more tests (305 total). `room-check`, `full-run` and `combo-check` are still
clean.

- Flares follow the same rules as shots: they can't hurt the Undertow during the rite, and they do double damage
  once the Lantern burns. If the Undertow somehow falls first, the rite ends with it.
- A sweep turns across Wick from whichever end it starts. Before, half of Matron Cistern's sweeps turned away
  from him.
- A boss that changes phase mid-fade, mid-burrow or mid-hop starts the new phase whole and on the ground. The
  Bound Librarian could get stuck half-faded and stop attacking.
- Matron Cistern's flood ripples follow her tell, like the Undertow's warnings, and go with a phase change or her
  death.
- No whirlpool comes after the Lantern burns, even one whose tell had started.
- The Margin Wraith's look-alikes go when she changes phase, so they can't pile up.
- A comment for the finale drawing moved to the right function.
