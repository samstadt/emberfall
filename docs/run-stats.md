# Run stats from real play

Steve asked (2026-12-12) for balance to come from his own runs, not only the bot's.

## In the game

Every run that ends (won or lost; not the tutorial) is logged on the device: the game version, character, mode,
where and how it ended, seconds on each floor, half hearts lost on each floor and to each source, and every fight:
a room that had enemies when Wick came in, timed from coming in until it was cleared (or left, or the run ended),
with the hits it cost, the boss's id for a boss room, and how many items were held. The last 200 runs are kept in
their own save record (`emberfall.playlog`), apart from progress; Reset all progress clears it too.

**Settings → Data → Export run stats** downloads them as `emberfall-runs-<date>.json`. Send that file over and
the next balance pass uses it.

Runs where debug commands were used are logged with `cheated: true` and left out of the report.

## Reading a file

    PLAYLOG=~/Downloads/emberfall-runs-2026-12-12.json npm run playlog
    PLAYLOG=… PLAYLOG_OUT=report.md npm run playlog

The report lists each run, the median time and hearts lost per ordinary room on each floor, each boss's tries,
wins and median time to beat, where runs ended and to what, and what took the most hearts. Code:
`src/meta/playlog.ts` (logging; the open run's numbers live in the tally so a saved run keeps them),
`src/meta/playlogReport.ts` (the sums), `scripts/playlog-report.ts`.

Next to the bot's numbers (`npm run balance`, `npm run room-check`), this replaces the guess that a person takes
the bot's time ÷ 0.65.

## Code review (2026-12-12)

- The Settings → Data hint ("Your last N runs") asked for the count every frame, and each ask read and parsed the
  whole log. `Saves.playLogCount()` now keeps its answer until a run is added or progress is reset.
- `Saves.addPlayLog()` never throws. If the browser's storage is full it drops the older half of the log and tries
  again; if that fails too the run goes unlogged. Before, a full store would have stopped `Run.recordEnd` before the
  run was recorded, unlocks were given and the saved run was cleared. Tests in `tests/playlog.test.ts`.
