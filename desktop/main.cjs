/**
 * The Windows (and Mac/Linux) app: one window on the production build in dist/, served through a small app://
 * scheme so the page has a fixed origin (its localStorage saves stay put between launches) and the atlas loader
 * can fetch its files as it does on the web. Build with `npm run dist:win`; try it with `npm run desktop`.
 */
const { app, BrowserWindow, Menu, net, protocol, screen, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT = path.join(__dirname, '..', 'dist');

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);

// No Chromium component updates: the game never needs them. With spell check off (below) the app makes no
// network calls of its own.
app.commandLine.appendSwitch('disable-component-update');

// One copy at a time: a second launch brings the first window forward and sets nothing up itself.
const firstCopy = app.requestSingleInstanceLock();
if (!firstCopy) app.quit();

/** The game's own size (544 x 352) times the biggest whole number that fits in most of the screen. */
function windowSize() {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  const k = Math.max(1, Math.floor(Math.min((width * 0.9) / 544, (height * 0.9) / 352)));
  return { width: 544 * k, height: 352 * k };
}

function createWindow() {
  const win = new BrowserWindow({
    ...windowSize(),
    useContentSize: true,
    minWidth: 544,
    minHeight: 352,
    backgroundColor: '#0b0a12',
    title: 'Emberfall',
    icon: path.join(__dirname, 'icon.png'),
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      autoplayPolicy: 'no-user-gesture-required',
      backgroundThrottling: false,
      // Spell check would download dictionaries from Google at every start; the game has no text boxes.
      spellcheck: false,
    },
  });
  win.once('ready-to-show', () => win.show());
  // F11 toggles fullscreen (Settings has its own switch too).
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') {
      win.setFullScreen(!win.isFullScreen());
      event.preventDefault();
    }
  });
  // Links open in the real browser, never in the game window.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('app://')) event.preventDefault();
  });
  win.loadURL('app://emberfall/index.html');
  return win;
}

app.whenReady().then(() => {
  if (!firstCopy) return;
  Menu.setApplicationMenu(null);
  protocol.handle('app', (request) => {
    const { pathname } = new URL(request.url);
    const file = path.normalize(path.join(ROOT, decodeURIComponent(pathname)));
    // Nothing outside dist/.
    if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file))
      return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });
  createWindow();
  app.on('second-instance', () => {
    const w = BrowserWindow.getAllWindows()[0];
    if (w) {
      if (w.isMinimized()) w.restore();
      w.focus();
    }
  });
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => app.quit());
