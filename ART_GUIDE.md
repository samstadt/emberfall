# EMBERFALL art guide

All of the game's art is **drawn in code at boot** (Milestone 8): sprites in `src/art/sprites/*.ts` on a small
pixel buffer (`src/art/pix.ts`), rooms, pickups and HUD pieces in `src/art/placeholders.ts`. Nothing is loaded
from image files unless you add some, and any picture can be replaced by a file **without touching code**.

## Replacing art with your own files

1. Run a playtest build (`npm run dev`, or `npm run build:playtest` and `npm run preview`), open the debug console
   with the backquote key and type `atlas export`. The browser saves eight atlases, each a PNG and a JSON
   (`player`, `enemies`, `bosses`, `items`, `pickups`, `effects`, `ui`, `tiles`). `atlas export items` saves one.
2. Put the pairs you want to change in `public/atlas/` and paint over the PNG. Keep each frame inside its
   rectangle, or repack with any tool that writes the TexturePacker "JSON hash" format, keeping the frame names.
3. List them in `public/atlas/manifest.json`: `{ "atlases": ["player", "items"] }`.
4. Reload. Every frame in a listed atlas takes the place of the drawn one **with the same name**. `atlas` in the
   console says how many frames came from files.

Rules that keep this safe:

- **Names decide, files don't.** A frame can sit in any atlas; an atlas can hold one frame or hundreds. Frames
  you leave out stay drawn.
- **Sizes can change, colliders don't.** A frame of another size is shown at its own size with the same anchor
  (see each table). Colliders, tiles (16 px) and the 272 × 176 screen come from the data files and never from art.
- No atlases ship with the game, so drawn art can't go stale behind them.
- **Packer settings.** Trimming empty edges is fine: a trimmed frame is put back at its place inside its full
  size. Leave rotation off. (A rotated stand-alone picture is turned back, but rotated frames of the `player`,
  `enemies` and `bosses` sheets only show correctly with WebGL.)
- Some pictures are tinted in the game (shots by item colour, `pop_*` and `splat_*` by what made them, `ring`,
  `patch`, `star`). Keep those white or pale so the tint still reads.

## Look and feel (Steve's direction, 2026-12-11)

Steve shared six screenshots of a well-known roguelike as **mood reference only**. Take the feel from them, never
the content: no characters, enemies, items, rooms, HUD layout or art from that game (PROMPT.md §0 originality
rules). Everything Emberfall draws stays its own.

What to take from them:

- **Hand-drawn, dark-cartoon rendering.** Chunky dark outlines (1–2 px at 16×16) on every sprite, flat colour
  with one shade, simple readable silhouettes. It should feel drawn by hand rather than rendered.
- **Cute and eerie at once.** Big heads and eyes, small bodies, slightly unsettling expressions. Wick should be
  small, round and sympathetic; enemies odd but readable, with a strong silhouette per role.
- **Grimy, warm rooms with a heavy vignette.** Low-contrast floors with stains, cracks and scattered debris; thick
  walls drawn in perspective around the room (a framed "box" look); corners and edges sink into shadow. Each biome
  keeps its own sub-palette: Belfry wet stone and moss, Gearworks rust and brass, Archive ink and old paper,
  Lantern Well near-black with fungus glow, Chandlery warm brown with pale wax.

  How the drawn art does it now (art pass, 2026-12-12): floors are flagstones of mixed sizes with seams only
  between slabs, grime blotches in the biome's dirt colour, walls inked where they meet the floor, lumpy boulders,
  and enemies, bosses and item icons get `Pix.shadeEdges()` (dark lower-right edge, lit upper-left rim) before
  their outline. Files you drop in through the atlas replace the drawn frames as before.

- **Big, bold, readable projectiles.** Round shots with a bright core and a dark outline, larger than feels
  necessary, so they read at a glance in a busy room.
- **Chunky HUD.** Bold icons with counts in a simple hand-lettered style, a thick boss health bar with the boss's
  face icon at the bottom of the screen, a strong floor name in a corner box. Our own layout (§25), our own icons.
- **Floor-drawn hints.** The start room's control hints (§15) are drawn on the floor in the same chalky,
  hand-drawn style, with Emberfall's own icons.
- **Dense, lived-in mess after a fight.** Splatter and leftover marks on the floor that fade slowly: blood-like
  splashes, water puddles, ink blots, rust flakes, wax drips and scorch marks.

Gore (Steve, 2026-12-11): **gore is OK.** This overrides PROMPT.md §1's "no gore" line. Splatter, grotesque
enemy designs and messy death effects are fine, in the spirit of the references. Emberfall's creatures are still
made of water, rust, ink, moths, wax and clockwork, so their "blood" can be their own stuff (dark water, ink, oil,
molten wax) as well as red.

What not to take:

- Anything recognizable from the reference game: its characters, enemies, items, rooms, HUD layout or art.
- The palette rules below still decide colour: Wick and his shots warm and brightest, enemies cool and muted,
  enemy shots cool and bright. Splatter stays darker than shots so it never hides an attack (§1 "readable
  chaos").

## Palette rules (`src/art/palette.ts`, 32 colors)

- **Wick and Wick's shots:** warm (cream, amber, orange, yellow). Brightest things on screen.
- **Enemies:** cool and muted (teal, seafoam, slate blue, violet-gray, rust, moss, slate).
- **Enemy shots:** cool and bright (cyan, violet, white) with a 1-px dark outline. Never warm.
- **Pickups:** saturated, one hue per type (gears brass, keys silver, flares red, wax cream, ember orange-red, soot dark gray).
- **Backgrounds:** low contrast and darker than anything on them. Each biome gets an 8-color sub-palette.

## Frames

Sizes are the drawn sizes. "Anchor" is where the frame sits on the thing's collider.

### Player: atlas `player`

Six flames, 24 × 24, anchored bottom-centre on the bottom of the collider (radius 6). Each has three sets:
`char_<id>` (normal), `char_<id>_alt` (the flame colour earned with every completion mark) and
`char_<id>_locked` (one dark frame for the character select). Ids: `wick`, `tallow`, `spark`, `soot`, `gilda`,
`ghostlight`.

| Frame name                  | Frames        | Notes                                                 |
| --------------------------- | ------------- | ----------------------------------------------------- |
| `char_<id>`                 | 1             | Portrait (menus, Journal, game over).                 |
| `char_<id>.idle_<d>_<0-3>`  | 4 a direction | `<d>` is `d`, `u`, `l` or `r`. 10 steps a frame.      |
| `char_<id>.walk_<d>_<0-3>`  | 4 a direction | 6 steps a frame.                                      |
| `char_<id>.shoot_<d>_<0-1>` | 2 a direction | Frame 0 on the shot, frame 1 as the recoil eases.     |
| `char_<id>.hurt_<0-1>`      | 2             | With a white flash for the first 4 steps.             |
| `char_<id>.death_<0-7>`     | 8             | Shrinks to a wisp of smoke.                           |
| `char_<id>.hold`            | 1             | Item held overhead; the item's icon rises above.      |
| `costume_<id>`              | 1             | 24 × 24, drawn over every frame; keep the face clear. |

Wick draws at 84% at one heart or less. Timings are in `tuning.json` → `feel`.

### Enemies: atlas `enemies`

Anchored bottom-centre, 2 px below the bottom of the collider. Faces Wick or its own movement by flipping, so
draw each one facing **left**. Hurt is a white flash, not a frame.

| Frame name               | Frames | Notes                                                             |
| ------------------------ | ------ | ----------------------------------------------------------------- |
| `enemy_<id>`             | 1      | Portrait (Journal bestiary).                                      |
| `enemy_<id>.idle_<0-1>`  | 2      |                                                                   |
| `enemy_<id>.move_<0-1>`  | 2      |                                                                   |
| `enemy_<id>.tell`        | 1      | Shown for the whole tell. Must read on its own, without the ring. |
| `enemy_<id>.attack`      | 1      | 14 steps after an attack, and while airborne.                     |
| `enemy_<id>.death_<0-4>` | 5      | Bursts over 4 frames; the last frame is the puddle left behind.   |

| Id                 | Size    | Collider r |
| ------------------ | ------- | ---------- |
| `drip`             | 24 × 24 | 6          |
| `droplet`          | 16 × 16 | 4          |
| `puddlejumper`     | 24 × 24 | 7          |
| `bellhop`          | 24 × 24 | 7          |
| `mimic`            | 24 × 24 | 7          |
| `gnat_gear`        | 16 × 16 | 4          |
| `rustcrawler`      | 24 × 24 | 7          |
| `wick_eater_moth`  | 24 × 24 | 6          |
| `clock_sentinel`   | 28 × 28 | 8          |
| `barnacle_cluster` | 28 × 28 | 9          |
| `pressure_valve`   | 24 × 24 | 7          |
| `inkblot`          | 24 × 24 | 7          |
| `hollow_choir`     | 24 × 24 | 7          |
| `lampjack`         | 26 × 26 | 7          |

### Bosses: atlas `bosses`

Same frame names and anchor as enemies. Sprites of 32 px and up have a 10-frame death (`death_<0-9>`); the
helpers keep 5. A boss's phases change its tells and attacks; the phase change itself is a flash, a pause and a
camera push, not a frame.

| Id                             | Size   | Notes                                                  |
| ------------------------------ | ------ | ------------------------------------------------------ |
| `sexton`, `sexton_bell`        | 40, 16 | Floor 1. The bells are his.                            |
| `matron_cistern`               | 48     | Floor 2.                                               |
| `foreman_rivet`                | 40     | Floor 3.                                               |
| `gearwright`, `gear_mine`      | 48, 16 | Floor 4.                                               |
| `margin_wraith`, `margin_page` | 28, 28 | Floor 5. The pages are decoys: keep the two identical. |
| `bound_librarian`              | 40     | Floor 6.                                               |
| `wickless`                     | 24     | Floor 7. Wick's mirror: a flame with empty eyes.       |
| `glowmaw`                      | 48     | Floor 8.                                               |
| `undertow`                     | 72     | The finale.                                            |
| `keeper_of_hours`              | 64     | Grace path finale.                                     |
| `hollow_wick`                  | 32     | Debt path finale: a larger hollow flame.               |

### Items: atlas `items`

`item_<id>`, 16 × 16, one for each of the 89 items in `items.json`, plus `item_unknown` (14 × 14, the Veiled
look). Shown bobbing over a pedestal, in the active slot, the pause list, the Journal and over Wick's head when
he picks one up. An id with no drawing gets a labelled card, so a new item is never invisible.

### Pickups: atlas `pickups`

| Frame name        | Size    | Notes                                                                    |
| ----------------- | ------- | ------------------------------------------------------------------------ |
| `pickup_<id>`     | 14 × 12 | One per entry in `pickups.json`, and per tincture, clock card and charm. |
| `bottle_<colour>` | 14 × 12 | Tincture bottles; which colour is which tincture changes each seed.      |
| `pedestal`        | 16 × 10 | Under every item.                                                        |
| `padlock`         | 8 × 9   | Over a locked door; pops off when a key opens it.                        |
| `flask`           | 8 × 10  | The thrown Oil Flask.                                                    |

### Effects: atlas `effects`

| Frame name                           | Size                    | Notes                                                                   |
| ------------------------------------ | ----------------------- | ----------------------------------------------------------------------- |
| `spark`, `spark_b`                   | 12 × 12                 | Wick's shot and its shimmer frame. Tinted by items; scaled with damage. |
| `eshot_<cyan\|violet\|white>`, `…_b` | 10 × 10                 | Enemy shots: cool, bright, dark outline. Never warm.                    |
| `eshot_<colour>_thick`, `…_thick_b`  | 12 × 12                 | The same with a 2 px outline (Settings → thick enemy-shot outlines).    |
| `pop_<0-3>`                          | 14 × 14                 | A shot's burst when it ends; white, tinted.                             |
| `lob`, `blade`                       | 10, 12                  | Lobbed and spinning shots.                                              |
| `muzzle`                             | 6 × 6                   | 2 steps when Wick fires.                                                |
| `blast`                              | 32 × 32                 | Explosions, additive, scaled to the radius.                             |
| `splat_<0-2>`                        | 12 × 8                  | Splashes left where an enemy dies; white, tinted to a dark shade of it. |
| `scorch`                             | 28 × 18                 | The burn a flare leaves. Marks fade over 40 s and go when Wick leaves.  |
| `shadow`, `mark`, `ring`             | 14 × 5, 16 × 8, 32 × 32 | Ground shadow, landing marker, tell ring (tinted).                      |
| `fam_cog`, `fam_moth`, `fam_ghost`   | 9–12                    | Familiars.                                                              |

### UI: atlas `ui`

| Frame name                                                                  | Size        | Notes                                                                        |
| --------------------------------------------------------------------------- | ----------- | ---------------------------------------------------------------------------- |
| `heart_<wax\|ember\|soot>_<full\|half>`, `heart_wax_empty`, `heart_cracked` | 9 × 8       | Up to 12, in two rows of 6.                                                  |
| `heart_gilded_rim`, `heart_veiled`                                          | 9 × 8       | Over a gilded heart; hearts under Veiled Wax.                                |
| `res_gear`, `res_flare`, `res_key`, `res_flare_gold`, `res_key_gold`        | 9–12 × 9–11 | Left wall, under the hearts.                                                 |
| `icon_<name>`                                                               | 7 × 7       | Map icons: skull, crown, coin, swords, spike, book, gear, star, key, candle. |
| `omen_<id>`                                                                 | 7 × 7       | The floor's omen, by the minimap.                                            |
| `star`                                                                      | 5 × 5       | Status marks over enemies; tinted.                                           |

The font (3 × 5 glyphs, `src/ui/pixelFont.ts`), the minimap cells, bars and banners are drawn shapes and text,
not frames.

### Tiles, doors and fixtures: atlas `tiles`

A room is painted once into one picture when Wick first sees it: stone, grime, cracks, litter, shadows and a
vignette are drawn per biome (`BIOME_LOOK` in `placeholders.ts`), then the obstacle tiles are stamped on.

| Frame name                                                                                                              | Size    | Notes                                                                                                                                                                                      |
| ----------------------------------------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `tile_rock`, `tile_marked_rock`, `tile_crate`, `tile_urn`, `tile_barrel`, `tile_bookshelf`, `tile_bell`, `tile_lantern` | 16 × 16 | Obstacles, stamped into the room.                                                                                                                                                          |
| `tile_floor_<biome>`, `tile_wall_<biome>`, `tile_wallface_<biome>`                                                      | 16 × 16 | **Optional, files only.** If present, they tile the floor, the wall tops and the far wall's face in place of the drawn stone. Biomes: `belfry`, `gearworks`, `archive`, `well`, `lantern`. |
| `door_<style>`                                                                                                          | 16 × 16 | The closed leaf, drawn for a north door and turned for the others. Styles: normal, boss, treasure, shop, locked, challenge, sacrifice, secret, alcove.                                     |
| `trapdoor`                                                                                                              | 16 × 16 | Opens when the boss dies.                                                                                                                                                                  |
| `statue`                                                                                                                | 14 × 20 | Shop statue.                                                                                                                                                                               |
| `npc_<id>`, `npc_<id>_broken`                                                                                           | 14 × 16 | Beggars and machines (`npcs.json`).                                                                                                                                                        |
| `altar`, `cup`, `cup_spark`, `alcove_lantern`, `bargain_candle`, `grace_light`                                          | small   | Sacrifice altar, Shell Swap cups, Alcove pieces.                                                                                                                                           |

Water, pits, hazards, ink, light and darkness are drawn by the game each frame and have no frames to replace.
