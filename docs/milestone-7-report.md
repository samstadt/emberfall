# Milestone 7 report — Progression and modes

**Play it:** https://claude.ai/artifact/36yy1BvmWTEiiGbjeUT5d9 (click the game once so it gets keyboard focus).
Locally: `npm install && npm run dev`, then open http://localhost:5173. The plan this followed is
[milestone-7-plan.md](milestone-7-plan.md). Every decision listed there was kept; the details settled along the
way are under "Decisions" below.

The game now lasts between runs. There are saves, a title screen, Settings, six characters, 30 unlocks, a Journal,
Hard mode, seeded runs, the Daily Run, five Trials, two alternate finales and the story panels. It was built in
three playable steps (7a, 7b, 7c).

## What was built

### 7a: saves and screens

- **Saves** (`src/core/save.ts`): three records in the browser's storage, each with a version number and
  migrations: settings, progress (unlocks, marks, Journal, history, totals) and the run in progress. A record that
  can't be read is kept as a backup and the game starts fresh. Settings → Data exports the save to a file and
  imports it back.
- **Save and quit:** the run is saved as Wick entered the room he's in. Continue on the title screen picks it up
  there. One save gives one Continue.
- **Title:** logo, a flickering Wick, Continue, New run, Daily run, Trials, Journal, Settings (and Quit in the
  desktop build).
- **Settings:** Audio, Video (scale, fullscreen, screen shake, reduce flashes), Gameplay (damage numbers, stats,
  Alcove chance, thick enemy-shot outlines), Controls (rebind keys and pad buttons; a key already in use swaps
  places) and Data.
- **Pause:** your items (pick one to read it) and Resume, Settings, Save and quit.
- **Game over:** what put the flame out, the floor, time, items held and new unlocks. New run, Choose, Title. R or
  Start is still an instant restart.
- **History:** the last 50 runs, with their seeds, in the Journal.

### 7b: characters, unlocks and the Journal

- **Six characters** (`src/data/characters.json`): Wick, Tallow, Spark, Soot, Gilda and Ghostlight. Their rules
  are data (`CHARACTER_RULES`): flight, no wax, soot only, flares that don't hurt them, and so on. The Pair isn't
  built (§22 calls it a stretch goal).
- **Character select:** locked characters show as silhouettes with the hint for how to open them. Down goes to
  Normal/Hard (once Hard is open) and the seed.
- **30 unlocks** (`src/data/unlocks.json`), each with its goal and what it opens. A brand-new save has the
  Belfry and three characters. Going down into a locked biome ends the run with "The way down is blocked".
  New unlocks show one at a time on parchment at the end of a run.
- **12 new items** for the two "+6 to the pools" unlocks: 6 Bargain and 6 Grace items (your choice on the card).
- **Completion marks:** nine per character (four main bosses, the Undertow, both alternate finales, a Hard clear
  and a Daily clear). All nine give that character a second flame colour.
- **Journal:** Relics, Bestiary, Lore, Characters (the mark boxes), History (with a detail view and copy seed) and
  Stats.

### 7c: modes, alternate finales and story

- **Hard:** enemies ×1.2 HP, rooms buy ×1.15 the enemies, +5% champions, 10% fewer pickups, shops 20% dearer and
  an Alcove base chance of 15%. It's a toggle on character select once the Undertow has been beaten. A Hard clear
  earns the Hard mark. The numbers are in `tuning.floorScaling` and `tuning.modes`.
- **Seeded runs:** type a seed on character select. They go in the history but don't count toward unlocks. A
  seeded run can also be on Hard.
- **Daily Run** (`src/meta/daily.ts`, `src/scenes/Daily.ts`):
  - The seed is the UTC date, so everyone gets the same tower that day. The character is picked from all six by
    the date, locked or not.
  - The first try counts. Its line goes in the table the moment it starts, so quitting or restarting can't buy a
    second first try. Later tries are practice. They show a score but don't go in the table or count toward
    unlocks.
  - Score = floors × 1,000 + bosses × 500 + gears picked up × 10 + time bonus − half hearts lost × 50, never below 0. The time bonus is 2 points a second under 30 minutes, and only for a run that wins.
  - The table of past Dailies (best one highlighted) opens with the "Finish a Daily Run" unlock.
  - A Daily is never Hard.
- **Trials** (`src/data/trials.json`, `src/scenes/Trials.ts`): each one is data, with a character, starting hearts,
  items and flares, an omen and rule switches. All five are played as Wick.
  - **Dark Hours:** Gloom on every floor.
  - **Glass Flame:** one ember heart, no wax, and Smolder.
  - **Penniless:** no gears come out of anything.
  - **Clockwork Only:** only Clockwork items come out of pools; when they're gone, the Hollow Relic.
  - **Flare Runner:** Wick can't shoot, and starts with 99 flares and Fuse Chain.
  - Winning one opens its charm. The Trials screen shows which ones you've won.
- **The alternate finales** come after the Undertow, in the same arena. Once the save has opened the path, a run
  with 3+ Grace and no Debt meets the Keeper of Hours, and a run with 3+ Debt meets the Hollow Wick. Other runs
  end as before.
  - **The Keeper of Hours** (1,200 HP): a huge, anchored clock. Its shots fly out, stop and hang in the air, pulse,
    then run back along their own path to it. Rings that turn a little each time, aimed fans, and a clock-hand
    sweep. Each phase is faster.
  - **The Hollow Wick** (1,000 HP): a corrupted flame that chases you and fires your own volley back. It copies
    your shot count, spread, size, homing, bounces and spectral flight, as often as you can fire (slowed down). In
    its last phase it adds a spiral ring.
  - Both are in `src/data/bosses.json`, with their new attacks in `src/systems/ai/boss/finales.ts`.
- **Story** (`src/data/story.json`, `src/scenes/Story.ts`):
  - **Intro:** four panels before your first run. Enter goes on, Esc skips.
  - **Endings:** three panels after the Undertow, and four after each alternate finale. The later two say the
    Lantern was put out on purpose: the Keeper kept a ledger of the hour it went dark, and the Hollow Wick carried
    the snuffer.
  - The pictures are placeholders drawn with shapes until Milestone 8.
- **Victory screen:** the ending's title, the character's nine mark boxes with the new ones blinking, then the
  usual summary. A Daily shows its score there.

## How it was checked

- **Tests:** 419 pass, 15 of them new in 7c (`tests/modes.test.ts`):
  - Hard's numbers, and that a Hard floor buys more enemies and champions.
  - Each Trial's rules.
  - The Daily seed and character for a date, the score formula, and first try versus practice.
  - Both finale paths, the cases where neither comes, the Keeper's shots coming back to where they started, and
    the Hollow Wick copying the volley.
- Earlier in the milestone: migrations from a version-1 save, export then import giving back the same save, save
  and quit then Continue giving an identical game, every character's rules, every unlock's goal, and a fresh save
  having only the first biome and three characters. The input-replay test still passes.
- **Checks:**
  - `gen-check`: 0 invalid floors.
  - `combo-check`: 2,000 loadouts, 0 failed.
  - `room-check`: 0 problems, now with the Keeper and the Hollow Wick after the Undertow.
  - `full-run`: now one run per character, 6 of 6 won, about 23–36 minutes each (estimated).
- **Browser playtests** (screenshots checked):
  - The intro on a first new run.
  - The Daily screen, a Daily run and its score on game over. Then the table, and Practice on the second visit.
  - The Trials screen and Flare Runner (99 flares, Fuse Chain, no shots).
  - The Keeper's fight in two phases, its ending panels and the victory screen.
  - The Hollow Wick's fight and ending.
  - The Hard toggle, and a Hard run's numbers.

## The test bot learned about the new characters

`full-run` playing every character showed four gaps in the bot, not the game. The bot (`scripts/room-harness.ts`)
now:

- tops up ember and soot hearts for characters with no wax,
- paths over pits when Wick can fly,
- doesn't count on breaking crates when his shots are spectral,
- lets go of a charged beam,
- lines up closer to the middle of a tile, so a big shot doesn't clip a rock,
- and sticks with one enemy, rather than turning back and forth between two about as far away.

It also found one real problem. When Wick arrives in a room without a door (a debug jump, the start room, a
teleport card), he's put on the open floor nearest the middle. In one archive room that was a pocket walled in by
rocks and crates, and Ghostlight can't shoot crates. He's now put on the nearest floor that can be walked to from
a door.

## What to try

- A fresh save: New run plays the intro. `meta reset` in the console starts the save over.
- `unlock all` opens everything for this save (new runs see it).
- Title → Daily run. Then Title → Daily run again for Practice.
- Title → Trials → Flare Runner (hold E for flares).
- `path keeper` then `floor 9` for the Keeper of Hours after the Undertow. `path hollow` for the Hollow Wick.
- Character select → Down → Left/Right for Hard (once the Undertow has been beaten, or after `unlock all`).

## Decisions (kept or changed)

- **Kept:** three steps; the Pair not built; 12 new items; the alternate finales after the Undertow in the same
  arena; the Daily character from all six; the Daily time bonus in tuning; old mid-run saves load only if a
  migration covers them; `unlock` and `meta reset` in the console; browser fullscreen for now; Gilda pays a
  Bargain in gears when she can.
- **Trials are all played as Wick.** That keeps each Trial the same test every time. The character is a field in
  `trials.json`, so it's easy to change.
- **Glass Flame** starts with no wax, but wax containers can still be found. A Trial with no way to heal at all
  felt like a coin toss.
- **A Daily's first try** is written into the table as it starts.
- **Practice and seeded runs** don't count toward unlocks, because their tower is known in advance. They still go in
  the history and fill the Journal.
- **The Daily table** is on the Daily Run screen, not in the Journal (the unlock's text says so).
- **The time bonus** only counts for a won Daily.
- **The bosses' HP aren't scaled on Hard**, the same as on every floor (§19's numbers are fixed). Hard's ×1.2
  applies to room enemies.
- **The Keeper of Hours and the Hollow Wick** have 1,200 and 1,000 HP. §19 doesn't give numbers. They come right
  after a 2,000 HP fight, so I kept them shorter.
- **The Hollow Wick's shots** hurt like any enemy shot, not with Wick's damage. Copying his damage too would make
  a strong build lose to itself.

## Known issues and tuning notes

- **The new finales are long for a bot with few items.** In `room-check` (no items) the Undertow plus the Keeper
  takes about 5.5 minutes and the Undertow plus the Hollow Wick about 5. With a real run's items it's shorter, but
  it's worth trying yourself before tuning.
- **Hollow Relics:** with everything unlocked, 2 of the 6 full runs reached the Hollow Relic on floors 7–8 (11 of
  266 pedestals). Gilda's extra shop slot shows more items, so her run used the pools up sooner. A new save, with
  items still locked, runs out earlier. The option from the Milestone 6 report still stands: let items that were
  seen but not taken go back into the pools.
- **Gilda's full run** is the slowest (about 38 minutes). She found few items early, so the bot's fights were
  long.
- **A saved run during an alternate finale** picks up at the Undertow again, because saves are taken as Wick
  enters a room.
- **Placeholder art:** the two new bosses are shapes with labels, and the story pictures are simple shapes.
  Milestone 8 is the art pass.

## Tuning values I guessed (all in `src/data/tuning.json`)

- `modes`: Hard's 0.9 pickups, 1.2 shop prices and 15% Alcove base (all from §24); the Daily's 1,000 / 500 / 10 /
  50 and 2 points a second under 1,800 s.
- `finale`: 3 Grace for the Keeper and 3 Debt for the Hollow Wick (§16's example), and how fast the Hollow Wick's
  homing copies turn (0.03 radians a step).
- In `bosses.json`: the Keeper's 70-step flight out, 30–40 steps held and the same steps back; the Hollow Wick's
  1.6–2.2× Wick's fire delay, in bursts of 3–4.

## Debug commands (new in this milestone)

Open the console with the backtick key.

- `meta` shows the save's totals; `meta reset` starts it over.
- `unlock <id|all|list>`: open one unlock or all of them.
- `path <keeper|hollow|none|auto>`: which finale follows the Undertow (`floor 9` to go there).

## Code review fixes

Steve picked "Fix all 4":

1. Second Wick during the Keeper of Hours or the Hollow Wick brought back the Undertow, and beating it gave that
   ending without the last boss. Now the boss Wick fell to is the one waiting (and the finale path is saved with
   the run).
2. A Daily now has nothing locked, so it really is the same tower for everyone. Trials show as locked until the
   finale is open, since each is won at the Great Lantern.
3. A Daily played with debug commands keeps its line in the table at 0.
4. A Keeper's shot slowed by the Clockheart's bubble now runs back exactly as far as it went out.

422 tests; room-check 0 problems; full-run 6 of 6 won; combo-check 0 failed.
