# Milestone 8 report — Polish

**Play it:** https://claude.ai/artifact/36yy1BvmWTEiiGbjeUT5d9 (click the game once so it gets keyboard focus).
Locally: `npm install && npm run dev`, then open http://localhost:5173. The plan this followed is
[milestone-8-plan.md](milestone-8-plan.md).

This is the last milestone in PROMPT.md §30. Everything in its list is built except the desktop wrapper, which
§30 says not to add without asking (the notes are written; the choice is open). The milestone's acceptance is
yours: three full runs and a sign-off. "What to look for" at the end says where your runs would help most.

## What was built

### 8a: art

- All art is drawn in code at start-up (`src/art/`), at the sizes you picked: Wick and ordinary enemies 24 px,
  bosses larger, tiles and every hitbox unchanged.
- Six characters with idle, walk, shoot, hurt, death and hold-item frames; 14 ordinary enemies and 14 boss
  sprites with idle, move, tell, attack and death frames; shots, effects, item icons and costumes.
- Rooms have deeper walls and dirtier floors, and fights leave marks: splashes where enemies die, scorch where a
  flare goes off, fading over about 40 seconds.
- **Swapping in your own art is a file change.** The game loads any atlas listed in `public/atlas/manifest.json`
  and uses its frames in place of the drawn ones, by name. The debug command `atlas export` saves the drawn art
  as eight atlases (player, enemies, bosses, items, pickups, effects, ui, tiles) to start from. `ART_GUIDE.md`
  lists every frame name and size.

### 8b: sound, music and feel

- The synth (`src/audio/synth.ts`) was rewritten: every §28 sound, plus eleven that were missing (enemy hurt,
  the three pickup kinds, locked door, machine spin and payout, boss phase, secret wall, Alcove, menu back).
- Music: a step sequencer (`src/audio/music.ts`) plays ten tracks from `src/data/music.json`: title, four
  biomes, mini-boss, boss, finale, game over and victory. Biome tracks have a combat layer that comes in over
  0.5 s while enemies are alive and leaves over 2 s. Music drops 40% in the pause menu. The tracks are plain
  data and can be edited by hand.
- §29's table was checked row by row and the gaps built: shots that run out of range arc down and fizzle, the
  camera leans toward a boss on a phase change, a transformation spins Wick, flares flash, scorch marks last 10 s.

### 8c: tutorial

- "How to play" on the title screen. On a brand-new save it sits first in the menu once; after that it's above
  Journal.
- Six small rooms in a row: move, fight, flare (a marked rock with an ember heart inside), key and locked door,
  item, and a last fight with the trapdoor. Hints are drawn on the floor.
- It never counts: nothing is saved, recorded or unlocked, and a saved run is left alone. It has its own end
  screens (finished: Start a run / Again / Title; died: Try again / Skip it / Title).
- It is data: `src/data/tutorial.json` names the rooms, hints, pickups, item and locked door. There are no
  chance drops in it, so a stray key can't spoil the lock lesson.

### 8d: balance

See "Balance numbers" below. Seven bosses got more health. A new command, `npm run balance`, repeats the
measurement.

### 8e: performance, desktop notes, loose ends

- See "Performance" below. One hot spot was found and fixed (dark rooms).
- [desktop.md](desktop.md): what an app wrapper needs, Electron and Tauri side by side, the steps for each and a
  test checklist. Nothing was added to the project.
- Closing the tab or window in the middle of a run now keeps the run (it writes the same save as Save and quit).
  Before, only Save and quit did. I added it because a desktop app that loses a run on Alt+F4 would be a bug
  report waiting to happen.
- README brought up to date (it still described Milestone 4).

## Balance numbers

`npm run balance` has the room bot play 20 runs as Wick, floor 1 to the Undertow, taking every free item, and
sets the results beside §31. All 20 runs were won before and after.

**How to read the bot.** It never stops firing, never dodges, and its hearts refill. So its fight times are the
shortest a fight can be with that build, and its hits are a ceiling. To compare with §31 I assumed a person
lands about 65% of what the bot lands, so a person's fight takes about the bot's time ÷ 0.65. That number is my
guess. Your runs are the check on it.

| §31 measure                     | Target    | Before (bot)                   | After (bot)               | After, as a person (÷ 0.65) |
| ------------------------------- | --------- | ------------------------------ | ------------------------- | --------------------------- |
| Ordinary room                   | 8–25 s    | median 4.9 s                   | median 5.0 s              | about 8 s                   |
| Mini-bosses (floors 1, 3, 5, 7) | 30–60 s   | 19 s                           | 22 s                      | about 34 s                  |
| Main bosses (floors 2, 4, 6, 8) | 45–90 s   | 35 s                           | 38 s                      | about 58 s                  |
| Finale (the Undertow)           | 2–3 min   | 34 s                           | 80 s                      | about 2 min                 |
| Full run                        | 25–40 min | 23 min                         | 24 min                    | longer: see below           |
| Items held at the finale        | 12–18     | 13.0                           | 13.0                      | more with shops             |
| Starting DPS                    | ~9.5      | 9.45                           | 9.45                      |                             |
| End-of-run DPS                  | 60–150    | 14 on the stat sheet, 34 dealt | 14 on the sheet, 36 dealt |                             |

Boss by boss (bot seconds, average and range over 20 runs):

| Boss                                     | HP before | Time before   | HP after | Time after    |
| ---------------------------------------- | --------- | ------------- | -------- | ------------- |
| The Sexton (floor 1)                     | 180       | 20 (10–25)    | 200      | 22 (11–27)    |
| Matron Cistern (2)                       | 450       | 43 (24–63)    | 450      | 43 (24–63)    |
| Foreman Rivet (3)                        | 260       | 19 (10–37)    | 340      | 24 (12–45)    |
| The Gearwright (4)                       | 650       | 36 (13–76)    | 650      | 36 (13–76)    |
| The Margin Wraith (5)                    | 320       | 24 (7–109)    | 320      | 21 (7–45)     |
| The Bound Librarian (6)                  | 850       | 37 (12–69)    | 850      | 40 (14–68)    |
| Wickless (7)                             | 400       | 13 (7–26)     | 640      | 23 (9–48)     |
| The Glowmaw (8)                          | 1,100     | 23 (14–56)    | 1,700    | 34 (20–69)    |
| The Undertow (finale)                    | 2,000     | 34 (17–71)    | 4,800    | 80 (38–177)   |
| The Keeper of Hours (after the Undertow) | 1,200     | adds about 25 | 1,800    | adds about 40 |
| The Hollow Wick (after the Undertow)     | 1,000     | adds about 20 | 1,600    | adds about 30 |

What I changed and why:

- **Boss health** on the seven bosses above whose fights were shorter than their target even after the ÷ 0.65.
  This settles the question left open in Milestone 5. The Undertow changed most: after the rite it takes double
  damage, and a late build deals about 70 a second to it, so 2,000 HP lasted half a minute.
- The four bosses already inside their window were left alone.

What I left alone, and why:

- **Ordinary rooms.** The bot's median is 5 s, which reads as about 8 s for a person: the bottom edge of the
  target. Room times are flat from floor 1 to floor 8, which is what you want. I didn't make rooms tougher on
  bot numbers alone, because it would also make floor 1 harder for a new player. If rooms feel too quick to you,
  the lever is `floorScaling.roomBudget` in `tuning.json`.
- **End-of-run DPS.** §31 asks for 60–150. Damage × Fire Rate reaches 14 with 13 items; what the bot actually
  deals (extra shots, burn, familiars) is about 35 a second on floor 8. Reaching 60–150 would mean making the
  §12 items two to four times stronger and then raising every enemy's health to match. That is a redesign, not a
  tuning pass. §31's last line says boss health follows the builds players really have, so I tuned to those.
- **Damage per floor.** The bot can't measure it: it never dodges and takes 20–45 hits a floor. What hurt it
  most: the Undertow, Clock Sentinels, Lampjacks, Puddlejumpers, Wickless and the Hollow Choir.
- **Run length.** The bot's 24 minutes counts fighting, three seconds of walking per room and four per item. A
  person adds dodging, shops, secret hunting and reading, so I expect 30 minutes or a little more.

**The bot had been playing with half its items.** While building this I found the full-run bot was skipping most
treasure-room items (a kill's hit-stop swallowed the step it used to pick them up). That is fixed, and the
"before" column was measured after the fix, so before and after are comparable. Earlier milestone reports
understate the bot's builds. The bot also learned two things a person does without thinking: to move when its
shots stop landing (corkscrew shots clipping a shelf), and to hold a charged beam until it's lined up.

## Performance

§30's worst case: a Lantern Well room on floor 8 (dark), 8 enemies alive, a beam + split + homing build firing
without a break. No §12 item splits shots, so the split comes from a test item, as in the combination tests.

- **Simulation** (`npm run perf`): one step takes 0.04 ms on average, 99% under 0.25 ms, in a 16.7 ms frame. The
  same with a screen of sparks (prism + twin + split + homing + bounce + pierce, about 50 shots).
- **Whole frame in the browser**, same scene, 20 seconds: game code plus draw calls take about 1 ms a frame.
- **Hot spot fixed.** Dark rooms cut each light out of the shade in its own pass: with many shots on screen that
  was up to 96 framebuffer switches a frame. They now go in one batch. Old and new pictures of the same frame
  differ by at most 2 in 255 on any pixel.

| Scene (no graphics card, software rendering)       | Before                          | After            |
| -------------------------------------------------- | ------------------------------- | ---------------- |
| Worst case: beam + split + homing, 8 enemies, dark | 17.0 ms between frames (59 fps) | 16.7 ms (60 fps) |
| Same room, about 50 sparks                         | 20.5 ms (49 fps)                | 16.7 ms (60 fps) |
| 150 sparks in a ring, dark                         | 31.1 ms (32 fps)                | 16.7 ms (60 fps) |

**What this does and doesn't show.** The container has no graphics card, so the browser was drawing in software,
which is slower than any laptop's graphics chip. Holding 60 fps there is a strong sign for a mid-range laptop,
but it isn't a measurement on one. The F1 overlay in the playtest build shows fps and step time; a dark room
with a busy build is the place to look.

## Decisions made along the way

- Eight atlases, not the six the plan named: pickups and effects got their own so each file stays small.
- Flare screen shake went from 5 to 6 px, the value in §29's table.
- Pickups, doors, HUD icons and NPCs kept their earlier drawings; they already read well beside the new sprites.
- The tutorial's marked rock holds an ember heart, and its key lies off the straight path to the locked door, so
  the door is seen locked first.
- In the tutorial the pause menu says "Leave", since nothing is saved there.

## What I could not check

- **I can't hear.** Every sound and track is rendered offline and its level measured (run
  `await emberfallAudioCheck()` in the browser console of a playtest build), and nothing clips. Whether the
  tunes are any good is unheard. Each track is a few lines of notes in `music.json`, and sounds can be swapped.
- **No real graphics card and no Windows machine** (see Performance and desktop.md).
- **The bot is not a person.** The ÷ 0.65 is a guess until your runs say otherwise.

## Checks

- `npm run typecheck`, `npm run lint`: clean.
- `npm test`: 447 tests in 33 files (new this milestone: art, music, tutorial).
- `npm run gen-check` (10,000 floors per floor number), `npm run combo-check` (2,000 loadouts): clean.
- `npm run room-check`: 0 problems; every template, boss and finale path cleared by a bare Wick with the new
  boss health, and the tutorial's two fights.
- `npm run full-run`: 6 of 6 characters reach the ending.
- `npm run balance`: 20 of 20 runs won. `npm run perf`: inside its budget.
- Browser playtests with screenshots for each step: art and atlas round trip, music states, the whole tutorial
  with real key presses, dark-room drawing old against new, closing the page mid-run.

## Code review (after delivery)

Seven findings, all fixed:

1. **A saved run could be lost without the warning.** The tutorial's end screen went straight to choosing a
   flame, past the title's "lose the saved run?" step (and past the intro panels on a new save). Every way into
   a new run now goes through one function (`toCharacterSelect` in Story.ts), and with a saved run waiting the
   end screen offers the title, where Continue and New run are.
2. **Corpses and stains vanished when the room's picture was redrawn** (a rock, crate or urn breaking, a wall
   opening, the Alcove's door appearing after a boss). They now go only when Wick changes room.
3. **Dark rooms without WebGL.** The batched darkness from 8e painted the lights instead of cutting them out
   on Phaser's Canvas renderer. Canvas keeps the old one-erase-per-light drawing; WebGL keeps the batch.
4. **Finishing the tutorial played the game-over tune.** It now gets the title's tune.
5. **Flare Runner and the new boss health.** A flare always does 60, so the 8d boss health (9,950 in all, from
   6,210) fell hardest on the one Trial that can't shoot. Trials can now carry `bossHp` (a multiplier); Flare
   Runner has 0.6, which gives 5,970 in all. Not measured: the bot can't play that Trial.
6. **Trimmed or rotated atlas frames** of stand-alone pictures (items, pickups, tiles, UI) were placed as if
   untrimmed. They are now put back at their offset and turned back. ART_GUIDE.md says which packer settings
   are safe.
7. **The tutorial's floor writing named keyboard keys on a gamepad.** A lesson can carry `hintPad` lines, used
   when a gamepad is the device in hand as the room is drawn.

## What to look for in your three runs

1. **Boss lengths.** Roughly time one mini-boss, one main boss and the Undertow. Targets: 30–60 s, 45–90 s and
   2–3 minutes. If the Undertow drags or folds, tell me which; it's one number.
2. **Sound and music.** Anything that grates, any track that sounds wrong, and whether music sits at the right
   level under the effects.
3. **Room pace and damage.** Whether ordinary rooms feel too quick, and about how many hearts a floor costs you
   (§31: 1–2 on floors 1–4, 2–3 on floors 5–8).

## Still open

- **The Windows app:** Electron (my recommendation), Tauri, or leave it at the notes. See [desktop.md](desktop.md).
