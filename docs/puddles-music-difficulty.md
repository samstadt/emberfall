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
