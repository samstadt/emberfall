# The Chandlery and the art pass

Steve picked four items from the enhancement list on 2026-12-12: run stats (see [run-stats.md](run-stats.md)), an
alternate floor path, an art pass and a Windows app. This page covers the alternate path and the art pass.

## The Chandlery: an alternate path off the Gearworks

Emberfall was a valley of candle-makers. The Chandlery is where the tower's candles were dipped, and it takes the
place of the Gearworks on floors 3 and 4 for a run that goes down into it.

**How you get there.** Once a save has beaten the Gearwright, floor 2's boss room opens a second hole beside the
trapdoor when Matron Cistern falls: a wax-sealed hatch with **CHANDLERY** written over it. The trapdoor still goes to
the Gearworks; the hatch goes to the Chandlery. After floor 4 both paths meet again in the Drowned Archive.
A save that had already beaten the Gearwright before this update gets the hatch on its next run (new runs now
open any unlock whose goal the save has already met).

**What's down there.**

| Who                                       | What it does                                                                                                                                                                        |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Waxling                                   | A melted candle that drags itself toward you and leaves soft wax that slows you (like Inkblot ink).                                                                                 |
| Taper                                     | A thin candle in a dish, fixed in place, that spits a three-shot fan from its cold blue flame.                                                                                      |
| Dipper                                    | A walking dipping rack. It hops, and each landing throws a ring of six slow drops.                                                                                                  |
| Snuffer                                   | A sooty candle snuffer. It lines up with you and rushes.                                                                                                                            |
| Wick-Eater Moth                           | The Belfry's moth: moths come to candles.                                                                                                                                           |
| **Old Snuff** (floor 3 mini-boss, 400 HP) | Charges, calls Waxlings; below half health it also fires spinning rings.                                                                                                            |
| **The Chandler** (floor 4 boss, 900 HP)   | Walks slowly, leaving wax, firing fans and setting out Tapers. Two-thirds down she sweeps arcs and fires fast bursts; one-third down she speeds up, fires rings and calls Waxlings. |

Rooms: 40 generated Chandlery rooms (wax puddles, crates of candles, wax pots, tallow vats, dipping lines) and its
own boss arena. Music: a new track, "Tallow and Wick". Wax trails and wax puddles are drawn pale, not ink-dark.

Completion marks are unchanged: the Chandler doesn't give the Gearwright's mark.

**How it's built.** `biomes.json` entries can say `"branchOf": "gearworks"`; such a biome shares its main biome's
floors. `World.branches` lists the paths a run took (it's saved with the run), and
`biomeForFloor(data, floor, branches)` / `World.biomeAt()` pick the right biome. The hatch is `Room.hatch`, placed by
`World.findHatch` three or four tiles beside the trapdoor (`tuning.rooms.hatchOffsets`). The unlock is `chandlery`
in `unlocks.json` (`biome:chandlery`).

**Checks.** `tests/branch.test.ts` (7 tests). `gen-check` builds Chandlery floors too (10,000 each, 0 invalid).
`room-check` plays every Chandlery room and both bosses. `full-run` now takes the hatch on every other run.

Bot numbers (the bot never dodges): Chandlery rooms 11.5 s and 3.7 hits on floor 3, 15.6 s and 5.3 hits on floor 4
(Gearworks: 13.9 s / 5.0 and 18.4 s / 7.3). Old Snuff took 69 s at 460 HP (Foreman Rivet 57 s) and the Chandler 133 s
at 1,000 HP (Gearwright 115 s), so they were trimmed to 400 and 900: now 60 s and 120 s. Full runs through the
Chandlery took 20 to 27 bot minutes, the same as through the Gearworks.

**Found on the way.** About one Doubled Floor 5 in 2,500 couldn't fit its rooms and the floor generator gave up
(the run would have crashed). It now drops one room at a time and tries again (`tuning.floorGen.maxShrinks`).
Floors that already fit come out exactly as before.

## Art pass

Aimed at the look Steve asked for: grimy, warm rooms and chunky, hand-inked shapes. Everything is still drawn in
code and can be replaced by files through the atlas pipeline (ART_GUIDE.md).

- **Floors** are laid as flagstones of mixed sizes (1×1, 2×1, 1×2 and 2×2 tiles) with seams only between slabs,
  uneven washed-out mortar, a lit top edge and a dark lower edge per slab, and a slight tone change slab to slab.
  The floor no longer reads as a grid.
- **Grime**: lumpy stains in each biome's own dirt colour (moss, rust, ink, wax) with flecks around them, on top of
  the old dark stains.
- **Walls** are inked where they meet the floor (a dark line all round) and the far wall throws a deeper shadow.
- **Rocks** are lumpy three-part boulders with a lit top, dark underside, a crack and chips.
- **Sprites**: enemies, bosses and item icons get cartoon shading before their outline: a darker lower-right edge
  and a lit upper-left rim, so flat shapes read as round. The flames (the characters) keep their glow.
- The Belfry's stone is a little warmer.

No simulation file changed for the art, so play is identical.
