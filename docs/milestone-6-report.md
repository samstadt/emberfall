# Milestone 6 report — Systems

**Play it:** https://claude.ai/artifact/36yy1BvmWTEiiGbjeUT5d9 (click the game once so it gets keyboard focus).
Locally: `npm install && npm run dev`, then open http://localhost:5173. The plan this followed is
[milestone-6-plan.md](milestone-6-plan.md). Every decision listed there was kept; the few details settled along
the way are under "Decisions" below.

A run now has consumables, every special room, beggars and machines, Alcoves, omens and the two extra-life items.
It was built in three playable steps (6a, 6b, 6c).

## What was built

### 6a: consumables

- **`src/data/consumables.json`:** 12 tinctures, 10 clock cards and 12 charms, with their effects in
  `src/systems/consumables.ts`.
- **Tinctures** get random bottle colours per seed (the same seed gives the same colours). A bottle shows "?" until
  that colour has been drunk once. Bad tinctures can't end a run.
- **Clock cards:** the four teleport cards only work in a cleared room. Otherwise the card stays in your hand and
  "not now" shows.
- **Charms:** one slot. Picking up a new charm drops the old one. Chalk Nub draws a chalk X on cracked walls.
- **Slots** sit at the bottom right of the HUD. Q uses a consumable and Left Ctrl swaps when there are two. The
  hint bar is now "SPACE ITEM Q USE ESC PAUSE HOLD R RESTART" so it clears the slots.
- **Drops:** room clears can drop tinctures and cards. Locked chests have a 10% charm chance. Shops stock a charm
  35% of the time. Blueprint is back in the treasure and shop pools.

### 6b: special rooms, beggars and machines

- **Challenge:** the door is barred unless Wick's wax hearts are full. Inside are 2 waves (floors 2–4) or 3 waves
  (floors 5–7), bought from the floor's enemy budget when the floor is made, and then a Treasure-pool item.
- **Sacrifice:** a spike altar. Each touch costs half a heart, and the rewards rise up the §15 ladder. From the 7th
  touch on, there's a 25% chance it takes you to the boss room. It can't kill you.
- **Library** (Book pool), **Observatory** (Star pool; 1% chance, +15% per floor whose treasure room you skipped,
  60% at most, reset on entry), **Workshop** (Tinker and Gear Press), and **Vault** (4–6 locked chests).
- **Lore notes:** 12 original keeper notes (`src/data/lore.json`) can turn up in secret rooms. They are kept in
  the run state for the Milestone 7 Journal.
- **Beggars** (Tinker, Waxmonger, Keyfinder, Flarewright, Lampwright) and **machines** (Gear Press, Wax Font,
  Fortune Clock, Shell Swap) are data in `src/data/npcs.json`, with their code in `src/systems/fixtures.ts`.
  - Bump one to pay it. Payouts use their own seeded stream.
  - A flare kills a beggar, which drops nothing and takes 10% off the Alcove chance.
  - A flare breaks a machine for a small reward.
  - They appear in secret rooms, in workshops, and in 5% of ordinary rooms from floor 2.
- **Pools filled** from the existing items: Bargain, Grace, Book, Star and Beggar.

### 6c: Alcoves, omens and extra lives

- **Alcoves (§16):** after the boss on floors 2–8, an Alcove door may open in the boss room
  (`src/systems/alcoves.ts`).
  - The chance follows §16: 25% base, +15% per earlier floor without an Alcove, +20% for a hitless boss and +10%
    for a hitless floor. Alcove Seal adds 20% and Tarnished Bell adds 8%. A killed beggar takes 10% off. The
    chance is capped at 85%.
  - The chance shows under the stats with a small lantern icon, and a test checks that the HUD number matches the
    roll.
  - Inside is a **Bargain** pedestal, which costs wax containers, or 3 ember hearts for each container, with
    candles and a "-1 HEART" label. Beside it is a free **Grace** pedestal under a pale light. Taking one makes the
    other crumble.
  - The game refuses a Bargain that would leave Wick with no health.
  - Debt and Grace are counted in the run state. Shooting the Grace light twice is the 1% easter egg.
  - Alcove Seal is back in the pools.
- **Omens (§17):** 6 omens in `src/data/omens.json`, with their code in `src/systems/omens.ts`. Each of floors 2–8
  has a 20% chance of one. The omen's icon and name sit under the minimap, it replaces the whisper on the floor
  card, and it is listed on the pause screen.
  - **Gloom** makes any biome dark. Wick's light reaches 5 tiles (3.5 in the Lantern Well).
  - **Fog of Hours** hides the minimap.
  - **Doubled Floor** (odd floors only) has about 1.6× the rooms. Its boss room holds the floor's boss and then
    the next floor's boss, each with a reward, and the trapdoor skips a floor.
  - **Veiled Wax** shows the hearts as "?".
  - **Shuffled Hands** shows the items on pedestals as "?".
  - **Restless Doors** gives a door a 15% chance to lead to a random room next door. It never leads into the boss
    room or an unopened locked or secret room, and never out of an uncleared room.
- **Extra lives (§12):**
  - **Second Wick** (Q3: Treasure, Secret and Grace pools) brings Wick back in the previous room with 2 wax hearts.
  - **Spare Ember** (Q2: Secret and Bargain pools) brings Wick back where he fell with 1 ember heart and deals 50
    damage to every enemy in the room.
  - Each is used up when it fires.

## Checks

| Check                              | Result                                                                                                                                                   |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npx tsc --noEmit`, `npm run lint` | clean                                                                                                                                                    |
| `npm test`                         | 367 tests in 25 files, all pass (M5 ended at 305). New: consumables 23, special rooms 23, Alcoves/omens/extra lives 16                                   |
| `npm run gen-check`                | 10,000 floors each, 0 invalid. Doubled floors 3, 5 and 7 are checked too (2,500 each, 0 invalid, 27.6–37 rooms)                                          |
| `npm run room-check`               | 0 problems. Every challenge room was won on floors 2–7 (10–67 s on average, slowest on floor 7)                                                          |
| `npm run combo-check`              | 2,000 random 5-item loadouts, each with a random charm and a consumable used every 2.5 s: 0 failed                                                       |
| `npm run full-run`                 | 5/5 runs won, about 29 min a run (26–31). One run had a Doubled Floor and went from floor 3 straight to 5                                                |
| Browser playtests                  | Workshop, every beggar and machine, the cups, the altar, challenge waves, lore, the Alcove (both pedestals, crumble, light), each omen, both extra lives |

Special rooms per floor (gen-check, 10,000 seeds):

| Room        | How often a floor has one (floors 2–7)        |
| ----------- | --------------------------------------------- |
| Challenge   | about 25%                                     |
| Sacrifice   | about 15%                                     |
| Library     | about 11–12%                                  |
| Workshop    | about 10% (floors 3–7)                        |
| Vault       | about 8% (floors 3–7)                         |
| Observatory | about 1% (rises when you skip treasure rooms) |

## The Hollow Relic: how often pools run dry

The plan promised to measure this. `full-run` now looks into **every** room on every floor, secret rooms and
Alcoves included, so it sees more pedestals than a person usually would. That makes this an upper bound.

- Across 5 runs it saw 217 item pedestals, about 43 a run. The game has 43 items, and an item seen once leaves
  every pool, so a thorough run uses up the whole list around floors 7–8.
- 10 of the 217 pedestals were Hollow Relics, in 3 of the 5 runs. All of them were on floors 7 and 8: boss rooms
  (4), deep secret and secret rooms (4) and Alcoves (2).
- So a careful player who opens every room will sometimes get a Hollow Relic from the floor 8 boss.

This is what I expected, and I didn't add items to fix it (decision 2 in the plan). The Milestone 7 unlocks
(§23) add items, which pushes this later. If you'd rather fix it sooner, one option is to let items that were
seen but not taken go back into the pools after a floor or two.

## What to try

- Beat a boss on floor 2 or later and look for the Alcove door. Before the fight, the chance is under the stats.
- In the Alcove, shoot the light over the Grace pedestal. Then take one pedestal and watch the other crumble.
- `omen gloom` then `floor 3`. Try the other omens the same way (`omen off` turns them off).
- `give second_wick` or `give spare_ember`, then let something kill you.
- `special challenge` then `room challenge` for the waves. `npc shell_swap` gives you the cup game.

## Decisions (kept or changed)

- **Kept:** three steps; no new items beyond Second Wick and Spare Ember; Gloom works on any biome; a Doubled
  Floor has one floor's special rooms and both bosses' rewards; Shell Swap pays 3 gears or a pickup; Restock isn't
  built; characters, the Journal and saves stay in Milestone 7.
- **Fixtures aren't solid.** You bump a beggar or machine to use it, and it then waits a moment before it can be
  used again. Arriving in a room on top of one doesn't count until you step off.
- **A beggar's item** stays on its pedestal until you step off and back on, so it isn't grabbed by accident.
- **The sacrifice altar's "Alcove pool" reward** uses the Bargain pool, which is the Alcove pool that holds strong
  items.
- **The Fortune Clock** points to an unfound secret room 60% of the time. Otherwise it gives a whisper.
- **Altar rewards appear one tile below the altar**, so they don't cover it.
- **The challenge wave list is indexed by floor** (`tuning.specialRooms.challengeWaves`), with 0 on floors 1, 8
  and 9.
- **Lore lines are at most 66 characters**, and banner lines wrap at 56.
- **After a Doubled Floor's second boss** the Alcove rolls as usual.

## Known issues and tuning notes

- The Hollow Relic shows up late in runs that see everything (see above).
- Challenge rooms on floor 7 take the bot about a minute. That's fine for an optional room, but it is the
  longest fight outside a boss.
- The Grace light stays the same after it is shot, with no visual change. The 1% easter egg is meant to stay a
  secret, so I left it quiet.
- Doubled floors 5 and 7 have about 37 rooms. With Fog of Hours (no minimap) on top, that would be a long floor.
  Two omens can't happen on one floor, so this can't occur today.

## Tuning values I guessed (all in `src/data/tuning.json`)

- `specialRooms`: challenge wave difficulty and the 0.75 s gap between waves; the sacrifice teleport chance of 25%.
- `npcs`: the 5% chance of a beggar or machine in an ordinary room; the 40% machine share; the use cooldown of
  0.33 s; the cup game's timings.
- `alcoves`: the 2.5-tile gap between the pedestals; the Grace light's position and size.
- `omens`: the 20% chance a floor has an omen; Restless Doors at 15%; Doubled Floor at 1.6× the rooms.
- `extraLives`: 2 s of safety after coming back.

## Debug commands (new in this milestone)

Open the console with the backtick key.

- `tincture <id>`, `card <id>`, `charm <id>`: give a consumable.
- `npc <id|altar>`: a beggar, machine or altar beside you.
- `special <roomType>`: start the floor again with that special room on it.
- `room <type>`: jump to the first room of that type (also `room alcove`).
- `omen <id|off>`: that omen on the next floors (`floor N` starts one with it).
- `alcove`: open an Alcove off the boss room (stand in the boss room).

## Code review fixes (2026-12-11)

1. **Second Wick on a Doubled Floor:** coming back after dying to the second boss now brings the second boss again,
   not the first. There's no second reward for the first boss, and no way to skip the second one.
2. **Doubled Floor rewards:** the second boss's item stands beside the first one's instead of on top of it. Room
   rewards now go on a free spot (`tuning.rooms.pedestalSpacingTiles`).
3. **Fog of Hours** hides the big map (held map key) as well as the minimap.
4. **Sacrifice altar:** each item reward gets its own spot, so a 4th no longer covers the 1st.
5. **Bargain label:** shows the price as Wick would pay it, such as "-1 HEART -3 EMBER" or "-3 EMBER".
6. **Spare Ember** always leaves Wick an ember heart. If every heart slot is taken, the last empty heart gives up
   its slot for it.
7. **Into tuning:** the Fortune Clock's hint chance (`npcs.fortuneHintChance`, 60%) and Second Wick's fallback
   ember (`extraLives.secondWickFallbackEmberHalves`).

Each has a test (372 tests in all). Lint, room-check, full-run and combo-check pass again.
