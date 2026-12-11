# The story of Emberfall

The game tells its story lightly: an intro before the first run, one line on each floor card, lore notes hidden in
secret rooms, and a short ending for each final boss. This page is the whole story behind those pieces, so new
lines, notes and pictures can stay true to it.

## The world

**Emberfall** was a valley of candle-makers. It glowed at night with a thousand small flames, and every one of them
was lit from the same fire: the **Great Lantern**, deep under the **Tower of Hours**.

The Tower of Hours was the valley's great clock. Its bells rang the hours and its gears turned the town's days. Under
it, in a well cut deeper than the tower is tall, the Great Lantern burned. Its light is why the valley stayed dry.
Below the well lies the **Undertow**, old dark water that is patient and only keeps away from light. While the
Lantern burned, the Undertow stayed down.

Lantern-keepers tended it, one after another. The last keeper's notebook is scattered through the tower: those are
the lore notes.

## The fall

One night the Lantern went out.

The Undertow rose through every floor. The valley drowned. The Tower of Hours sank into the flood, and its clockwork
slipped: the hours no longer run in order, which is why the tower rearranges itself every time someone goes down.
One by one, every candle in Emberfall went out.

What lives in the tower now is what the dark and the water made of it: drips and puddles, rust and loose gears, ink
from the drowned books, and moths that still come to any flame.

## Wick, and the goal

As the Lantern died, its last spark rose up through the drowned tower, looking for anything that could still burn.
At the very top, on a belfry ledge the water never reached, it found a stub of candle that everyone had forgotten.

That is **Wick**. Wick carries the last of the Lantern's fire, and is the only flame that can light it again.

**The goal of every run: go down through the tower, reach the Great Lantern at the bottom, get past the Undertow
coiled around it, and give the spark back, before the water takes the rest.**

The way down: the Flooded Belfry, the Gearworks, the Drowned Archive and the Lantern Well, two floors each, then the
Great Lantern itself.

**Why runs start over.** When Wick goes out, the spark does not. It climbs back up to the top of the tower and wakes
the candle again, and the broken tower has shuffled its rooms in the meantime. Every run is the spark trying again.

**The other flames.** As Wick goes deeper, the spark finds other candles left in the tower and wakes them too:
Tallow, Spark, Soot, Gilda and Ghostlight (the unlockable characters). Each carries the same fire in its own way.

## The truth (the later endings)

The first ending is the simple one: Wick relights the Lantern, the flood draws back, the tower's gears find their
hours again, and the candles of Emberfall wake.

The two later endings show that the Lantern did not go out by accident:

- **The Keeper of Hours** is the tower's clockwork heart. It was wound to hold one hour forever: the hour the Lantern
  went dark. Beat it and Wick finds a ledger in its chest, with that hour written down in a steady hand. Someone
  chose the dark, and wound the clock to keep it.
- **The Hollow Wick** is a flame that burned only for itself until there was nothing left inside it. It wears Wick's
  face. It put out the Lantern so that it would be the only light left, and next to it lies a brass snuffer, worn
  bright from use. Wick lights the Lantern again and leaves the snuffer where it is.

The two paths fit the game's Alcoves. A run that takes **Grace** (giving to the tower) meets the Keeper; a run that
takes **Bargains** (paying with its own health for power) meets the Hollow Wick, the flame Wick could become.

## Where it shows in the game

| Where                        | What                                                                                  | File                     |
| ---------------------------- | ------------------------------------------------------------------------------------- | ------------------------ |
| Intro (before the first run) | Seven panels: the valley, the Lantern, the dark, the flood, the spark, Wick, the goal | `src/data/story.json`    |
| First floor's card           | The goal: "Reach the Great Lantern at the bottom. Light it again."                    | `story.json` `goal`      |
| Later floor cards            | One of 40 tower whispers; some hint at the story                                      | `src/data/whispers.json` |
| Secret rooms, bookshelves    | The last keeper's 12 notes, collected in the Journal                                  | `src/data/lore.json`     |
| After each final boss        | The Undertow, Keeper and Hollow endings                                               | `story.json` `endings`   |

The intro plays once on a new save. `introVersion` in `story.json` is 2 now: a save that saw the old four-panel
intro is shown the new one once, the next time a new run starts. Raise it again whenever the intro is rewritten.
Each panel's line can be up to 110 characters, and the goal line up to 58, so they fit the screen.

The panel pictures are drawn in code (`drawPanelArt` in `src/scenes/Story.ts`), like the rest of the art.
