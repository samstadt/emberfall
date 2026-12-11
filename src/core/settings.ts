/** Player settings (§26). Kept separate from meta progression, in their own save record. */
import { ACTIONS, defaultBindings, type Action, type Bindings } from './input';
import { isObject, SaveError, type RecordKind } from './save';

export interface Settings {
  // Audio
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  muteUnfocused: boolean;
  // Video
  fullscreen: boolean;
  /** -1: fill the window; 0: the largest whole-number scale that fits; otherwise that scale. */
  scale: number;
  /** 0..1, multiplies every screen shake. */
  screenShake: number;
  reducedFlashes: boolean;
  damageNumbers: boolean;
  // Gameplay
  showStats: boolean;
  showAlcoveChance: boolean;
  thickEnemyShotOutlines: boolean;
  autoFire: boolean;
  /** Open the pause screen when the window loses focus mid-run. */
  pauseUnfocused: boolean;
  // Controls
  bindings: Bindings;
  deadZone: number;
}

export function defaultSettings(screenShake: number, deadZone = 0.25): Settings {
  return {
    masterVolume: 0.6,
    musicVolume: 0.7,
    sfxVolume: 1,
    muteUnfocused: true,
    fullscreen: false,
    scale: -1,
    screenShake,
    reducedFlashes: false,
    damageNumbers: false,
    showStats: true,
    showAlcoveChance: true,
    thickEnemyShotOutlines: false,
    autoFire: false,
    pauseUnfocused: true,
    bindings: defaultBindings(),
    deadZone,
  };
}

const clamp01 = (v: unknown, d: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : d;
const bool = (v: unknown, d: boolean): boolean => (typeof v === 'boolean' ? v : d);

/** Keeps every known setting that looks right; anything missing or wrong gets its default. */
export function checkSettings(data: unknown, defaults: Settings): Settings {
  if (!isObject(data)) throw new SaveError('settings are not an object');
  const d = defaults;
  const out: Settings = {
    masterVolume: clamp01(data['masterVolume'], d.masterVolume),
    musicVolume: clamp01(data['musicVolume'], d.musicVolume),
    sfxVolume: clamp01(data['sfxVolume'], d.sfxVolume),
    muteUnfocused: bool(data['muteUnfocused'], d.muteUnfocused),
    fullscreen: bool(data['fullscreen'], d.fullscreen),
    scale:
      typeof data['scale'] === 'number' && Number.isInteger(data['scale']) && data['scale'] >= -1
        ? Math.min(8, data['scale'])
        : d.scale,
    screenShake: clamp01(data['screenShake'], d.screenShake),
    reducedFlashes: bool(data['reducedFlashes'], d.reducedFlashes),
    damageNumbers: bool(data['damageNumbers'], d.damageNumbers),
    showStats: bool(data['showStats'], d.showStats),
    showAlcoveChance: bool(data['showAlcoveChance'], d.showAlcoveChance),
    thickEnemyShotOutlines: bool(data['thickEnemyShotOutlines'], d.thickEnemyShotOutlines),
    autoFire: bool(data['autoFire'], d.autoFire),
    pauseUnfocused: bool(data['pauseUnfocused'], d.pauseUnfocused),
    bindings: checkBindings(data['bindings'], d.bindings),
    deadZone:
      typeof data['deadZone'] === 'number' ? Math.max(0.05, Math.min(0.6, data['deadZone'])) : d.deadZone,
  };
  return out;
}

function checkBindings(v: unknown, d: Bindings): Bindings {
  const out = defaultBindings();
  if (!isObject(v)) return out;
  const kb = v['keyboard'];
  const pad = v['gamepad'];
  for (const a of ACTIONS) {
    // The debug keys aren't the player's to change (and builds without debug tools blank them).
    if (a === 'debugOverlay' || a === 'debugConsole') continue;
    out.keyboard[a] = listOf(isObject(kb) ? kb[a] : undefined, 'string', d.keyboard[a]);
    out.gamepad[a] = listOf(isObject(pad) ? pad[a] : undefined, 'number', d.gamepad[a]);
  }
  return out;
}

function listOf<T extends string | number>(v: unknown, type: 'string' | 'number', d: T[]): T[] {
  if (!Array.isArray(v) || !v.every((x) => typeof x === type)) return [...d];
  return [...(v as T[])];
}

export function settingsRecord(screenShake: number, deadZone: number): RecordKind<Settings> {
  return {
    kind: 'settings',
    key: 'emberfall.settings',
    version: 2,
    migrations: {
      // Version 2 added FILL (-1) and made it the default: a save still on the old default (FIT) moves to it.
      1: (old) => (isObject(old) && old['scale'] === 0 ? { ...old, scale: -1 } : old),
    },
    fresh: () => defaultSettings(screenShake, deadZone),
    check: (data) => checkSettings(data, defaultSettings(screenShake, deadZone)),
  };
}

export type { Action };
