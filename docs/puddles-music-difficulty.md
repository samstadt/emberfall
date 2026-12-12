# Puddles, the music player, darker music and difficulty levels (2026-12-12)

Steve's asks after the code review, in order.

## Puddles

- Leaks used to wet the floor as flat see-through blue squares. Wet floor is now drawn as puddles
  (`Run.drawPuddles`): a blob on each wet tile, joined to wet neighbours, with lumps on the edges that face dry
  floor, a dark rim, a lighter middle, a shine streak and a glint now and then. They spread over 8 steps as the
  drop lands and shrink over the last 40 steps as they dry. A ring spreads where each drop lands.
- Stepping in: a splash and a new `splash` sound; drops at Wick's feet while he wades (`Run.splashWade`).
- Shapes are drawn opaque in layers, so overlapping blobs don't stack into darker seams. The wobble per tile is
  a hash of the tile index, not the seeded RNG (looks only).
- Water slows Wick by 25% (`terrain.waterSlow` 0.25, was 0.15). That covers wet floor and standing water tiles.
  As before, only waterproof items take the slow away; flying doesn't.

## Journal → Music

- A seventh Journal tab lists every track with where it plays. Enter plays or stops one; Left/Right turns the
  fight layer (the part that comes in while enemies are in the room) on or off. Leaving the Journal goes back to
  the title music. Works in every build, including the Mac and Windows apps, which have no debug console.

## Darker music

Steve: "make the music more ominous in general". `music.json` has a new `mood` block that the player lays over
every track except the win (`skip: ["victory"]`):

- `tempo` 0.9: every track 10% slower.
- `drone` 0.55: a pad on the key note and its fifth an octave below the track, held two bars at a time, under
  everything (a pedal: the chords above change, the floor doesn't).
- `toll` 0.45, `tollBars` 4: a low bell on the key note every four bars.
- `cutoff` 2600 Hz: a lowpass over the whole track takes the brightness off the top.

Scales moved darker: the title, the Belfry, mini-bosses and game over from minor to phrygian (the flat second);
the Chandlery from dorian to minor; the finale from minor to harmonic minor. The Gearworks, the Well (phrygian),
the Archive and the bosses (harmonic minor) already were. Loudness from `emberfallAudioCheck()` stayed in the
same range (peaks 0.16–0.29 before and after, nothing near clipping); `validateMusic` checks the mood's numbers.

## Difficulty levels

Steve chose "Easy/Normal/Hard, all open" on the card: a new Easy, Hard open from the start (the Undertow now gives
only Ghostlight), and Easy runs earn unlocks and marks like Normal ones; only Hard earns the Hard mark.

- The character screen's mode row is always there: `< EASY | NORMAL | HARD >` with Left/Right; it starts on
  the last run's Easy or Hard, else Normal. Seeded runs keep the choice (`RunData.easy`/`hard`); a saved run
  remembers it (`options.easy`). Daily runs and Trials always play Normal. The history and end screen say "Easy".
- Easy (tuning): `floorScaling.easyHpMult` 0.75 (enemy health, not bosses), `easyBudgetMult` 0.8 (enemies per
  room, never below `gentleStart.minBudget` so no room is left empty), `easyChampionMult` 0 (no champions);
  `modes.easyPickupMult` 1.2, `easyShopPriceMult` 0.85, `easyExtraHearts` 1 (a wax container, or ember/soot
  for the flames that can't carry wax; `easyCharacter` in world.ts). Alcove chances as Normal.
- `generateFloor` takes a `Difficulty` ('easy' | 'normal' | 'hard') where it took a Hard flag.
- Tests in `tests/modes.test.ts`: the numbers, the extra heart for every kind of flame, and fewer enemies with
  no champions and no empty rooms over floors 1, 3, 5 and 7.
