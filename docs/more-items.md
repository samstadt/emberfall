# More items and a balance pass

Done after Milestone 8, at Steve's request ("do 1 and 3" from the list of enhancements): 34 new items, and health
numbers retuned so fights last as long as they did before the items made Wick stronger.

No new dependency, no new system. Every new item is data in `src/data/items.json` on the item engine that already
existed; six small hook effects and two active effects were added for the ones that needed them.

## The 34 new items

The game now has 89 items (55 before). None of the new ones is locked.

| Kind              | Items                                                                                                                                      |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Stats (11)        | Whetstone, Tinder Bundle, Iron Filings, Double Wick, Forge Heart, Red Tallow, Storm Glass, Clock Oil, Heavy Taper, Ember Jar, Feather Wick |
| Weapons (3)       | Mortar Cup (lob), Halo Ring (orbit), Candle Knife (blade)                                                                                  |
| Shot changes (10) | Splinter Wax, Storm Coil, Returning Ember, Wisp Oil, Quick Fuse, Tar Brand, Warning Bell, Honeyed Wick, Tidal Charm, Drip Stone            |
| Triggers (7)      | Death Knell, Moth Lamp, Kindling Purse, Grudge Coal, Proud Flame, Flare Pouch, Burning Soles                                               |
| Actives (3)       | Thunder Sheet (stun and hurt every enemy), Tinderbox (a flare that costs none), Wax Ladle (mend a wax heart)                               |

What each does is in its `description` in `items.json`, which is the text the game shows.

Why these: the lob, orbit and blade weapons were built in Milestone 4, but no item gave them (only Smolder's beam
could be found), so every run fired sparks or a beam; and the smaller sets (bell, moth, water) had barely more items
than a transformation needs. Sets now:
clockwork 10, soot 9, bell 6, moth 6, water 5. Pools now: treasure 75, shop 46, secret 23, bargain 23, grace 22,
boss 21, beggar 15, star 14, book 13, chest 7.

One side effect worth having: across six full runs that look into every room, no pedestal came up as a Hollow Relic
(4 of 222 before). There are now enough items that a thorough run no longer empties the pools.

New code for them:

- Hook effects (`src/systems/combat/effects.ts`): `gearOnKill`, `mothOnKill`, `knell`, `hurtBlast`, `flareOnClear`,
  `fireTrail`.
- Active effects (`src/systems/combat/actives.ts`): `heal`, `freeFlare`.
- `statsWhen` gained a second condition, `unhurt` (Proud Flame), beside `lowHealth`.
- 34 icons in `src/art/sprites/items.ts`. Like every sprite they can be replaced by a file in an atlas.

## Game fixes found on the way

The bot plays whole runs with whatever it picks up, so the new weapon items put weapons in front of rooms they had
never met. Three things turned out to be wrong in the game, not the bot:

1. **A blade could not break anything.** It flew over crates and urns without touching them, so a crate in a doorway
   stayed there, and bells and lanterns could not be struck. A blade now strikes what a spark would, once on the way
   out and once on the way back.
2. **A lobbed shot could not break anything either**, and sailed over crates. Crates, urns and barrels now stop it,
   and its blast strikes the ones inside it.
3. **Orbit shots could not hit a crate beside Wick**: they launch from 1.5 tiles out, already past it. While circling
   they now strike what they sweep over, as a blade does.

And one that came from the balance change below:

4. **What a summoner makes no longer grows with the floor.** With enemy health scaled higher, two Barnacle Clusters
   on floor 3 made Drips faster than a Wick with no items could clear them, so that room could not be won without
   going for the Clusters first. Summoned enemies (and what they split into) now keep their listed health; the
   summoner itself still scales. Anything listed with 1 health (the Margin Wraith's decoys) is never scaled, so it
   still falls to one hit on every floor.

## Balance

Measured the same way as in Milestone 8: `npm run balance`, 20 bot runs as Wick, set beside the §31 targets. The bot
never dodges and never misses a chance to fire, so its fights are shorter than a person's. I read a person's time as
bot time ÷ 0.65. That is still a guess: it has not been checked against real runs yet.

| Measure (bot seconds)    | Milestone 8 | New items, old health | Now        | Now, as a person (÷ 0.65)  | §31 target |
| ------------------------ | ----------- | --------------------- | ---------- | -------------------------- | ---------- |
| Ordinary room, median    | 5.0         | 3.6                   | 5.7        | 9                          | 8–25       |
| Mini-boss                | 22          | 16                    | 25         | 38                         | 30–60      |
| Main boss                | 38          | 26                    | 46         | 71                         | 45–90      |
| Finale                   | 80          | 47                    | 110        | 169                        | 120–180    |
| Full run                 | 24 min      | 20 min                | 28 min     | (walking is already in it) | 25–40 min  |
| Items held at the finale | 13.0        | 14.4                  | 14.5       |                            | 12–18      |
| Sheet DPS at the end     | 14          | 35                    | 32 (21–51) |                            | 60–150     |
| Runs won                 | 20 of 20    | 20 of 20              | 20 of 20   |                            |            |

The new items made Wick stronger (on floor 8 he dealt about 36 damage a second before and 51 after), and every
fight shorter. The health numbers
below put the lengths back, and a little past where Milestone 8 left them, so each one lands inside its target when
read as a person's time.

Sheet DPS is still under the §31 target. As Milestone 8 found, that target does not fit the item values in §12: the
number on the sheet leaves out piercing, chains, splits, burns and familiars, and what Wick really deals on floor 8
is about 51 a second.

### What changed

`src/data/tuning.json`, `floorScaling.enemyHp` (ordinary enemies, floors 1 to 8):

- Before: 1.0, 1.1, 1.25, 1.4, 1.6, 1.8, 2.0, 2.3
- Now: 1.3, 1.6, 2.0, 2.5, 3.1, 3.7, 4.3, 4.9

Wick's damage grows about five times over a run (9 a second dealt on floor 1, 51 on floor 8), and enemy health
used to grow 2.3 times, so late rooms were over in three seconds. Room medians are now about the same on every floor (5.5 s on floor 1, 7.0 s on floor 8).

`src/data/bosses.json`, health:

| Boss                | Before | Now  | Bot time now         |
| ------------------- | ------ | ---- | -------------------- |
| The Sexton          | 200    | 220  | 22 s                 |
| Matron Cistern      | 450    | 500  | 40 s                 |
| Foreman Rivet       | 340    | 450  | 24 s                 |
| The Gearwright      | 650    | 1000 | 37 s                 |
| The Margin Wraith   | 320    | 480  | 22 s                 |
| The Bound Librarian | 850    | 1800 | 56 s                 |
| Wickless            | 640    | 1300 | 33 s                 |
| The Glowmaw         | 1700   | 2800 | 51 s                 |
| The Undertow        | 4800   | 9000 | 110 s                |
| Keeper of Hours     | 1800   | 3400 | (after the Undertow) |
| Hollow Wick         | 1600   | 3000 | (after the Undertow) |

`src/data/trials.json`: Flare Runner's boss health multiplier went from 0.6 to 0.7 (after the code review below;
it was 0.35 at first). Flares now grow by floor too, so against flares its bosses weigh about what they did when the
Trial was made (about 6,100 in floor-1 flare terms; 6,210 then). Its Wick cannot shoot, so it should not get harder
because shooting got stronger.

`src/data/tuning.json`, `floorScaling.fixedDamage` (added in the code review): 1.3, 1.45, 1.6, 1.8, 1.95, 2.05,
2.15, 2.15. Damage that is a set number rather than Wick's shots (flares, familiars, oil fire, the soot burst, Bell
of Waking, Thunder Sheet, Candle Snuffer on bosses, Grudge Coal, Sooty Lungs, Burning Soles, Spare Ember, charmed
enemies' contact) is multiplied by it, so against enemy health it is worth what it was before the retune.

### What I left alone, and why

- **Room budgets** (how many enemies a room buys). More enemies would also mean more hits taken; health alone moves
  the time without moving the danger much.
- **The spread between runs.** A strong build beats the Undertow in 26 bot seconds and a weak one takes 273. That is
  what a roguelike's items do, and squeezing it would mean flattening the items.
- **Item values.** No existing item's numbers were changed (set damage now grows by floor, see above).

### What to watch in real runs

These numbers come from a bot. When Steve plays, the things most likely to need another pass are:

- Whether the finale drags with a weak build (it is the longest tail in the table).
- Whether floor 1 rooms feel slow with no items: a Drip now takes 3 shots where it took 2.
- Whether the ÷ 0.65 guess is right. If a person's fights run longer than that, health should come down.

## Code review (after delivery)

Five findings, all fixed:

1. **Set damage lost half its worth late in a run.** Enemy health went up, but flares, familiars, fire and item
   blasts did the same damage as before, and Flare Runner's ordinary rooms needed up to twice the flares. Fixed with
   `floorScaling.fixedDamage` above.
2. **Burning Soles left gaps.** It dropped a patch every half second (60 pixels apart, a third of the path
   burning). It now runs every step on a new `onStep` hook and drops a patch each time Wick has moved 1.1 tiles.
3. **Grudge Coal went off on blocked hits** (Votive Glass, Wax Seal), and the older Cinder Tithe and Sooty Lungs did
   the same: Cinder Tithe took gears for a hit that never landed. A new `onPlayerDamaged` hook runs only once a hit
   lands, and those three items use it. `onPlayerHurt` is now only for lowering or blocking a hit.
4. **Wax Ladle did nothing for Spark, Soot and Ghostlight**, and gave Tallow single healing. It now heals as a wax
   pickup does (`World.mend`: Tallow's double, `onPlayerHeal` items), and flames without wax gain a heart of their
   own kind (ember; soot for Soot; half for Ghostlight, as with ember pickups).
5. **Wisp Oil did not carry lobs over crates.** Spectral lobs now sail over crates, urns and barrels.

Balance after the fixes (20 bot runs): rooms median 5.2 s, mini-bosses 24 s, main bosses 43 s, finale 84 s, run
26 min, 20 of 20 won. Read as a person (÷ 0.65) that is 8 s, 37 s, 66 s and 129 s: still inside every target, with
the finale nearer its low end than before, since flares and familiars help again.

## Checks

- `npm test`: 476 tests in 35 files (25 new for the items: `tests/items2.test.ts`, and the summoned-health rule in
  `tests/modes.test.ts`).
- `npm run lint`, `npx tsc --noEmit`: clean.
- `npm run gen-check`: 10,000 floors for each floor number, none invalid.
- `npm run combo-check`: 2,000 random item loadouts, none failed.
- `npm run room-check`: a Wick with no items clears every room template on every floor of its biome, every boss and
  all three finales; 0 problems. (It gets time in step with the floor's enemy health, as before.)
- `npm run full-run`: one run for each of the six characters, 6 of 6 won.
- `npm run balance`: 20 of 20 won, no room stalled.
- Browser: all 34 icons drawn; each weapon item picked up and fired; each active used.
