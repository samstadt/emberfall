# Milestone 8 plan: Polish

Started 2026-12-11 on Steve's "Go for it". This is the last milestone (PROMPT.md §30). It ends when Steve has
played three full runs and signed off.

## Decisions already made (Steve, 2026-12-11)

- **Art and audio are generated in code.** Steve can swap in his own files later, one frame or one sound at a
  time.
- **Sprites grow to 24 × 24** for Wick and ordinary enemies, and bosses grow to match (about 1.4× their old
  size). **Tiles stay 16 px and every collider stays as it is**, so the balance, the room checks and the tests
  still hold. The screen stays 272 × 176.
- Gore is OK, the reference screenshots are mood only (ART_GUIDE.md "Look and feel").

## Steps

Each step ends with typecheck, lint, tests, the bot checks, a browser playtest with screenshots, a published
build and a sync to the Mac. I keep going between steps unless Steve says stop.

### 8a. Art

- `src/art/pix.ts`: a small pixel buffer (no canvas needed), with fills, ellipses, lines, an automatic dark
  outline and two-tone shading. Sprites are plain functions of a pose, so animation frames come from the same
  drawing code.
- Characters (six flames): idle 4, walk 4 a direction, shoot 2 a direction, hurt 2, death 8, hold-item 1 (§27).
- The 14 ordinary enemies: idle, move, tell, attack and a 5-frame death each; hurt stays a white flash.
- The 14 boss sprites (bosses, their helpers and the three finales): idle, tell, attack, a phase look, and a
  10-frame death.
- Shots (2-frame shimmer, 4-frame burst), pickups, the 55 item icons, HUD icons, doors, obstacles.
- Rooms: thicker walls with depth, dirtier floors, stronger vignette, and marks left by a fight (splatter,
  puddles, scorch) that fade slowly.
- **Atlas pipeline.** The game draws everything at boot, then loads any atlases listed in
  `public/atlas/manifest.json` (Phaser's atlas loader; one per category: player, enemies, bosses, items, pickups, effects, ui,
  tiles) and uses their frames in place of the drawn ones, by frame name. Debug command `atlas export` saves
  the drawn art as those atlases (PNG + JSON) to start from. So switching a sprite is a file change, never a
  code change. No atlases ship by default, so drawn art can't go stale behind them.
- ART_GUIDE.md rewritten for the final sizes and frame names.

### 8b. Sound, music and feel

- Every sound in §28's list, better voiced; any that are missing added. The 4-instance cap, ±5% pitch on
  frequent sounds and the cosmetic RNG stay.
- Music: a small step sequencer on Web Audio (`src/audio/music.ts`) playing tracks from `src/data/music.json`:
  one per biome, mini-boss, main boss, finale, title, game over, victory. Each biome track has a calm layer
  and a combat layer (in over 0.5 s while enemies live, out over 2 s after a clear). Music ducks 40% in the
  pause menu.
- §29's table checked row by row; whatever is missing is built (item held overhead, shot fizzle arc, boss
  phase camera push, transformation spin, scorch marks and so on).

### 8c. Tutorial

- An optional first floor (Title → "How to play", and offered once on a new save): a fixed run of small rooms
  teaching move, shoot, doors, flares, keys and items, with hints drawn on the floor. It never counts as a run.

### 8d. Balance pass

- 20 bot runs (and Steve's own notes if he has them): time per floor, damage per floor, items per run, room
  and boss times, death causes. Compare with §31, change `tuning.json`, run 20 again. Report before and
  after. The boss HP question from Milestone 5 is settled here.

### 8e. Performance, desktop notes, report

- Worst case from §30 (Lantern Well, darkness, 8 enemies, beam + split + homing): step time and frame time
  measured, hot spots fixed, numbers reported. The container has no GPU, so frame times here are a floor,
  not a laptop's numbers; I'll say what I could and couldn't measure.
- Desktop wrapper notes (Tauri or Electron) in `docs/desktop.md`. Steve wants a Windows app; nothing is added
  until he picks one.
- `docs/milestone-8-report.md`, and three things to look for in his three sign-off runs.

## Not in this milestone

- Local co-op, online anything, localization, mod loading (§33).
- New content (items, enemies, rooms) beyond what polish needs.
