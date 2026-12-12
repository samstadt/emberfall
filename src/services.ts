/** Long-lived services shared by every scene and every run. */
import { audioLevels } from './audio/check';
import { MusicPlayer } from './audio/music';
import { Synth } from './audio/synth';
import { CommandRegistry, DebugConsole } from './core/debug';
import { ACTIONS, InputSystem, type Bindings } from './core/input';
import { Rng } from './core/rng';
import type { Settings } from './core/settings';
import { Saves } from './meta/saves';
import type { GameData } from './schema';

export interface Services {
  data: GameData;
  input: InputSystem;
  synth: Synth;
  music: MusicPlayer;
  /** The live settings (the same object as saves.settings; call applySettings after changing it). */
  settings: Settings;
  saves: Saves;
  /** True in the desktop build (Quit appears on the title screen). Always false in the browser for now. */
  desktop: boolean;
  commands: CommandRegistry;
  console: DebugConsole;
  debugEnabled: boolean;
  /** Set on restart; cleared once R is released. */
  restartLock: boolean;
  /** Set when the window loses focus; the run reads and clears it (to pause, if the setting is on). */
  focusLost: boolean;
  /** The phone is upright and the "turn sideways" cover hides the game: the run pauses (setting or not). */
  screenCovered: boolean;
  /** On-screen touch controls are showing (src/ui/touch.ts): prompts talk about thumbs and buttons. */
  touch: boolean;
}

export function createServices(data: GameData): Services {
  // Debug tools: dev server, or a playtest build (npm run build:playtest). Never in npm run build.
  const debugEnabled = import.meta.env.DEV || import.meta.env.MODE === 'playtest';
  const saves = new Saves(data.tuning.feel.screenShake, data.tuning.input.deadZone);
  const settings = saves.settings;
  const bindings = settings.bindings;
  if (!debugEnabled) {
    // Leave F1 and backtick to the browser when there's nothing for them to open.
    bindings.keyboard.debugOverlay = [];
    bindings.keyboard.debugConsole = [];
  }
  const input = new InputSystem(window, bindings, settings.deadZone);
  const synth = new Synth(Rng.fromString('boot|cosmetic'));
  const music = new MusicPlayer(data.music, () => synth.rig());
  const commands = new CommandRegistry();
  const console = new DebugConsole(commands, (open) => {
    input.suppressed = open;
  });

  const unlock = (): void => synth.unlock();
  window.addEventListener('keydown', unlock);
  window.addEventListener('pointerdown', unlock);
  // Keyboard input needs page focus (the game may be embedded in a frame): say so instead of ignoring keys.
  const focusHint = document.getElementById('focus');
  const showFocus = (show: boolean): void => {
    focusHint?.classList.toggle('show', show);
  };
  focusHint?.addEventListener('pointerdown', () => {
    window.focus();
    showFocus(false);
  });
  window.addEventListener('blur', () => {
    if (settings.muteUnfocused) synth.setFocused(false);
    showFocus(true);
    services.focusLost = true;
  });
  window.addEventListener('focus', () => {
    synth.setFocused(true);
    showFocus(false);
  });
  if (!document.hasFocus()) showFocus(true);
  const services: Services = {
    data,
    input,
    synth,
    music,
    settings,
    saves,
    desktop: false,
    commands,
    console,
    debugEnabled,
    restartLock: false,
    focusLost: false,
    screenCovered: false,
    touch: false,
  };
  applySettings(services);
  // Debug builds: `await emberfallAudioCheck()` in the browser console measures every sound and track.
  if (debugEnabled)
    (globalThis as { emberfallAudioCheck?: unknown }).emberfallAudioCheck = () => audioLevels(data.music);
  return services;
}

/**
 * Puts the settings into effect: sound, the stick dead zone, auto-fire and the key lookup. Video settings
 * (scale, fullscreen) are applied by main.ts through `onVideoChange`. Shake, flashes, damage numbers, shot
 * outlines and the HUD read the settings as they draw.
 */
export function applySettings(s: Services): void {
  const st = s.settings;
  s.saves.settings = st;
  s.synth.setVolumes(st.masterVolume, st.sfxVolume, st.musicVolume);
  if (!st.muteUnfocused) s.synth.setFocused(true);
  s.input.deadZone = st.deadZone;
  s.input.autoFire = st.autoFire;
  s.input.rebuildLookup();
  videoListener?.(st);
}

/**
 * Makes `fresh` (an imported save's settings, or defaults) the live settings, in place: the input system and
 * every scene keep their references.
 */
export function adoptSettings(s: Services, fresh: Settings): void {
  const live = s.settings;
  const { bindings, ...rest } = fresh;
  Object.assign(live, rest);
  copyBindings(live.bindings, bindings, s.debugEnabled);
  applySettings(s);
  s.saves.saveSettings();
}

/** Copies `from` into `to` in place; the debug keys stay as they are. */
export function copyBindings(to: Bindings, from: Bindings, debugEnabled: boolean): void {
  for (const a of ACTIONS) {
    if (a === 'debugOverlay' || a === 'debugConsole') {
      if (!debugEnabled) {
        to.keyboard[a] = [];
        to.gamepad[a] = [];
      }
      continue;
    }
    to.keyboard[a] = [...from.keyboard[a]];
    to.gamepad[a] = [...from.gamepad[a]];
  }
}

let videoListener: ((st: Settings) => void) | null = null;

/** main.ts: called with the settings whenever they're applied (window scale and fullscreen). */
export function onVideoChange(fn: (st: Settings) => void): void {
  videoListener = fn;
}

export const SERVICES_KEY = 'services';
