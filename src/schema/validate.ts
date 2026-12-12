/**
 * Hand-written validators for the data files. Each returns a list of human-readable errors;
 * an empty list means the data is good.
 */
import { MAP_ICON_NAMES } from '../art/mapIcons';
import { isPaletteKey } from '../art/palette';
import { MARKS } from '../meta/meta';
import {
  CELL_H,
  CELL_W,
  ROOM_SHAPES,
  doorSlots,
  slotClearZone,
  templateSize,
  type DoorSlot,
  type RoomShape,
} from './shapes';
import {
  CHARACTER_RULES,
  TRIAL_RULES,
  ACTIVE_EFFECTS,
  CHARM_PERK_KEYS,
  CONSUMABLE_EFFECT_KINDS,
  FAMILIAR_KINDS,
  HOOK_NAMES,
  NPC_KINDS,
  OMEN_IDS,
  PICKUP_KINDS,
  SHOT_BEHAVIOR_KINDS,
  STAT_CONDITIONS,
  STATUS_KINDS,
  TELL_KINDS,
  HAZARD_KINDS,
  SOLID_TILE_KINDS,
  TEMPLATE_OBJECT_TYPES,
  TILE_KINDS,
  TRANSFORMATION_PERKS,
  WEAPON_KINDS,
  type BehaviorDef,
  type EnemyDef,
  type HazardKind,
  type NpcKind,
  type RoomTemplate,
  type Side,
  type TemplateObject,
  type TemplateObjectType,
  type TileKind,
} from './types';

type Obj = Record<string, unknown>;

class Checker {
  readonly errors: string[] = [];
  constructor(private readonly file: string) {}

  fail(path: string, msg: string): void {
    this.errors.push(`${this.file}: ${path}: ${msg}`);
  }

  obj(v: unknown, path: string): Obj | null {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) {
      this.fail(path, 'expected an object');
      return null;
    }
    return v as Obj;
  }

  num(o: Obj, key: string, path: string, min = -Infinity, max = Infinity, optional = false): void {
    const v = o[key];
    if (v === undefined && optional) return;
    if (typeof v !== 'number' || !Number.isFinite(v)) return this.fail(`${path}.${key}`, 'expected a number');
    if (v < min || v > max) this.fail(`${path}.${key}`, `must be between ${min} and ${max} (got ${v})`);
  }

  int(o: Obj, key: string, path: string, min = -Infinity, max = Infinity, optional = false): void {
    const v = o[key];
    if (v === undefined && optional) return;
    this.num(o, key, path, min, max);
    if (typeof v === 'number' && !Number.isInteger(v)) this.fail(`${path}.${key}`, 'expected a whole number');
  }

  str(o: Obj, key: string, path: string, allowed?: readonly string[], optional = false): void {
    const v = o[key];
    if (v === undefined && optional) return;
    if (typeof v !== 'string' || v.length === 0)
      return this.fail(`${path}.${key}`, 'expected a non-empty string');
    if (allowed && !allowed.includes(v))
      this.fail(`${path}.${key}`, `must be one of ${allowed.join(', ')} (got "${v}")`);
  }

  bool(o: Obj, key: string, path: string, optional = false): void {
    if (optional && o[key] === undefined) return;
    if (typeof o[key] !== 'boolean') this.fail(`${path}.${key}`, 'expected true or false');
  }

  arr(o: Obj, key: string, path: string): unknown[] | null {
    const v = o[key];
    if (!Array.isArray(v)) {
      this.fail(`${path}.${key}`, 'expected a list');
      return null;
    }
    return v;
  }
}

/** Every leaf in tuning must be a finite number or boolean; a few values have tighter rules. */
export function validateTuning(data: unknown): string[] {
  const c = new Checker('tuning.json');
  const walk = (v: unknown, path: string): void => {
    if (typeof v === 'number') {
      if (!Number.isFinite(v)) c.fail(path, 'must be a finite number');
      // Stat floors can be negative (Luck goes down to −5); nothing else can.
      else if (v < 0 && !path.startsWith('stats.min.')) c.fail(path, 'must not be negative');
    } else if (typeof v === 'boolean') {
      // ok
    } else if (typeof v === 'string' && path.startsWith('weapons.priority[')) {
      // Weapon names: checked below.
    } else if (Array.isArray(v)) {
      v.forEach((x, i) => walk(x, `${path}[${i}]`));
    } else if (typeof v === 'object' && v !== null) {
      for (const [k, x] of Object.entries(v)) walk(x, path ? `${path}.${k}` : k);
    } else {
      c.fail(path, 'expected a number, boolean, list or object');
    }
  };
  walk(data, '');
  const t = c.obj(data, 'root');
  if (!t) return c.errors;
  const weapons = c.obj(t['weapons'], 'weapons');
  if (weapons) {
    const pr = c.arr(weapons, 'priority', 'weapons');
    if (pr && (pr.length !== WEAPON_KINDS.length || !WEAPON_KINDS.every((k) => pr.includes(k))))
      c.fail('weapons.priority', `must list each weapon once: ${WEAPON_KINDS.join(', ')}`);
  }
  const sim = c.obj(t['sim'], 'sim');
  if (sim) {
    c.int(sim, 'hz', 'sim', 30, 240);
    c.int(sim, 'maxCatchUpSteps', 'sim', 1, 20);
  }
  const player = c.obj(t['player'], 'player');
  if (player) {
    c.int(player, 'accelSteps', 'player', 1, 120);
    c.int(player, 'decelSteps', 'player', 1, 120);
    c.num(player, 'shotInheritance', 'player', 0, 1);
    c.num(player, 'tapFireBonus', 'player', 0, 0.5);
  }
  const es = c.obj(t['enemyShots'], 'enemyShots');
  if (es) {
    const max = typeof es['maxSpeed'] === 'number' ? es['maxSpeed'] : 220;
    for (const k of ['slow', 'normal', 'fast']) c.num(es, k, 'enemyShots', 1, max);
  }
  const combat = c.obj(t['combat'], 'combat');
  if (combat) {
    const halves = c.arr(combat, 'contactHalvesByFloor', 'combat');
    if (halves && halves.length < 9)
      c.fail('combat.contactHalvesByFloor', 'needs an entry for floors 1–8 and the finale');
  }
  return c.errors;
}

const BEHAVIOR_KINDS = [
  'chase',
  'hop',
  'ringShot',
  'burstShot',
  'splitOnDeath',
  'wander',
  'dart',
  'burrow',
  'circleDive',
  'charge',
  'summon',
  'deathBurst',
  'fanShot',
  'sweep',
  'selfDestruct',
  'rail',
  'bounceShot',
  'flood',
  'pistonPattern',
  'trail',
  'phase',
  'aimedShot',
  'frontShield',
  'decoys',
  'mirror',
  'teleport',
  'lineShot',
  'pageRing',
  'lure',
  'lunge',
  'douse',
  'wave',
  'hands',
  'whirlpool',
  'riseWater',
  'lanternRite',
  'rewindShot',
  'mirrorVolley',
] as const;
const SHOT_SPEEDS = ['slow', 'normal', 'fast'] as const;
const SHOT_COLORS = ['cyan', 'violet', 'shotWhite'] as const;
const TELLS = TELL_KINDS;
const SHAPES = ['circle', 'square', 'triangle', 'hexagon'] as const;

function checkTell(c: Checker, v: unknown, path: string): void {
  const t = c.obj(v, path);
  if (!t) return;
  c.str(t, 'kind', path, TELLS);
  c.int(t, 'steps', path, 1, 600);
}

/** Steps an attack keeps the enemy busy must leave at least this many free steps in its interval. */
const MIN_FREE_STEPS = 2;

/**
 * An attack whose interval is no longer than its own warning and action never leaves the enemy free, so its
 * other attacks would never get a turn.
 */
function checkInterval(c: Checker, b: Obj, path: string, busySteps: number, what: string): void {
  const interval = b['interval'];
  if (typeof interval !== 'number' || !Number.isFinite(busySteps)) return;
  if (interval < busySteps + MIN_FREE_STEPS)
    c.fail(
      `${path}.interval`,
      `must be at least ${busySteps + MIN_FREE_STEPS} (${what} take ${busySteps} steps, plus ${MIN_FREE_STEPS} free), or the enemy's other attacks never get a turn`,
    );
}

const tellSteps = (b: Obj): number => {
  const t = b['tell'] as Obj | undefined;
  return typeof t?.['steps'] === 'number' ? t['steps'] : NaN;
};

function checkBehavior(c: Checker, v: unknown, path: string, ids: Set<string>): void {
  const b = c.obj(v, path);
  if (!b) return;
  c.str(b, 'kind', path, BEHAVIOR_KINDS);
  switch (b['kind'] as BehaviorDef['kind']) {
    case 'chase':
      c.num(b, 'speedScale', path, 0, 10, true);
      break;
    case 'hop':
      c.int(b, 'interval', path, 1, 6000);
      c.num(b, 'range', path, 0, 20);
      c.int(b, 'airSteps', path, 1, 600);
      checkTell(c, b['tell'], `${path}.tell`);
      checkInterval(c, b, path, tellSteps(b) + Number(b['airSteps']), 'the warning and the hop');
      break;
    case 'ringShot':
      c.str(b, 'on', path, ['land', 'interval']);
      c.int(b, 'count', path, 1, 32);
      c.str(b, 'speed', path, SHOT_SPEEDS);
      c.str(b, 'color', path, SHOT_COLORS, true);
      c.int(b, 'interval', path, 1, 6000, b['on'] !== 'interval');
      c.num(b, 'angleOffsetDeg', path, -360, 360, true);
      c.num(b, 'spinDeg', path, -360, 360, true);
      c.num(b, 'hasteTo', path, 0.1, 1, true);
      if (b['tell'] !== undefined) {
        // Only interval rings show a tell; a landing ring's warning is the hop itself.
        if (b['on'] !== 'interval') c.fail(`${path}.tell`, 'only rings with on: "interval" can have a tell');
        else {
          checkTell(c, b['tell'], `${path}.tell`);
          checkInterval(c, b, path, tellSteps(b), 'the warning');
        }
      }
      break;
    case 'burstShot':
      c.int(b, 'interval', path, 1, 6000);
      c.int(b, 'count', path, 1, 32);
      c.int(b, 'spacing', path, 0, 600);
      c.str(b, 'speed', path, SHOT_SPEEDS);
      c.str(b, 'color', path, SHOT_COLORS, true);
      checkTell(c, b['tell'], `${path}.tell`);
      checkInterval(
        c,
        b,
        path,
        tellSteps(b) + Number(b['count']) * Number(b['spacing']),
        'the warning and the shots',
      );
      break;
    case 'splitOnDeath':
      c.str(b, 'into', path);
      if (typeof b['into'] === 'string' && !ids.has(b['into']))
        c.fail(`${path}.into`, `unknown enemy "${b['into']}"`);
      c.int(b, 'count', path, 1, 16);
      checkTell(c, b['tell'], `${path}.tell`);
      break;
    case 'wander':
      c.int(b, 'turnSteps', path, 1, 6000);
      c.num(b, 'speedScale', path, 0, 10, true);
      break;
    case 'dart':
      c.int(b, 'interval', path, 1, 6000);
      c.num(b, 'towardChance', path, 0, 1);
      break;
    case 'burrow':
      c.int(b, 'interval', path, 1, 6000);
      c.int(b, 'underSteps', path, 1, 6000);
      c.int(b, 'lagSteps', path, 0, 600);
      checkTell(c, b['tell'], `${path}.tell`);
      break;
    case 'circleDive':
      c.int(b, 'interval', path, 1, 6000);
      c.num(b, 'radiusTiles', path, 0.5, 10);
      c.num(b, 'diveSpeed', path, 1, 1000);
      c.int(b, 'diveSteps', path, 1, 600);
      checkTell(c, b['tell'], `${path}.tell`);
      break;
    case 'charge':
      c.num(b, 'chargeSpeed', path, 1, 1000);
      c.num(b, 'alignPx', path, 0, 64);
      c.int(b, 'stunSteps', path, 0, 600);
      c.int(b, 'cooldown', path, 0, 6000);
      checkTell(c, b['tell'], `${path}.tell`);
      break;
    case 'summon':
      c.str(b, 'into', path);
      if (typeof b['into'] === 'string' && !ids.has(b['into']))
        c.fail(`${path}.into`, `unknown enemy "${b['into']}"`);
      c.int(b, 'max', path, 1, 16);
      c.int(b, 'count', path, 1, 8, true);
      c.int(b, 'interval', path, 1, 6000);
      checkTell(c, b['tell'], `${path}.tell`);
      checkInterval(c, b, path, tellSteps(b), 'the warning');
      break;
    case 'fanShot':
      c.int(b, 'interval', path, 1, 6000);
      c.int(b, 'count', path, 1, 32);
      c.num(b, 'arcDeg', path, 0, 360);
      c.str(b, 'speed', path, SHOT_SPEEDS);
      c.str(b, 'color', path, SHOT_COLORS, true);
      c.num(b, 'rangeTiles', path, 0.5, 30, true);
      c.bool(b, 'fromFacing', path, true);
      c.bool(b, 'inks', path, true);
      checkTell(c, b['tell'], `${path}.tell`);
      checkInterval(c, b, path, tellSteps(b), 'the warning');
      break;
    case 'sweep':
      c.int(b, 'interval', path, 1, 6000);
      c.num(b, 'arcDeg', path, 0, 360);
      c.int(b, 'steps', path, 1, 600);
      c.int(b, 'every', path, 1, 60);
      c.str(b, 'speed', path, SHOT_SPEEDS);
      c.str(b, 'color', path, SHOT_COLORS, true);
      checkTell(c, b['tell'], `${path}.tell`);
      checkInterval(c, b, path, tellSteps(b) + Number(b['steps']), 'the warning and the stream');
      break;
    case 'selfDestruct':
      c.int(b, 'afterSteps', path, 1, 6000);
      checkTell(c, b['tell'], `${path}.tell`);
      break;
    case 'rail':
      c.num(b, 'speed', path, 1, 1000);
      c.num(b, 'insetTiles', path, 0.5, 4);
      break;
    case 'bounceShot':
      c.int(b, 'interval', path, 1, 6000);
      c.int(b, 'count', path, 1, 16);
      c.num(b, 'spreadDeg', path, 0, 360);
      c.str(b, 'speed', path, SHOT_SPEEDS);
      c.int(b, 'bounces', path, 0, 8);
      c.num(b, 'drag', path, 0.5, 1);
      c.int(b, 'lifeSteps', path, 1, 1200);
      c.str(b, 'color', path, SHOT_COLORS, true);
      checkTell(c, b['tell'], `${path}.tell`);
      checkInterval(c, b, path, tellSteps(b), 'the warning');
      break;
    case 'flood':
      c.int(b, 'interval', path, 1, 6000);
      c.int(b, 'wetSteps', path, 1, 6000);
      checkTell(c, b['tell'], `${path}.tell`);
      checkInterval(c, b, path, tellSteps(b), 'the warning');
      break;
    case 'pistonPattern':
      c.int(b, 'interval', path, 1, 6000);
      c.int(b, 'spacingTiles', path, 1, 8);
      break;
    case 'trail':
      c.int(b, 'lifeSteps', path, 1, 6000);
      break;
    case 'phase':
      c.int(b, 'visibleSteps', path, 1, 6000);
      c.int(b, 'hiddenSteps', path, 1, 6000);
      c.int(b, 'fadeSteps', path, 1, 600);
      c.num(b, 'speedScale', path, 0, 10, true);
      if (Number(b['fadeSteps']) * 2 >= Number(b['visibleSteps']))
        c.fail(`${path}.fadeSteps`, 'fading out and in must take less than the time it is visible');
      break;
    case 'aimedShot':
      c.int(b, 'interval', path, 1, 6000);
      c.int(b, 'count', path, 1, 16, true);
      c.num(b, 'spreadDeg', path, 0, 360, true);
      c.str(b, 'speed', path, SHOT_SPEEDS);
      c.str(b, 'color', path, SHOT_COLORS, true);
      c.num(b, 'homingDegPerSec', path, 0, 720, true);
      c.int(b, 'lifeSteps', path, 1, 1200, true);
      c.bool(b, 'glows', path, true);
      checkTell(c, b['tell'], `${path}.tell`);
      checkInterval(c, b, path, tellSteps(b), 'the warning');
      break;
    case 'frontShield':
      c.num(b, 'arcDeg', path, 10, 300);
      c.num(b, 'turnDegPerSec', path, 1, 720);
      break;
    case 'decoys':
      c.str(b, 'into', path);
      if (typeof b['into'] === 'string' && !ids.has(b['into']))
        c.fail(`${path}.into`, `unknown enemy "${b['into']}"`);
      c.int(b, 'count', path, 1, 8);
      c.int(b, 'interval', path, 1, 6000);
      c.int(b, 'holdSteps', path, 1, 6000);
      checkTell(c, b['tell'], `${path}.tell`);
      checkInterval(c, b, path, tellSteps(b), 'the warning');
      break;
    case 'mirror':
      c.int(b, 'delaySteps', path, 1, 110);
      c.int(b, 'fireEvery', path, 1, 600);
      c.str(b, 'speed', path, SHOT_SPEEDS);
      c.str(b, 'color', path, SHOT_COLORS, true);
      c.int(b, 'count', path, 1, 4, true);
      c.num(b, 'keepTiles', path, 0, 8);
      break;
    case 'teleport':
      c.int(b, 'interval', path, 1, 6000);
      c.int(b, 'goneSteps', path, 1, 600);
      checkTell(c, b['tell'], `${path}.tell`);
      checkInterval(c, b, path, tellSteps(b) + Number(b['goneSteps']), 'the warning and the time unseen');
      break;
    case 'lineShot':
      c.int(b, 'interval', path, 1, 6000);
      c.num(b, 'spacingTiles', path, 0.5, 4);
      c.int(b, 'gap', path, 1, 8);
      c.str(b, 'speed', path, SHOT_SPEEDS);
      c.str(b, 'color', path, SHOT_COLORS, true);
      checkTell(c, b['tell'], `${path}.tell`);
      checkInterval(c, b, path, tellSteps(b), 'the warning');
      break;
    case 'pageRing':
      c.int(b, 'interval', path, 1, 6000);
      c.int(b, 'count', path, 4, 64);
      c.int(b, 'gap', path, 1, 16);
      if (Number(b['gap']) >= Number(b['count'])) c.fail(`${path}.gap`, 'must be smaller than count');
      c.num(b, 'radiusTiles', path, 1, 20);
      c.num(b, 'shrinkTilesPerSec', path, 0.05, 10);
      c.num(b, 'spinDegPerSec', path, -360, 360);
      c.str(b, 'color', path, SHOT_COLORS, true);
      checkTell(c, b['tell'], `${path}.tell`);
      checkInterval(c, b, path, tellSteps(b), 'the warning');
      break;
    case 'lure':
      c.num(b, 'speed', path, 1, 400);
      c.num(b, 'reachTiles', path, 1, 20);
      c.num(b, 'orbitTiles', path, 0, 6);
      c.num(b, 'orbitDegPerSec', path, -720, 720);
      break;
    case 'lunge':
      c.int(b, 'interval', path, 1, 6000);
      c.num(b, 'speed', path, 1, 1000);
      c.int(b, 'steps', path, 1, 600);
      checkTell(c, b['tell'], `${path}.tell`);
      checkInterval(c, b, path, tellSteps(b) + Number(b['steps']), 'the warning and the lunge');
      break;
    case 'douse':
      break;
    case 'wave':
      c.int(b, 'interval', path, 1, 6000);
      c.num(b, 'speed', path, 10, 600);
      c.num(b, 'spacingTiles', path, 0.25, 4);
      c.num(b, 'gapTiles', path, 1.5, 8);
      c.str(b, 'color', path, SHOT_COLORS, true);
      checkTell(c, b['tell'], `${path}.tell`);
      checkInterval(c, b, path, tellSteps(b), 'the warning');
      break;
    case 'hands':
      c.int(b, 'interval', path, 1, 6000);
      c.int(b, 'count', path, 1, 8);
      c.int(b, 'rippleSteps', path, 1, 240);
      c.int(b, 'upSteps', path, 1, 240);
      c.num(b, 'radiusTiles', path, 0.25, 3);
      if (
        typeof b['interval'] === 'number' &&
        typeof b['count'] === 'number' &&
        typeof b['rippleSteps'] === 'number' &&
        typeof b['upSteps'] === 'number' &&
        b['interval'] < b['count'] * (b['rippleSteps'] + b['upSteps'])
      )
        c.fail(`${path}.interval`, 'must leave time for every hand (count × (rippleSteps + upSteps))');
      break;
    case 'whirlpool':
      c.int(b, 'interval', path, 1, 6000);
      c.int(b, 'max', path, 1, 6);
      c.int(b, 'lifeSteps', path, 1, 3600);
      c.num(b, 'radiusTiles', path, 0.5, 8);
      c.num(b, 'pull', path, 0, 400);
      checkTell(c, b['tell'], `${path}.tell`);
      checkInterval(c, b, path, tellSteps(b), 'the warning');
      break;
    case 'riseWater': {
      const sides = c.arr(b, 'sides', path);
      if (
        sides &&
        (sides.length === 0 || sides.some((x) => x !== 'N' && x !== 'E' && x !== 'S' && x !== 'W'))
      )
        c.fail(`${path}.sides`, 'needs N, E, S or W');
      c.int(b, 'warnSteps', path, 1, 600);
      break;
    }
    case 'rewindShot':
      c.int(b, 'interval', path, 1, 6000);
      c.str(b, 'pattern', path, ['ring', 'fan']);
      c.int(b, 'count', path, 1, 48);
      c.num(b, 'arcDeg', path, 0, 360, b['pattern'] !== 'fan');
      c.str(b, 'speed', path, SHOT_SPEEDS);
      c.int(b, 'outSteps', path, 1, 600);
      c.int(b, 'holdSteps', path, 0, 600);
      c.num(b, 'spinDeg', path, -180, 180, true);
      c.str(b, 'color', path, SHOT_COLORS, true);
      checkTell(c, b['tell'], `${path}.tell`);
      checkInterval(c, b, path, tellSteps(b), 'the warning');
      break;
    case 'mirrorVolley':
      c.num(b, 'rateMult', path, 0.5, 10);
      c.num(b, 'speedMult', path, 0.2, 2);
      c.int(b, 'burst', path, 1, 20);
      c.int(b, 'restSteps', path, 0, 600);
      c.str(b, 'color', path, SHOT_COLORS, true);
      break;
    case 'lanternRite':
      c.int(b, 'standSteps', path, 1, 1200);
      c.num(b, 'radiusTiles', path, 0.5, 4);
      c.num(b, 'decay', path, 0, 10);
      c.num(b, 'damageMult', path, 1, 10);
      break;
    case 'deathBurst':
      c.int(b, 'count', path, 1, 32);
      c.str(b, 'speed', path, SHOT_SPEEDS);
      c.str(b, 'color', path, SHOT_COLORS, true);
      c.num(b, 'warnBelow', path, 0, 1);
      break;
  }
}

export function validateEnemies(data: unknown): string[] {
  const c = new Checker('enemies.json');
  if (!Array.isArray(data)) {
    c.fail('root', 'expected a list of enemies');
    return c.errors;
  }
  const ids = new Set<string>();
  for (const e of data) {
    const id = (e as Obj | null)?.['id'];
    if (typeof id === 'string') {
      if (ids.has(id)) c.fail(id, 'duplicate id');
      ids.add(id);
    }
  }
  data.forEach((v, i) => {
    const path = `[${i}]`;
    const e = c.obj(v, path);
    if (!e) return;
    const p = typeof e['id'] === 'string' ? e['id'] : path;
    c.str(e, 'id', p);
    c.str(e, 'name', p);
    c.num(e, 'hp', p, 0.1, 100000);
    c.num(e, 'radius', p, 1, 64);
    c.num(e, 'speed', p, 0, 400);
    c.bool(e, 'flying', p);
    c.bool(e, 'anchored', p);
    c.arr(e, 'biomes', p);
    c.num(e, 'budgetCost', p, 0, 100);
    if (e['group'] !== undefined) {
      const g = e['group'];
      if (
        !Array.isArray(g) ||
        g.length !== 2 ||
        !g.every((n) => Number.isInteger(n) && n >= 1 && n <= 12) ||
        g[0] > g[1]
      )
        c.fail(`${p}.group`, 'expected [min, max], whole numbers from 1 to 12');
    }
    c.bool(e, 'championAllowed', p);
    c.bool(e, 'ghost', p, true);
    c.num(e, 'lightTiles', p, 0.5, 12, true);
    c.str(e, 'drops', p);
    if (e['boss'] !== undefined && typeof e['boss'] !== 'boolean')
      c.fail(`${p}.boss`, 'expected true or false');
    // The boss card shows this under the name.
    c.str(e, 'introLine', p, undefined, e['boss'] !== true);
    const look = c.obj(e['look'], `${p}.look`);
    if (look) {
      c.str(look, 'shape', `${p}.look`, SHAPES);
      c.int(look, 'size', `${p}.look`, 4, 96);
      c.str(look, 'label', `${p}.look`);
      if (typeof look['color'] !== 'string' || !isPaletteKey(look['color']))
        c.fail(`${p}.look.color`, 'must be a palette color name');
    }
    const behaviors = c.arr(e, 'behaviors', p);
    behaviors?.forEach((b, j) => checkBehavior(c, b, `${p}.behaviors[${j}]`, ids));
    if (behaviors && behaviors.length > 4) c.fail(`${p}.behaviors`, 'at most 4 behaviors per enemy');
    if (e['phases'] !== undefined) {
      if (e['boss'] !== true) c.fail(`${p}.phases`, 'only bosses have phases');
      const phases = c.arr(e, 'phases', p);
      let last = 1;
      phases?.forEach((ph, j) => {
        const pp = `${p}.phases[${j}]`;
        const o = c.obj(ph, pp);
        if (!o) return;
        c.num(o, 'below', pp, 0.01, 0.99);
        if (typeof o['below'] === 'number') {
          if (o['below'] >= last) c.fail(`${pp}.below`, 'each phase must start lower than the one before');
          last = o['below'];
        }
        const list = c.arr(o, 'behaviors', pp);
        list?.forEach((b, k) => checkBehavior(c, b, `${pp}.behaviors[${k}]`, ids));
        if (list && list.length > 4) c.fail(`${pp}.behaviors`, 'at most 4 behaviors per phase');
      });
    }
  });
  return c.errors;
}

export const TEMPLATE_W = 15;
export const TEMPLATE_H = 9;
export const ROOM_W = TEMPLATE_W + 2;
export const ROOM_H = TEMPLATE_H + 2;
const SIDES = ['N', 'E', 'S', 'W'] as const;
const TILE_TYPES = TILE_KINDS.filter((k) => k !== 'floor');

/** The two template tiles in front of each door of a one-cell room that must stay clear. */
export function doorClearZone(side: Side): [number, number][] {
  return slotClearZone(
    '1x1',
    doorSlots('1x1').find((d) => d.side === side)!,
  );
}

/** Door slots a template offers: big rooms offer every slot; one-cell rooms the sides in `doors`. */
export function templateSlots(t: RoomTemplate): DoorSlot[] {
  return doorSlots(t.shape).filter((d) => t.shape !== '1x1' || t.doors.includes(d.side));
}

function prop(props: unknown, name: string): unknown {
  if (!Array.isArray(props)) return undefined;
  for (const p of props as Obj[]) if (p && p['name'] === name) return p['value'];
  return undefined;
}

/**
 * Parses a Tiled JSON map into a RoomTemplate. Collision tiles get their kind from the tileset's tile
 * `type` (or `class`): rock, pit or water. Objects are points with type enemy (property enemy or pool),
 * boss or trapdoor.
 */
export function parseTemplate(
  data: unknown,
  id: string,
  folder: string,
): { template: RoomTemplate | null; errors: string[] } {
  const c = new Checker(`rooms/${folder}/${id}.json`);
  const o = c.obj(data, 'root');
  if (!o) return { template: null, errors: c.errors };
  const shapeProp = prop(o['properties'], 'shape') ?? '1x1';
  const shape: RoomShape = (ROOM_SHAPES as readonly unknown[]).includes(shapeProp)
    ? (shapeProp as RoomShape)
    : '1x1';
  if (shape !== shapeProp) c.fail('properties.shape', `must be one of ${ROOM_SHAPES.join(', ')}`);
  const { w: TW, h: TH } = templateSize(shape);
  if (o['width'] !== TW || o['height'] !== TH)
    c.fail('root', `a ${shape} map must be ${TW}×${TH} tiles (the floor inside the walls)`);
  if (o['tilewidth'] !== 16 || o['tileheight'] !== 16) c.fail('root', 'tiles must be 16×16');
  const kinds = new Map<number, TileKind>();
  for (const ts of (Array.isArray(o['tilesets']) ? o['tilesets'] : []) as Obj[]) {
    const first = typeof ts['firstgid'] === 'number' ? ts['firstgid'] : 1;
    for (const t of (Array.isArray(ts['tiles']) ? ts['tiles'] : []) as Obj[]) {
      const kind = (t['type'] ?? t['class']) as string;
      if ((TILE_TYPES as readonly string[]).includes(kind))
        kinds.set(first + (t['id'] as number), kind as TileKind);
    }
  }
  const layers = (Array.isArray(o['layers']) ? o['layers'] : []) as Obj[];
  const coll = layers.find((l) => l['name'] === 'collision');
  const objLayer = layers.find((l) => l['name'] === 'objects');
  if (!layers.find((l) => l['name'] === 'tiles')) c.fail('layers', 'missing the "tiles" layer');
  const collision: TileKind[] = new Array<TileKind>(TW * TH).fill('floor');
  if (!coll || !Array.isArray(coll['data']) || coll['data'].length !== TW * TH) {
    c.fail('layers', `missing a "collision" tile layer with ${TW * TH} tiles`);
  } else {
    (coll['data'] as number[]).forEach((gid, i) => {
      if (gid === 0) return;
      const k = kinds.get(gid);
      if (!k)
        c.fail(
          `collision[${i % TW},${Math.floor(i / TW)}]`,
          `tile ${gid} has no known type in the tileset (have: ${TILE_TYPES.join(', ')})`,
        );
      else collision[i] = k;
    });
  }
  const objects: TemplateObject[] = [];
  for (const ob of (objLayer && Array.isArray(objLayer['objects']) ? objLayer['objects'] : []) as Obj[]) {
    const type = (ob['type'] ?? ob['class']) as string;
    const x = ob['x'];
    const y = ob['y'];
    const path = `objects[${String(ob['id'])}]`;
    if (!(TEMPLATE_OBJECT_TYPES as readonly string[]).includes(type)) {
      c.fail(path, `unknown object type "${type}" (have: ${TEMPLATE_OBJECT_TYPES.join(', ')})`);
      continue;
    }
    if (typeof x !== 'number' || typeof y !== 'number') {
      c.fail(path, 'needs x and y');
      continue;
    }
    const obj: TemplateObject = {
      type: type as TemplateObjectType,
      tx: Math.floor(x / 16),
      ty: Math.floor(y / 16),
    };
    const enemy = prop(ob['properties'], 'enemy');
    const pool = prop(ob['properties'], 'pool');
    if (typeof enemy === 'string') obj.enemy = enemy;
    if (typeof pool === 'string') obj.pool = pool;
    if (type === 'hazard') {
      const hk = prop(ob['properties'], 'kind');
      if (typeof hk === 'string' && (HAZARD_KINDS as readonly string[]).includes(hk))
        obj.hazard = hk as HazardKind;
      else c.fail(path, `a hazard needs a "kind" property: ${HAZARD_KINDS.join(', ')}`);
      const off = prop(ob['properties'], 'offset');
      if (off !== undefined) {
        if (typeof off !== 'number' || off < 0 || off >= 1)
          c.fail(path, 'offset must be a number from 0 up to 1');
        else obj.offset = off;
      }
    }
    if (type === 'enemy' && !obj.enemy && !obj.pool)
      c.fail(path, 'an enemy needs an "enemy" or "pool" property');
    objects.push(obj);
  }
  const doorsProp = prop(o['properties'], 'doors');
  const doorChars = typeof doorsProp === 'string' ? doorsProp.toUpperCase().split('') : [];
  const doors = doorChars.filter((d): d is Side => (SIDES as readonly string[]).includes(d));
  if (doors.length === 0) c.fail('properties.doors', 'needs at least one side, e.g. "NESW"');
  else if (doors.length !== doorChars.length)
    c.fail('properties.doors', `only N, E, S and W are allowed (got "${String(doorsProp)}")`);
  const difficulty = prop(o['properties'], 'difficulty');
  if (typeof difficulty !== 'number' || !Number.isInteger(difficulty) || difficulty < 1 || difficulty > 5)
    c.fail('properties.difficulty', 'must be a whole number 1–5');
  const weight = prop(o['properties'], 'weight');
  if (weight !== undefined && (typeof weight !== 'number' || weight <= 0))
    c.fail('properties.weight', 'must be a positive number');
  const tagsProp = prop(o['properties'], 'tags');
  const tags =
    typeof tagsProp === 'string'
      ? tagsProp
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
      : [];
  const template: RoomTemplate = {
    id,
    folder,
    doors,
    difficulty: typeof difficulty === 'number' ? difficulty : 1,
    weight: typeof weight === 'number' ? weight : 1,
    tags,
    shape,
    w: TW,
    h: TH,
    collision,
    objects,
  };
  if (shape !== '1x1' && doors.length !== 4)
    c.fail('properties.doors', 'a big room must allow doors on every side ("NESW")');
  return { template, errors: c.errors };
}

/** Tiles a walking thing can stand on (spikes hurt, but they don't block). */
export function walkableKind(k: TileKind | undefined): boolean {
  return k !== undefined && k !== 'pit' && !SOLID_TILE_KINDS.includes(k);
}

/** Rules that need other data: door clear zones, object placement, enemy and pool references. */
export function validateTemplate(t: RoomTemplate, enemyIds: Set<string>, poolIds: Set<string>): string[] {
  const c = new Checker(`rooms/${t.folder}/${t.id}.json`);
  const W = t.w;
  const H = t.h;
  const kind = (x: number, y: number): TileKind | undefined =>
    x < 0 || y < 0 || x >= W || y >= H ? undefined : t.collision[y * W + x];
  const slots = templateSlots(t);
  const doorName = (d: DoorSlot): string => (t.shape === '1x1' ? d.side : `${d.side}${d.dx},${d.dy}`);
  for (const slot of slots) {
    for (const [x, y] of slotClearZone(t.shape, slot)) {
      const k = kind(x, y);
      if (!walkableKind(k) || k === 'spikes')
        c.fail(`door ${doorName(slot)}`, `tile (${x},${y}) in front of the door must be clear`);
      if (t.objects.some((o) => o.tx === x && o.ty === y))
        c.fail(`door ${doorName(slot)}`, `object at (${x},${y}) blocks the door`);
    }
    // §14: oil barrels never go near doors.
    const [dx, dy] = slotClearZone(t.shape, slot)[0]!;
    for (let y = dy - 2; y <= dy + 2; y++)
      for (let x = dx - 2; x <= dx + 2; x++)
        if (kind(x, y) === 'barrel')
          c.fail(`door ${doorName(slot)}`, `barrel at (${x},${y}) is too close to the door`);
  }
  for (const ob of t.objects) {
    const p = `${ob.type} at (${ob.tx},${ob.ty})`;
    if (ob.tx < 0 || ob.ty < 0 || ob.tx >= W || ob.ty >= H) {
      c.fail(p, 'is outside the room');
      continue;
    }
    const k = kind(ob.tx, ob.ty);
    if (!walkableKind(k)) c.fail(p, 'must be on a tile you can walk on');
    else if (ob.type === 'hazard' && k !== 'floor') c.fail(p, 'a hazard must be on plain floor');
    else if (ob.type !== 'hazard' && k === 'spikes') c.fail(p, "can't be on spikes");
    if (ob.enemy && !enemyIds.has(ob.enemy)) c.fail(p, `unknown enemy "${ob.enemy}"`);
    if (ob.pool && !poolIds.has(ob.pool)) c.fail(p, `unknown pool "${ob.pool}"`);
  }
  // Every door and every object point must be reachable on foot from the doors, or a floor can softlock.
  // Crates and urns break to shots, so they count as passable here; rocks, barrels and shelves don't.
  const passable = (x: number, y: number): boolean => {
    const k = kind(x, y);
    return walkableKind(k) || k === 'crate' || k === 'urn';
  };
  const reached = new Set<number>();
  const queue: [number, number][] = [];
  const visit = (x: number, y: number): void => {
    if (x < 0 || y < 0 || x >= W || y >= H || !passable(x, y)) return;
    const k = y * W + x;
    if (reached.has(k)) return;
    reached.add(k);
    queue.push([x, y]);
  };
  const firstDoor = slots[0];
  if (firstDoor) {
    const [sx, sy] = slotClearZone(t.shape, firstDoor)[0]!;
    visit(sx, sy);
    while (queue.length) {
      const [x, y] = queue.pop()!;
      visit(x + 1, y);
      visit(x - 1, y);
      visit(x, y + 1);
      visit(x, y - 1);
    }
    const ok = (x: number, y: number): boolean => reached.has(y * W + x);
    for (const slot of slots) {
      const [x, y] = slotClearZone(t.shape, slot)[0]!;
      if (!ok(x, y))
        c.fail(
          `door ${doorName(slot)}`,
          `can't be walked to from door ${doorName(firstDoor)} (rocks or pits cut it off)`,
        );
    }
    for (const ob of t.objects) {
      if (ob.tx < 0 || ob.ty < 0 || ob.tx >= W || ob.ty >= H) continue;
      if (walkableKind(kind(ob.tx, ob.ty)) && !ok(ob.tx, ob.ty))
        c.fail(
          `${ob.type} at (${ob.tx},${ob.ty})`,
          `can't be walked to from the doors (rocks or pits cut it off)`,
        );
    }
  }
  if (t.tags.includes('boss')) {
    if (!t.objects.some((o) => o.type === 'boss'))
      c.fail('objects', 'a boss template needs a boss spawn point');
    // The finale has no trapdoor: beating the Undertow ends the run.
    if (!t.tags.includes('finale') && !t.objects.some((o) => o.type === 'trapdoor'))
      c.fail('objects', 'a boss template needs a trapdoor point');
  }
  return c.errors;
}

export function validateBiomes(
  data: unknown,
  enemyIds: Set<string>,
  folders: Set<string>,
  bossIds: Set<string>,
  templates?: ReadonlyMap<string, RoomTemplate>,
): string[] {
  const c = new Checker('biomes.json');
  if (!Array.isArray(data)) return ['biomes.json: expected a list'];
  data.forEach((v, i) => {
    const b = c.obj(v, `[${i}]`);
    if (!b) return;
    const p = typeof b['id'] === 'string' ? b['id'] : `[${i}]`;
    c.str(b, 'id', p);
    c.str(b, 'name', p);
    c.str(b, 'templateFolder', p);
    if (typeof b['templateFolder'] === 'string' && !folders.has(b['templateFolder']))
      c.fail(`${p}.templateFolder`, `no rooms/${b['templateFolder']} folder`);
    for (const key of ['enemyPool', 'bosses', 'miniBosses']) {
      const list = c.arr(b, key, p);
      list?.forEach((id) => {
        if (typeof id !== 'string' || !enemyIds.has(id)) {
          c.fail(`${p}.${key}`, `unknown enemy "${String(id)}"`);
          return;
        }
        // Boss slots need a boss (name card, HP bar, unscaled HP); the room budget must never buy one.
        const isBoss = bossIds.has(id);
        if (key === 'enemyPool' && isBoss)
          c.fail(`${p}.${key}`, `"${id}" is a boss and can't be in the enemy pool`);
        if (key !== 'enemyPool' && !isBoss)
          c.fail(`${p}.${key}`, `"${id}" isn't a boss (needs "boss": true)`);
      });
      // The finale is one boss fight: no pool, no mini-boss.
      if (list && list.length === 0 && !(b['finale'] === true && key !== 'bosses'))
        c.fail(`${p}.${key}`, 'must not be empty');
    }
    c.bool(b, 'dark', p, true);
    c.bool(b, 'finale', p, true);
    if (
      b['trailColor'] !== undefined &&
      !(typeof b['trailColor'] === 'string' && isPaletteKey(b['trailColor']))
    )
      c.fail(`${p}.trailColor`, 'must be a palette colour');
    if (b['branchOf'] !== undefined) {
      c.str(b, 'branchOf', p);
      const main = data.find((x) => (x as { id?: unknown }).id === b['branchOf']) as
        { floors?: unknown; branchOf?: unknown; finale?: unknown } | undefined;
      if (!main) c.fail(`${p}.branchOf`, `no biome "${String(b['branchOf'])}"`);
      else if (main.branchOf !== undefined || main.finale === true)
        c.fail(`${p}.branchOf`, 'must name a main biome (not another branch or the finale)');
      else if (JSON.stringify(main.floors) !== JSON.stringify(b['floors']))
        c.fail(`${p}.floors`, `a branch covers the same floors as "${String(b['branchOf'])}"`);
      else if (Array.isArray(b['floors']) && b['floors'][0] === 1)
        c.fail(`${p}.floors`, 'a branch needs a floor before it (its hatch opens there)');
      if (b['finale'] === true) c.fail(`${p}.finale`, "the finale can't be a branch");
    }
    if (b['finale'] === true && b['bossTemplate'] === undefined)
      c.fail(`${p}.bossTemplate`, 'the finale needs its arena');
    if (b['bossTemplate'] !== undefined) {
      c.str(b, 'bossTemplate', p);
      const t = templates?.get(String(b['bossTemplate']));
      if (templates && !t) c.fail(`${p}.bossTemplate`, `no template "${String(b['bossTemplate'])}"`);
      else if (t && !t.tags.includes('boss')) c.fail(`${p}.bossTemplate`, `"${t.id}" isn't tagged boss`);
      // The finale's floor is that one room, laid out as a single map cell.
      else if (t && b['finale'] === true && t.shape !== '1x1')
        c.fail(`${p}.bossTemplate`, `the finale arena "${t.id}" must be a 1x1 room`);
    }
    const budget = c.arr(b, 'budgetByDifficulty', p);
    if (budget && (budget.length !== 5 || budget.some((n) => typeof n !== 'number' || n < 0)))
      c.fail(`${p}.budgetByDifficulty`, 'needs 5 non-negative numbers');
    const floors = c.arr(b, 'floors', p);
    if (floors?.some((f) => typeof f !== 'number' || !Number.isInteger(f) || f < 1))
      c.fail(`${p}.floors`, 'floors must be whole numbers from 1');
  });
  return c.errors;
}

const PLACEMENTS = [
  'start',
  'ordinary',
  'boss',
  'required',
  'optional',
  'secret',
  'deepSecret',
  'alcove',
] as const;
const DOOR_STYLES = [
  'normal',
  'boss',
  'treasure',
  'shop',
  'locked',
  'challenge',
  'sacrifice',
  'secret',
  'alcove',
] as const;

export function validateRoomTypes(data: unknown, templates: ReadonlyMap<string, RoomTemplate>): string[] {
  const c = new Checker('roomTypes.json');
  if (!Array.isArray(data)) return ['roomTypes.json: expected a list'];
  const placements = new Set<string>();
  data.forEach((v, i) => {
    const r = c.obj(v, `[${i}]`);
    if (!r) return;
    const p = typeof r['id'] === 'string' ? r['id'] : `[${i}]`;
    c.str(r, 'id', p);
    c.str(r, 'name', p);
    c.str(r, 'placement', p, PLACEMENTS);
    c.str(r, 'door', p, DOOR_STYLES);
    c.num(r, 'chance', p, 0, 1);
    c.int(r, 'minFloor', p, 1, 9);
    const icon = r['mapIcon'];
    if (typeof icon !== 'string') c.fail(`${p}.mapIcon`, 'expected a string ("" for none)');
    else if (icon && !MAP_ICON_NAMES.includes(icon))
      c.fail(`${p}.mapIcon`, `unknown icon "${icon}" (have: ${MAP_ICON_NAMES.join(', ')})`);
    c.int(r, 'maxFloor', p, 1, 9);
    if (
      typeof r['minFloor'] === 'number' &&
      typeof r['maxFloor'] === 'number' &&
      r['minFloor'] > r['maxFloor']
    )
      c.fail(`${p}.maxFloor`, `is below minFloor (${r['minFloor']}), so this room never appears`);
    placements.add(r['placement'] as string);
    const tpl = r['template'];
    if (r['placement'] === 'ordinary') {
      if (tpl !== '') c.fail(`${p}.template`, 'ordinary rooms pick their template; leave it empty');
    } else if (typeof tpl !== 'string' || !templates.has(tpl)) {
      c.fail(`${p}.template`, `unknown template "${String(tpl)}"`);
    } else if (new Set(templates.get(tpl)!.doors).size !== 4) {
      // Special rooms can sit anywhere, so every side needs a door slot (and its clear zone checked).
      c.fail(`${p}.template`, `"${tpl}" must allow doors on all four sides (NESW)`);
    }
    if (r['placement'] === 'boss' && typeof tpl === 'string' && templates.has(tpl)) {
      // Without these the boss never appears, or the floor can't be left.
      const objs = templates.get(tpl)!.objects;
      if (!objs.some((o) => o.type === 'boss')) c.fail(`${p}.template`, `"${tpl}" has no boss spawn point`);
      if (!objs.some((o) => o.type === 'trapdoor')) c.fail(`${p}.template`, `"${tpl}" has no trapdoor point`);
    }
    // A shop needs somewhere to put its stock.
    const sells =
      Array.isArray(r['contents']) && r['contents'].some((o) => (o as Obj | null)?.['shop'] === true);
    if (sells && typeof tpl === 'string' && templates.has(tpl)) {
      const objs = templates.get(tpl)!.objects;
      if (!objs.some((o) => o.type === 'shop_item' || o.type === 'shop_pickup'))
        c.fail(`${p}.template`, `"${tpl}" sells things but has no shop_item or shop_pickup points`);
    }
  });
  for (const need of ['start', 'ordinary', 'boss', 'secret', 'deepSecret'])
    if (!placements.has(need)) c.fail('root', `needs a room type with placement "${need}"`);
  return c.errors;
}

export function validateWhispers(data: unknown): string[] {
  if (!Array.isArray(data) || data.length === 0 || data.some((w) => typeof w !== 'string' || !w.trim())) {
    return ['whispers.json: expected a non-empty list of lines'];
  }
  return [];
}

export function enemyIdSet(enemies: readonly EnemyDef[]): Set<string> {
  return new Set(enemies.map((e) => e.id));
}

/** Every floor (1..rooms.lastFloor) must belong to exactly one biome, and the finale floor after them to the finale. */
export function validateFloorCoverage(tuning: unknown, biomes: unknown): string[] {
  const last = (tuning as { rooms?: { lastFloor?: unknown } }).rooms?.lastFloor;
  if (typeof last !== 'number' || !Number.isInteger(last) || last < 1)
    return ['tuning.json: rooms.lastFloor must be a whole number from 1'];
  if (!Array.isArray(biomes)) return [];
  const errors: string[] = [];
  const finale = (tuning as { rooms?: { finaleFloor?: unknown } }).rooms?.finaleFloor;
  if (finale !== last + 1)
    return [`tuning.json: rooms.finaleFloor must be rooms.lastFloor + 1 (${last + 1})`];
  const finales = biomes.filter((b) => (b as { finale?: unknown }).finale === true) as BiomeLike[];
  if (finales.length !== 1 || finales[0]!.floors.length !== 1 || finales[0]!.floors[0] !== finale)
    errors.push(`biomes.json: exactly one biome must be the finale, on floor ${finale} alone`);
  for (let f = 1; f <= last; f++) {
    // Branches (alternate paths) share their main biome's floors; they don't count here.
    const owners = biomes.filter(
      (b) =>
        Array.isArray((b as BiomeLike).floors) &&
        (b as BiomeLike).floors.includes(f) &&
        (b as { branchOf?: unknown }).branchOf === undefined,
    );
    if (owners.length !== 1)
      errors.push(
        `biomes.json: floor ${f} (up to rooms.lastFloor ${last}) must belong to exactly one biome, found ${owners.length}`,
      );
  }
  return errors;
}

interface BiomeLike {
  floors: unknown[];
}

// ------------------------------------------------------------------ Milestone 3: items, pickups, drops

export const ITEM_STAT_KEYS = [
  'speed',
  'fireRatePoints',
  'fireRateMult',
  'damagePoints',
  'damageFlat',
  'damageMult',
  'range',
  'shotSpeed',
  'luck',
] as const;
const ON_GAIN_KEYS = ['waxContainers', 'ember', 'soot', 'keys', 'flares', 'gears'] as const;

/** Every reference the content files make to each other. */
export interface ContentIds {
  items: Set<string>;
  pickups: Set<string>;
  tables: Set<string>;
  pools: Set<string>;
  enemies: Set<string>;
  /** Beggar and machine ids (npcs.json). */
  npcs?: Set<string>;
}

function listOf(c: Checker, data: unknown, what: string): Obj[] {
  if (!Array.isArray(data)) {
    c.fail('root', `expected a list of ${what}`);
    return [];
  }
  const ids = new Set<string>();
  const out: Obj[] = [];
  data.forEach((v, i) => {
    const o = c.obj(v, `[${i}]`);
    if (!o) return;
    if (typeof o['id'] === 'string') {
      if (ids.has(o['id'])) c.fail(o['id'], 'duplicate id');
      ids.add(o['id']);
    }
    out.push(o);
  });
  return out;
}

const idOf = (o: Obj, i: number): string => (typeof o['id'] === 'string' ? o['id'] : `[${i}]`);

function checkPickupSpawn(c: Checker, v: unknown, path: string, ids: ContentIds): void {
  const s = c.obj(v, path);
  if (!s) return;
  const table = s['table'];
  const pickup = s['pickup'];
  if ((table === undefined) === (pickup === undefined))
    c.fail(path, 'needs exactly one of "table" or "pickup"');
  if (typeof table === 'string' && !ids.tables.has(table))
    c.fail(`${path}.table`, `unknown drop table "${table}"`);
  if (table !== undefined && typeof table !== 'string') c.fail(`${path}.table`, 'expected a table id');
  if (typeof pickup === 'string' && !ids.pickups.has(pickup))
    c.fail(`${path}.pickup`, `unknown pickup "${pickup}"`);
  if (pickup !== undefined && typeof pickup !== 'string') c.fail(`${path}.pickup`, 'expected a pickup id');
  c.int(s, 'min', path, 0, 50);
  c.int(s, 'max', path, 0, 50);
  if (typeof s['min'] === 'number' && typeof s['max'] === 'number' && s['min'] > s['max'])
    c.fail(`${path}.max`, 'is below min');
}

function checkPoolRef(c: Checker, v: unknown, path: string, ids: ContentIds): void {
  if (typeof v !== 'string' || !ids.pools.has(v)) c.fail(path, `unknown item pool "${String(v)}"`);
}

export function validateItems(data: unknown, ids: ContentIds): string[] {
  const c = new Checker('items.json');
  listOf(c, data, 'items').forEach((it, i) => {
    const p = idOf(it, i);
    for (const k of ['id', 'name', 'tagline', 'description']) c.str(it, k, p);
    c.str(it, 'type', p, ['passive', 'active']);
    c.int(it, 'quality', p, 0, 4);
    const pools = c.obj(it['pools'], `${p}.pools`);
    if (pools)
      for (const [pool, w] of Object.entries(pools)) {
        if (!ids.pools.has(pool)) c.fail(`${p}.pools`, `unknown pool "${pool}"`);
        if (typeof w !== 'number' || !(w > 0))
          c.fail(`${p}.pools.${pool}`, 'weight must be a positive number');
      }
    const sets = c.arr(it, 'sets', p);
    if (sets?.some((x) => typeof x !== 'string')) c.fail(`${p}.sets`, 'expected a list of set names');
    const stats = c.obj(it['stats'], `${p}.stats`);
    if (stats)
      for (const [k, v] of Object.entries(stats)) {
        if (!(ITEM_STAT_KEYS as readonly string[]).includes(k))
          c.fail(`${p}.stats.${k}`, `unknown stat (have: ${ITEM_STAT_KEYS.join(', ')})`);
        else if (typeof v !== 'number' || !Number.isFinite(v)) c.fail(`${p}.stats.${k}`, 'expected a number');
        else if (k.endsWith('Mult') && v <= 0) c.fail(`${p}.stats.${k}`, 'a multiplier must be above 0');
      }
    const gain = c.obj(it['onGain'], `${p}.onGain`);
    if (gain)
      for (const [k, v] of Object.entries(gain)) {
        if (k === 'fullHeal') {
          if (typeof v !== 'boolean') c.fail(`${p}.onGain.fullHeal`, 'expected true or false');
        } else if (!(ON_GAIN_KEYS as readonly string[]).includes(k))
          c.fail(`${p}.onGain.${k}`, 'unknown field');
        else if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > 99)
          c.fail(`${p}.onGain.${k}`, 'expected a whole number 0–99');
      }
    if (!['', 'special', 'all'].includes(it['mapReveal'] as string))
      c.fail(`${p}.mapReveal`, 'must be "", "special" or "all"');
    const rules = c.arr(it, 'dropRules', p);
    rules?.forEach((r, j) => {
      const rp = `${p}.dropRules[${j}]`;
      const rule = c.obj(r, rp);
      if (!rule) return;
      c.num(rule, 'chance', rp, 0, 1);
      c.str(rule, 'fromKind', rp, PICKUP_KINDS);
      c.str(rule, 'toKind', rp, PICKUP_KINDS, true);
      if (rule['pair'] !== undefined && typeof rule['pair'] !== 'boolean')
        c.fail(`${rp}.pair`, 'expected true or false');
      if ((rule['toKind'] === undefined) === (rule['pair'] !== true))
        c.fail(rp, 'needs exactly one of "toKind" or "pair": true');
    });
    c.num(it, 'lockedChestFreeChance', p, 0, 1);
    const look = c.obj(it['look'], `${p}.look`);
    if (look) {
      if (typeof look['color'] !== 'string' || !isPaletteKey(look['color']))
        c.fail(`${p}.look.color`, 'must be a palette color name');
      if (typeof look['label'] !== 'string' || look['label'].length < 1 || look['label'].length > 2)
        c.fail(`${p}.look.label`, 'must be 1–2 characters');
    }
    checkItemSynergyFields(c, it, p);
  });
  return c.errors;
}

const KNOWN_ITEM_KEYS = new Set([
  'id',
  'name',
  'tagline',
  'description',
  'type',
  'quality',
  'pools',
  'sets',
  'stats',
  'onGain',
  'mapReveal',
  'dropRules',
  'lockedChestFreeChance',
  'unlock',
  'look',
  'shot',
  'hooks',
  'familiars',
  'statsWhen',
  'alcoveChance',
  'extraLife',
  'flare',
  'active',
]);

/** Fields of each shot behaviour: [name, min, max, optional]. */
const BEHAVIOR_FIELDS: Record<string, [string, number, number, boolean][]> = {
  homing: [
    ['strength', 0.001, 1, false],
    ['rangeTiles', 0.5, 20, false],
  ],
  spiral: [
    ['amplitudePx', 0.5, 24, false],
    ['periodSteps', 4, 240, false],
  ],
  accelerate: [['perSecond', 0, 5, false]],
  boomerang: [],
  pierce: [['count', 1, 99, false]],
  bounce: [['count', 1, 99, false]],
  spectral: [],
  explode: [
    ['radiusTiles', 0.25, 4, false],
    ['damageMult', 0, 10, false],
  ],
  split: [
    ['count', 1, 8, false],
    ['damageMult', 0, 2, false],
  ],
  puddle: [
    ['seconds', 0.1, 20, false],
    ['damageMult', 0, 5, false],
    ['tickSteps', 1, 240, false],
    ['radiusTiles', 0.1, 4, false],
  ],
  chain: [
    ['count', 1, 8, false],
    ['rangeTiles', 0.5, 10, false],
    ['damageMult', 0, 2, false],
  ],
  status: [
    ['chance', 0, 1, false],
    ['perLuck', 0, 1, true],
    ['seconds', 0.05, 30, true],
    ['shardDamageMult', 0, 10, true],
  ],
};

function checkStatMods(c: Checker, v: unknown, path: string): void {
  const stats = c.obj(v, path);
  if (!stats) return;
  for (const [k, x] of Object.entries(stats)) {
    if (!(ITEM_STAT_KEYS as readonly string[]).includes(k))
      c.fail(`${path}.${k}`, `unknown stat (have: ${ITEM_STAT_KEYS.join(', ')})`);
    else if (typeof x !== 'number' || !Number.isFinite(x)) c.fail(`${path}.${k}`, 'expected a number');
    else if (k.endsWith('Mult') && x <= 0) c.fail(`${path}.${k}`, 'a multiplier must be above 0');
  }
}

/** The numbers each hook or active effect reads from `params`; the code has no fallbacks for them. */
export const EFFECT_PARAMS: Record<string, readonly string[]> = {
  spawnMoth: ['count'],
  chargeActive: ['amount'],
  sootCloud: ['radiusTiles', 'seconds', 'damage', 'tickSteps'],
  emberOnKill: ['chance', 'halves'],
  loseGears: ['amount'],
  healPlayer: ['halves'],
  roomShield: [],
  blockHit: [],
  waxOnClear: ['chance'],
  rewind: [],
  stunAll: ['seconds', 'damage'],
  reroll: [],
  oilFlask: ['radiusTiles', 'seconds', 'damage', 'tickSteps', 'rangeTiles'],
  snuff: ['threshold', 'bossDamage'],
  blueprint: [],
  tallowPact: ['halves', 'damagePoints'],
  dash: ['tiles', 'steps'],
  jar: ['perGear'],
  ferry: [],
  heal: ['halves'],
  freeFlare: [],
  gearOnKill: ['chance'],
  mothOnKill: ['chance'],
  knell: ['radiusTiles', 'seconds'],
  hurtBlast: ['radiusTiles', 'damage', 'knockback'],
  flareOnClear: ['chance'],
  fireTrail: ['radiusTiles', 'seconds', 'damage', 'tickSteps', 'minSpeed', 'spacingTiles'],
};

function checkParams(c: Checker, v: unknown, path: string, effect: unknown): void {
  const o = c.obj(v, path);
  if (!o) return;
  for (const [k, x] of Object.entries(o))
    if (typeof x !== 'number' || !Number.isFinite(x)) c.fail(`${path}.${k}`, 'expected a number');
  const need = typeof effect === 'string' ? EFFECT_PARAMS[effect] : undefined;
  if (!need) return;
  for (const k of need)
    if (o[k] === undefined) c.fail(`${path}.${k}`, `effect "${String(effect)}" needs this number`);
  for (const k of Object.keys(o))
    if (!need.includes(k)) c.fail(`${path}.${k}`, `effect "${String(effect)}" doesn't use this`);
}

/** Milestone 4 item fields: shots, hooks, familiars, conditional stats, flares and actives. */
function checkItemSynergyFields(c: Checker, it: Obj, p: string): void {
  for (const k of Object.keys(it)) if (!KNOWN_ITEM_KEYS.has(k)) c.fail(`${p}.${k}`, 'unknown field');
  const isActive = it['type'] === 'active';
  if (it['shot'] !== undefined) {
    const sh = c.obj(it['shot'], `${p}.shot`);
    if (sh) {
      const sp = `${p}.shot`;
      for (const k of Object.keys(sh))
        if (!['weapon', 'multiplicity', 'behaviors', 'tint', 'everyNth'].includes(k))
          c.fail(`${sp}.${k}`, 'unknown field');
      c.str(sh, 'weapon', sp, WEAPON_KINDS, true);
      if (sh['tint'] !== undefined && (typeof sh['tint'] !== 'string' || !isPaletteKey(sh['tint'])))
        c.fail(`${sp}.tint`, 'must be a palette color name');
      if (sh['multiplicity'] !== undefined) {
        const m = c.obj(sh['multiplicity'], `${sp}.multiplicity`);
        if (m) {
          c.int(m, 'count', `${sp}.multiplicity`, 1, 16);
          c.num(m, 'spreadDeg', `${sp}.multiplicity`, 0, 180, true);
          c.num(m, 'parallelPx', `${sp}.multiplicity`, 0, 32, true);
        }
      }
      if (sh['everyNth'] !== undefined) {
        const n = c.obj(sh['everyNth'], `${sp}.everyNth`);
        if (n) {
          c.int(n, 'n', `${sp}.everyNth`, 2, 100);
          c.num(n, 'sizeMult', `${sp}.everyNth`, 0.1, 5);
          c.num(n, 'damageMult', `${sp}.everyNth`, 0.1, 20);
        }
      }
      if (sh['behaviors'] !== undefined) {
        const list = c.arr(sh, 'behaviors', sp);
        list?.forEach((b, j) => {
          const bp = `${sp}.behaviors[${j}]`;
          const bo = c.obj(b, bp);
          if (!bo) return;
          const kind = bo['kind'];
          if (typeof kind !== 'string' || !(SHOT_BEHAVIOR_KINDS as readonly string[]).includes(kind)) {
            c.fail(`${bp}.kind`, `must be one of ${SHOT_BEHAVIOR_KINDS.join(', ')}`);
            return;
          }
          const fields = BEHAVIOR_FIELDS[kind] ?? [];
          for (const [f, min, max, opt] of fields) c.num(bo, f, bp, min, max, opt);
          for (const k of Object.keys(bo))
            if (k !== 'kind' && k !== 'effect' && !fields.some(([f]) => f === k))
              c.fail(`${bp}.${k}`, 'unknown field');
          if (kind === 'status') c.str(bo, 'effect', bp, STATUS_KINDS);
          if (['pierce', 'bounce', 'split', 'chain'].includes(kind) && typeof bo['count'] === 'number')
            c.int(bo, 'count', bp, 1, 99);
        });
      }
    }
  }
  if (it['hooks'] !== undefined) {
    c.arr(it, 'hooks', p)?.forEach((h, j) => {
      const hp = `${p}.hooks[${j}]`;
      const ho = c.obj(h, hp);
      if (!ho) return;
      c.str(ho, 'on', hp, HOOK_NAMES);
      c.str(ho, 'effect', hp, HOOK_EFFECTS);
      checkParams(c, ho['params'], `${hp}.params`, ho['effect']);
    });
  }
  if (it['familiars'] !== undefined) {
    c.arr(it, 'familiars', p)?.forEach((f, j) => {
      const fp = `${p}.familiars[${j}]`;
      const fo = c.obj(f, fp);
      if (!fo) return;
      c.str(fo, 'kind', fp, FAMILIAR_KINDS);
      c.int(fo, 'count', fp, 1, 8);
    });
  }
  if (it['statsWhen'] !== undefined) {
    c.arr(it, 'statsWhen', p)?.forEach((w, j) => {
      const wp = `${p}.statsWhen[${j}]`;
      const wo = c.obj(w, wp);
      if (!wo) return;
      c.str(wo, 'when', wp, STAT_CONDITIONS);
      c.int(wo, 'halves', wp, 1, 48, wo['when'] !== 'lowHealth');
      checkStatMods(c, wo['stats'], `${wp}.stats`);
    });
  }
  c.num(it, 'alcoveChance', p, 0, 1, true);
  c.str(it, 'extraLife', p, ['previousRoom', 'here'], true);
  if (it['flare'] !== undefined) {
    const f = c.obj(it['flare'], `${p}.flare`);
    if (f) {
      c.int(f, 'chain', `${p}.flare`, 1, 8);
      c.num(f, 'spacingTiles', `${p}.flare`, 0.25, 6);
      c.int(f, 'delaySteps', `${p}.flare`, 0, 120);
    }
  }
  if (isActive) {
    const a = c.obj(it['active'], `${p}.active`);
    if (a) {
      const ap = `${p}.active`;
      c.str(a, 'charge', ap, ['room', 'timed', 'single', 'none']);
      if (a['charge'] === 'none') c.num(a, 'max', ap, 0, 0);
      else if (a['charge'] === 'timed') c.num(a, 'max', ap, 0.5, 120);
      else c.int(a, 'max', ap, 1, 12);
      c.str(a, 'effect', ap, ACTIVE_EFFECTS);
      checkParams(c, a['params'], `${ap}.params`, a['effect']);
    }
  } else if (it['active'] !== undefined) c.fail(`${p}.active`, 'only items of type "active" have this');
}

/** Effects an item hook may name (src/systems/combat/effects.ts implements them). */
export const HOOK_EFFECTS = [
  'spawnMoth',
  'chargeActive',
  'sootCloud',
  'emberOnKill',
  'loseGears',
  'healPlayer',
  'roomShield',
  'blockHit',
  'waxOnClear',
  'gearOnKill',
  'mothOnKill',
  'knell',
  'hurtBlast',
  'flareOnClear',
  'fireTrail',
] as const;

export function validateTransformations(data: unknown, itemSets: Set<string>): string[] {
  const c = new Checker('transformations.json');
  const sets = new Set<string>();
  listOf(c, data, 'transformations').forEach((t, i) => {
    const p = idOf(t, i);
    for (const k of ['id', 'name', 'tagline', 'set']) c.str(t, k, p);
    const set = t['set'];
    if (typeof set === 'string') {
      if (sets.has(set)) c.fail(`${p}.set`, `another transformation already uses set "${set}"`);
      sets.add(set);
      if (!itemSets.has(set)) c.fail(`${p}.set`, `no item belongs to set "${set}"`);
    }
    checkStatMods(c, t['stats'], `${p}.stats`);
    const gain = c.obj(t['onGain'], `${p}.onGain`);
    if (gain)
      for (const [k, v] of Object.entries(gain))
        if (!(ON_GAIN_KEYS as readonly string[]).includes(k)) c.fail(`${p}.onGain.${k}`, 'unknown field');
        else if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > 99)
          c.fail(`${p}.onGain.${k}`, 'expected a whole number 0–99');
    c.arr(t, 'perks', p)?.forEach((k) => {
      if (typeof k !== 'string' || !(TRANSFORMATION_PERKS as readonly string[]).includes(k))
        c.fail(`${p}.perks`, `unknown perk "${String(k)}" (have: ${TRANSFORMATION_PERKS.join(', ')})`);
    });
    const look = c.obj(t['look'], `${p}.look`);
    if (look && (typeof look['color'] !== 'string' || !isPaletteKey(look['color'])))
      c.fail(`${p}.look.color`, 'must be a palette color name');
  });
  return c.errors;
}

export function validatePools(data: unknown, itemIds: Set<string>): string[] {
  const c = new Checker('pools.json');
  const o = c.obj(data, 'root');
  if (!o) return c.errors;
  const pools = c.obj(o['pools'], 'pools');
  if (pools)
    for (const [id, v] of Object.entries(pools)) {
      const pool = c.obj(v, `pools.${id}`);
      const qw = pool && c.arr(pool, 'qualityWeights', `pools.${id}`);
      if (qw && (qw.length !== 5 || qw.some((n) => typeof n !== 'number' || n < 0)))
        c.fail(`pools.${id}.qualityWeights`, 'needs 5 non-negative numbers (quality 0–4)');
    }
  if (typeof o['fallbackPool'] !== 'string' || !pools || !(o['fallbackPool'] in pools))
    c.fail('fallbackPool', 'must name one of the pools');
  if (typeof o['emptyRelic'] !== 'string' || !itemIds.has(o['emptyRelic']))
    c.fail('emptyRelic', 'must name an item in items.json');
  return c.errors;
}

export function validatePickups(data: unknown, ids: ContentIds): string[] {
  const c = new Checker('pickups.json');
  const list = listOf(c, data, 'pickups');
  list.forEach((pk, i) => {
    const p = idOf(pk, i);
    c.str(pk, 'id', p);
    c.str(pk, 'name', p);
    c.str(pk, 'kind', p, PICKUP_KINDS);
    c.num(pk, 'weight', p, 0, 10000);
    c.int(pk, 'amount', p, 0, 99);
    c.int(pk, 'luck', p, 0, 10, true);
    if (pk['golden'] !== undefined && typeof pk['golden'] !== 'boolean')
      c.fail(`${p}.golden`, 'expected true or false');
    c.int(pk, 'oil', p, 1, 12, true);
    const consumableKind = pk['kind'] === 'tincture' || pk['kind'] === 'card' || pk['kind'] === 'charm';
    if (consumableKind) c.str(pk, 'consumable', p);
    else if (pk['consumable'] !== undefined)
      c.fail(`${p}.consumable`, 'only tincture, card and charm pickups name a consumable');
    if (pk['kind'] === 'chest') {
      const ch = c.obj(pk['chest'], `${p}.chest`);
      if (!ch) return;
      const cp = `${p}.chest`;
      c.str(ch, 'opens', cp, ['touch', 'key', 'flares']);
      c.int(ch, 'cost', cp, 0, 99);
      c.int(ch, 'touchDamageHalves', cp, 0, 24);
      c.num(ch, 'mimicChance', cp, 0, 1);
      if (
        typeof ch['mimicChance'] === 'number' &&
        ch['mimicChance'] > 0 &&
        !ids.enemies.has(String(ch['mimic']))
      )
        c.fail(`${cp}.mimic`, `unknown enemy "${String(ch['mimic'])}"`);
      const outs = c.arr(ch, 'outcomes', cp);
      if (outs && outs.length === 0) c.fail(`${cp}.outcomes`, 'needs at least one outcome');
      outs?.forEach((v, j) => {
        const op = `${cp}.outcomes[${j}]`;
        const out = c.obj(v, op);
        if (!out) return;
        c.num(out, 'weight', op, 0.0001, 10000);
        const kinds = ['pickups', 'pedestal', 'fight', 'teleport'].filter((k) => out[k] !== undefined);
        if (kinds.length !== 1) c.fail(op, 'needs exactly one of pickups, pedestal, fight or teleport');
        if (out['pickups'] !== undefined) checkPickupSpawn(c, out['pickups'], `${op}.pickups`, ids);
        if (out['pedestal'] !== undefined) checkPoolRef(c, out['pedestal'], `${op}.pedestal`, ids);
        if (out['fight'] !== undefined) c.int(out, 'fight', op, 1, 12);
        if (out['teleport'] !== undefined && out['teleport'] !== true)
          c.fail(`${op}.teleport`, 'expected true');
      });
      if (ch['extra'] !== undefined) {
        const ex = c.obj(ch['extra'], `${cp}.extra`);
        if (ex) {
          c.num(ex, 'chance', `${cp}.extra`, 0, 1);
          c.str(ex, 'kind', `${cp}.extra`, PICKUP_KINDS);
        }
      }
    } else if (pk['chest'] !== undefined)
      c.fail(`${p}.chest`, 'only pickups of kind "chest" have chest rules');
  });
  // A drop table may name a kind: there has to be something to pick.
  for (const kind of PICKUP_KINDS)
    if (
      kind !== 'chest' &&
      !list.some((pk) => pk['kind'] === kind && typeof pk['weight'] === 'number' && pk['weight'] > 0)
    )
      c.fail('root', `no "${kind}" pickup with a weight above 0`);
  return c.errors;
}

export function validateDropTables(data: unknown, ids: ContentIds): string[] {
  const c = new Checker('dropTables.json');
  const o = c.obj(data, 'root');
  if (!o) return c.errors;
  for (const need of ['room_clear', 'enemy_common', 'shop_stock', 'rock', 'statue', 'gilded_burst'])
    if (!(need in o)) c.fail('root', `needs a "${need}" table`);
  for (const [id, v] of Object.entries(o)) {
    if (!Array.isArray(v) || v.length === 0) {
      c.fail(id, 'expected a non-empty list');
      continue;
    }
    v.forEach((e, j) => {
      const p = `${id}[${j}]`;
      const entry = c.obj(e, p);
      if (!entry) return;
      c.num(entry, 'weight', p, 0.0001, 10000);
      if ((entry['kind'] === undefined) === (entry['pickup'] === undefined))
        c.fail(p, 'needs exactly one of "kind" or "pickup"');
      if (entry['kind'] !== undefined)
        c.str(
          entry,
          'kind',
          p,
          PICKUP_KINDS.filter((k) => k !== 'chest'),
        );
      if (entry['pickup'] !== undefined && !ids.pickups.has(String(entry['pickup'])))
        c.fail(`${p}.pickup`, `unknown pickup "${String(entry['pickup'])}"`);
    });
  }
  return c.errors;
}

export function validateCharacters(data: unknown, ids: ContentIds): string[] {
  const c = new Checker('characters.json');
  const list = listOf(c, data, 'characters');
  if (list.length === 0) c.fail('root', 'needs at least one character');
  list.forEach((ch, i) => {
    const p = idOf(ch, i);
    c.str(ch, 'id', p);
    c.str(ch, 'name', p);
    c.str(ch, 'blurb', p);
    c.str(ch, 'twist', p);
    if (typeof ch['hint'] !== 'string') c.fail(`${p}.hint`, 'expected text');
    const stats = c.obj(ch['stats'], `${p}.stats`);
    if (stats)
      for (const k of ['speed', 'fireRate', 'damage', 'range', 'shotSpeed', 'luck'])
        c.num(stats, k, `${p}.stats`, -10, 100);
    const hearts = c.obj(ch['hearts'], `${p}.hearts`);
    if (hearts) {
      for (const k of ['wax', 'ember', 'soot']) c.int(hearts, k, `${p}.hearts`, 0, 12);
      if (hearts['gilded'] !== undefined) c.int(hearts, 'gilded', `${p}.hearts`, 0, 12);
      if (
        typeof hearts['wax'] === 'number' &&
        typeof hearts['ember'] === 'number' &&
        typeof hearts['soot'] === 'number' &&
        hearts['wax'] + hearts['ember'] + hearts['soot'] === 0
      )
        c.fail(`${p}.hearts`, 'needs at least one heart');
    }
    const start = c.obj(ch['start'], `${p}.start`);
    if (start) {
      for (const k of ['gears', 'flares', 'keys']) c.int(start, k, `${p}.start`, 0, 99);
      c.arr(start, 'items', `${p}.start`)?.forEach((id) => {
        if (typeof id !== 'string' || !ids.items.has(id))
          c.fail(`${p}.start.items`, `unknown item "${String(id)}"`);
      });
      const active = start['active'];
      if (active !== null && (typeof active !== 'string' || !ids.items.has(active)))
        c.fail(`${p}.start.active`, `unknown item "${String(active)}"`);
      const con = start['consumable'];
      if (con !== null && (typeof con !== 'string' || !/^(tincture|card):/.test(con)))
        c.fail(`${p}.start.consumable`, 'expected null or "tincture:<id>" / "card:<id>"');
      else if (typeof con === 'string' && !ids.pickups.has(con.replace(':', '_')))
        c.fail(`${p}.start.consumable`, `unknown consumable "${con}"`);
      const charm = start['charm'];
      if (charm !== null && (typeof charm !== 'string' || !ids.pickups.has(`charm_${charm}`)))
        c.fail(`${p}.start.charm`, `unknown charm "${String(charm)}"`);
    }
    const rules = c.arr(ch, 'rules', p);
    rules?.forEach((r) => {
      if (!(CHARACTER_RULES as readonly unknown[]).includes(r))
        c.fail(`${p}.rules`, `unknown rule "${String(r)}" (have: ${CHARACTER_RULES.join(', ')})`);
    });
    if (rules?.includes('noWax') && rules.includes('sootOnly'))
      c.fail(`${p}.rules`, 'noWax or sootOnly, not both');
    if (ch['unlock'] !== null && typeof ch['unlock'] !== 'string')
      c.fail(`${p}.unlock`, 'expected null or an unlock id');
    if (ch['radius'] !== undefined) c.num(ch, 'radius', p, 3, 12);
    if (ch['shotSize'] !== undefined) c.num(ch, 'shotSize', p, 0.25, 4);
    if (ch['shot'] !== undefined) {
      const sh = c.obj(ch['shot'], `${p}.shot`);
      if (sh)
        for (const k of Object.keys(sh))
          if (!['multiplicity', 'behaviors', 'tint'].includes(k)) c.fail(`${p}.shot.${k}`, 'unknown field');
    }
    const look = c.obj(ch['look'], `${p}.look`);
    if (look) {
      const colors = (o: Obj, lp: string): void => {
        for (const k of ['outer', 'rim', 'mid', 'core'])
          if (typeof o[k] !== 'string' || !isPaletteKey(o[k]))
            c.fail(`${lp}.${k}`, 'expected a palette colour');
      };
      colors(look, `${p}.look`);
      c.num(look, 'width', `${p}.look`, 0.5, 1.5);
      c.num(look, 'height', `${p}.look`, 0.5, 1.5);
      const alt = c.obj(look['alt'], `${p}.look.alt`);
      if (alt) colors(alt, `${p}.look.alt`);
      for (const k of ['twin', 'twinAlt']) {
        if (look[k] === undefined) continue;
        const tw = c.obj(look[k], `${p}.look.${k}`);
        if (tw) colors(tw, `${p}.look.${k}`);
      }
      if (rules?.includes('twin') && (look['twin'] === undefined || look['twinAlt'] === undefined))
        c.fail(`${p}.look`, 'a twin character needs twin and twinAlt colours');
    }
  });
  return c.errors;
}

/** The Trials (§24, trials.json) and the endings unlocks can name. */
export const TRIAL_IDS = [
  'dark_hours',
  'glass_flame',
  'penniless',
  'clockwork_only',
  'flare_runner',
] as const;
export const ENDING_IDS = ['undertow', 'keeper', 'hollow', 'blocked'] as const;
/** Lifetime totals an unlock can count (src/meta/meta.ts LifetimeStats). */
export const UNLOCK_STATS = [
  'runs',
  'wins',
  'deaths',
  'kills',
  'gearsSpent',
  'flaresUsed',
  'secretRooms',
  'machinesBroken',
  'challengesWon',
  'bargains',
  'graces',
  'mostItems',
  'dailies',
] as const;

export interface UnlockContent {
  items: Set<string>;
  pickups: Set<string>;
  bosses: Set<string>;
  biomes: Set<string>;
  characters: Map<string, string | null>;
}

/** §23: unlocks.json. Every key an unlock gives must name real content, and every locked character its unlock. */
export function validateUnlocks(data: unknown, k: UnlockContent): string[] {
  const c = new Checker('unlocks.json');
  const list = listOf(c, data, 'unlocks');
  const ids = new Set<string>();
  const given = new Map<string, string>();
  list.forEach((u, i) => {
    const p = idOf(u, i);
    for (const f of ['id', 'name', 'goal', 'reward']) c.str(u, f, p);
    if (typeof u['id'] === 'string') ids.add(u['id']);
    const cond = c.obj(u['condition'], `${p}.condition`);
    if (cond) {
      const cp = `${p}.condition`;
      switch (cond['type']) {
        case 'boss':
        case 'bossHitless':
          if (typeof cond['id'] !== 'string' || !k.bosses.has(cond['id']))
            c.fail(`${cp}.id`, `unknown boss "${String(cond['id'])}"`);
          break;
        case 'hitlessBosses':
          c.int(cond, 'n', cp, 1, 99);
          break;
        case 'stat':
          c.str(cond, 'key', cp, UNLOCK_STATS);
          c.int(cond, 'n', cp, 1, 1_000_000);
          break;
        case 'allTransformations':
        case 'allLore':
          break;
        case 'ending':
          c.str(cond, 'id', cp, ENDING_IDS);
          break;
        case 'trial':
          c.str(cond, 'id', cp, TRIAL_IDS);
          break;
        case 'run':
          if (typeof cond['won'] !== 'boolean') c.fail(`${cp}.won`, 'expected true or false');
          if (cond['minGrace'] !== undefined) c.int(cond, 'minGrace', cp, 0, 99);
          if (cond['minDebt'] !== undefined) c.int(cond, 'minDebt', cp, 0, 99);
          break;
        case 'marks':
          c.str(cond, 'mark', cp, MARKS);
          if (!c.arr(cond, 'characters', cp)?.length) c.fail(`${cp}.characters`, 'needs at least one');
          break;
        default:
          c.fail(`${cp}.type`, `unknown condition "${String(cond['type'])}"`);
      }
    }
    c.arr(u, 'gives', p)?.forEach((g) => {
      if (typeof g !== 'string') return c.fail(`${p}.gives`, 'expected text');
      if (given.has(g)) c.fail(`${p}.gives`, `"${g}" is already given by ${given.get(g)!}`);
      given.set(g, String(u['id']));
      const [kind, id = ''] = g.split(':');
      const ok =
        g === 'finale' ||
        (kind === 'item' && k.items.has(id)) ||
        (kind === 'charm' && k.pickups.has(`charm_${id}`)) ||
        (kind === 'tincture' && k.pickups.has(`tincture_${id}`)) ||
        (kind === 'card' && k.pickups.has(`card_${id}`)) ||
        (kind === 'biome' && k.biomes.has(id)) ||
        (kind === 'character' && k.characters.has(id)) ||
        (kind === 'mode' && id === 'hard') ||
        (kind === 'feature' && id === 'dailyHistory') ||
        (kind === 'path' && (id === 'keeper' || id === 'hollow'));
      if (!ok) c.fail(`${p}.gives`, `"${g}" names nothing`);
    });
  });
  for (const [id, unlock] of k.characters) {
    if (unlock === null) {
      if (given.has(`character:${id}`))
        c.fail('root', `character ${id} is open from the start but an unlock gives it`);
    } else if (given.get(`character:${id}`) !== unlock)
      c.fail('root', `character ${id} says unlock "${unlock}", which doesn't give "character:${id}"`);
  }
  return c.errors;
}

/** Room-type fields added in Milestone 3: locks, contents and clear rewards. */
export function validateRoomContents(data: unknown, ids: ContentIds): string[] {
  const c = new Checker('roomTypes.json');
  if (!Array.isArray(data)) return [];
  data.forEach((v, i) => {
    const r = v as Obj;
    const p = idOf(r, i);
    c.int(r, 'keyFromFloor', p, 0, 9);
    if (typeof r['clearDrop'] !== 'boolean') c.fail(`${p}.clearDrop`, 'expected true or false');
    if (r['clearPedestal'] !== '') checkPoolRef(c, r['clearPedestal'], `${p}.clearPedestal`, ids);
    const contents = c.arr(r, 'contents', p);
    contents?.forEach((o, j) => {
      const op = `${p}.contents[${j}]`;
      const opt = c.obj(o, op);
      if (!opt) return;
      c.num(opt, 'weight', op, 0.0001, 10000);
      const kinds = ['pedestal', 'pickups', 'shop', 'npc', 'npcs', 'altar', 'waves', 'alcove'].filter(
        (k) => opt[k] !== undefined,
      );
      if (kinds.length !== 1)
        c.fail(op, 'needs exactly one of pedestal, pickups, shop, npc, npcs, altar, waves or alcove');
      const npcRef = (v: unknown, path: string, random: boolean): void => {
        const ok =
          typeof v === 'string' &&
          ((random && (NPC_KINDS as readonly string[]).includes(v)) || !ids.npcs || ids.npcs.has(v));
        if (!ok) c.fail(path, `unknown beggar or machine "${String(v)}"`);
      };
      if (opt['npc'] !== undefined) npcRef(opt['npc'], `${op}.npc`, true);
      if (opt['npcs'] !== undefined) {
        const list = c.arr(opt, 'npcs', op);
        list?.forEach((v, k) => npcRef(v, `${op}.npcs[${k}]`, false));
      }
      for (const k of ['altar', 'waves', 'alcove'])
        if (opt[k] !== undefined && opt[k] !== true) c.fail(`${op}.${k}`, 'expected true');
      if (opt['pedestal'] !== undefined) checkPoolRef(c, opt['pedestal'], `${op}.pedestal`, ids);
      if (opt['pickups'] !== undefined) checkPickupSpawn(c, opt['pickups'], `${op}.pickups`, ids);
      if (opt['shop'] !== undefined && opt['shop'] !== true) c.fail(`${op}.shop`, 'expected true');
    });
  });
  return c.errors;
}

/** Tinctures, clock cards and charms (§13). */
export function validateConsumables(data: unknown, ids: ContentIds): string[] {
  const c = new Checker('consumables.json');
  const o = c.obj(data, 'root');
  if (!o) return c.errors;
  const colors = c.arr(o, 'bottleColors', 'root');
  colors?.forEach((k, i) => {
    if (typeof k !== 'string' || !isPaletteKey(k))
      c.fail(`bottleColors[${i}]`, `unknown palette colour "${String(k)}"`);
  });
  if (colors && new Set(colors).size !== colors.length) c.fail('bottleColors', 'colours must all differ');
  const effect = (v: unknown, path: string): void => {
    const e = c.obj(v, path);
    if (!e) return;
    c.str(e, 'kind', path, CONSUMABLE_EFFECT_KINDS);
    switch (e['kind']) {
      case 'stats': {
        const st = c.obj(e['stats'], `${path}.stats`);
        if (st)
          for (const [k, x] of Object.entries(st)) {
            if (!(ITEM_STAT_KEYS as readonly string[]).includes(k))
              c.fail(`${path}.stats.${k}`, 'unknown stat');
            else if (typeof x !== 'number' || !Number.isFinite(x))
              c.fail(`${path}.stats.${k}`, 'expected a number');
          }
        break;
      }
      case 'ember':
      case 'hurt':
        c.int(e, 'halves', path, 1, 12);
        break;
      case 'spawnPickups':
        c.str(e, 'pickup', path);
        if (typeof e['pickup'] === 'string' && !ids.pickups.has(e['pickup']))
          c.fail(`${path}.pickup`, `unknown pickup "${e['pickup']}"`);
        c.int(e, 'min', path, 1, 20);
        c.int(e, 'max', path, 1, 20);
        if (typeof e['min'] === 'number' && typeof e['max'] === 'number' && e['min'] > e['max'])
          c.fail(path, 'min is above max');
        break;
      case 'teleport':
        c.str(e, 'to', path, ['start', 'boss', 'treasure', 'shop']);
        break;
      case 'resources':
        for (const k of ['keys', 'flares', 'gears']) c.int(e, k, path, 0, 99, true);
        break;
      case 'stunAll':
      case 'stopTime':
        c.num(e, 'seconds', path, 0.1, 30);
        break;
    }
  };
  const named = (key: string): Obj[] => {
    const list = c.arr(o, key, 'root') ?? [];
    const seen = new Set<string>();
    const out: Obj[] = [];
    list.forEach((v, i) => {
      const x = c.obj(v, `${key}[${i}]`);
      if (!x) return;
      const p = `${key}.${typeof x['id'] === 'string' ? x['id'] : `[${i}]`}`;
      for (const k of ['id', 'name', 'description']) c.str(x, k, p);
      c.num(x, 'weight', p, 0, 1000);
      if (typeof x['id'] === 'string') {
        if (seen.has(x['id'])) c.fail(p, 'duplicate id');
        seen.add(x['id']);
      }
      out.push(x);
    });
    if (out.length === 0) c.fail(key, 'needs at least one');
    return out;
  };
  const tinctures = named('tinctures');
  for (const t of tinctures) {
    const p = `tinctures.${String(t['id'])}`;
    c.bool(t, 'good', p);
    effect(t['effect'], `${p}.effect`);
    const k = (t['effect'] as Obj | undefined)?.['kind'];
    if (k === 'teleport' || k === 'reroll')
      c.fail(`${p}.effect`, "a tincture can't do that (clock cards only)");
  }
  if (colors && tinctures.length > colors.length)
    c.fail('bottleColors', `needs a colour for each of the ${tinctures.length} tinctures`);
  for (const t of named('cards')) effect(t['effect'], `cards.${String(t['id'])}.effect`);
  for (const ch of named('charms')) {
    const p = `charms.${String(ch['id'])}`;
    if (typeof ch['color'] !== 'string' || !isPaletteKey(ch['color']))
      c.fail(`${p}.color`, 'unknown palette colour');
    const perks = c.obj(ch['perks'], `${p}.perks`);
    if (!perks) continue;
    if (Object.keys(perks).length === 0) c.fail(`${p}.perks`, 'needs at least one perk');
    for (const [k, v] of Object.entries(perks)) {
      if (!(CHARM_PERK_KEYS as readonly string[]).includes(k))
        c.fail(`${p}.perks.${k}`, `unknown perk (have: ${CHARM_PERK_KEYS.join(', ')})`);
      else if (typeof v !== 'number' || !Number.isFinite(v)) c.fail(`${p}.perks.${k}`, 'expected a number');
      else if (k.endsWith('Chance') && (v < 0 || v > 1)) c.fail(`${p}.perks.${k}`, 'a chance is 0–1');
      else if (k.endsWith('Mult') && v <= 0) c.fail(`${p}.perks.${k}`, 'a multiplier must be above 0');
    }
  }
  return c.errors;
}

function checkNpcPayout(c: Checker, v: unknown, path: string, ids: ContentIds): void {
  const o = c.obj(v, path);
  if (!o) return;
  c.num(o, 'weight', path, 0.0001, 10000);
  const kinds = ['pickup', 'table', 'item', 'itemId', 'spawn', 'nothing', 'hint', 'cups'].filter(
    (k) => o[k] !== undefined,
  );
  if (kinds.length !== 1) c.fail(path, `needs exactly one payout kind (has ${kinds.join(', ') || 'none'})`);
  if (o['pickup'] !== undefined && !ids.pickups.has(String(o['pickup'])))
    c.fail(`${path}.pickup`, `unknown pickup "${String(o['pickup'])}"`);
  if (o['table'] !== undefined && !ids.tables.has(String(o['table'])))
    c.fail(`${path}.table`, `unknown drop table "${String(o['table'])}"`);
  if (o['item'] !== undefined) checkPoolRef(c, o['item'], `${path}.item`, ids);
  if (o['itemId'] !== undefined && !ids.items.has(String(o['itemId'])))
    c.fail(`${path}.itemId`, `unknown item "${String(o['itemId'])}"`);
  if (o['spawn'] !== undefined && !ids.enemies.has(String(o['spawn'])))
    c.fail(`${path}.spawn`, `unknown enemy "${String(o['spawn'])}"`);
  for (const k of ['nothing', 'hint', 'cups'])
    if (o[k] !== undefined && o[k] !== true) c.fail(`${path}.${k}`, 'expected true');
  c.int(o, 'min', path, 1, 20, true);
  c.int(o, 'max', path, 1, 20, true);
  if (typeof o['min'] === 'number' && typeof o['max'] === 'number' && o['min'] > o['max'])
    c.fail(path, 'min is more than max');
}

/** Beggars and machines (§21). */
export function validateNpcs(data: unknown, ids: ContentIds): string[] {
  const c = new Checker('npcs.json');
  const root = c.obj(data, 'root');
  if (!root) return c.errors;
  const altar = c.obj(root['altar'], 'altar');
  if (altar) {
    if (!ids.tables.has(String(altar['lowTable'])))
      c.fail('altar.lowTable', `unknown drop table "${String(altar['lowTable'])}"`);
    if (!ids.pickups.has(String(altar['chestPickup'])))
      c.fail('altar.chestPickup', `unknown pickup "${String(altar['chestPickup'])}"`);
    checkPoolRef(c, altar['itemPool'], 'altar.itemPool', ids);
  }
  const list = c.arr(root, 'npcs', 'root') ?? [];
  const seen = new Set<string>();
  list.forEach((v, i) => {
    const n = c.obj(v, `npcs[${i}]`);
    if (!n) return;
    const p = idOf(n, i);
    for (const k of ['id', 'name', 'description']) c.str(n, k, p);
    if (typeof n['id'] === 'string') {
      if (seen.has(n['id']) || NPC_KINDS.includes(n['id'] as NpcKind))
        c.fail(`${p}.id`, 'duplicate or reserved id');
      seen.add(n['id']);
    }
    c.str(n, 'kind', p, NPC_KINDS);
    if (typeof n['color'] !== 'string' || !isPaletteKey(n['color']))
      c.fail(`${p}.color`, `unknown palette colour "${String(n['color'])}"`);
    const cost = c.obj(n['cost'], `${p}.cost`);
    if (cost) {
      c.int(cost, 'gears', `${p}.cost`, 1, 99, true);
      c.int(cost, 'waxHalves', `${p}.cost`, 1, 4, true);
      if ((cost['gears'] === undefined) === (cost['waxHalves'] === undefined))
        c.fail(`${p}.cost`, 'needs exactly one of gears or waxHalves');
    }
    c.num(n, 'payChance', p, 0.0001, 1);
    const payouts = c.arr(n, 'payouts', p);
    if (payouts && !payouts.length) c.fail(`${p}.payouts`, 'needs at least one payout');
    payouts?.forEach((o, k) => checkNpcPayout(c, o, `${p}.payouts[${k}]`, ids));
    const cups = payouts?.some((o) => (o as Obj)?.['cups'] === true);
    if (cups) {
      const prizes = c.arr(n, 'prizes', p);
      prizes?.forEach((o, k) => checkNpcPayout(c, o, `${p}.prizes[${k}]`, ids));
    }
    const hasItemId = payouts?.some((o) => (o as Obj)?.['itemId'] !== undefined);
    if (
      hasItemId &&
      !payouts?.some((o) => (o as Obj)?.['pickup'] !== undefined || (o as Obj)?.['table'] !== undefined)
    )
      c.fail(`${p}.payouts`, 'an itemId payout needs a pickup or table payout to fall back on');
    if (n['kind'] === 'machine') {
      if (n['broken'] === null) c.fail(`${p}.broken`, 'a machine drops something when blown up');
      else checkPickupSpawn(c, n['broken'], `${p}.broken`, ids);
    } else if (n['broken'] !== null) c.fail(`${p}.broken`, 'beggars drop nothing (null)');
  });
  return c.errors;
}

/** Lore notes (§15): short lines found in secret rooms. */
export function validateLore(data: unknown): string[] {
  const c = new Checker('lore.json');
  const root = c.obj(data, 'root');
  if (!root) return c.errors;
  const list = c.arr(root, 'notes', 'root') ?? [];
  if (!list.length) c.fail('notes', 'needs at least one note');
  const seen = new Set<string>();
  list.forEach((v, i) => {
    const n = c.obj(v, `notes[${i}]`);
    if (!n) return;
    const p = idOf(n, i);
    c.str(n, 'id', p);
    c.str(n, 'text', p);
    if (typeof n['id'] === 'string') {
      if (seen.has(n['id'])) c.fail(`${p}.id`, 'duplicate id');
      seen.add(n['id']);
    }
    if (typeof n['text'] === 'string' && n['text'].length > 66)
      c.fail(`${p}.text`, 'too long for the banner (66)');
  });
  return c.errors;
}

/** Omens (§17). */
export function validateOmens(data: unknown): string[] {
  const c = new Checker('omens.json');
  const root = c.obj(data, 'root');
  if (!root) return c.errors;
  const list = c.arr(root, 'omens', 'root') ?? [];
  const seen = new Set<string>();
  list.forEach((v, i) => {
    const o = c.obj(v, `omens[${i}]`);
    if (!o) return;
    const p = idOf(o, i);
    for (const k of ['id', 'name', 'description']) c.str(o, k, p);
    if (typeof o['id'] === 'string') {
      if (!(OMEN_IDS as readonly string[]).includes(o['id']))
        c.fail(`${p}.id`, `no code for omen "${o['id']}"`);
      if (seen.has(o['id'])) c.fail(`${p}.id`, 'duplicate id');
      seen.add(o['id']);
    }
    if (typeof o['color'] !== 'string' || !isPaletteKey(o['color']))
      c.fail(`${p}.color`, `unknown palette colour "${String(o['color'])}"`);
    c.num(o, 'weight', p, 0, 100);
    c.bool(o, 'oddFloorsOnly', p);
  });
  return c.errors;
}

/** §24: trials.json. Every Trial an unlock names is here, and what each one starts with exists. */
export function validateTrials(
  data: unknown,
  known: {
    characters: ReadonlySet<string>;
    items: ReadonlySet<string>;
    omens: ReadonlySet<string>;
    sets: ReadonlySet<string>;
  },
): string[] {
  const c = new Checker('trials.json');
  if (!Array.isArray(data)) {
    c.fail('root', 'expected a list');
    return c.errors;
  }
  const seen = new Set<string>();
  data.forEach((v, i) => {
    const o = c.obj(v, `[${i}]`);
    if (!o) return;
    const p = idOf(o, i);
    for (const k of ['id', 'name', 'blurb']) c.str(o, k, p);
    const id = o['id'];
    if (typeof id === 'string') {
      if (seen.has(id)) c.fail(`${p}.id`, 'duplicate id');
      seen.add(id);
      if (!(TRIAL_IDS as readonly string[]).includes(id)) c.fail(`${p}.id`, 'no unlock names this Trial');
    }
    c.str(o, 'character', p, [...known.characters]);
    if (o['omen'] !== null) c.str(o, 'omen', p, [...known.omens]);
    if (o['itemSet'] !== null) c.str(o, 'itemSet', p, [...known.sets]);
    if (o['flares'] !== null) c.int(o, 'flares', p, 0, 99);
    if (o['bossHp'] !== null) c.num(o, 'bossHp', p, 0.1, 1);
    if (o['hearts'] !== null) {
      const h = c.obj(o['hearts'], `${p}.hearts`);
      if (h) {
        for (const k of ['wax', 'ember', 'soot']) c.int(h, k, `${p}.hearts`, 0, 12);
        if (Number(h['wax']) + Number(h['ember']) + Number(h['soot']) < 1)
          c.fail(`${p}.hearts`, 'needs at least one heart');
      }
    }
    for (const [k, list] of [
      ['items', known.items],
      ['rules', new Set<string>(TRIAL_RULES)],
    ] as const) {
      const arr = c.arr(o, k, p) ?? [];
      arr.forEach((x, j) => {
        if (typeof x !== 'string' || !list.has(x)) c.fail(`${p}.${k}[${j}]`, `unknown "${String(x)}"`);
      });
    }
  });
  for (const id of TRIAL_IDS) if (!seen.has(id)) c.fail('root', `missing Trial "${id}"`);
  return c.errors;
}

/** story.json: the intro and an ending for each final boss, a line under each picture; the goal line. */
export function validateStory(data: unknown, arts: readonly string[]): string[] {
  const c = new Checker('story.json');
  const root = c.obj(data, 'root');
  if (!root) return c.errors;
  const panels = (v: unknown, path: string): void => {
    if (!Array.isArray(v) || v.length === 0) {
      c.fail(path, 'expected a list of panels');
      return;
    }
    v.forEach((x, i) => {
      const o = c.obj(x, `${path}[${i}]`);
      if (!o) return;
      c.str(o, 'art', `${path}[${i}]`, arts);
      c.str(o, 'text', `${path}[${i}]`);
      if (typeof o['text'] === 'string' && o['text'].length > 110)
        c.fail(`${path}[${i}].text`, 'over 110 characters (it has to fit under the picture)');
    });
  };
  panels(root['intro'], 'intro');
  const v = root['introVersion'];
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1)
    c.fail('introVersion', 'expected a whole number, 1 or more');
  c.str(root, 'goal', 'root');
  if (typeof root['goal'] === 'string' && root['goal'].length > 58)
    c.fail('goal', 'over 58 characters (it has to fit on the floor card)');
  const endings = c.obj(root['endings'], 'endings');
  if (endings) for (const id of ['undertow', 'keeper', 'hollow']) panels(endings[id], `endings.${id}`);
  return c.errors;
}

/** §30: tutorial.json. Its rooms exist, are passable east to west, and what it hands out is real. */
export function validateTutorial(
  data: unknown,
  known: {
    templates: ReadonlyMap<string, RoomTemplate>;
    items: ReadonlySet<string>;
    pickups: ReadonlySet<string>;
    characters: ReadonlySet<string>;
    biomes: ReadonlySet<string>;
  },
): string[] {
  const c = new Checker('tutorial.json');
  const root = c.obj(data, 'root');
  if (!root) return c.errors;
  c.str(root, 'name', 'root');
  c.str(root, 'character', 'root');
  if (typeof root['character'] === 'string' && !known.characters.has(root['character']))
    c.fail('character', `unknown character "${root['character']}"`);
  c.str(root, 'biome', 'root');
  if (typeof root['biome'] === 'string' && !known.biomes.has(root['biome']))
    c.fail('biome', `unknown biome "${root['biome']}"`);
  const rooms = c.arr(root, 'rooms', 'root') ?? [];
  if (rooms.length < 2 || rooms.length > 9) c.fail('rooms', `expected 2 to 9 rooms (got ${rooms.length})`);
  rooms.forEach((v, i) => {
    const p = `rooms[${i}]`;
    const o = c.obj(v, p);
    if (!o) return;
    c.str(o, 'template', p);
    const t = typeof o['template'] === 'string' ? known.templates.get(o['template']) : undefined;
    if (typeof o['template'] === 'string') {
      if (!t) c.fail(`${p}.template`, `no room template "${o['template']}"`);
      else {
        if (t.folder !== 'tutorial') c.fail(`${p}.template`, 'must be a room from rooms/tutorial/');
        if (t.shape !== '1x1') c.fail(`${p}.template`, 'must be a one-cell room');
        // The rooms sit in a row: each needs its west and east doors (the ends need one).
        if (i > 0 && !t.doors.includes('W')) c.fail(`${p}.template`, 'needs a west door');
        if (i < rooms.length - 1 && !t.doors.includes('E')) c.fail(`${p}.template`, 'needs an east door');
        if (i === rooms.length - 1 && !t.objects.some((ob) => ob.type === 'trapdoor'))
          c.fail(`${p}.template`, 'the last room needs a trapdoor (it ends the tutorial)');
        if (o['item'] !== undefined && !t.objects.some((ob) => ob.type === 'pedestal'))
          c.fail(`${p}.item`, 'the room has no pedestal point');
      }
    }
    if (o['item'] !== undefined && (typeof o['item'] !== 'string' || !known.items.has(o['item'])))
      c.fail(`${p}.item`, `unknown item "${String(o['item'])}"`);
    c.bool(o, 'locked', p, true);
    if (i === 0 && o['locked'] === true) c.fail(`${p}.locked`, "the first room can't be locked");
    if (o['pickups'] !== undefined) {
      const list = Array.isArray(o['pickups']) ? o['pickups'] : null;
      if (!list) c.fail(`${p}.pickups`, 'expected a list');
      list?.forEach((pv, j) => {
        const pp = `${p}.pickups[${j}]`;
        const po = c.obj(pv, pp);
        if (!po) return;
        if (typeof po['pickup'] !== 'string' || !known.pickups.has(po['pickup']))
          c.fail(`${pp}.pickup`, `unknown pickup "${String(po['pickup'])}"`);
        c.int(po, 'tx', pp, 0, CELL_W - 1);
        c.int(po, 'ty', pp, 0, CELL_H - 1);
      });
    }
    if (o['hidden'] !== undefined && (typeof o['hidden'] !== 'string' || !known.pickups.has(o['hidden'])))
      c.fail(`${p}.hidden`, `unknown pickup "${String(o['hidden'])}"`);
    for (const key of ['hint', 'hintPad'] as const) {
      if (key === 'hintPad' && o[key] === undefined) continue;
      const hint = Array.isArray(o[key]) ? o[key] : null;
      if (!hint || hint.length > 3) c.fail(`${p}.${key}`, 'expected up to 3 lines');
      hint?.forEach((line, j) => {
        if (typeof line !== 'string' || line.length > 40 || line !== line.toUpperCase())
          c.fail(`${p}.${key}[${j}]`, 'expected up to 40 characters, in capitals');
      });
    }
  });
  // A key before every locked door, or the row can't be finished.
  let keys = 0;
  rooms.forEach((v, i) => {
    const o = v as { locked?: unknown; pickups?: { pickup?: unknown }[] } | null;
    if (o?.locked === true && keys-- <= 0) c.fail(`rooms[${i}].locked`, 'no key lies in an earlier room');
    for (const pk of Array.isArray(o?.pickups) ? o.pickups : [])
      if (typeof pk?.pickup === 'string' && pk.pickup.startsWith('key_')) keys++;
  });
  return c.errors;
}
