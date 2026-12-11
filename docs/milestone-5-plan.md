# Milestone 5 plan — Content

The goal (§30): a full run from floor 1 to the Undertow, through all 4 biomes, with every enemy, boss and hazard
in the plan. This is the biggest milestone, so I'll deliver it in three playable steps. Each step ends with the
usual checks, an updated playable link and a short note. I'll keep going into the next step unless you say stop.

| Step | Floors                        | What you can play at the end                                                                                                                |
| ---- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| 5a   | 1–4: Belfry and Gearworks     | Champions, floor scaling, big rooms, Belfry and Gearworks hazards and enemies, the Sexton, Foreman Rivet, Matron Cistern and the Gearwright |
| 5b   | 5–8: Archive and Lantern Well | Archive and Well hazards and enemies, darkness lighting, the Margin Wraith, Wickless, the Bound Librarian and the Glowmaw                   |
| 5c   | Finale                        | The Undertow in the Great Lantern, the full-run checks, the ending, and the report                                                          |

## What gets built

**Enemies (§18)**, all 12. Drip, Puddlejumper and Bellhop exist. The 9 new ones are Gnat Gear, Rustcrawler,
Wick-Eater Moth, Inkblot, Clock Sentinel, Hollow Choir, Barnacle Cluster, Pressure Valve and Lampjack.

- New reusable AI behaviours in `src/systems/ai/`: `wander`, `dart` (erratic flying), `charge` (row/column),
  `burrow`, `circleDive`, `aimedShot`, `summon`, `explodeOnDeath`, `frontShield`, `phase` (through obstacles,
  fades in and out), `trail` and `keepDistance`. Every enemy is data in `enemies.json` that combines these.
- Every attack has the tell from the §18 table, and the existing test checks that each attack has one.

**Champions and scaling (§18).**

- The 8 traits: hardened, swift, volatile, splitting, shielded, leeching, shrouded and gilded. Each has a tint and
  a faint aura, and drops one extra pickup.
- Floor scaling from the §18 table: enemy HP, room budget and champion chance by floor. The numbers go in
  `tuning.json`.

**Floors and biomes (§2).**

- 8 floors plus the finale. The end-of-demo screen moves to after the Undertow.
- **Belfry:** dripping leaks that leave short puddles, and bells that ring when shot and show nearby secret
  walls. Water already exists.
- **Gearworks:** conveyor tiles that push, pistons (3 s cycle, 0.75 s hiss) and steam vents.
- **Archive:** ink pools (30% slow, and your shots leave a harmless ink trail for 3 s) and bookshelves (block
  shots, broken by flares).
- **Lantern Well:** darkness (below) and lanterns you light by shooting them.
- **Obstacles from §14:** crates, urns, oil barrels, marked rocks and spikes. Flight ignores spikes, conveyors
  and ink, as §6 says.

**Big rooms (§14).** 1×2, 2×1 and 2×2 rooms take several map cells and can have up to 8 doors. The camera
follows Wick inside them, and the minimap draws them at their size. Floor generation places them from floor 2,
and `gen-check` checks them too.

**Room templates.** 40 ordinary templates per biome (160 in all), with about 8 big ones per biome, plus the boss
arenas and the finale arena. A generator script makes them as ordinary Tiled files that you can open and edit.

**Bosses (§19).** The name card and HP bar already exist. New:

- A **phase system** in data: HP thresholds, and the attacks for each phase with their tells. Each phase change
  gives hit-stop, a flash and a 0.75 s pause in which the boss can't be hurt.
- Attacks are reusable where they can be (aimed volleys, rings, summons, charges). Attacks that only one boss has
  (the Gearwright's rail, the Librarian's lecterns, the page ring with one gap, the Glowmaw's lure, the rising
  water) get their own small files in `src/systems/ai/boss/`.
- **Mini-bosses:** the Sexton, Foreman Rivet, the Margin Wraith and Wickless, one per odd floor.
- **Main bosses:** Matron Cistern, the Gearwright, the Bound Librarian and the Glowmaw.
- **The Undertow:** waves with foam gaps, hands that rise from the water, the arena shrinking by 20%,
  whirlpools, and the scripted Lantern lighting with double damage after it.
- The placeholder Big Bellhop is retired.

**Darkness (§27).** A render-texture mask with soft light circles around:

- Wick (6 tiles).
- Lit lanterns.
- Glowing shots.
- Fungus.
- Fire effects.

The light radius is one number, so the Gloom omen can use it in Milestone 6.

## How I'll prove it

- **Tests:** enemy behaviours, champion traits, scaling, hazards, big-room generation and doors, boss phase
  changes, and the Undertow script.
- **No softlocks:** a test bot clears every room template in every biome at every difficulty with only the base
  character. The bot walks and shoots at the nearest enemy, with god mode on, because this test is about rooms
  that can't be cleared, not about difficulty. It runs as `npm run room-check`, like `gen-check`.
- **Bosses:** I'll play every boss in the browser with screenshots of each tell, and confirm that each phase
  change and attack happens.
- **A full run** with god mode off, as §30 asks.

## Decisions I'm making unless you say otherwise

1. **Three steps (5a, 5b, 5c)**, each playable and checked, as above.
2. **The 25–40 minute run length is an estimate.** I can't play like a person does. I'll time the bot clearing
   rooms, add boss times from DPS against boss HP, and check one real run of my own. The report will say how the
   estimate was made. Your own run is the real test.
3. **Boss HP follows the §19 numbers,** and §31 sets the target fight times. If a typical build at that floor
   (from the M4 items) takes far longer or shorter than the target, I'll tune HP in `bosses.json`, with the reason
   in the report.
4. **Obstacles from §14 come in this milestone** (crates, urns, barrels, marked rocks, spikes), because the
   templates need them.
5. **The room generator script goes in the repo** (`scripts/make-rooms.ts`) so it isn't lost again. It never
   overwrites a template file that already exists, so your Tiled edits are safe.
6. **Big rooms start on floor 2**, at most 2 per floor, and never as special rooms. Floor 1 stays simple.
7. **Not in this milestone,** because they belong to Milestone 6: omens (Gloom is only prepared for), Alcove
   doors, challenge, sacrifice, library, workshop, observatory and vault rooms, beggars, machines and lore notes.
   Bookshelves won't drop notes yet.
8. **No new items.** Lob, orbit, blade, fear and charm still have no item (as in Milestone 4).
9. **Hard mode's extra scaling** (§18) is in the tuning data, but stays off until modes come in Milestone 7.
