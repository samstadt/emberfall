# Milestone 1 report — Feel (movement and shooting)

**Play it:** https://claude.ai/artifact/36yy1BvmWTEiiGbjeUT5d9 (click the game once so it gets keyboard focus).
Locally: `npm install && npm run dev`, then open http://localhost:5173.

## What was built

- Scaffold with every script from §3 (`gen-check` is a stub until Milestone 2), strict TypeScript, ESLint rule that bans `Math.random`, Prettier.
- Core: fixed 60 Hz loop with interpolation and a 5-step catch-up cap; sfc32 RNG seeded by cyrb128 with the 7 named streams and per-floor reseeding; typed event bus; object pools; spatial hash; keyboard + gamepad input (last-pressed shoot direction wins, normalized diagonals, dead zone, rebinding with conflict/swap logic, press buffering); input recorder/player for replays.
- The simulation (`src/systems/world.ts`) is Phaser-free and deterministic, so tests drive it directly.
- One hand-made 15×9 Belfry room with walls, 4 rocks and a patch of shallow water (−15% speed).
- Wick: acceleration (6 steps), deceleration (4), 4-way shooting at 2.7 shots/s, 30% shot inheritance, shots drop in an arc at the end of their range, wall and rock collision.
- Enemies, built from reusable data-driven behaviors: **Drip** (chases; wobbles, then splits into 2 Droplets), **Puddlejumper** (crouches, hops toward you with a landing marker, fires a 4-way ring on landing), **Bellhop** (turret; glows with a tightening ring and a bell sound, then a 3-shot aimed burst).
- Wax hearts (3), half-heart contact damage, 1 s invulnerability with 10 Hz flicker, knockback, death animation, game-over screen, instant restart.
- Juice: hit flash, hit-stop (never stacks), screen shake through one system using the cosmetic stream, particles, muzzle flash and recoil, red hurt vignette, cracking HUD heart, low-health heartbeat and shrinking flame, warm light around Wick, and synthesized placeholder sounds (max 4 copies, ±5% pitch).
- Debug: F1 overlay (FPS, step time, entity counts, pool usage, seed/floor/room, colliders, AI state + HP above each enemy) and the backtick console.
- Tests: 54 passing across RNG, loop, event bus, pool, spatial hash, input, health, collision, data validation, world rules (movement timings, fire rate, inheritance, tells, split, contact damage, hit-stop, death) and a replay test (recorded inputs + seed → identical state hash).

## What to try

- [ ] Move around: does starting and stopping feel tight? Strafe while shooting and watch shots curve with your movement.
- [ ] Hold two arrow keys: the last one pressed should win.
- [ ] Watch each tell: Puddlejumper squash → hop with a cyan landing ring → 4 shots. Bellhop glows and chimes → 3 shots. Drip wobbles → splits.
- [ ] Take hits: red flash, shake, heart cracks, 1 s of flicker where nothing can hurt you.
- [ ] Die, then press R: you should be playing again immediately.
- [ ] Hold R mid-run for 1.5 s to restart. Esc pauses.
- [ ] Try a gamepad if you have one.
- [ ] F1 for the overlay; check FPS stays at 60 with `spawn drip 30`.

## Decisions the plan left open

- **Waves:** with only one room, the room spawns 4 scripted waves (data in `src/data/rooms/belfry/m1_belfry_hall.json`) and loops, so there's always something to fight. Rooms, doors and clearing arrive in Milestone 2.
- **Hop timing:** "hops every 1.2 s" is read as one full cycle (idle + 0.33 s crouch + 0.5 s in the air).
- **Bellhop aim** locks at the end of its glow, so dodging after the tell works.
- **Hopping enemies** don't deal contact damage in the air; Drips don't while wobbling; new enemies are frozen and harmless for 0.5 s as they fade in.
- **Game over** is an overlay over the frozen room rather than a separate screen, so restart is instant.
- **Debug tools** are dev-only, as the plan says. `npm run build` ships without them; `npm run build:playtest` turns them on, and the playable link uses that build so you can still press F1 and `.
- **Font:** a 3×5 pixel font generated in code, so there's no font license to track.

## Known issues

- Chasers walk straight at you and can snag on rocks for a moment (no pathfinding yet).
- Debug labels can overlap when enemies bunch up.
- Settings (shake slider, volumes, rebinding UI) exist in code but have no screen until later.
- In the artifact viewer, keyboard input needs one click on the game first.

## Tuning values I guessed (all in `src/data/tuning.json` / `enemies.json`)

| Value                 | Now                                      | Question                                                                                       |
| --------------------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Big-hit hit-stop      | 3 steps when one hit does ≥25% of max HP | With 3.5 damage this fires on nearly every hit on Drips, Droplets and Puddlejumpers. Too much? |
| Puddlejumper air time | 30 steps (0.5 s), hop height 14 px       |                                                                                                |
| Bellhop burst spacing | 7 steps between its 3 shots              |                                                                                                |
| Droplet speed         | 92 px/s (Drip is 60)                     |                                                                                                |
| Spawn freeze          | 30 steps; Droplets 12                    |                                                                                                |
| Wave gap              | 90 steps (1.5 s) after a clear           |                                                                                                |
| Shot range            | 6.5 tiles ≈ 0.4 s of flight              | Feels short in a 15-tile room?                                                                 |
| Screen shake          | 70% of 2 px (kills) / 4 px (hurt)        |                                                                                                |

## Debug commands

F1 overlay. Backtick console: `help`, `spawn <drip|droplet|puddlejumper|bellhop> [count]`, `god`, `heal`, `kill`,
`speed <0.1–5>`, `seed [code]` (restart with a seed), `stats` (stats and DPS).

## Code review fixes (2026-12-10)

All 10 review findings fixed, with 6 new tests (60 total):
an unplugged gamepad no longer leaves inputs held; Droplets pop apart while still frozen; the game-over screen only
restarts on R (keyboard) or A/Start (gamepad); holding R restarts once until you let go; debug AI labels show;
presses during hit-stop are buffered; `enemyLanded` fires on real landings; `tapFireBonus` only rewards tapping;
mirrored wave spawns never land on rocks; debug tools are out of release builds.

## Second-pass review fixes (2026-12-10)

All 9 findings fixed, with 6 more tests (66 total): the game-over screen now restarts only on R (keyboard) or
Start (gamepad), so tapping a shoot button can't skip it; wave spawns never stack on each other or appear near
Wick (they move to the mirrored spot, then the nearest clear tile); Puddlejumpers never land on rocks, so their
landing ring always flies; the gamepad is ignored while the console is open; the restart bar clears at game over;
unplugging the gamepad switches prompts back to keyboard; `tapFireBonus` is capped at 0.5; release builds leave
F1 and backtick to the browser.
