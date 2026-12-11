# Fixes after the UX, UI and QA review

The review (Claude Doc "Emberfall UX, UI and QA review", 2026-12-11) graded the game B+ and listed five quick
fixes. Steve said "Please do". What changed:

1. **Pause when unfocused.** When another window takes focus mid-run, the pause screen opens. New setting
   Gameplay → "Pause when unfocused" (on by default; `pauseUnfocused` in the settings save). `Services.focusLost`
   is set on window blur and read by `Run.update`; a blur on the menus before a run starts doesn't count.
2. **Item preview.** Standing within `tuning.hud.previewTiles` (1.8) tiles of a treasure or shop item shows its
   name, price (red if you can't afford it), "(ACTIVE)" for actives, and its description in the banner band.
   Shuffled Hands still hides it ("???"). Hidden while the pickup banner shows. `src/ui/preview.ts` wraps the text
   evenly in at most three lines.
3. **Up and Down in side-to-side menus** (Pause, game over, Daily) move the selection as Left and Right do. On
   Pause with items, Up/Down still go to the item grid first.
4. **HUD.** The stat panel fades to `statFadeAlpha` while Wick, an enemy or an enemy shot is under it. Empty heart
   containers have a light rim and dark centre. The boss bar is hidden once the run is over.
5. **Journal.** Unfound relics are silhouettes with "???" (like the Bestiary); locked ones stay darker with their
   unlock goal. The Characters tab has two-letter heads over the mark columns and a line explaining them.

Found on the way: one item description (Black Tallow's "¾") and one tincture (Gear Rain's "5–8") used characters the pixel
font can't draw. Both reworded; a test now checks every item and consumable name and description against the
font.

## Code review (after delivery)

Steve chose "Fix all 3":

1. The preview and the pickup banner drew over the gear, flare and key counters and the minimap. Both bands now
   sit under the rest of the HUD, and their text wraps at 40 characters (up to four lines in the preview) so it
   stays between the counters and the minimap.
2. The Journal's mark line said "each boss"; it now names which bosses give a mark.
3. The stat panel fades when any part of Wick, an enemy or an enemy shot reaches it, not just its centre.
