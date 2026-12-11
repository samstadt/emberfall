/**
 * Behavior dispatcher. Enemies are built from reusable behaviors listed in enemies.json;
 * each behavior gets its own block of AI slots on the enemy.
 */
import { AI_SLOTS_PER_BEHAVIOR, type Enemy } from '../../entities/enemy';
import type { DeathBurstDef, FrontShieldDef, SplitOnDeathDef } from '../../schema/types';
import { chaseUpdate } from './chase';
import { hopInit, hopUpdate } from './hop';
import {
  burrowInit,
  burrowUpdate,
  chargeInit,
  chargeUpdate,
  circleDiveInit,
  circleDiveUpdate,
  dartInit,
  dartUpdate,
  summonInit,
  summonUpdate,
  wanderInit,
  wanderUpdate,
} from './movers';
import { burstInit, burstUpdate, ringFire, ringInit, ringUpdate } from './shots';
import {
  bounceShotUpdate,
  fanShotUpdate,
  intervalInit,
  railInit,
  railUpdate,
  selfDestructInit,
  selfDestructUpdate,
  sweepUpdate,
} from './attacks';
import {
  aimedShotInit,
  aimedShotUpdate,
  decoysInit,
  decoysUpdate,
  frontShieldUpdate,
  mirrorUpdate,
  phaseInit,
  phaseUpdate,
  trailUpdate,
} from './archive';
import { lungeInit, lungeUpdate, lureUpdate } from './boss/glowmaw';
import { bossIntervalInit, lineShotUpdate, pageRingUpdate, teleportUpdate } from './boss/librarian';
import { floodUpdate } from './boss/flood';
import { pistonPatternUpdate } from './boss/pistons';
import {
  finaleIntervalInit,
  handsUpdate,
  lanternRiteInit,
  riseWaterInit,
  riseWaterUpdate,
  waveUpdate,
  whirlpoolUpdate,
} from './boss/undertow';
import { finaleBossInit, mirrorVolleyUpdate, rewindShotUpdate } from './boss/finales';
import type { AiWorld } from './types';

export type { AiTarget, AiWorld } from './types';

export function aiInit(e: Enemy, w: AiWorld): void {
  e.ai.fill(0);
  const list = e.behaviors;
  for (let i = 0; i < list.length; i++) {
    const b = list[i]!;
    const s = i * AI_SLOTS_PER_BEHAVIOR;
    switch (b.kind) {
      case 'hop':
        hopInit(e, b, s, w);
        break;
      case 'burstShot':
        burstInit(e, b, s, w);
        break;
      case 'ringShot':
        ringInit(e, b, s, w);
        break;
      case 'wander':
        wanderInit(e, b, s, w);
        break;
      case 'dart':
        dartInit(e, b, s, w);
        break;
      case 'burrow':
        burrowInit(e, b, s, w);
        break;
      case 'circleDive':
        circleDiveInit(e, b, s, w);
        break;
      case 'charge':
        chargeInit(e, b, s, w);
        break;
      case 'summon':
        summonInit(e, b, s, w);
        break;
      case 'fanShot':
      case 'sweep':
      case 'bounceShot':
      case 'flood':
        intervalInit(e, s, b.interval, w);
        break;
      case 'selfDestruct':
        selfDestructInit(e, b, s);
        break;
      case 'rail':
        railInit(e, s);
        break;
      case 'phase':
        phaseInit(e, b, s, w);
        break;
      case 'aimedShot':
        aimedShotInit(e, b, s, w);
        break;
      case 'decoys':
        decoysInit(e, b, s, w);
        break;
      case 'teleport':
      case 'lineShot':
      case 'pageRing':
        bossIntervalInit(e, s, b.interval, w);
        break;
      case 'lunge':
        lungeInit(e, b, s, w);
        break;
      case 'douse':
        w.douse(e);
        break;
      case 'wave':
      case 'hands':
      case 'whirlpool':
        finaleIntervalInit(e, s, b.interval, w);
        break;
      case 'riseWater':
        riseWaterInit(e, s);
        break;
      case 'lanternRite':
        lanternRiteInit(e, b, w);
        break;
      case 'rewindShot':
        finaleBossInit(e, s, b.interval, w);
        break;
      case 'mirrorVolley':
        finaleBossInit(e, s, 60, w);
        break;
      default:
        break;
    }
  }
}

/** Runs every behavior once. Behaviors add to e.vx / e.vy (cleared by the World first). */
export function aiUpdate(e: Enemy, w: AiWorld): void {
  const list = e.behaviors;
  let landed = false;
  for (let i = 0; i < list.length; i++) {
    const b = list[i]!;
    const s = i * AI_SLOTS_PER_BEHAVIOR;
    switch (b.kind) {
      case 'chase':
        chaseUpdate(e, b, w);
        break;
      case 'hop':
        if (hopUpdate(e, b, s, w)) landed = true;
        break;
      case 'burstShot':
        burstUpdate(e, b, s, w);
        break;
      case 'ringShot':
        ringUpdate(e, b, s, w);
        break;
      case 'wander':
        wanderUpdate(e, b, s, w);
        break;
      case 'dart':
        dartUpdate(e, b, s, w);
        break;
      case 'burrow':
        burrowUpdate(e, b, s, w);
        break;
      case 'circleDive':
        circleDiveUpdate(e, b, s, w);
        break;
      case 'charge':
        chargeUpdate(e, b, s, w);
        break;
      case 'summon':
        summonUpdate(e, b, s, w);
        break;
      case 'deathBurst':
        // Hisses and glows once it's low, so the burst on death never comes as a surprise.
        if (e.busy === 0 && e.hp <= e.maxHp * b.warnBelow) {
          e.tell = 'hiss';
          e.tellProgress = 1;
        }
        break;
      case 'splitOnDeath':
        break;
      case 'fanShot':
        fanShotUpdate(e, b, s, w);
        break;
      case 'sweep':
        sweepUpdate(e, b, s, w);
        break;
      case 'bounceShot':
        bounceShotUpdate(e, b, s, w);
        break;
      case 'selfDestruct':
        selfDestructUpdate(e, b, s, w);
        break;
      case 'rail':
        railUpdate(e, b, s, w);
        break;
      case 'flood':
        floodUpdate(e, b, s, w);
        break;
      case 'pistonPattern':
        pistonPatternUpdate(e, b, s, w);
        break;
      case 'trail':
        trailUpdate(e, b, w);
        break;
      case 'phase':
        phaseUpdate(e, b, s, w);
        break;
      case 'aimedShot':
        aimedShotUpdate(e, b, s, w);
        break;
      case 'frontShield':
        frontShieldUpdate(e, b, w);
        break;
      case 'decoys':
        decoysUpdate(e, b, s, w);
        break;
      case 'mirror':
        mirrorUpdate(e, b, s, w);
        break;
      case 'teleport':
        teleportUpdate(e, b, s, w);
        break;
      case 'lineShot':
        lineShotUpdate(e, b, s, w);
        break;
      case 'pageRing':
        pageRingUpdate(e, b, s, w);
        break;
      case 'lure':
        lureUpdate(e, b, w);
        break;
      case 'lunge':
        lungeUpdate(e, b, s, w);
        break;
      case 'douse':
        break;
      case 'wave':
        waveUpdate(e, b, s, w);
        break;
      case 'hands':
        handsUpdate(e, b, s, w);
        break;
      case 'whirlpool':
        whirlpoolUpdate(e, b, s, w);
        break;
      case 'riseWater':
        riseWaterUpdate(e, b, s, w);
        break;
      case 'rewindShot':
        rewindShotUpdate(e, b, s, w);
        break;
      case 'mirrorVolley':
        mirrorVolleyUpdate(e, b, s, w);
        break;
    }
  }
  if (landed) {
    w.emitLanded(e);
    aiTrigger(e, 'land', w);
  }
}

/** Fires every behavior listening for a trigger (e.g. ringShot with on: "land"). */
export function aiTrigger(e: Enemy, trigger: 'land', w: AiWorld): void {
  const list = e.behaviors;
  for (let i = 0; i < list.length; i++) {
    const b = list[i]!;
    if (b.kind === 'ringShot' && b.on === trigger) ringFire(e, b, w);
  }
}

export function deathBurstBehavior(e: Enemy): DeathBurstDef | null {
  for (const b of e.behaviors) if (b.kind === 'deathBurst') return b;
  return null;
}

export function shieldBehavior(e: Enemy): FrontShieldDef | null {
  for (const b of e.behaviors) if (b.kind === 'frontShield') return b;
  return null;
}

export function splitBehavior(e: Enemy): SplitOnDeathDef | null {
  for (const b of e.behaviors) if (b.kind === 'splitOnDeath') return b;
  return null;
}
