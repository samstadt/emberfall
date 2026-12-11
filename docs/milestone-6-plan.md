# Milestone 6 plan — Systems

The goal (§30): consumables, the remaining special rooms, Alcoves, omens, beggars, machines and the extra-life
items. Like Milestone 5, I'll deliver it in three playable steps. Each step ends with the usual checks, an updated
playable link and a short note. I'll keep going into the next step unless you say stop.

| Step | What you can play at the end                                                                                                 |
| ---- | ---------------------------------------------------------------------------------------------------------------------------- |
| 6a   | Consumables: 12 tinctures (identified by drinking), 10 clock cards and 12 charms, with their slots, drops and the shop charm |
| 6b   | The six remaining special rooms, beggars and machines, and the item pools they draw from                                     |
| 6c   | Alcoves with Debt and Grace, the Alcove chance on the HUD, omens, extra-life items, the full checks and the report           |

## What gets built

**Consumables (§13)**, all data in a new `src/data/consumables.json`, with the code for each effect in one place
(like item effects in Milestone 4).

- **Tinctures:** each run gives the 12 tinctures random bottle colours from 12. A bottle shows "?" until you've
  drunk that colour once, then its name for the rest of the run. Clarity names them all. Bad ones can't end a run:
  Bitter Dregs stops at half a heart left.
- **Clock cards:** all 10. The four teleport cards (Midnight, Noon, Quarter Past, Half Past) only work in a
  cleared room, the same rule as the teleport actives. In a fight, or with no such room on the floor, the card
  stays in your hand and a short "not now" shows. That covers §30's "no consumable can softlock the game".
- **Charms:** all 12, one slot. A new charm drops the old one on the floor.
- **Slots:** one consumable and one charm, at the bottom right of the HUD. Q uses the consumable. The slot counts
  are data, so an item or character can add a second later, and Left Ctrl swaps when there are two.
- **Drops:** the room-clear table gains tinctures and clock cards (weight 3 each, as §20 says). Locked chests
  have a 10% charm chance. Shops sometimes stock a charm for 10 gears.
- **Blueprint** goes back into the pools now that it has something to change.
- Debug: `consumable <id>` and `charm <id>`.

**Special rooms (§15).** They already appear on the map as empty rooms. Now they get their contents and doors.

- **Challenge** (red banded door, opens only at full wax health): 2 waves of enemies on floors 2–4, 3 on 5–7, and
  the doors stay shut until the last wave falls. Then an item from the Treasure pool.
- **Sacrifice** (spiked frame): a spike altar. Each touch costs half a heart, and the rewards rise as §15 lists. On
  the 7th touch and after, there's a chance (in tuning) to be taken straight to the boss room. It can't kill you.
- **Library** (locked): one item from the Book pool.
- **Workshop** (locked, floors 3–7): a Tinker and a Gear Press.
- **Observatory:** 1% chance, plus 15% for each floor where you didn't enter the treasure room, up to 60%.
  Entering one resets it. One item from the Star pool.
- **Vault** (locked, floors 3–7): 4–6 locked chests.
- **Lore notes:** secret rooms can hold a note now (§15). It shows a short original line and is kept with the run.
  The Journal that collects them comes in Milestone 7.

**Beggars and machines (§21)**, as data with a small set of payout rules.

- **Beggars:** Tinker, Waxmonger, Keyfinder, Flarewright and Lampwright. Walk into one to pay. Payouts use their
  own seeded stream. A beggar that gives an item leaves. A flare kills it, drops nothing, and takes 10% off the
  Alcove chance for the floor.
- **Machines:** Gear Press, Wax Font, Fortune Clock and Shell Swap. A flare breaks any of them for a small reward.
- They appear in secret rooms, workshops and, rarely, ordinary rooms from floor 2 (the chance is in tuning).

**Alcoves (§16).**

- After a boss on floors 2–8, an Alcove door may appear in the boss room, using the §16 formula: base 25%, +15% per
  earlier floor without one, +20% for a hitless boss, +10% for a hitless floor, items and charms on top, capped at
  85%.
- Inside: a Bargain pedestal (costs wax containers, or 3 ember hearts per container) and a Grace pedestal (free).
  Taking one makes the other crumble. Debt and Grace count up and are kept with the run for Milestone 7.
- The chance shows on the HUD under the stats, with a small lantern icon.
- The Grace-light easter egg is in.
- **Alcove Seal** goes back into the pools. Tarnished Bell adds 8%.

**Omens (§17)**, data in a new `src/data/omens.json`. Each floor from 2 to 8 has a 20% chance of one. It shows as
an icon under the minimap, with a banner on the floor card. There are six:

- **Gloom:** darkness on any biome, with Wick's light at 5 tiles (3.5 in the Lantern Well).
- **Fog of Hours:** no minimap.
- **Doubled Floor:** odd floors only. About 1.6× the rooms. The boss room holds the mini-boss and then the next
  floor's main boss, with both rewards, and the trapdoor skips a floor.
- **Veiled Wax:** hearts show as "?".
- **Shuffled Hands:** pedestals show "?" until picked up.
- **Restless Doors:** a 15% chance a door takes you to a random room next door. It never takes you into the boss
  room or an unopened locked or secret room, and never out of an uncleared room.

**Extra-life items (§12):** Second Wick (revive in the previous room with 2 wax hearts) and Spare Ember (revive
where you fell with 1 ember heart, 50 damage to every enemy). Each is used up.

## How I'll prove it

- **Tests:** every consumable effect; tincture colours are random per seed, the same for the same seed, and named
  once drunk; the teleport cards and actives refuse in a fight; every charm; each special room's contents and
  door rule; the sacrifice reward ladder; the observatory chance; every beggar and machine (pay, payout, flare);
  the Alcove chance formula against the HUD number (§30's acceptance test); the Bargain cost rules and
  one-of-two; each omen; both extra lives.
- **Every special room spawned and tested** (§30): `gen-check` reports how often each special room appears per
  floor, and a test bot visits each one.
- **Softlocks:** `room-check` gains the challenge room's waves. A new stress check uses random consumables in
  random rooms and states, like `combo-check`, and checks that Wick can always still leave the room.
- **Browser playtest** of each room, beggar, machine, omen and the Alcove, with screenshots.
- `full-run` takes the new rooms, and I'll report how often a run gets down to the Hollow Relic (see below).

## Decisions I'm making unless you say otherwise

1. **Three steps (6a, 6b, 6c)**, each playable and checked, as above.
2. **No new items beyond the two extra-life items.** The Bargain, Grace, Book, Star and Beggar pools are empty
   today, so I'll fill them from the 40 items we have, by what each pool is for:
   - **Bargain:** strong items such as Smolder, Prism Lens, Cinder Core, Fuse Chain and Tallow Pact.
   - **Grace:** defensive or utility items such as Tallow Core, Wax Mold, Clockwork Orbit, Brass Compass and Second
     Wick.
   - **Book:** the active items.
   - **Star:** the Quality 3–4 items.
   - **Beggar:** the Quality 1 items.

   An item seen once leaves every pool (§20), and Milestone 6 adds a lot of pedestals, so a long run may sometimes
   reach the Hollow Relic. I'll measure how often and tell you, rather than invent items. The §23 unlocks in
   Milestone 7 add more.

3. **Gloom darkens the floor it's on**, whatever the biome. I read "on every floor of the biome type" as "even on
   biomes that are normally lit".
4. **Doubled Floor** keeps one floor's special rooms. "The reward from both" means both bosses' pedestals.
5. **Shell Swap:** the right cup pays 3 gears or a pickup, and the wrong one pays nothing. §21 doesn't say what it
   pays.
6. **Fortune Clock** hints point to the secret room or give a tower whisper. Unlock hints come with unlocks in
   Milestone 7.
7. **Restock** (§15's shop note) has no charm or item that gives it yet, so it isn't built.
8. **The extra-life items go into the pools at the end of 6c**, as §12 says ("after Milestone 6"): Second Wick
   in Treasure, Secret and Grace, and Spare Ember in Secret and Bargain.
9. **Characters, the Journal, saves and unlocks stay in Milestone 7.** Debt, Grace, lore notes and the
   identified tinctures are kept in the run state so Milestone 7 can use them.
