# Touch controls (2026-12-12)

Steve: "add mobile controls".

- `src/ui/touch.ts` (`TouchControls`): page elements over the game, shown on touch screens
  (`pointer: coarse`), or forced with `?touch=1` / hidden with `?touch=0`. `services.touch` says it's on.
- In a run: press and drag anywhere on the left half to move (a stick appears under the thumb, full tilt at
  56 px); the same on the right half aims and shoots, snapped to the four directions like a pad's right stick.
  Buttons in two narrow columns at the right (so on a phone they sit beside the game, not over it): ITEM, USE,
  FLARE, SWAP; pause (II) and MAP at the top.
- Everywhere else (title, menus, pause, game over, the intro): a d-pad and OK/BACK.
- Buttons press the key they stand for through `InputSystem.touchKey` (the first key bound to the action), so
  every screen treats them as keys, rebinding included. Sticks feed `InputSystem.setTouchSticks`; a held key or
  the pad wins over them. `usingTouch` switches the first-room hint to "LEFT THUMB MOVES RIGHT THUMB SHOOTS"
  and the floor writing to thumbs and buttons.
- The layout changes drop whatever a thumb was holding (a stick held into the pause menu doesn't keep walking).
- Phones: `computeZoom` shrinks the game below 1x when the screen is smaller than 544 x 352, whatever the scale
  setting. Held upright, a "turn your phone sideways" cover shows and the run pauses. The page blocks pinch
  zoom and scrolling (viewport meta, `touch-action: none`).
- Not done: typing a seed (needs a keyboard), tutorial lesson text still names keys, no haptics.
- Tested: `tests/input.test.ts` (sticks, buttons as keys, keys win); Playwright as an iPhone 13 in landscape
  (title → character select → run with the d-pad and OK, moving with the left stick, shooting with the right,
  pause and resume) and upright (cover, run paused); desktop shows no overlay.

## Code review (after delivery)

- The ending's story panels now get the menu keys (OK, BACK) instead of the run's sticks and buttons.
- Turning the phone upright pauses the run even when "Pause when unfocused" is off (`Services.screenCovered`).
- Run buttons look up their key at each press, so a key changed in Settings moves the button with it.
- The first room's floor writing names thumbs or keys by the last thing used, as the HUD's hint line does.

Checked in the browser on an iPhone 13 size held sideways (/home/user/playtest/tc4.mjs, tc5.mjs). 519 tests pass.

## Full screen

A FULL button (top right, on every touch screen) puts the page in full screen, hiding the browser's bars; it
then reads EXIT. iPhone browsers only let videos go full screen, so there the button shows a short note instead
(the game already fills all the height the page gives it). Works on Android phones and iPads, if the page that
embeds the game allows it. Checked in the browser on an iPhone 13 size (/home/user/playtest/fs1.mjs).
