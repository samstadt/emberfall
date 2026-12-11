# EMBERFALL — Full Build Prompt

> An original roguelike room-based shooter. Paste this whole document into a new Claude Code session in an empty project folder, then say: **"Build Milestone 1."** Ask for one milestone at a time.

---

## 0. How to work on this project

You are the lead engineer and game designer on EMBERFALL. I'm the producer: I play each build and give feedback.

### Working agreement
1. **One milestone at a time.** Section 30 defines the milestones. Build only the one I name. Don't start the next until I say so.
2. **Plan first.** Before writing code for a milestone, list the files you'll create or change and any design decisions you're making that this document leaves open.
3. **Ask before adding dependencies.** The allowed list is in section 3. Anything else needs my OK.
4. **Data over code.** Content (items, enemies, rooms, pickups, consumables, characters, unlocks) lives in JSON under `src/data/`. Code reads it. When adding content would need a code change, add a general mechanism, not a special case.
5. **Prove it works.** After each milestone: run `npm run typecheck`, `npm test` and `npm run build`, launch the game in the browser preview, and play through the new features yourself. Fix what you find before reporting.
6. **Report format.** End each milestone with: what was built, what to try (a short checklist for me), known issues, tuning values you guessed and want me to judge, and the debug commands that help test it.
7. **Tuning lives in one place.** Every gameplay number that isn't content data goes in `src/data/tuning.json`, so balance changes never need a code edit.
8. **Don't gold-plate.** Placeholder art and sound are fine until Milestone 8. Get the feel right first.

### Originality rules (strict)
EMBERFALL is an original game in the twin-stick roguelike genre. Genre conventions are fine: room-by-room dungeons, item synergies, permadeath, unlocks. Copying a specific game is not.
- Do **not** use names, items, characters, enemies, bosses, story, art, music, sound, UI layouts or level layouts from any existing game.
- If you notice you're about to reproduce a recognizable item or boss from another game, design something different.
- Everything in this document is original. Use it as written, or invent new content in the same spirit.

---

## 1. Vision

### Elevator pitch
You are **Wick**, a tiny living candle flame. The Great Lantern at the bottom of a flooded clock tower has gone dark, and without it, every light in the world will slowly go out. You sink floor by floor through a tower that rebuilds itself every time you enter. Water, rust and darkness try to snuff you out. You fight back with sparks, and collect strange relics that change how you burn.

### Design pillars
1. **Readable chaos.** The screen can get wild, but you should always be able to see what hurt you and why. Every enemy attack has a tell. Enemy shots always stand out from the background and from your shots.
2. **Every run is a new build.** Items combine in surprising ways. The fun is in discovering that two relics together make something absurd.
3. **Quick to restart.** Death to a new run in under 5 seconds. A run takes 25–40 minutes.
4. **Secrets reward curiosity.** Hidden rooms, hidden paths, odd interactions. The game hints at them but never explains everything.
5. **Fair difficulty.** Damage is never random or off-screen. Bad luck can make a run hard, but never unwinnable through no fault of the player.

### Tone
Eerie and whimsical, melancholy and cozy at the same time. Think a hand-made storybook about a forgotten place. No gore, no gross-out humor. Enemies are made of water, rust, ink, moths and clockwork.

### Target platform
Desktop browser first (Chrome, Safari, Firefox), keyboard and gamepad. Built so it can later be wrapped as a desktop app. Not a mobile game: no touch controls.

---

## 2. Story and world

### Setting
**The Tower of Hours** is an enormous clock tower that sank into a flooded valley long ago. Its gears still turn. Water pours through every crack. Each time Wick descends, the tower rearranges itself, because its clockwork is broken and the hours no longer run in order.

### Biomes (4, two floors each, then the finale)
| # | Biome | Floors | Look | Mechanics and hazards |
|---|---|---|---|---|
| 1 | **The Flooded Belfry** | 1–2 | Cracked stone, hanging bells, shallow water, moonlight through broken windows | Shallow-water tiles slow by 15%. Dripping leaks create temporary puddles. Bells ring when shot (harmless, but they reveal secret walls nearby) |
| 2 | **The Gearworks** | 3–4 | Brass and iron, steam, giant turning gears, warm orange light | Conveyor tiles push entities. Pistons slam on a 3-second cycle with a 0.75-second warning hiss. Steam vents burst periodically |
| 3 | **The Drowned Archive** | 5–6 | Sunken library, swollen books, floating pages, blue-green gloom | Ink pools slow by 30% and stain the player (shots leave ink trails for 3 seconds, harmless). Bookshelves block shots but can be destroyed with flares |
| 4 | **The Lantern Well** | 7–8 | A vast dark shaft, glowing fungus, old lanterns on chains | Darkness: visibility shrinks to the player's light radius (6 tiles) except near lit lanterns. Shooting an unlit lantern lights it for the rest of the room |
| — | **The Great Lantern** | Final | A huge dead lantern at the bottom, rising water | Final boss arena. The water rises during the fight |

### Story delivery
- **Intro:** 4 illustrated panels with one line of text each, skippable. Wick wakes as the last flame, sees the Lantern go dark, and steps into the tower.
- **Between floors:** a one-line "tower whisper" on the loading card, drawn from a pool of 40 lines. Some hint at secrets.
- **Endings:** a short panel sequence after each final-boss kill. Later endings (unlocked through meta progression) reveal that the Lantern was put out on purpose.
- **Lore journal:** short entries unlocked by finding hidden notes in secret rooms. Optional reading.

---

## 3. Tech stack

### Allowed dependencies
- Runtime: **phaser** (v3).
- Dev: **typescript**, **vite**, **vitest**, **eslint** + **@typescript-eslint**, **prettier**.
- Anything else (Zod, Howler, Playwright, state libraries…) needs my OK. Write a small hand-rolled validator for data files instead of adding a schema library.

### Settings
- TypeScript `strict: true`, `noUncheckedIndexedAccess: true`, `exactOptionalPropertyTypes: true`.
- ES modules. Target modern browsers (ES2022).
- Vite dev server on port **5173**; `npm run build` outputs a static `dist/` folder that works when served from any path (use relative asset paths).

### npm scripts
| Script | Does |
|---|---|
| `dev` | Vite dev server |
| `build` | Typecheck, then production build to `dist/` |
| `preview` | Serve `dist/` locally |
| `test` | Vitest, run once |
| `test:watch` | Vitest, watch mode |
| `typecheck` | `tsc --noEmit` |
| `lint` | ESLint + Prettier check |
| `validate-data` | Load every JSON data file through the validators and print errors |
| `gen-check` | Generate 10,000 floors from random seeds and report any invalid ones |

### Folder structure
```
emberfall/
  index.html
  package.json
  tsconfig.json
  vite.config.ts
  PROMPT.md                # this document
  src/
    main.ts                # creates the Phaser game
    config.ts              # resolution, scale mode, physics settings
    core/
      loop.ts              # fixed-timestep accumulator
      events.ts            # typed event bus
      rng.ts               # seeded RNG and named streams
      pool.ts              # generic object pool
      spatialHash.ts       # broad-phase collision
      input.ts             # keyboard + gamepad → actions, rebinding, buffering
      save.ts              # versioned save data + migrations
      debug.ts             # overlay and console commands
    data/
      tuning.json
      items.json
      actives.json
      consumables.json     # tinctures, clock cards, charms
      enemies.json
      bosses.json
      champions.json
      pickups.json
      dropTables.json
      pools.json           # item pools by room type, with weights
      characters.json
      unlocks.json
      omens.json
      biomes.json
      whispers.json
      rooms/               # Tiled JSON room templates, one folder per biome
    schema/                # hand-written validators for each data file
    systems/
      stats.ts             # stat pipeline
      health.ts            # heart types and damage order
      combat.ts            # damage, knockback, status effects, hit-stop
      shots.ts             # projectile behaviors and composition
      hooks.ts             # item hook dispatcher
      items.ts             # pickup, inventory, transformations
      pools.ts             # item pool draws
      drops.ts             # drop tables, room-clear rewards
      floorGen.ts          # floor layout generation
      roomLoader.ts        # template → live room
      ai/                  # reusable enemy behaviors
      economy.ts           # shops, beggars, machines
      meta.ts              # unlocks, run history, stats
    entities/
      player.ts
      enemy.ts
      boss.ts
      projectile.ts
      pickup.ts
      familiar.ts
      obstacle.ts
    scenes/
      Boot.ts
      Preload.ts
      Title.ts
      CharacterSelect.ts
      Run.ts               # gameplay
      Hud.ts               # overlay scene, runs alongside Run
      Pause.ts
      GameOver.ts
      Victory.ts
      Settings.ts
      Journal.ts           # collection, lore, stats
    ui/                    # shared UI widgets
    art/                   # placeholder art generation, later real atlases
    audio/                 # synth for placeholder SFX, later real files
  tests/
    rng.test.ts
    stats.test.ts
    health.test.ts
    shots.test.ts
    hooks.test.ts
    pools.test.ts
    floorGen.test.ts
    drops.test.ts
    save.test.ts
    replay.test.ts
    data.test.ts
```

---

## 4. Architecture

### Game loop
- Simulation runs at a **fixed 60 Hz** step using an accumulator. Drawing happens every browser frame and interpolates positions between the last two steps.
- Cap catch-up at 5 steps per frame so a background tab doesn't cause a death spiral.
- Pausing stops the accumulator. Nothing advances while paused, including timers and active-item cooldowns.
- **Simulation code never reads real time.** It only counts steps. That keeps runs deterministic.

### Scenes
- `Run` owns the simulation. `Hud` runs on top and only reads state and listens to events.
- `Pause` is an overlay. `GameOver` and `Victory` replace `Run`.
- Leaving a run destroys `Run` and all its state. A new run builds everything fresh, so nothing leaks between runs.

### State
- **RunState:** seed, floor index, floor layout, visited and cleared rooms, player state, inventory, consumable identification, item pools remaining, omens, timers, run stats. Serializable to JSON (needed for a later "save and quit" feature; build the serialization now even though the feature comes later).
- **MetaState:** unlocks, completion marks, journal, run history, lifetime stats. Saved to localStorage.
- **Settings:** audio, video, controls. Saved separately from MetaState.

### Event bus
A typed event bus (`events.ts`) with events like `playerHurt`, `enemyKilled`, `roomEntered`, `roomCleared`, `itemPicked`, `floorStarted`, `shotFired`, `shotHit`, `pickupCollected`, `bossDefeated`, `runEnded`. The HUD, audio, meta progression and item hooks subscribe to it. Systems never call the HUD directly.

### Entities
Use plain TypeScript classes with small composable parts (position, velocity, collider, health, sprite, AI behavior, status effects) rather than a full ECS library. Each entity has:
- a stable numeric id,
- a collision layer (section 4, "Collision"),
- an `update(step)` method,
- a `destroy()` that returns it to its pool.

### Collision
- Every collider is a **circle**, except walls and obstacles, which are tile-aligned boxes.
- Broad phase: a spatial hash with 32-pixel cells. Narrow phase: circle–circle and circle–box tests.
- Don't use Phaser's Arcade or Matter physics for gameplay. Write the collision code yourself so it stays deterministic and fast. Phaser is used for drawing, input, audio, cameras and scenes.
- Collision layers, and what each one hits:

| Layer | Collides with |
|---|---|
| Player | Walls, obstacles, pits (unless flying), enemies, enemy shots, pickups, hazards |
| Player shots | Walls, obstacles, enemies, breakables |
| Enemies | Walls, obstacles, pits (unless flying), player, player shots |
| Enemy shots | Walls, obstacles (most), player, familiars that block |
| Pickups | Walls, obstacles, player, each other (soft push apart) |
| Familiars | Depends on familiar; most pass through everything |

### Object pools
Pool projectiles, particles, damage numbers, pickups and puddles. **No allocations in the hot path** (no new arrays, objects or closures per step in projectile, collision or AI updates).

### Randomness
- `rng.ts` implements **sfc32**, seeded from a string by hashing it (cyrb128 or similar).
- The run seed is 8 characters from an unambiguous alphabet (no 0/O, 1/I/L), shown as `XXXX XXXX`.
- Separate named streams, each derived from the run seed and a stream name: `floorGen`, `roomContents`, `itemPools`, `drops`, `combat`, `ai`, `cosmetic`.
- Each floor reseeds `floorGen` and `roomContents` from `seed + floorIndex`, so what you do on floor 1 doesn't change floor 2's layout.
- `cosmetic` (particles, screen shake jitter, idle animations) never affects gameplay.
- **Nothing uses `Math.random()`.** Add a lint rule that bans it.

### Determinism and replays
- Record every input action per simulation step during a run (compressed: store only changes).
- A replay test feeds a recorded input log into a new run with the same seed and checks that the final state hash matches. This is the main guard against accidental randomness.

### Debug tools (dev builds only)
- **F1 overlay:** FPS, step time, entity counts by layer, pool usage, seed, floor, room id, colliders drawn as outlines, enemy AI states.
- **Backtick (`) console** with commands:
  - `give <itemId>`, `take <itemId>`, `items` (list held)
  - `spawn <enemyId> [count]`, `boss <bossId>`
  - `heal`, `god` (toggle invulnerable), `kill` (kill all enemies)
  - `stats` (print the stat breakdown: base, flats, multipliers, caps)
  - `floor <n>`, `room <id>`, `reveal` (show map), `seed <code>` (restart with seed)
  - `gears <n>`, `flares <n>`, `keys <n>`, `consumable <id>`
  - `unlock <id>`, `unlockall`, `resetmeta`
  - `omen <id>`, `champion <traitId>`
  - `speed <multiplier>` (simulation speed for testing)

---

## 5. Controls and input

### Default bindings
| Action | Keyboard | Gamepad |
|---|---|---|
| Move | W A S D | Left stick / D-pad |
| Shoot up/left/down/right | Arrow keys | Right stick (snaps to 4 directions) or face buttons |
| Use active item | Space | Right trigger |
| Drop flare | E | Left trigger |
| Use consumable | Q | Right bumper |
| Swap consumable / charm (when holding 2) | Left Ctrl | Left bumper |
| Map (hold) | Tab | Select / View |
| Pause | Esc | Start / Menu |
| Restart run (hold 1.5 s) | R | — |
| Debug overlay / console | F1 / ` | — |

### Input rules
- **Shooting direction:** 4 directions only. If two shoot keys are held, the most recently pressed one wins.
- **Shot inheritance:** shots inherit 30% of the player's current velocity (tunable). Makes strafing feel natural.
- **Input buffering:** active item, flare and consumable presses are buffered for 6 steps (100 ms) if they can't happen yet (for example, mid-animation).
- **Diagonals:** movement is normalized so diagonal speed equals straight speed.
- **Rebinding:** every action can be rebound for keyboard and gamepad in Settings. Detect conflicts and offer to swap.
- **Gamepad:** standard mapping via the browser Gamepad API. Configurable stick dead zone (default 0.25). Show the right button prompts (keyboard vs. gamepad) based on the last device used.

---

## 6. Player movement

| Value | Default | Notes |
|---|---|---|
| Base move speed | 120 px/s at Speed 1.0 | Scales linearly with the Speed stat |
| Acceleration | Reach full speed in 6 steps | Feels responsive but not twitchy |
| Deceleration | Stop in 4 steps | Slightly faster than acceleration |
| Collider radius | 6 px | Smaller than the sprite (forgiving) |
| Knockback on hit | 90 px/s impulse, decays over 8 steps | |
| Invulnerability after hit | 60 steps (1.0 s) | Sprite flickers at 10 Hz |
| Room transition | 0.3 s slide; the player keeps 50% momentum entering the new room | Enemies in the new room are frozen for 0.5 s after entering |

**Flight:** ignores pits, water slow, ink slow, conveyors and spikes. Still blocked by walls and solid obstacles.

**Spectral shots** (from some items) pass through obstacles but not walls.

---

## 7. Combat

### Player shots ("sparks")
| Property | Default | Notes |
|---|---|---|
| Damage | From the Damage stat | |
| Speed | 260 px/s × Shot Speed | |
| Range | Range stat in tiles; the shot lives `range / speed` seconds | At the end of its life the shot drops in an arc over 8 steps, then fizzles |
| Size | Radius 4 px, grows with `sqrt(damage / 3.5)`, max 2.5× | Bigger hits look bigger |
| Knockback | 40 px/s on enemies, scaled by shot size | Bosses resist 80% |
| Visual | Warm orange-yellow core, bright outline | Never use these colors for enemy shots |

### Fire rate
- The Fire Rate stat is **shots per second**, base 2.7.
- The shot timer resets when you stop shooting, so tapping is not faster than holding (or make tapping ~5% faster, tunable, to reward skill; default off).

### Enemy shots
- Visual: cool colors (cyan, violet, white) with a **dark outline** so they read on any background. An option in Settings adds a thicker outline for visibility.
- Speeds: slow 90 px/s, normal 140 px/s, fast 200 px/s. Nothing faster than 220 px/s.
- Most enemy shots are blocked by obstacles. A few (marked in data) are not.

### Damage to the player
- Contact with an enemy or enemy shot deals **half a heart** on floors 1–4 and **one full heart** on floors 5–8 and the finale. Bosses' strongest attacks may deal one full heart from floor 3 on (marked per attack in data).
- Hazards (spikes, pistons, steam) deal half a heart on any floor.
- After any hit: 1 s invulnerability, knockback, a short red vignette, 50 ms hit-stop, and a sound.

### Damage to enemies
- Enemy flashes white for 4 steps when hit.
- Damage numbers are **off by default** (option in Settings).
- **Hit-stop:** 3 steps (50 ms) of frozen simulation when a single hit deals 25% or more of a non-boss enemy's max HP, or when any boss phase changes. Never stack hit-stop; take the longest pending one.

### Status effects
| Effect | On enemies | On the player | Stacking |
|---|---|---|---|
| **Burn** | 1 damage per 0.5 s for 3 s; scales with player damage (20% of damage per tick) | Immune (you're a flame) | Refreshes duration |
| **Freeze** | Stopped for 1.5 s; an enemy killed while frozen shatters into 4 ice shards that damage other enemies | Not applied | Can't refreeze for 2 s after |
| **Slow** | −40% speed for 2 s | −30% speed (from ink/water) | Doesn't stack; longest wins |
| **Fear** | Runs away from the player for 2 s, can't attack | — | Refreshes |
| **Charm** | Fights for you for 4 s; other enemies target it | — | Refreshes |
| **Soak** (enemy-only effect on the player) | — | Fire rate −20% for 3 s; shown as drips on Wick | Refreshes |

Bosses resist status effects: durations × 0.3, and freeze becomes a 0.3 s slow instead.

---

## 8. Stats

All stats are **recalculated from scratch** whenever inventory changes: base value from the character, then flat bonuses, then multipliers, then caps. Never change a stat in place.

| Stat | Base | Formula | Min | Max |
|---|---|---|---|---|
| **Speed** | 1.0 | base + sum(flat) | 0.4 | 2.0 |
| **Fire Rate** (shots/s) | 2.7 | `base + 2.6 × (1 − e^(−0.35 × points))`, then × multipliers | 0.8 | 10 (after multipliers) |
| **Damage** | 3.5 | `base × sqrt(1 + 0.6 × points) + flat`, then × multipliers | 0.5 | none |
| **Range** (tiles) | 6.5 | base + sum(flat) | 2.0 | 16 |
| **Shot Speed** | 1.0 | base + sum(flat) | 0.5 | 2.0 |
| **Luck** | 0 | base + sum(flat) (whole numbers) | −5 | 10 |

- **Points** are the "Fire Rate Up" and "Damage Up" amounts from items. The curves give diminishing returns so stacking stays strong but not infinite.
- **Multipliers** come from a few strong items or character traits. They multiply together.
- The HUD shows each stat to 2 decimal places, with a small green or red arrow for 3 seconds after it changes.
- The `stats` debug command prints the full breakdown.
- **Luck** affects: room-clear drop chance, chest quality, proc chances marked as luck-scaled (each point adds the item's listed per-luck bonus), and Alcove room chance.

Write tests for: each formula, caps, multiplier ordering, and recomputation after picking up and losing items.

---

## 9. Health

### Heart types
| Type | Look | Rules |
|---|---|---|
| **Wax heart** | Cream candle-wax heart | A container. Can be empty or full (in halves). Refilled by wax pickups |
| **Ember heart** | Glowing orange-red | No container. Lost before wax. Can't be refilled once spent |
| **Soot heart** | Dark gray with sparks | Like ember, but losing a full soot heart deals 40 damage to every enemy in the room and briefly darkens the screen |
| **Gilded heart** | Gold rim over any heart | An overlay on a filled heart. When that heart is lost, it bursts into 3–7 gears |
| **Cracked heart** | Gray, fractured | Takes up a slot, holds nothing, can't be healed. Only removed by specific items. A cost used by some Alcove deals |

### Rules
- **Total cap:** 12 hearts (wax containers + ember + soot + cracked).
- **Display:** two rows of 6. Wax first, then ember and soot in the order gained, then cracked.
- **Damage order:** the last heart in the row is lost first. Ember and soot (which come after wax) are lost before wax.
- **Healing:** wax pickups fill empty wax containers only. If there are no empty containers, wax pickups stay on the floor.
- **Over the cap:** gaining a heart when at 12 converts the excess into nothing (ember/soot) or gives nothing (wax container), with a "full" popup.
- **Death:** when all hearts are gone. Extra-life items (section 12) trigger before the death screen.
- **Zero-wax characters:** characters who can't have wax containers turn wax container items into 2 ember hearts instead, and ignore wax pickups.

---

## 10. Resources and pickups

### Resources
| Resource | Cap | Used for |
|---|---|---|
| **Gears** (currency) | 99 | Shops, beggars, machines |
| **Flares** (bombs) | 99 | Blow up walls, rocks, enemies (60 damage, radius 2.5 tiles, also hurts the player for half a heart unless immune) |
| **Keys** | 99 | Locked doors, locked chests, locked machines |
| **Oil** | — | Charges active items (not stored) |

### Pickup variants and base drop weights
| Pickup | Variant | Value | Weight |
|---|---|---|---|
| Gear | Copper gear | 1 | 70 |
| | Brass gear | 5 | 10 |
| | Silver gear | 10 | 2 |
| | Lucky gear | 1 + 1 Luck | 0.5 |
| Flare | Single | 1 | 60 |
| | Bundle | 2 | 8 |
| | Golden flare | Unlimited flares until the floor ends | 0.5 |
| Key | Single | 1 | 60 |
| | Key ring | 2 | 5 |
| | Golden key | Unlimited keys until the floor ends | 0.5 |
| | Charged key | 1 key + 2 oil | 3 |
| Wax | Half | ½ heart | 40 |
| | Full | 1 heart | 30 |
| | Double | 2 hearts | 5 |
| Ember | Half / full | — | 15 / 8 |
| Soot | Full | — | 3 |
| Gilded | Overlay | — | 1 |
| Oil | Small / full | 2 charges / full charge | 6 / 2 |

- Pickups pop out with a small arc and bounce. They slide apart if they overlap.
- Pickups the player can't use (wax at full health) are pushed aside, not collected.
- Pickups persist in rooms when you leave and come back.

### Chests
| Chest | Opens with | Contents |
|---|---|---|
| **Crate** (wooden) | Touch | 1–3 basic pickups |
| **Locked chest** (brass) | Key | 2–5 pickups; 10% chance of a charm; 5% chance of an item |
| **Trapped chest** (spiked) | Touch, deals half a heart | Like a locked chest; 15% chance it's a mimic (enemy) instead |
| **Ember chest** (red) | Touch | Random: ember hearts, a Bargain-pool item (8%), a fight (spawns 3 enemies), or a teleport |
| **Sealed coffer** (stone, rare) | 2 flares | One item from the Secret pool |

---

## 11. Items — system

### Item data schema (example)
```json
{
  "id": "lodestone",
  "name": "Lodestone",
  "tagline": "Sparks seek warmth.",
  "description": "Your shots home in on the nearest enemy.",
  "type": "passive",
  "quality": 3,
  "pools": { "treasure": 1.0, "secret": 0.5 },
  "sets": ["clockwork"],
  "stats": { "shotSpeed": -0.1 },
  "shotBehaviors": [{ "kind": "homing", "strength": 0.08, "range": 5 }],
  "hooks": [],
  "unlock": null,
  "sprite": "item_lodestone"
}
```
- `tagline` is the flavor text shown on pickup. `description` is the plain-language effect shown in the pause menu and journal. **Unlike some games in the genre, EMBERFALL always tells you what an item does.**
- `quality`: 0–4. Used for pool weighting and Alcove pricing.
- `pools`: which pools it appears in, with relative weight.

### Item types
- **Passive:** kept all run. Can't be dropped (except via specific items).
- **Active:** one slot (some items or characters add a second). Uses charges. Picking up a new active drops the old one on the floor.
- **Charm:** small passive, one slot (expandable). Picking up a new charm drops the old one.
- **Consumable:** tinctures and clock cards. One slot (expandable to two).

### Active item charges
- Charge types: **room** (1 charge per room cleared; bosses give 2), **timed** (recharges over N seconds), **single-use** (consumed).
- Max charge per item: 1–12.
- Oil pickups add charges. Overcharge is lost, unless an item allows storing a second bar.
- The charge bar shows segments for room-charged items and a smooth fill for timed ones.

### Hooks
Items can register handlers on these hooks. Each handler gets a context object and may modify it.

| Hook | When | Context can change |
|---|---|---|
| `onFire` | A shot (or volley) is created | The shot list: add, remove, change behaviors |
| `onShotUpdate` | Each step per shot (use sparingly) | Velocity, size |
| `onShotHit` | A shot hits an enemy | Damage, apply status, spawn effects |
| `onShotExpire` | A shot hits a wall or ends | Spawn effects (puddles, splits) |
| `onPlayerHurt` | Before damage is applied | Cancel, reduce, react |
| `onPlayerHeal` | When healed | Amount |
| `onKill` | An enemy dies | Spawn effects, drops |
| `onRoomEnter` | Entering a room (first time or every time, flagged) | Spawn, buff |
| `onRoomClear` | A room is cleared | Drops, charges, spawns |
| `onFloorStart` | A new floor begins | Map reveal, gifts |
| `onPickup` | A pickup is collected | Amount, conversions |
| `onActiveUse` | An active item is used | React |
| `onTick` | Every 30 steps (twice a second) | Periodic effects |

Rules:
- Handlers run in pickup order, so results are predictable.
- A handler can't trigger the same hook recursively more than once per event (prevents infinite loops, for example a split shot splitting forever).
- Every hook call is wrapped in a guard that logs errors in dev without crashing the run.

### Shot composition (the most important system in the game)
A volley is built in this order every time the player fires:

1. **Base shot** from the stats (damage, speed, range, size).
2. **Weapon type** (exactly one; the highest-priority one held wins): `spark` (default), `beam` (charge-up laser), `lob` (arcing shot that explodes on landing), `orbit` (shots circle the player, then fly out), `blade` (thrown and recalled melee). Priority order is in `tuning.json`.
3. **Multiplicity**: shot count, spread angle, parallel offsets. Several multiplicity items combine: counts add, spread uses the widest.
4. **Movement behaviors** (any number, applied in a fixed order): homing → wiggle/spiral → acceleration → boomerang.
5. **Collision behaviors**: pierce (count), bounce off walls (count), spectral.
6. **On-hit and on-expire effects**: explode, split into N, leave puddle, chain to nearby enemy, apply status.
7. **Final modifiers**: damage multipliers, size, color tint mixing (the shot's look blends tints from held items).

Every weapon type must handle every behavior sensibly:
- **Beam + homing:** the beam bends toward the nearest enemy.
- **Beam + split:** when the beam hits, smaller beams branch out.
- **Beam + multiplicity:** several beams in a spread.
- **Lob + bounce:** the lobbed shot bounces once before exploding.
- **Blade + explode:** the blade explodes when it reaches its farthest point.
- **Orbit + pierce:** orbiting shots pass through enemies, hitting each one at most once per 10 steps.

If a combination truly can't work, the behavior turns into a stat bonus (for example, "bounce" on a beam becomes +1 range) and the item's pause-menu description says so. **Write tests for at least 20 combinations**, including all of the above.

### Transformations
Holding 3 items from the same `set` triggers a transformation: a short animation, a costume change on Wick and a permanent bonus. Each set triggers once per run.

| Transformation | Set | Bonus |
|---|---|---|
| **Clockheart** | Clockwork | +0.15 Speed, +0.5 Fire Rate points; every 8 s, time slows to 50% for 1 s around you (enemies and enemy shots only) |
| **Mothkin** | Moth | Flight; a friendly moth spawns on every kill (max 6) |
| **Sootborn** | Soot | Immune to explosions and fire; +1 soot heart; your flares leave burning ground |
| **Tidewalker** | Water | Immune to slow from water and ink; shots leave a short trail that slows enemies |
| **Belltoller** | Bell | Every 10th shot is a shock-wave ring that knocks enemies back and deals 2× damage |

---

## 12. Items — content (first 40)

Quality is in brackets. Sets in braces.

### Passive (30)
1. **Tallow Core** [1] — +1 wax heart, full heal.
2. **Bellows** [1] — +1.5 Fire Rate points. {Soot}
3. **Flint Shard** [1] — +1 Damage point.
4. **Long Wick** [1] — +2.5 Range, +0.15 Shot Speed.
5. **Quickstep Gear** [1] — +0.25 Speed. {Clockwork}
6. **Prism Lens** [3] — Fire 3 shots in a 20° spread; Damage × 0.8.
7. **Twin Flame** [2] — Fire 2 parallel shots.
8. **Lodestone** [3] — Homing shots; −0.1 Shot Speed. {Clockwork}
9. **Glass Bead** [2] — Shots pierce 2 enemies.
10. **Rubber Seal** [2] — Shots bounce off walls twice. {Water}
11. **Pitch Pot** [2] — Shots leave a burning puddle when they expire (1.5 s, 30% of damage per 0.5 s). {Soot}
12. **Frost Candle** [3] — 12% chance (+2% per Luck) to freeze; ice shards from frozen kills deal 50% damage. {Water}
13. **Smolder** [4] — Weapon type: beam. Hold to charge (1.2 s base, faster with Fire Rate); release a piercing beam that deals Damage × 3 per tick for 0.3 s. {Soot}
14. **Cinder Core** [3] — Shots explode on impact (radius 1 tile, 60% of damage). Never hurts you.
15. **Clockwork Orbit** [2] — Two cogs orbit you, blocking enemy shots and dealing 6 contact damage per 0.25 s. {Clockwork}
16. **Moth Swarm** [2] — Clearing a room spawns a friendly moth (max 6) that chases enemies for 4 damage per hit. {Moth}
17. **Lamplighter's Hat** [1] — Each floor, special rooms show on the map. {Moth}
18. **Brass Compass** [1] — Each floor, the whole layout shows on the map. {Clockwork}
19. **Oil Reservoir** [2] — Active items gain 1 extra charge on room clear.
20. **Sooty Lungs** [2] — +1 soot heart. When hurt, release a soot cloud (2-tile radius, 8 damage per 0.5 s for 3 s). {Soot}
21. **Melting Point** [2] — Damage × 1.5 while at 1 heart or less (any type).
22. **Wax Mold** [1] — +2 ember hearts. 10% of wax drops become ember instead.
23. **Lucky Cog** [1] — +1 Luck. Gears have a 15% chance to drop as a pair. {Clockwork}
24. **Spiral Spring** [2] — Shots travel in a corkscrew; +1 Range. {Clockwork}
25. **Echo Chime** [2] — Every 6th shot is double size and deals 3× damage. {Bell}
26. **Alcove Seal** [2] — +20% Alcove room chance.
27. **Lantern Ghost** [2] — Familiar: follows you, fires a 3.5-damage shot in your shooting direction once per second. {Moth}
28. **Rusted Ring** [1] — +5 keys. Locked chests have a 20% chance to open without a key.
29. **Fuse Chain** [3] — Your flares explode 3 times in a row along a short line. {Soot}
30. **Wet Wick** [2] — +3 Fire Rate points; Damage × 0.75; shots slow enemies for 1 s. {Water}

### Active (10)
31. **Pocket Sundial** [3] (2 room charges) — Rewind to the moment you entered the previous room, restoring health and pickups to that point. {Clockwork}
32. **Bell of Waking** [2] (3 room charges) — Stun all enemies for 2 s and deal 10 damage to each. {Bell}
33. **Gear Reroller** [4] (6 room charges) — Reroll every item pedestal in the room into a new item from the same pool.
34. **Oil Flask** [1] (timed, 8 s) — Throw a flask in your shooting direction; it bursts into a 2-tile fire pool for 4 s.
35. **Candle Snuffer** [3] (4 room charges) — Kill every non-boss enemy below 25% HP; deal 40 damage to bosses.
36. **Blueprint** [2] (3 room charges) — Turn your held consumable into a random different one.
37. **Tallow Pact** [2] (no charge) — Costs half a wax heart: +2 Damage points until you leave the room.
38. **Spare Spring** [2] (timed, 3 s) — Dash 3 tiles in your movement direction, invulnerable, crossing pits. {Clockwork}
39. **Glass Jar** [2] (3 room charges) — Capture every enemy shot on screen; gain 1 gear per 8 captured.
40. **Ferry Bell** [3] (12 room charges) — Teleport to the nearest unvisited special room. {Bell}

### Extra-life items (add to the pools after Milestone 6)
- **Second Wick** [3] — On death, revive with 2 wax hearts in the previous room. Used up.
- **Spare Ember** [2] — On death, revive with 1 ember heart where you died, and all enemies in the room take 50 damage. Used up.

---

## 13. Consumables

### Tinctures (potions)
- The 12 tinctures get random colors each run (from 12 bottle colors) and are **unidentified** until drunk once. After that, that color shows its name for the rest of the run.
- Good and bad effects are mixed on purpose. Bad ones are never run-ending.

| Tincture | Effect | Good/bad |
|---|---|---|
| Warm Draught | Full heal (wax) | Good |
| Stiff Brew | +0.5 Damage points | Good |
| Quick Tonic | +0.15 Speed | Good |
| Fizzy Draught | +0.7 Fire Rate points | Good |
| Ember Sip | +1 ember heart | Good |
| Gear Rain | 5–8 gears fall around you | Good |
| Clarity | Identify all tinctures | Good |
| Feather Tea | Flight until you leave the room | Good |
| Fogwater | Forget the floor's map | Bad |
| Cold Sweat | −0.1 Speed | Bad |
| Bitter Dregs | Take half a heart of damage (can't kill you) | Bad |
| Sputter | −0.4 Fire Rate points | Bad |

### Clock cards
| Card | Effect |
|---|---|
| Midnight | Teleport to the starting room |
| Noon | Teleport to the boss room |
| Quarter Past | Teleport to the treasure room |
| Half Past | Teleport to the shop |
| Tick | Reveal the map |
| Tock | Spawn a locked chest |
| Chime | +2 keys, +2 flares |
| Alarm | Stun all enemies for 3 s |
| Pendulum | Reroll the items on pedestals in this room |
| Stopped Clock | Freeze all enemies and enemy shots for 5 s |

### Charms
| Charm | Effect |
|---|---|
| Lucky Button | +1 Luck |
| Cracked Lens | 6% chance (+1% per Luck) for a shot to deal double damage |
| Spare Fuse | +1 flare at the start of each floor |
| Rust Key | 12% chance a key isn't used up |
| Thimble | 10% chance a gear counts double |
| Wax Seal | The first hit on each floor is ignored |
| Moth Wing | 8% chance a kill spawns a friendly moth |
| Copper Penny | Shop prices −15% (rounded down) |
| Ember Locket | At floor start, if you have fewer than 2 ember hearts, gain 1 |
| Hollow Bead | Shots +15% size |
| Tarnished Bell | +8% Alcove chance |
| Chalk Nub | Walls that hide secret rooms show faint chalk marks |

---

## 14. Floor generation

### Layout
- **Grid:** 11 × 9 cells. The start room is at the center.
- **Room count:** `min(22, floor(3.2 × floorNumber) + rng(6, 8))`. Floor 1 is about 9–11 rooms; floor 8 about 22.
- **Room shapes:** 1×1 for Milestone 2. Add 1×2, 2×1 and 2×2 rooms in Milestone 5 (they take up multiple cells and have up to 8 doors).

### Algorithm
1. Start at the center cell. Use a breadth-first growth: pop a cell from the queue, try each of its 4 neighbors in random order.
2. Add a neighbor as a room if: it's inside the grid, it isn't already a room, the room count hasn't hit the target, it would touch **at most one** existing room (avoids loops and blobs), and a 50% coin flip passes (makes branchy layouts).
3. Repeat until the target count is reached. If the queue empties early, restart with the same stream (it advances, so the result differs).
4. Find dead ends (rooms with exactly one neighbor, not the start). Need at least **(number of special rooms to place + 1)** dead ends. If not enough, regenerate.
5. **Boss room:** the dead end farthest from the start (by path distance). Ties broken by RNG.
6. **Special rooms:** assign to the remaining dead ends, in this priority: treasure, shop, Alcove (only after a boss; see section 16), then optional rooms rolled by chance (section 15).
7. **Secret room:** an empty cell that touches 3 or more rooms (or 2 if none has 3), not touching the boss room. Prefer cells touching more rooms.
8. **Deep secret room:** an empty cell touching exactly one ordinary room, not adjacent to the boss room or other special rooms.
9. Assign each ordinary room a template (below) by biome, door sides needed and difficulty (rooms farther from the start get harder templates).

### Validation (enforced by `gen-check` and tests)
- Every room is reachable from the start without passing through a locked door, except locked special rooms.
- Exactly one boss room, one treasure room on floors 1–7, one shop on floors 1–7.
- The secret room touches at least 2 rooms. The deep secret room touches exactly 1.
- Same seed + floor number → identical layout, room templates and contents.
- 10,000 random seeds per biome produce 0 invalid floors, and generation takes under 5 ms per floor on average.

### Room templates
- Built in **Tiled**, saved as JSON in `src/data/rooms/<biome>/`.
- Room size **15 × 9 tiles** of 16 × 16 px (240 × 144 px of floor), plus a 1-tile wall border. The game renders at 272 × 176 base resolution, scaled up by integer zoom.
- **Layers:**
  - `tiles`: floor art.
  - `collision`: solid (walls, rocks), pit, water, ink, conveyor (with direction).
  - `objects`: spawn points with properties.
- **Object types:** `enemy` (with `pool` tag like `belfry_easy`, or a specific id), `pickup`, `obstacle` (rock, crate, urn, bookshelf, barrel), `hazard` (spikes, piston, steam vent, leak), `chest`, `lantern`, `bell`, `trapdoor`, `note`.
- **Template properties:** `doors` (which sides can have doors), `difficulty` (1–5), `weight`, `tags` (`no-enemies`, `ambush`, `arena`, etc.).
- Templates must never put an obstacle in front of a door (validator checks a 2-tile clear zone in front of each door).
- **Target counts:** 40 ordinary templates per biome by Milestone 5 (10 per biome for Milestone 2). Special rooms have their own small template sets.

### Obstacles
| Obstacle | Behavior |
|---|---|
| Rock | Solid. Destroyed by flares. 3% chance to hide a pickup |
| Marked rock | Rare. Destroyed by flares; always drops something good |
| Crate | Solid. Breaks after 3 shots. Can drop pickups (20%) |
| Urn | Breaks after 1 shot. Drops 1 pickup (40%) |
| Barrel (oil) | Explodes when shot (flare-sized blast). Don't place near doors |
| Bookshelf (Archive) | Blocks shots. Destroyed by flares; sometimes drops a lore note |
| Pit | Blocks walking (not flying). Shots pass over |
| Spikes | Half a heart on touch. Flight ignores them |

---

## 15. Rooms

### Doors
| Door | Look | Opens |
|---|---|---|
| Normal | Wooden arch | When the room is cleared |
| Locked | Brass with a keyhole | 1 key (opens permanently) |
| Treasure | Gold trim | Free on floor 1; 1 key from floor 2 on |
| Shop | Hanging gear sign | 1 key from floor 2 on |
| Boss | Big iron door with a skull-less clock face | When you reach it |
| Secret | A cracked wall (nearly invisible) | A flare. Stays open after |
| Challenge | Red banded | Only at full wax health (or full hearts if no wax) |
| Sacrifice | Spiked frame | Free |

### Room types
| Room | Spawn rules | Contents |
|---|---|---|
| **Start** | Always | No enemies. On floor 1 of a new player's first run, it shows control hints on the floor |
| **Ordinary** | Most rooms | Enemies from the template, plus a room-clear reward |
| **Treasure** | 1 per floor, floors 1–7 | 1 item from the Treasure pool. Some items unlock "choose 1 of 2" |
| **Shop** | 1 per floor, floors 1–7 | 2 items (15 gears each, Quality 3+ cost 20), 3–4 pickups (3–5 gears each), sometimes a charm (10 gears). A shopkeeper statue that can be blown up with a flare: drops 3–8 gears, but the shop's prices rise by 50% for the rest of the run. Sold-out slots restock once if you have a Restock charm/item |
| **Boss** | 1 per floor | The biome's boss (floor 2, 4, 6, 8) or a mini-boss (floor 1, 3, 5, 7). Reward item from the Boss pool. Trapdoor to the next floor. Sometimes an Alcove door appears |
| **Secret** | 1 per floor | Random: 3–8 gears, a chest, a beggar, an item from the Secret pool (25%), or a lore note |
| **Deep secret** | 1 per floor | Always an item from the Secret pool, or a rare chest |
| **Challenge** | 25% chance on floors 2–7 | 2 waves (floors 2–4) or 3 waves (5–7) of enemies; then an item from the Treasure pool. Leaving mid-fight is blocked |
| **Sacrifice** | 15% chance on floors 2–7 | A spike altar. Each touch costs half a heart; rewards go up each time: 1–2: gears/ember; 3–5: chest, a 1-in-3 chance of an item from the Alcove pool; 6: guaranteed Alcove item; 7+: a chance to teleport straight to the boss room |
| **Library** | 12% chance on floors 2–7, locked | 1 item from the Book pool |
| **Workshop** | 10% chance on floors 3–7, locked | A Tinker beggar and a Gear Press machine |
| **Observatory** | Chance starts at 1% and rises 15% per floor where you skipped the treasure room (max 60%); floors 2–7 | 1 item from the Star pool (very strong items). Visiting one resets the chance to 1% |
| **Vault** | 8% chance, locked, floors 3–7 | 4–6 locked chests |
| **Alcove** | See section 16 | A choice between a Bargain item and a Grace item |

---

## 16. Alcoves (the risk/reward rooms)

After beating a floor's boss, there's a chance an **Alcove door** appears in the boss room.

### Chance
- No Alcove on floor 1.
- Base chance: 25%.
- +15% for each previous floor (from floor 2) with no Alcove.
- +20% if you took no damage during the boss fight.
- +10% if you took no damage on the whole floor.
- Items and charms add to it (Alcove Seal, Tarnished Bell).
- Cap: 85%. Show the chance on the HUD next to the stats (small lantern icon).

### What's inside
A small chapel with **two pedestals**:
- **Bargain pedestal** (dark, candle-lit): one item from the Bargain pool. Strong. Costs max health: 1 wax container for Quality 0–2, 2 containers for Quality 3–4. If you don't have enough wax containers, it costs 3 ember hearts per container instead. Some characters pay in gears or cracked hearts.
- **Grace pedestal** (pale, light from above): one item from the Grace pool. Free. Generally defensive or utility.

**You can take only one.** Taking one makes the other crumble. This is the core choice: power for health, or safety for free.

### Run-level effects
- Each Bargain taken adds +1 to a hidden "Debt" counter. Each Grace taken adds +1 to "Grace". Some later unlocks and endings check these counters (for example, an ending path opens only to runs with 3+ Grace and no Debt).
- Shooting the Grace pedestal's light source twice gives a 1% chance of a secret item instead (an easter egg; tell nobody).

---

## 17. Omens (floor curses)

Each floor from floor 2 on has a 20% chance of one omen (some items prevent omens). Shown as an icon on the HUD with a tooltip and a short banner at floor start.

| Omen | Effect |
|---|---|
| **Gloom** | Light radius shrinks to 5 tiles on every floor of the biome type. (In the Lantern Well, it shrinks to 3.5) |
| **Fog of Hours** | No minimap (the full map overlay still shows rooms you've visited) |
| **Doubled Floor** | Two floors merged into one: about 1.6× the rooms, two bosses in a row, and the reward from both. Not on even floors |
| **Veiled Wax** | Your hearts are hidden (shown as "?") |
| **Shuffled Hands** | Item pedestals show "?" until picked up |
| **Restless Doors** | Walking through a door has a 15% chance to put you in a random adjacent room instead |

---

## 18. Enemies

### Enemy data schema (example)
```json
{
  "id": "puddlejumper",
  "name": "Puddlejumper",
  "hp": 12,
  "radius": 7,
  "speed": 0,
  "flying": false,
  "biomes": ["belfry", "archive"],
  "budgetCost": 3,
  "championAllowed": true,
  "behaviors": [
    { "kind": "hop", "interval": 72, "range": 4, "target": "player", "tell": { "kind": "crouch", "steps": 20 } },
    { "kind": "ringShot", "on": "land", "count": 4, "speed": "slow" }
  ],
  "drops": "enemy_common"
}
```
Enemies are built from reusable behaviors in `src/systems/ai/`: `chase`, `wander`, `hop`, `charge`, `burrow`, `orbit`, `flee`, `turret`, `ringShot`, `aimedShot`, `burstShot`, `summon`, `splitOnDeath`, `explodeOnDeath`, `shield`, `phase` (pass through walls), `trail` (leaves a hazard), `keepDistance`.

### Roster (12)
| # | Enemy | HP | Biomes | Behavior | Tell |
|---|---|---|---|---|---|
| 1 | **Drip** | 6 | Belfry, Archive | Slow chase (60 px/s). Splits into 2 Droplets (2 HP each, faster) on death | Wobbles before splitting |
| 2 | **Puddlejumper** | 12 | Belfry, Archive | Hops toward the player every 1.2 s; landing fires a ring of 4 slow shots | Crouches for 0.33 s before hopping |
| 3 | **Gnat Gear** | 3 | Gearworks, Well | Flying, erratic darting. Comes in groups of 3–5 | None (harmless alone; contact only) |
| 4 | **Bellhop** | 15 | Belfry | Stationary turret. Fires a 3-shot burst at the player every 2.5 s | Glows for 0.6 s before firing |
| 5 | **Rustcrawler** | 18 | Gearworks | Burrows; surfaces under the player's position from 1 s earlier and bites | Ground rumbles and a dust ring shows where it'll surface |
| 6 | **Wick-Eater Moth** | 10 | Belfry, Well | Flying. Circles the player, then hovers and dives in a straight line | Hovers and flaps fast for 0.5 s before diving |
| 7 | **Inkblot** | 10 | Archive | Wanders, leaving an ink trail that slows the player | Trail is visible and fades over 4 s |
| 8 | **Clock Sentinel** | 25 | Gearworks, Archive | Stands still. When you're in its row or column, it charges in a straight line; stunned for 1 s on hitting a wall | Its eye turns red and it rears back for 0.4 s |
| 9 | **Hollow Choir** | 14 | Archive, Well | Ghost. Passes through obstacles; fades in and out. Fires a slow homing shot every 3 s when visible | Sings a rising note before firing |
| 10 | **Barnacle Cluster** | 30 | Belfry, Gearworks | Doesn't move. Spawns a Drip every 4 s (max 3 alive) | Bulges before spawning |
| 11 | **Pressure Valve** | 16 | Gearworks | Slow chase. On death, bursts into an 8-way ring of shots | Hisses and glows when below 30% HP |
| 12 | **Lampjack** | 45 | Well | Elite. A lantern shield on its front blocks shots; turns slowly to face you. Hit it from the sides or back. Fires a 5-shot fan every 3 s | Lantern brightens before the fan |

### Difficulty budget
Templates can use specific enemies or pool tags. For pool tags, each room gets a budget: `budgetBase(difficulty) × floorMultiplier`, and the generator buys enemies from the biome pool until the budget is spent.

### Scaling by floor
| Floor | Enemy HP × | Room budget × | Champion chance |
|---|---|---|---|
| 1 | 1.0 | 1.0 | 0% |
| 2 | 1.1 | 1.1 | 3% |
| 3 | 1.25 | 1.2 | 5% |
| 4 | 1.4 | 1.3 | 7% |
| 5 | 1.6 | 1.4 | 9% |
| 6 | 1.8 | 1.5 | 11% |
| 7 | 2.0 | 1.6 | 13% |
| 8 | 2.3 | 1.7 | 15% |
| Hard mode | ×1.2 more | ×1.15 more | +5% |

### Champions
A champion is a normal enemy with one random trait, a colored tint and a faint aura. It drops one extra pickup.

| Trait | Tint | Effect |
|---|---|---|
| Hardened | Gray | 2× HP, 0.85× speed |
| Swift | Cyan | 1.4× speed |
| Volatile | Orange | Explodes on death (doesn't hurt other enemies) |
| Splitting | Green | Splits into 2 half-size copies on death (once) |
| Shielded | Blue | Invulnerable for 1 s after each hit |
| Leeching | Purple | Heals nearby enemies by 1 HP/s |
| Shrouded | Black | Becomes invisible for 1 s every 4 s (outline still faintly visible) |
| Gilded | Gold | Drops 3–5 gears on death |

---

## 19. Bosses

Each boss has: a name card on entry (1.5 s, the fight doesn't start until it fades), an HP bar at the bottom of the screen, 2–3 phases, and clearly signposted attacks. Phase changes trigger hit-stop, a flash and a short pause (0.75 s) where the boss can't be hurt or attack. **Nothing in a boss fight is random without a tell.**

### Mini-bosses (odd floors, one random per biome)
| Mini-boss | Biome | HP | Summary |
|---|---|---|---|
| **The Sexton** | Belfry | 180 | Swings a bell on a chain in a wide arc; drops bells that ring out shot rings |
| **Foreman Rivet** | Gearworks | 260 | Charges across the room; slams to send shock waves along the floor |
| **The Margin Wraith** | Archive | 320 | Splits into 3 floating pages (one real); the real one fires |
| **Wickless** | Well | 400 | A dark mirror of Wick that copies the player's shooting direction with a delay |

### Main bosses (even floors)

**1. Matron Cistern** — The Flooded Belfry (floor 2) — 450 HP
- A huge stone water tank with a face, slowly leaking.
- *Phase 1 (100–60%):* Fires 3 aimed water balls; every third volley, opens a spout that sweeps a stream across half the room (0.8 s tell: water bulges).
- *Phase 2 (60–25%):* Spawns 2 Drips every 8 s; floods one third of the floor (slow zone) for 5 s, marked by ripples first.
- *Phase 3 (25–0%):* Cracks open. Fires spiraling rings while turning; speeds up as she empties.

**2. The Gearwright** — The Gearworks (floor 4) — 650 HP
- A clockwork engineer on a moving platform.
- *Phase 1:* Rides a rail around the room's edge, throwing bouncing gears (they bounce twice, then roll and stop).
- *Phase 2:* Pistons in the floor fire in a pattern (warning glow 0.75 s, pattern shown as lit tiles); he fires aimed bolts between pistons.
- *Phase 3:* His platform breaks; he chases on foot, swinging a wrench (wide arc, 0.5 s wind-up), and drops gear mines that explode after 2 s.

**3. The Bound Librarian** — The Drowned Archive (floor 6) — 850 HP
- A ghostly figure chained to a floating book.
- *Phase 1:* Teleports between 4 lecterns (fade-out, fade-in at the new one). Casts lines of letter-shaped shots across the room.
- *Phase 2:* Opens the book: pages fly out and circle the room in a ring that slowly tightens, with one gap. Dodge through the gap.
- *Phase 3:* The chains break. She fires ink waves that leave slow zones, and summons 2 Hollow Choir.

**4. The Glowmaw** — The Lantern Well (floor 8) — 1,100 HP
- A massive anglerfish-like creature in the dark. Only its lure is lit.
- *Phase 1:* The lure drifts around; the body lunges from the darkness where the lure points (the jaw outline flashes 0.6 s before).
- *Phase 2:* Spits glowing shots that light up the room where they land for 3 s (the only light besides lit lanterns).
- *Phase 3:* Swallows the room's lanterns; the room goes almost dark. Light comes only from the player and the lure. It fires slow homing blobs and lunges more often.

**5. The Undertow** — The Great Lantern (finale) — 2,000 HP
- The flood itself, given a shape: a giant wave with a face, pressing against the dead Lantern.
- *Phase 1:* Waves cross the arena from one side (gaps marked by foam); water hands rise from the floor under the player's position (ripple 0.7 s first).
- *Phase 2:* The water level rises: the arena shrinks by 20%. Spawns whirlpools that pull the player (stronger near the center).
- *Phase 3:* Wick lights the Lantern's wick (a scripted moment: the player must stand on the Lantern for 3 s while dodging). The Lantern starts to burn and shrinks the water back; the Undertow's attacks become desperate and fast but it takes double damage.
- Ending: the Lantern relights. Cut to ending panels.

### Later-unlocked final bosses (Milestone 7)
- **The Keeper of Hours** (alternate finale, via the Grace path): a calm, huge clock automaton; time-manipulation attacks (rewinding its own shots).
- **The Hollow Wick** (alternate finale, via the Debt path): a corrupted flame; mirrors the player's items.

---

## 20. Drops

### Room-clear reward
- Chance: `0.35 + 0.03 × Luck` (cap 0.8). Not in special rooms or boss rooms.
- Table (weights): gears 30, wax 15, key 12, flare 12, oil 5, crate 8, locked chest 6, ember 6, tincture 3, clock card 3.
- If the player is at 1 heart or less, wax weight doubles.

### Enemy drops
- Each enemy has a 4% chance (+0.5% per Luck) to drop one pickup from `enemy_common`. Champions always drop one.

### Item pools
- Pools: **Treasure, Shop, Boss, Secret, Bargain, Grace, Book, Star, Beggar, Chest**.
- Draws are weighted by each item's pool weight. Quality affects weight per pool (for example, the Treasure pool weights Quality 4 at 0.5×).
- Once an item is drawn **and seen on a pedestal**, it's removed from all pools for the run. If you leave it, it's not added back.
- When a pool is empty, draw from Treasure. If that's empty too, spawn a **Hollow Relic**: +1 Damage point, nothing else (should almost never happen).
- **Locked items** (not yet unlocked in meta progression) are never in pools.

---

## 21. Shops, beggars and machines

### Beggars (appear in secret rooms, workshops and sometimes ordinary rooms)
| Beggar | Takes | Pays out |
|---|---|---|
| **Tinker** | 1 gear per interaction | Random pickups; ~1 in 12 chance of an item from the Beggar pool, then leaves |
| **Waxmonger** | Half a wax heart | Gears and ember hearts; ~1 in 8 chance of an item from the Bargain pool |
| **Keyfinder** | 1 gear | Keys; sometimes a key ring; rarely Rusted Ring |
| **Flarewright** | 1 gear | Flares; rarely Fuse Chain |
| **Lampwright** | 1 gear | Oil; rarely an active item |

All beggars: payout chance is seeded; a beggar that pays out an item leaves. Hitting a beggar with a flare kills it, drops nothing, and lowers your Alcove chance by 10% for the floor.

### Machines
| Machine | Costs | Does |
|---|---|---|
| **Gear Press** (slot) | 1 gear | Random: nothing (60%), 2–3 gears, a pickup, a fly-swarm (spawns 3 Gnat Gears), rare item |
| **Wax Font** | Half a wax heart | 1–3 gears. Blown up: drops 3 wax |
| **Fortune Clock** | 1 gear | Shows a hint (secret room direction, tower whisper, unlock hint) or rarely an ember heart / charm |
| **Shell Swap** | 1 gear | A cup game: watch 3 cups shuffle, pick one (the shuffle is visual and fair, at a readable speed) |

All machines can be blown up with flares; they drop a small reward and can't be used afterward.

---

## 22. Characters

### Character data schema
```json
{
  "id": "wick",
  "name": "Wick",
  "blurb": "The last flame.",
  "stats": { "speed": 1.0, "fireRate": 2.7, "damage": 3.5, "range": 6.5, "shotSpeed": 1.0, "luck": 0 },
  "hearts": { "wax": 3, "ember": 0, "soot": 0 },
  "start": { "gears": 0, "flares": 1, "keys": 0, "items": [], "active": null, "consumable": null, "charm": null },
  "rules": [],
  "unlock": null
}
```

### Roster
| Character | Stats and start | Twist | Unlocked by |
|---|---|---|---|
| **Wick** | Base stats, 3 wax hearts, 1 flare | None. Balanced | Start |
| **Tallow** | Speed 0.85, Damage 4.0, 4 wax hearts, Tallow Pact | Big collider (8 px). Wax hearts heal double | Start |
| **Spark** | Speed 1.3, Damage 2.8, 2 ember hearts, no wax | Can't have wax hearts (section 9 rule). Fires 2 small parallel shots by default | Start |
| **Soot** | Speed 1.0, Damage 3.5, 3 soot hearts | Soot hearts only. Every time Soot is hurt, gain a flare. Starts with Sootborn-style immunity to own flares | Beat Matron Cistern without taking damage |
| **Gilda** | Speed 1.1, Luck 2, 2 wax hearts (gilded), 15 gears | Shops have one extra item slot. Gears are your Bargain currency (15 gears per container) | Spend 300 gears total across runs |
| **Ghostlight** | Speed 1.1, Damage 3.0, 1 ember heart | Flight and spectral shots. Can never gain wax hearts; ember pickups count as half. Dies in a couple of hits | Beat the Undertow with any character |
| **The Pair** (Milestone 7+, stretch) | Two small flames controlled together, mirrored | Both shoot; if either dies, the run ends. Each has its own hearts | Beat the Undertow with Tallow and Spark |

### Completion marks
Each character has a checklist card in the Journal. Marks for: each main boss, the Undertow, the two alternate finales, Hard mode clear, Daily Run clear. Getting all marks on a character unlocks a cosmetic flame color for them.

---

## 23. Meta progression

### Unlocks (first 30; more later)
Unlocks are earned by goals. When earned, show a parchment pop-up at the end of the run (never mid-fight). Each one adds something to the game.

Examples (put them in `unlocks.json`; write the rest in the same style):
| Goal | Unlocks |
|---|---|
| Beat Matron Cistern | The Gearworks biome (before this, runs end after floor 2 with a "the way down is blocked" ending) |
| Beat The Gearwright | The Drowned Archive biome |
| Beat The Bound Librarian | The Lantern Well biome |
| Beat The Glowmaw | The Great Lantern finale |
| Beat the Undertow | Ghostlight; Hard mode |
| Beat Matron Cistern without taking damage | Soot |
| Take 5 Bargains in total | Bargain items +6 to the pools |
| Take 5 Graces in total | Grace items +6 to the pools |
| Find 10 secret rooms | Chalk Nub charm |
| Blow up 20 machines | Fuse Chain |
| Die 10 times | Second Wick in pools ("even flames go out") |
| Hold 20 items in one run | Gear Reroller in pools |
| Trigger every transformation once | Alcove Seal in pools |
| Finish a Daily Run | Daily Run leaderboard history screen |

### Journal
- **Relics:** every item, charm and consumable, with art, name, tagline and description. Locked ones show a silhouette and the unlock hint.
- **Bestiary:** every enemy and boss, with kill counts. Unseen ones are hidden.
- **Lore:** collected notes.
- **Characters:** completion marks.
- **History:** last 50 runs: seed, character, floor reached, cause of death or ending, time, items held. Click a run to see its full item list and copy its seed.
- **Stats:** totals (runs, wins, deaths by cause, gears spent, flares used, play time).

---

## 24. Game modes

| Mode | Rules |
|---|---|
| **Normal** | The standard game |
| **Hard** (unlocked) | Enemy scaling from section 18; 10% fewer pickups; Alcove base chance 15%; shops cost 20% more; separate completion marks |
| **Seeded run** | Enter a seed. Seeded runs don't count for unlocks |
| **Daily Run** | Seed = the date (UTC). One attempt per day (a second try is allowed but marked as "practice"). Random character each day. Score = floors × 1,000 + bosses × 500 + gears × 10 + time bonus − damage taken × 50. Local leaderboard of your own past dailies only (no online backend) |
| **Trials** (challenges) | Preset rules. Start with 5: **Dark Hours** (permanent Gloom omen), **Glass Flame** (1 ember heart, start with Smolder), **Penniless** (no gears drop), **Clockwork Only** (only Clockwork-set items appear), **Flare Runner** (can't shoot; start with 99 flares and Fuse Chain). Each one unlocks something |

---

## 25. UI and screens

### Resolution and scaling
- Base resolution **272 × 176** (one room plus the HUD border), scaled up by the largest integer that fits. Letterbox the rest with a dark border pattern.
- Pixel-perfect rendering (`pixelArt: true`, `roundPixels: true`).
- Text uses a pixel font at fixed sizes (an open-license pixel font included in the repo with its license file, or a bitmap font you generate).

### HUD
- **Top left:** hearts (two rows of 6).
- **Under hearts:** gears, flares, keys with icons and counts.
- **Left edge, middle:** stats (Speed, Fire Rate, Damage, Range, Shot Speed, Luck) and the Alcove chance. Can be hidden in Settings.
- **Top right:** minimap (5 × 5 cell view centered on the current room; visited rooms filled, adjacent unvisited rooms outlined, special room icons when known).
- **Top center:** active item icon with charge bar.
- **Bottom right:** consumable and charm slots.
- **Bottom center:** boss HP bar (during boss fights only).
- **Omen icon** under the minimap when active.
- **Pickup banner:** when picking up an item, its name and tagline appear in the top center for 2.5 s. Doesn't block gameplay.
- **Floor card:** between floors, a 1.5 s card with the biome and floor name ("The Flooded Belfry II") and a tower whisper.

### Screens
- **Title:** game logo, Wick flickering, Continue (if a saved run exists, from Milestone 7), New Run, Daily Run, Trials, Journal, Settings, Quit (desktop build only).
- **Character select:** characters in a row; locked ones as silhouettes with unlock hints; stats and starting items shown; seed field (optional); Normal/Hard toggle.
- **Pause:** resume, restart, settings, quit to title. Shows all held items as icons; hover/select shows name and description. Shows the seed. Shows the full map.
- **Game over:** "Your flame went out." Cause of death (the enemy or hazard drawn), floor reached, time, items held, new unlocks. Buttons: new run (same character), new run (choose), title. **Instant: under 5 seconds from death to a new run.**
- **Victory:** ending panels, then a summary like game over, plus completion marks earned.
- **Settings:** see section 26.

### Map overlay (Tab)
- The full floor map, centered, over a dimmed game.
- Icons for special rooms. Your position blinks. Unvisited but known rooms are outlined.

---

## 26. Settings

| Category | Options |
|---|---|
| Audio | Master, music, SFX volumes (0–100%); mute when the window loses focus |
| Video | Fullscreen; scale (auto or a fixed integer); screen shake (0–100%, default 70%); flashes (normal / reduced); damage numbers on/off |
| Gameplay | Show stats on HUD; show Alcove chance; thicker enemy-shot outlines; auto-fire toggle (hold any shoot key once to keep firing in that direction until another is pressed) |
| Controls | Rebind keyboard and gamepad; stick dead zone; reset to defaults |
| Data | Export save (download a JSON file); import save; reset all progress (two-step confirm) |

---

## 27. Art direction

### Palette
A limited palette of 32 colors, defined in `src/art/palette.ts` and used everywhere. Rules:
- **Player and player shots:** warm (cream, amber, orange, yellow). Brightest things on screen.
- **Enemies:** cool and muted (slate, teal, rust, violet).
- **Enemy shots:** cool and bright (cyan, violet, white) with a 1-px dark outline.
- **Pickups:** saturated and distinct per type (gears brass-gold, keys silver, flares red, wax cream, ember orange-red, soot dark gray with orange sparks).
- **Backgrounds:** low contrast, darker than everything on them.
- **Each biome** has its own 8-color sub-palette for floors and walls.

### Sprites
| Thing | Size | Animations |
|---|---|---|
| Wick | 16 × 16 | Idle (flicker, 4 frames), walk (4 per direction), shoot (2 per direction), hurt (2), death (8: shrinks to a wisp of smoke), item pickup (hold item overhead, 1) |
| Ordinary enemies | 16 × 16 or 24 × 24 | Idle, move, tell, attack, hurt flash (shader/tint, not frames), death (4–6) |
| Bosses | 48 × 48 to 96 × 96 | Per-attack tells and attacks, phase changes, death (10+) |
| Items | 16 × 16 | Static on a pedestal with a slow bob |
| Pickups | 8 × 8 to 12 × 12 | Small spin or shimmer |
| Shots | 6–12 px | 2-frame shimmer, impact burst (4) |

### Lighting
- Wick gives off light. In normal rooms, a soft warm vignette centered on Wick (radius 7 tiles, barely noticeable).
- In the Lantern Well, and under Gloom, real darkness: a render texture mask with soft-edged light circles around the player, lit lanterns, glowing shots and fungus.
- Fire-type effects (burn, Pitch Pot puddles) also emit small light.

### Placeholder art (Milestones 1–7)
- Generate placeholders in code (`src/art/placeholders.ts`) at boot: simple shapes in palette colors, each type clearly different.
  - Wick: a yellow teardrop with an orange core. Shots: orange circles.
  - Enemies: colored shapes by role: chasers are circles, turrets squares, flyers triangles, elites hexagons; with a 2-letter label.
  - Bosses: big shapes with a label and a visible "facing" notch.
  - Pickups: small icons (gear = cog outline, key = simple key shape, etc.).
- Every placeholder has the **same size and collider as the real art will**, so gameplay doesn't change when art arrives.
- Write an `ART_GUIDE.md` that lists every sprite needed, its size, animation frames and palette notes, so an artist (or me) can make them.

### Asset pipeline (Milestone 8)
- Art made in Aseprite, exported as sprite sheets + JSON, packed into one atlas per category (player, enemies, bosses, items, ui, tiles).
- Load via Phaser's atlas loader. Placeholder art and real art share the same frame names, so switching is a data change.

---

## 28. Audio

### Sound effects (placeholders generated at boot with a tiny Web Audio synth in `src/audio/synth.ts`)
Needed: shoot, shot hit (enemy), shot hit (wall), enemy hurt, enemy death (small/large), player hurt, player death, pickup per type (gear, key, flare, heart, oil, item), item pickup fanfare, door open, door locked thud, room clear chime, flare fuse + explosion, chest open, shop buy, can't afford, beggar payout, machine spin, active use (generic + per item where it matters), charge full ping, boss intro, boss phase change, boss death, transformation, secret room reveal, trapdoor, Alcove appear, menu move, menu select, menu back.

### Rules
- No more than 4 instances of the same sound at once; extra ones are dropped.
- Slight random pitch variation (±5%) on frequent sounds (shoot, hit), using the `cosmetic` RNG stream.
- Music ducks by 40% during the pause menu.

### Music
- One track per biome, plus boss tracks (mini-boss, main boss, finale), title, game over, victory.
- **Layered for intensity:** each biome track has a calm layer and a combat layer that fades in (0.5 s) while enemies are alive and fades out (2 s) after a room is cleared.
- For Milestones 1–7, music can be silence or a simple generated drone. Real music comes in Milestone 8 (I'll supply it, or you'll write a short procedural score if I ask).

---

## 29. Game feel ("juice")

| Event | Feedback |
|---|---|
| Shooting | 1-px recoil of Wick opposite the shot direction; tiny muzzle flash |
| Shot hits enemy | Enemy flashes white 4 steps; small spark burst; knockback |
| Shot hits wall | Small spark puff; shot fizzles with a short arc down |
| Enemy dies | Death animation; small screen shake (2 px, 6 steps); scattered particles in the enemy's color |
| Big hit | Hit-stop (section 7) |
| Player hurt | Hit-stop 50 ms; screen shake 4 px; red vignette; flicker; heart icon cracks on the HUD |
| Room clear | Doors open with a creak; a soft chime; any reward pops out with a sparkle |
| Item pickup | Wick holds the item overhead for 0.4 s (the game doesn't freeze, but enemies in the room are already dead or the item is on a pedestal); banner; fanfare |
| Flare explosion | Screen shake 6 px; a white flash (respecting the reduced-flash setting); a scorch mark that fades over 10 s |
| Boss phase | Hit-stop; boss flashes; brief camera push toward the boss; sound sting |
| Transformation | Wick spins, sparkles, costume changes; a banner with the transformation name |
| Low health (1 heart or less) | Wick's flame shrinks; a slow heartbeat sound; a faint vignette pulse |

All screen shake goes through one camera-shake system that respects the Settings slider and uses the `cosmetic` RNG.

---

## 30. Milestones

Build one at a time. Each milestone has acceptance criteria; it's done when all of them pass and I've played it.

### Milestone 1 — Feel (movement and shooting)
- Project scaffold, scripts, lint rule against `Math.random`, folder structure, fixed-step loop, seeded RNG with tests, typed event bus, input system with keyboard and gamepad.
- One room (hand-made, 15 × 9) with walls and 4 rocks.
- Wick: movement with acceleration, 4-way shooting, shot inheritance, collision with walls and rocks.
- 3 enemies: Drip (with Droplets), Puddlejumper, Bellhop. Each with tells.
- Player health (wax only), damage, invulnerability, knockback, death, instant restart (R).
- Hit flash, hit-stop, screen shake, simple particles, placeholder sounds.
- Debug overlay (F1) with FPS, colliders, entity counts; console with `spawn`, `god`, `heal`, `kill`, `speed`.
- **Acceptance:** 60 fps steady; shooting and moving feel tight; every enemy attack has a visible tell; restart is instant; tests pass for RNG (same seed → same sequence; streams are independent).

### Milestone 2 — Floors
- Floor generation (section 14, 1×1 rooms) with `gen-check` and tests.
- Room templates loaded from Tiled JSON; 10 templates for the Belfry.
- Doors (normal, boss), room transitions, room-clear logic, enemies frozen briefly on entry.
- Minimap and Tab map overlay.
- Boss room with a placeholder boss (a big Bellhop with 150 HP) and a trapdoor to the next floor.
- 2 floors of the Belfry, then a placeholder "end of demo" screen.
- **Acceptance:** `gen-check` reports 0 invalid floors out of 10,000; the same seed always gives the same floors; room transitions are smooth; you can't get stuck in walls or doorways.

### Milestone 3 — Economy and items
- The stat pipeline (section 8) with tests and the `stats` debug command; HUD stats.
- All heart types (section 9) with tests; HUD hearts.
- Pickups and resources (section 10); chests; room-clear drops; drop tables.
- Item system: pedestals, pickup, inventory, the item data schema and validator; 10 simple stat items (1–5, 17, 18, 22, 23, 28).
- Treasure room and shop (with keys, locked doors, buying, can't-afford feedback).
- Flares: drop, explode, destroy rocks; secret rooms and deep secret rooms; cracked walls.
- Pause menu with held items and descriptions.
- **Acceptance:** tests pass for stats, hearts and pools; shops never sell an item you already hold; secret rooms are always findable by bombing the walls they touch; data validation catches a deliberately broken item file.

### Milestone 4 — Synergies
- Hook system (section 11) with all hooks, ordering rules, recursion guard and error guard.
- Shot composition: all 5 weapon types, multiplicity, movement, collision and on-hit behaviors, tint mixing.
- All 30 passive items and 10 active items (section 12); active charges and charge bar.
- Status effects (section 7).
- Transformations (section 11).
- `give` and `take` console commands.
- **Acceptance:** 20+ combination tests pass (section 11); no combination of any 5 items crashes (write a test that tries 2,000 random 5-item combinations and simulates 10 seconds of firing in an empty room); 150 shots on screen at 60 fps.

### Milestone 5 — Content
- All 12 enemies and 8 champion traits; enemy budget system; floor scaling.
- All 4 biomes with hazards (section 2) and 40 templates each; larger room shapes.
- All 4 mini-bosses and 4 main bosses; boss HP bar and name cards.
- The finale: the Undertow.
- Darkness lighting system (Lantern Well and Gloom).
- **Acceptance:** a full run from floor 1 to the Undertow is possible and takes 25–40 minutes for a decent player (estimate by you playing with `god` off and debug items reasonable); each boss has been played by you and its tells confirmed; no softlocks (test: every room template can be cleared with only the base character).

### Milestone 6 — Systems
- Consumables: tinctures with identification, clock cards, charms (section 13).
- Remaining special rooms (section 15): challenge, sacrifice, library, workshop, observatory, vault.
- Alcoves (section 16), with Debt and Grace counters.
- Omens (section 17).
- Beggars and machines (section 21).
- Extra-life items.
- **Acceptance:** every special room has spawned and been tested; the Alcove chance on the HUD matches the formula (tests); omens show their icon and banner; no consumable effect can softlock the game (for example, teleporting during a boss fight is blocked).

### Milestone 7 — Progression and modes
- Save system with versioning and migrations (tests: load an older-version save).
- Meta progression: unlocks (section 23), completion marks, Journal (all tabs), run history.
- Characters (section 22), character select, locked characters.
- Game modes: Hard, seeded runs, Daily Run with local scores, 5 Trials.
- Alternate finales (Keeper of Hours, Hollow Wick).
- Save-and-quit mid-run (between rooms only) and Continue.
- Settings screen (section 26), fully working, including rebinding and save export/import.
- Title screen, intro panels, ending panels (placeholder art), tower whispers.
- **Acceptance:** a brand-new save starts with only the first biome and 3 characters; every unlock can be earned; Daily Run gives the same seed to the same date; exporting and importing a save round-trips exactly; the input-replay test passes.

### Milestone 8 — Polish
- Real art (from my Aseprite files, or improved generated art if I ask) via the atlas pipeline.
- Real sound effects and music (supplied by me, or generated if I ask), with layered combat music.
- All juice from section 29.
- Tutorial: a short optional first floor teaching move, shoot, flares, keys, items and doors, with hints drawn on the floor.
- Balance pass: run 20 simulated or played runs, gather numbers (time per floor, damage taken per floor, items per run, death causes) and adjust `tuning.json`. Report the numbers before and after.
- Performance pass: profile a worst case (Lantern Well, darkness, 8 enemies, beam + split + homing build); hold 60 fps on a mid-range laptop.
- Desktop wrapper notes (Tauri or Electron), but don't add it without asking.
- **Acceptance:** I play three full runs and sign off.

---

## 31. Balance targets

| Measure | Target |
|---|---|
| Ordinary room clear time | 8–25 s |
| Mini-boss fight | 30–60 s |
| Main boss fight | 45–90 s; finale 2–3 min |
| Full run (Undertow) | 25–40 min |
| Items held at the finale (typical) | 12–18 |
| Damage per floor (decent player) | 1–2 hearts on floors 1–4, 2–3 on floors 5–8 |
| First Undertow win | Around run 15–30 for a genre-experienced player |
| Starting DPS | ~9.5 (3.5 damage × 2.7 shots/s) |
| End-of-run DPS (typical build) | 60–150; broken builds 400+ (this is fine and fun) |

Bosses' HP is set so a typical build at that point clears them in the target time; the debug `stats` command should print current DPS to help tune this.

---

## 32. Testing summary

| Test file | Covers |
|---|---|
| `rng.test.ts` | Same seed → same values; streams don't affect each other; seed strings hash consistently |
| `stats.test.ts` | Every formula; caps; ordering; recomputation |
| `health.test.ts` | Damage order; healing rules; cap; zero-wax characters; extra lives |
| `shots.test.ts` | Composition order; the 20+ named combinations; the 2,000 random 5-item combinations |
| `hooks.test.ts` | Ordering; recursion guard; error guard |
| `pools.test.ts` | Weights; removal on sight; fallback; locked items excluded |
| `floorGen.test.ts` | Validity rules (section 14); determinism; performance |
| `drops.test.ts` | Room-clear formula; luck effects; low-health wax boost |
| `save.test.ts` | Round-trip; migrations from every old version |
| `replay.test.ts` | Recorded inputs + seed → same final state hash |
| `data.test.ts` | Every data file validates; every item, enemy and room reference points to something that exists |

Run `npm test` after every change set. **The exit code is the truth.** A milestone isn't done if any test fails or is skipped.

---

## 33. Out of scope (for now)

- Online multiplayer or online leaderboards (no backend).
- Mobile and touch controls.
- Mod support (keep data-driven so it's easy later, but no mod loader yet).
- Localization (keep all player-facing text in data files with ids so it's possible later).
- Achievements on a platform (Steam etc.).
- Local co-op (stretch goal after Milestone 8; design the input system so a second player is possible).

---

*End of prompt. Start with Milestone 1.*
