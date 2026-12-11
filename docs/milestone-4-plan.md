# Milestone 4 plan — Synergies

## Files

**New code** (`src/systems/combat/`, so `world.ts` stops growing)

- `hooks.ts`: the 13 hooks from §11.
  - Handlers run in pickup order.
  - A recursion guard lets a hook nest at most once per event.
  - An error guard logs and skips a broken handler instead of ending the run.
- `effects.ts`: the code behind each hook effect, by name. Items name an effect and give its numbers in JSON.
- `volley.ts`: shot composition (§11), as a pure function from held items to a list of shots, in seven steps:
  1. Base shot.
  2. Weapon type.
  3. Multiplicity.
  4. Movement behaviours.
  5. Collision behaviours.
  6. On-hit and on-expire effects.
  7. Final modifiers and tint mix.
- `shots.ts`: what each shot does every step:
  - Movement: homing, spiral, acceleration and boomerang.
  - Lob arcs, orbiting shots, blades going out and coming back, and beams.
  - Pierce, bounce and spectral (passing through rocks).
- `status.ts`: burn, freeze, slow, fear and charm on enemies, plus soak and slow on Wick. Bosses resist.
- `areas.ts`: patches on the ground and their timers. These are fire puddles, soot clouds, the Oil Flask's fire
  pool, Tidewalker's slowing trail and Sootborn's burning ground.
- `familiars.ts`: Clockwork Orbit cogs, moths and the Lantern Ghost.
- `actives.ts`: the 10 active items, the charge types (room, timed, single-use, none) and oil.
- `transformations.ts`: counting sets and applying the five bonuses.
- `src/entities/familiar.ts` and `src/entities/area.ts`.

**Changed code**

- `projectile.ts`: weapon kind, behaviour fields, a per-shot list of recently hit enemies for pierce, and a mixed
  tint.
- `world.ts`: fires volleys and runs hooks, status, areas, familiars, actives and transformations.
- `ai/*`: enemies aim at a target instead of always at Wick. A feared enemy runs away from Wick, and the others
  chase a charmed one.
- Schema and validator: the new item fields, active items and oil pickups.
- `Run.ts`: draws beams, lobs, orbit shots, blades, familiars, ground areas, status looks, the time-slow bubble
  and transformation costumes.
- `Hud.ts`: the active item and its charge bar.
- `Pause.ts`: also shows the active item.
- `placeholders.ts` and `synth.ts`.

**Data**

- `items.json` gains the other 20 passives and the 10 actives, with new fields:
  - `weapon`, `multiplicity`, `shotBehaviors`, `damageMult`, `tint`, `hooks`, `familiar`, `active` and
    `statsWhen` (stats that apply only while something is true).
- `pickups.json` and drop tables gain oil (small and full). The charged key gives 2 oil.
- `tuning.json` gains new sections: `weapons` (priority and numbers for each type), `status`, `areas`,
  `familiars`, `actives` and `transformations`.

**Tests**

- `hooks.test.ts`: ordering, the recursion guard and the error guard.
- `volley.test.ts`: composition rules.
- `status.test.ts`.
- `combos.test.ts`: 20+ combinations, covering every pair §11 lists.
- `actives.test.ts`.
- `transformations.test.ts`.
- `combo-check`: the 2,000 random 5-item runs.
- A 150-shot playtest in the browser.

## Decisions I'm making unless you say otherwise

1. **Three of the five weapon types have no item yet.** §12 has Smolder (beam) but nothing for lob, orbit or blade.
   - I'll build all five and test them in combinations.
   - You can try them with a new debug command, `weapon <spark|beam|lob|orbit|blade>`.
   - I won't invent new items for them.
2. **Prism Lens with Twin Flame gives 5 shots.** §11 says "counts add", so 3 + 2 = 5.
   - The shots fan across the widest spread.
   - The parallel gap from Twin Flame also applies.
3. **Two items wait for Milestone 6 systems.** Both work under `give` but stay out of every pool until then:
   - **Blueprint** needs consumables. Until then it says "nothing to change" and keeps its charge.
   - **Alcove Seal** needs alcoves. It records its +20% now.
4. **Pocket Sundial** keeps a snapshot each time you enter a room: hearts, gears, flares and keys.
   - Using it takes you back to the room before this one and restores that room's snapshot.
   - Items and opened chests stay as they are.
   - In the first room of a floor, nothing happens and the charge isn't spent.
5. **Teleporting actives (Pocket Sundial, Ferry Bell) only work in a cleared room,** so a boss fight can't be
   skipped. Milestone 6 sets this rule for consumables; I am applying it early.
6. **Fear and charm** are built and tested, but none of the 40 items applies them yet. Later enemies and items
   will.
   - A charmed enemy attacks other enemies, and its shots hurt them, not Wick.
   - The other enemies go after the charmed one.
7. **Beam numbers:**
   - Damage ticks every 6 steps, so 3 ticks in 0.3 s.
   - The beam reaches as far as the Range stat and is stopped by walls and rocks.
   - Charge time is 1.2 s × (2.7 ÷ Fire Rate).
   - Beam + bounce becomes +1 Range. Beam + lob-only effects become extra damage. The item description says so.
8. **Orbit:** shots circle Wick once (0.6 s) at 1.5 tiles out, then fly off in the direction you're shooting.
   - **Blade:** flies out to the Range stat, comes back to Wick, and hits each enemy at most once every 10 steps
     in each direction.
   - **Lob:** flies over rocks and enemies and explodes where it lands (1 tile, 100% damage).
9. **Familiars stay with Wick between rooms.** Moths from Moth Swarm and Mothkin share one limit of 6.
10. **The 2,000-combination test runs as `npm run combo-check`, like `gen-check`, so `npm test` stays quick.** A
    200-combination version runs in `npm test`.
11. **Picking up a new active drops the old one on a pedestal,** keeping its charge.
12. **Charges:**
    - Oil small gives 2 charges, and oil full fills the bar.
    - Room charges come from clearing a room (a boss gives 2), plus 1 more with Oil Reservoir.
    - Overcharge is lost.
