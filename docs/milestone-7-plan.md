# Milestone 7 plan — Progression and modes

The goal (§30): saves, meta progression, characters, game modes, the alternate finales, save-and-quit, the
Settings screen, and the title, intro and ending screens. This is the biggest milestone left. Like Milestones 5
and 6, I'll deliver it in three playable steps. Each step ends with the usual checks, an updated playable link and
a short note, and I'll keep going into the next step unless you say stop.

| Step | What you can play at the end                                                                                                             |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| 7a   | A title screen, a Settings screen that works (rebinding included), saves with export and import, save-and-quit and Continue, run history |
| 7b   | Six characters and character select, the 30 unlocks with locked biomes, items and characters, completion marks, the Journal              |
| 7c   | Hard, seeded runs, the Daily Run, 5 Trials, the Keeper of Hours and the Hollow Wick, intro and ending panels, full checks, report        |

## What gets built

### 7a: saves, settings and screens

**Saves (§4).** There are three save records in localStorage, kept apart:

- **Meta:** unlocks, completion marks, Journal, run history and lifetime stats.
- **Settings.**
- **The saved run**, if there is one.

Each record carries a version number and goes through a chain of migrations when it loads. A test loads a
hand-written version-1 save and checks that it comes out right. A save that can't be read is never thrown away
silently: it is kept under a backup key and the game says so.

**Save-and-quit (§30).**

- Quitting from the pause menu between rooms saves the whole run as JSON. "Between rooms" means as Wick enters a
  room, before anything there moves.
- The save holds the floor layout, every room's state, Wick, the inventory, the pools, the random streams and the
  run's counters.
- Continue on the title screen loads it and deletes it (one save, one Continue).
- **The test that proves it:** save at a room, load it into a fresh game, then feed both games the same inputs.
  Their state hashes must stay equal.

**Settings screen (§26), all five tabs:**

- **Audio:** master, music and SFX volume; mute when the window loses focus.
- **Video:** fullscreen, scale, screen shake, reduced flashes, damage numbers.
- **Gameplay:** stats on the HUD, Alcove chance, thick enemy-shot outlines, auto-fire.
- **Controls:** rebind keyboard and gamepad, stick dead zone, reset to defaults.
- **Data:** export the save as a JSON file, import one, and reset everything (asks twice).

Settings apply at once and are saved.

**Screens (§25):**

- **Title:** the logo, a flickering Wick, and the menu: Continue, New Run, Daily Run, Trials, Journal and Settings.
  Quit only appears in the desktop build.
- **Pause** gains Settings and Quit to title. Quit to title saves the run if Wick is between rooms.
- **Game over** shows the cause of death with the enemy drawn, the floor, time, items and new unlocks, and offers
  New run (same character), New run (choose) and Title. It stays under 5 seconds from death to a new run.

**Run history and lifetime stats** start recording here, so 7b's unlocks have numbers to check.

### 7b: characters and unlocks

**Characters (§22).** All six are data in `characters.json`, each with its rules:

| Character  | How it plays                                                                              |
| ---------- | ----------------------------------------------------------------------------------------- |
| Wick       | Base stats                                                                                |
| Tallow     | Slow and strong, a bigger collider, starts with Tallow Pact, wax heals double             |
| Spark      | Fast, ember hearts only, two small parallel shots                                         |
| Soot       | Soot hearts only, gets a flare when hurt, immune to its own flares                        |
| Gilda      | Lucky, 15 gears, an extra shop slot, and pays for Bargains in gears (15 per container)    |
| Ghostlight | Flies, shoots through things, 1 ember heart, never gains wax, ember pickups count as half |

**Character select:** the characters in a row, locked ones as silhouettes with their hint, stats and starting
items, an optional seed field, and a Normal/Hard toggle.

**Unlocks (§23):** 30 of them in `unlocks.json`. The 15 that §22 and §23 name are in, word for word:

- Matron Cistern opens the Gearworks, the Gearwright opens the Archive, the Bound Librarian opens the Lantern
  Well, and the Glowmaw opens the finale.
- The Undertow gives Ghostlight and Hard mode.
- Beating Matron Cistern without a hit gives Soot.
- 300 gears spent gives Gilda.
- 5 Bargains, 5 Graces, 10 secret rooms, 20 machines, 10 deaths, 20 items in one run and every transformation
  each unlock what §23 lists.
- A Daily Run finished gives the Daily history.

The other 15:

- The Grace path and the Debt path (the two alternate finales, see 7c).
- One ending for each alternate finale.
- One locked charm for each of the 5 Trials.
- Six more goals that each unlock a locked clock card or tincture, in the same style ("Win 10 challenge rooms",
  "Read every lore note", and so on).

I'm locking consumables, not items, so the item pools don't get smaller (see decision 3).

- **A new save starts with:** floors 1–2, Wick, Tallow and Spark, Normal mode, seeded runs, the Daily Run and the
  Trials.
- **Before the Gearworks are open,** beating Matron Cistern ends the run with "the way down is blocked".
- **Unlock pop-ups:** parchment pop-ups appear at the end of the run, never mid-fight.
- **Seeded runs** don't count toward unlocks.

**Completion marks** for each character: each main boss, the Undertow, the two alternate finales, a Hard clear and
a Daily clear. Getting all of them gives that character a new flame colour.

**Journal, all six tabs:**

- **Relics:** silhouettes and hints for locked ones.
- **Bestiary:** kill counts; unseen enemies are hidden.
- **Lore:** the 12 notes.
- **Characters:** completion marks.
- **History:** the last 50 runs. Open one to see its items and copy its seed.
- **Stats.**

### 7c: modes, alternate finales and story screens

- **Hard (§24):**
  - The floor scaling that is already in tuning.
  - 10% fewer pickups and shops 20% dearer.
  - An Alcove base chance of 15%.
  - Its own completion marks.
- **Seeded run:** type a seed on character select.
- **Daily Run (§24):**
  - The seed is the UTC date, and the character is picked at random from the date.
  - Your first try each day counts. Later tries are marked "practice".
  - The score follows the §24 formula.
  - A local table of your past Dailies.
- **Trials (§24):**
  - The five: Dark Hours, Glass Flame, Penniless, Clockwork Only and Flare Runner.
  - Each Trial is data: a starting setup plus rule switches.
  - Each one unlocks a charm.
- **The Keeper of Hours (Grace path):** a calm, huge clock automaton whose shots fly out, stop, and run back along
  their path.
- **The Hollow Wick (Debt path):** a corrupted flame that copies your shots, including your items' shot changes.
- **Story screens (§2, §25):**
  - 4 intro panels, which you can skip.
  - Ending panels after each final boss: the Undertow, the Keeper and the Hollow Wick. The two later endings hint
    that the Lantern was put out on purpose.
  - Victory screen with the marks earned.
  - Placeholder art until Milestone 8.
- **Report:** `docs/milestone-7-report.md`.

## How I'll prove it

- **Tests:**
  - Migrations, using a version-1 save.
  - Export then import gives back exactly the same save (§30 acceptance).
  - Save-and-quit then Continue gives an identical game.
  - Each character's rules.
  - Every unlock can be earned, with a test per goal (§30 acceptance).
  - A brand-new save has only the first biome and 3 characters (§30 acceptance).
  - The Daily seed for a date is always the same (§30 acceptance).
  - Each Trial's rules, Hard's numbers, and the finale paths.
  - The existing input-replay test still passes (§30 acceptance).
- **Checks:**
  - `full-run` plays each character.
  - `room-check` adds the two new bosses.
  - `combo-check` runs as before.
- **Browser playtests** of the title, Settings (rebinding included), character select, the Journal, a Daily, each
  Trial and both new finales, with screenshots.

## Decisions I'm making unless you say otherwise

1. **Three steps (7a, 7b, 7c)**, each playable and checked, as above.
2. **The Pair (§22) isn't built.** §22 calls it a stretch goal. I'll leave room for it in the character data.
3. **New items: 12, for the two unlocks that say "+6 to the pools".** I'm asking you this on a card. §23's
   "Bargain items +6" and "Grace items +6" read as new items. With 43 items, a thorough run already reaches the
   Hollow Relic on floors 7–8 (Milestone 6 report), and locking items at the start would make that worse. So I'd
   add 6 Bargain and 6 Grace items, all original and data-driven like the others, and lock only the five existing
   items §23 names (Chalk Nub, Fuse Chain, Second Wick, Gear Reroller, Alcove Seal).
4. **The alternate finales come after the Undertow**, in the same arena. Once unlocked, a run that beats the
   Undertow with 3+ Grace and no Debt meets the Keeper of Hours, and one with 3+ Debt meets the Hollow Wick. Other
   runs end as now. That follows §16's example ("an ending path opens only to runs with 3+ Grace and no Debt").
5. **The Daily character is picked from all six characters**, locked or not. Everyone with the same date gets the
   same run, and it's a way to try a character early. A Daily is never Hard.
6. **The Daily time bonus** is 2 points for each second under 30 minutes. §24 doesn't give a number, so it goes
   in tuning.
7. **Mid-run saves from an older version** load if a migration covers them. Otherwise the game says the saved run
   can't continue and keeps a copy. Meta saves always migrate.
8. **For testing, the debug console gains `unlock <id|all>` and `meta reset`.** A fresh save locks most of the
   game, and you'll want to see all of it in the playable build.
9. **Fullscreen** uses the browser's fullscreen mode for now. The desktop wrapper comes in Milestone 8.
10. **Gilda's Bargain in gears:** if she can't pay the gears, she pays in wax containers like anyone else.
