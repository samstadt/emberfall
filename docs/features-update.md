# Features update (after the UX and QA fixes)

Steve asked (2026-12-11): "do 1,2,3,5, make the boss music better, make the enemies that shoot multiple tears
have lower tear rate, and make the bellhops shoot one tear per shot". 1 = FILL scaling, 2 = a gentler first
floor, 3 = a run summary, 5 = The Pair.

## Enemy shots

- Bellhop: one shot each time (was a burst of 3), every 2 s (was 2.5 s): 0.5 shots a second, was 1.2.
- Puddlejumper (a ring of 4 on each landing): hops every 1.8 s (was 1.2 s).
- Lampjack (a fan): fires every 4.5 s (was 3 s).

## FILL scaling (now the default)

Settings → Video → Scale has FILL, FIT and 1x–8x. FILL makes the picture as big as the window allows, keeping
its shape (4.36x on a 1366x768 window; FIT was 4x). FIT keeps whole sizes, for the sharpest pixels. Saved
settings that had FIT move to FILL once (settings version 2).

## A gentler first floor

`tuning.floorScaling.gentleStart`: on floor 1, rooms up to 2 steps from the start pick templates one step
easier than usual and get 60% of the enemy budget, but never less than 2 (so a room always has someone in
it). Floor 1 enemy health and fixed damage scale are 1.1 (were 1.3). Not on Hard.

## Run summary

Game over and victory screens have a "Summary" entry: damage dealt, hearts lost, rooms cleared, bosses,
gears found and spent, flares used, secret rooms; time and items found on each floor; and the last floor's
map with the way you went (start in cream, end in red). Kept in the run tally, so a saved run carries it.

## Boss music

"The Hours Strike" (main bosses) and "Toll" (mini-bosses) are rewritten: 8-bar phrases, longer bass and lead
lines, drum fills, and a fuller combat layer. Boss 144 bpm in A harmonic minor; mini-boss 128 bpm in D minor
with a bell on the downbeat. Levels (debug `emberfallAudioCheck`): peak 0.24–0.26, rms 0.055, in line with
the other tracks. Listen-test it: the numbers only prove it isn't silent or clipping.

## The Pair (seventh character)

Unlocked by beating the Undertow with Tallow and with Spark. Two flames: the amber one follows the controls;
the cream one moves and shoots mirrored, left for right (up and down the same). Each has 2 wax hearts of
its own; if either goes out, the run ends (an extra life item brings back whichever went out). Speed 1.0,
fire rate 2.4, damage 2.4, range 6.

- The second flame stays in the room (open doorways are walls to it); only the first uses doors, actives,
  flares and consumables. It picks up hearts, gears, keys and flares, not shop stock or chests.
- It is hurt by enemy shots, touching enemies, flares, spikes, pistons and steam. The finale's water and
  whirlpools only hurt the first.
- Hearts from items and transformations reach both flames.
- With a beam, orbit or blade weapon the second flame throws plain sparks (those weapons follow the first).
- On entering a room it stands mirrored across the room; in the middle of a room the two step 3 tiles apart
  (`tuning.player.twinGapTiles`).
- Code: `src/systems/pair.ts`; World keeps it in `twin` and swaps it into `player` with `asTwin()` for the
  shared code. Saves store it as `twin`. Art frames `char_pair_twin` / `char_pair_twin_alt`; HUD hearts at
  x 70. Tests: `tests/pair.test.ts`.

## Checks

491 tests; lint and types clean; gen-check (10,000 floors each), combo-check, room-check (every template,
boss and finale; floor 1 rooms cleared in 4.5 s on average, was 4.8) and full-run (7/7 characters won; The
Pair in about 30 bot minutes) pass. Browser checks: FILL at 1088x704, 1366x768 and 800x600; The Pair's start,
movement, fight, hurt and death; the summary page; character select and Journal with seven characters.

Balance of The Pair is from the bot only, which steers the first flame and ignores the second.

## Code review (Steve, 2026-12-11, "Fix all 4")

1. A hit on the second flame now flashes and plays the hurt frames on that flame, not the first
   (`playerHurt` carries `twin`; Run keeps `twinHurtSteps`).
2. Pocket Sundial gives back what both flames lost (room snapshots keep `twinHearts`).
3. A Bargain takes its price from both flames, each out of its own hearts, and needs both able to pay; the
   label says "EACH".
4. Boomerang shots fired by the second flame come back to it (`Projectile.fromTwin`).

495 tests; full-run 7/7 and combo-check clean.
