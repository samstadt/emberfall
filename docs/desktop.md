# Desktop app notes (Windows first)

## Status (2026-12-12): the Windows app is built with Electron

Steve picked Electron. `npm run dist:win` makes, in `release/desktop/`:

- `Emberfall-<version>-portable.exe`: one file, nothing to install. Double-click it to play. It unpacks itself to a
  temp folder each launch, so the first few seconds are a little slower than an installed app.
- `Emberfall-<version>-win.zip`: the same app unpacked. Unzip anywhere and run `Emberfall.exe` (starts faster).

`npm run desktop` builds the game and opens it in Electron on the machine you're on (Mac, Linux or Windows).

How it's put together:

- `desktop/main.cjs`: one window, sized to the biggest whole multiple of 544 × 352 that fits 90% of the screen, no
  menu bar, F11 for fullscreen, sound allowed to start at once, one copy at a time, links open in the real browser.
  The game is served from `dist/` through an `app://` scheme so it has a fixed origin: saves (localStorage) stay
  between launches, in `%APPDATA%\Emberfall` on Windows. Nothing outside `dist/` can be read, and Chromium's
  component updater is off, so the app makes no network requests.
- `desktop/icon.png`: Wick, the same picture as the Mac app's icon; electron-builder turns it into the `.ico`.
- `package.json` `build` block (electron-builder): app id `com.emberfall.game`, packs only `dist/`, `desktop/` and
  `package.json` (Phaser moved to devDependencies because Vite bundles it; it was being copied into the app).
- The app uses the release build (`npm run build`): no debug console.

Not done: a Setup installer (NSIS or MSI). electron-builder has to run the installer stub under Wine to make the
uninstaller, and Wine crashes at start in this container ("free(): invalid pointer"), so the installer target was
dropped. It can be added back (`"target": "nsis"`) and built on a Windows PC or a GitHub Actions Windows runner.
The app isn't code-signed, so Windows SmartScreen will warn the first time (More info → Run anyway).

Tested here: the Linux build of the same app starts headless, loads `app://emberfall/index.html`, shows the title,
starts the tutorial, reads `atlas/manifest.json`, refuses files outside `dist/`, and keeps localStorage across a
restart. The Windows `.exe` carries its icon and version info (Emberfall 1.1.0). It has not been run on Windows yet:
the checklist below is for that first run.

The notes below were written before the choice.

## What the game needs from a wrapper

Very little. `npm run build` writes a folder that already works from any location:

- `vite.config.ts` has `base: './'`, so `dist/index.html` finds its script by a relative path.
- All art and sound are made in code at start-up. The only files fetched after the page loads are
  `atlas/manifest.json` and any atlas PNG/JSON pairs it lists (see `ART_GUIDE.md`).
- Saves are three `localStorage` keys (`emberfall.settings`, `emberfall.progress`, `emberfall.run`). Settings has
  Export and Import, so a save can be carried from the browser to the app by hand.
- A run is saved by Save and quit and when the page is closed (`pagehide`), so closing the app window keeps it.
- Input is the keyboard and the standard Gamepad API. Sound is Web Audio and starts on the first key press.
- Fullscreen and window scale are already settings (`main.ts` applies them through Phaser's scale manager).

So the wrapper's whole job is: open a window on `dist/index.html`, keep `localStorage` between launches, hide the
menu bar, let Fullscreen work, and produce an installer.

## The two options

|                                 | Electron                                                                                            | Tauri 2                                                                                                                           |
| ------------------------------- | --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| What runs the page              | Its own copy of Chromium, the same engine on every machine                                          | The system's WebView2 on Windows (WKWebView on macOS, WebKitGTK on Linux)                                                         |
| Installer size                  | Roughly 80–100 MB                                                                                   | A few MB (plus WebView2 if the PC lacks it)                                                                                       |
| New tools                       | Two dev dependencies: `electron`, `electron-builder`. No new language.                              | The Rust toolchain, the Tauri CLI, and a `src-tauri/` folder                                                                      |
| Building the `.exe` off Windows | electron-builder builds Windows targets from macOS or Linux                                         | Only the NSIS installer, "with caveats"; Tauri's docs call it a last resort and point to a Windows machine or CI                  |
| Behaves like the browser build  | Yes: same Chromium as the playable link was tested in                                               | On Windows, close (WebView2 is Chromium). On macOS the Gamepad API and audio differ in WKWebView and would need their own testing |
| Tested here                     | I can build and smoke-test it in the container (Linux, under Wine for the Windows target if needed) | I can't run a Windows WebView2 here, so the first real test would be on a Windows PC                                              |

Versions when this was written: Electron 45.7.0 (Chromium 156, Node 24), electron-builder 26, Tauri 2.

**Recommendation: Electron.** The game was built and tested in Chromium, the build works from the Mac or the
container, and nothing new has to be learned or installed beyond two dev dependencies. The cost is download size,
which matters little for a game. Tauri is the better pick only if a small download matters more than build
convenience.

## Work once the choice is made

### Electron (about half a day)

1. Add `electron` and `electron-builder` as dev dependencies.
2. `desktop/main.cjs`, about 40 lines: one `BrowserWindow` (1088 × 704 content size, resizable, menu bar hidden),
   `autoplayPolicy: 'no-user-gesture-required'` so the title music starts at once, F11 for fullscreen, and the
   page served through a small custom `app://` scheme so the atlas loader's requests behave as they do on the
   web (plain `file://` pages can't fetch their neighbours in every case).
3. `package.json`: a `"build"` block for electron-builder (app id, `files: ["dist/**", "desktop/**"]`, Windows
   targets `nsis` for an installer and `portable` for a single `.exe`), and scripts `desktop` (run it) and
   `dist:win` (build it).
4. An icon (`build/icon.ico`), drawn from Wick's sprite.
5. Build, then test on a real Windows PC (checklist below).

### Tauri 2 (about a day, plus a Windows machine or CI)

1. Install Rust and the Tauri CLI; `npm create tauri-app`-style scaffold into `src-tauri/` pointing at `dist/`.
2. `tauri.conf.json`: window size, title, `frontendDist: "../dist"`, `beforeBuildCommand: "npm run build"`,
   WebView2 install mode (`downloadBootstrapper` is the default and adds nothing to the installer; `offlineInstaller`
   adds about 127 MB and needs no internet).
3. Build on Windows (or GitHub Actions with a Windows runner) for `.msi` and `-setup.exe`. From macOS or Linux
   only the NSIS `-setup.exe` can be built, and it needs NSIS, LLVM, the `x86_64-pc-windows-msvc` Rust target and
   `cargo-xwin`.
4. Icon set generated by `tauri icon`.
5. Test on Windows 10 and 11.

## Mac Dock icon (no wrapper)

Steve asked for a Dock icon on 2026-12-11, before the Electron or Tauri choice. `npm run mac-app` builds
`release/Emberfall.app` with nothing to install:

- The production build (no debug console) is copied in with its script written into `index.html`, so the game
  runs from a file:// address with no server.
- The app is a small shell script that opens that page as a window of its own in Chrome, Edge, Brave or Chromium,
  or in the default browser if none of those is installed. The Dock shows the browser's window, not a separate
  app.
- The icon (`release/emberfall-icon.png`, packed into `Emberfall.icns`) is Wick, drawn by the game's own sprite
  code.
- Saves live in that browser's storage for file:// pages, so they are separate from the saves in the playable
  link.
- Art files in `public/atlas` are not used there (a file page can't read other files); the drawn art is used.

Rebuild it after changes (`npm run mac-app`) and replace the copy in Applications. A proper app with its own
window and saves next to it is what Electron or Tauri adds.

## Things that are the same either way

- **Unsigned apps warn.** Without a code-signing certificate Windows SmartScreen shows "Windows protected your
  PC" on first launch (More info → Run anyway). A certificate costs money every year and is only worth it if the
  game is going to strangers.
- **Saves live with the app**, not with the browser. A player moving from the web build uses Settings → Export,
  then Import in the app.
- **The release build has no debug console.** `npm run build` leaves it out; `npm run build:playtest` keeps it.
  The app should ship the first.
- **Art swaps keep working**: `atlas/` sits inside `dist/`, so dropping atlas files there and listing them in
  `manifest.json` works in the app as on the web.

## Test checklist for the first Windows build

- Installs, starts, and shows the title with music.
- Keyboard and an Xbox-style controller both work; rebinding sticks after a restart.
- Fullscreen on and off from Settings; window scale changes apply.
- A run saved with Save and quit is offered as Continue after closing and reopening the app.
- Export in the browser build, Import in the app: progress carries over.
- 60 fps in a Lantern Well room with a busy build (F1 overlay in a playtest build shows fps and step time).
- Alt+F4 mid-run: Continue is offered next time, from the start of the room Wick was in.

## Code review (2026-12-12)

- Spell check is off (`webPreferences.spellcheck: false`). With it on, Electron fetched spell-check dictionaries
  from Google's servers at every start; seen in the packaged build's network traffic, gone after the change. The
  game has no text boxes.
- A second launch now sets nothing up after losing the single-instance lock (Electron's documented pattern).
- Checked the packaged build (`electron-builder --linux dir`, files inside app.asar) with Playwright `_electron`:
  it loads `app://emberfall/index.html`, the title screen draws and the atlas manifest fetches with 200.

## Sources

- Electron releases: https://electronjs.org/
- electron-builder targets and cross-platform builds: https://electron.build/docs
- Tauri 2 Windows installers, cross-compiling and WebView2 modes: https://v2.tauri.app/distribute/windows-installer/
- Tauri 2 prerequisites: https://v2.tauri.app/start/prerequisites
