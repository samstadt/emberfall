/**
 * Sound effects made with a small Web Audio synth (§28): no audio files. At most 4 copies of a sound play at
 * once; frequent sounds get ±5% pitch from the cosmetic stream. Music (music.ts) plays through the same
 * context on its own volume.
 */
import type { Rng } from '../core/rng';

export type SfxName =
  | 'shoot'
  | 'hitEnemy'
  | 'hitWall'
  | 'enemyHurt'
  | 'enemyDeath'
  | 'enemyDeathBig'
  | 'split'
  | 'playerHurt'
  | 'playerDeath'
  | 'tellGlow'
  | 'tellCrouch'
  | 'hop'
  | 'land'
  | 'enemyShoot'
  | 'roomClear'
  | 'spawn'
  | 'heartbeat'
  | 'menuSelect'
  | 'menuMove'
  | 'menuBack'
  | 'doorOpen'
  | 'doorClose'
  | 'doorLocked'
  | 'bossIntro'
  | 'bossPhase'
  | 'bossDeath'
  | 'trapdoor'
  | 'floorDrop'
  | 'pickup'
  | 'pickupGear'
  | 'pickupKey'
  | 'pickupFlare'
  | 'pickupHeart'
  | 'pickupOil'
  | 'pickupItem'
  | 'itemFanfare'
  | 'flareDrop'
  | 'explosion'
  | 'unlock'
  | 'deny'
  | 'chest'
  | 'buy'
  | 'payout'
  | 'machineSpin'
  | 'secretReveal'
  | 'alcoveAppear'
  | 'beam'
  | 'beamReady'
  | 'blast'
  | 'zap'
  | 'freeze'
  | 'activeUse'
  | 'chargeFull'
  | 'bell'
  | 'dash'
  | 'transform'
  | 'whoosh'
  | 'splash';

const MAX_INSTANCES = 4;
const VARIED: ReadonlySet<SfxName> = new Set([
  'shoot',
  'hitEnemy',
  'hitWall',
  'enemyHurt',
  'enemyShoot',
  'enemyDeath',
  'pickupGear',
  'blast',
  'zap',
  'whoosh',
]);

/** What a voice plays through: the context, the dry output, an echo send for long sounds, and noise. */
export interface Kit {
  c: BaseAudioContext;
  o: AudioNode;
  w: AudioNode;
  n: AudioBuffer;
}

type Voice = (k: Kit, t: number, pitch: number) => number;

function env(k: Kit, out: AudioNode, t: number, attack: number, decay: number, peak: number): GainNode {
  const g = k.c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  g.connect(out);
  return g;
}

/** One oscillator sliding from f0 to f1. `out` picks the dry output or the echo. */
function tone(
  k: Kit,
  t: number,
  type: OscillatorType,
  f0: number,
  f1: number,
  dur: number,
  peak: number,
  attack = 0.004,
  out: AudioNode = k.o,
): void {
  const o = k.c.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + attack + dur);
  o.connect(env(k, out, t, attack, dur, peak));
  o.start(t);
  o.stop(t + attack + dur + 0.02);
}

/** A struck-metal tone: a sine whose pitch is shaken by a second sine that dies away (bells, coins, chimes). */
function chime(
  k: Kit,
  t: number,
  f: number,
  ratio: number,
  depth: number,
  dur: number,
  peak: number,
  out: AudioNode = k.o,
): void {
  const car = k.c.createOscillator();
  const mod = k.c.createOscillator();
  const amt = k.c.createGain();
  car.frequency.setValueAtTime(f, t);
  mod.frequency.setValueAtTime(f * ratio, t);
  amt.gain.setValueAtTime(f * depth, t);
  amt.gain.exponentialRampToValueAtTime(Math.max(0.01, f * depth * 0.05), t + dur);
  mod.connect(amt);
  amt.connect(car.frequency);
  car.connect(env(k, out, t, 0.002, dur, peak));
  car.start(t);
  mod.start(t);
  car.stop(t + dur + 0.05);
  mod.stop(t + dur + 0.05);
}

/** Filtered noise; the filter can slide from `f0` to `f1`. */
function noise(
  k: Kit,
  t: number,
  dur: number,
  peak: number,
  f0: number,
  q = 1,
  type: BiquadFilterType = 'bandpass',
  f1 = f0,
  out: AudioNode = k.o,
): void {
  const src = k.c.createBufferSource();
  src.buffer = k.n;
  src.loop = true;
  const f = k.c.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
  f.Q.value = q;
  src.connect(f);
  f.connect(env(k, out, t, 0.003, dur, peak));
  src.start(t, (t * 0.37) % 0.4);
  src.stop(t + dur + 0.05);
}

const VOICES: Record<SfxName, Voice> = {
  shoot: (k, t, p) => {
    // A small puff of flame: a soft falling note with a breath of air.
    tone(k, t, 'triangle', 880 * p, 500 * p, 0.07, 0.11);
    tone(k, t, 'sine', 440 * p, 250 * p, 0.05, 0.05);
    noise(k, t, 0.04, 0.05, 3200 * p, 2);
    return 0.1;
  },
  hitEnemy: (k, t, p) => {
    noise(k, t, 0.06, 0.17, 1500 * p, 1.5, 'bandpass', 700 * p);
    tone(k, t, 'square', 300 * p, 160 * p, 0.05, 0.05);
    return 0.08;
  },
  hitWall: (k, t, p) => {
    noise(k, t, 0.05, 0.06, 4200 * p, 3);
    tone(k, t, 'triangle', 1500 * p, 900 * p, 0.03, 0.02);
    return 0.06;
  },
  enemyHurt: (k, t, p) => {
    // Damage with no shot behind it (burns, blasts): a dull, wet thump.
    noise(k, t, 0.07, 0.12, 600 * p, 1, 'lowpass', 220 * p);
    tone(k, t, 'sine', 190 * p, 110 * p, 0.06, 0.07);
    return 0.09;
  },
  enemyDeath: (k, t, p) => {
    // A wet pop.
    noise(k, t, 0.2, 0.22, 1400 * p, 0.9, 'lowpass', 300 * p);
    tone(k, t, 'sine', 440 * p, 90 * p, 0.18, 0.12);
    tone(k, t + 0.02, 'triangle', 700 * p, 240 * p, 0.07, 0.04);
    return 0.22;
  },
  enemyDeathBig: (k, t, p) => {
    noise(k, t, 0.4, 0.3, 900 * p, 0.7, 'lowpass', 160 * p);
    tone(k, t, 'triangle', 260 * p, 46 * p, 0.34, 0.18);
    tone(k, t, 'sine', 90 * p, 40 * p, 0.3, 0.16);
    noise(k, t + 0.08, 0.25, 0.06, 2600, 2, 'bandpass', 900, k.w);
    return 0.42;
  },
  split: (k, t, p) => {
    tone(k, t, 'sine', 500 * p, 900 * p, 0.08, 0.12);
    tone(k, t + 0.06, 'sine', 600 * p, 1100 * p, 0.08, 0.1);
    return 0.16;
  },
  playerHurt: (k, t, p) => {
    // The flame gutters.
    tone(k, t, 'square', 230 * p, 70 * p, 0.22, 0.15);
    tone(k, t, 'sawtooth', 460 * p, 120 * p, 0.12, 0.05);
    noise(k, t, 0.2, 0.2, 1200, 0.8, 'bandpass', 300);
    return 0.25;
  },
  playerDeath: (k, t, p) => {
    // Snuffed: a long fall and a last hiss of smoke.
    tone(k, t, 'triangle', 440 * p, 55 * p, 0.9, 0.2, 0.01);
    tone(k, t, 'sine', 660 * p, 82 * p, 0.9, 0.06, 0.01, k.w);
    noise(k, t + 0.1, 1.0, 0.12, 2400, 0.6, 'lowpass', 200);
    noise(k, t + 0.75, 0.5, 0.05, 5000, 1.5, 'highpass', 3000, k.w);
    return 1.3;
  },
  tellGlow: (k, t, p) => {
    // A small bell: the Bellhop's warning.
    chime(k, t, 1320 * p, 2.76, 0.6, 0.5, 0.09);
    tone(k, t, 'sine', 1980 * p, 1970 * p, 0.3, 0.03, 0.005);
    return 0.5;
  },
  tellCrouch: (k, t, p) => {
    tone(k, t, 'sine', 180 * p, 120 * p, 0.12, 0.08);
    return 0.12;
  },
  hop: (k, t, p) => {
    tone(k, t, 'sine', 200 * p, 420 * p, 0.12, 0.08);
    return 0.12;
  },
  splash: (k, t, p) => {
    // Stepping into a puddle: a quick wet slap and a small plip.
    noise(k, t, 0.08, 0.07, 2600 * p, 1.2, 'bandpass', 1400 * p);
    tone(k, t + 0.02, 'sine', 900 * p, 1500 * p, 0.05, 0.04);
    return 0.1;
  },
  land: (k, t, p) => {
    noise(k, t, 0.12, 0.14, 600 * p, 1, 'lowpass');
    tone(k, t, 'sine', 160 * p, 60 * p, 0.12, 0.1);
    return 0.14;
  },
  enemyShoot: (k, t, p) => {
    // Cool and glassy, so it never sounds like Wick's shot.
    tone(k, t, 'sine', 720 * p, 380 * p, 0.09, 0.06);
    tone(k, t, 'sine', 1440 * p, 900 * p, 0.05, 0.02);
    return 0.1;
  },
  roomClear: (k, t) => {
    // A soft three-note chime.
    chime(k, t, 660, 2, 0.4, 0.3, 0.07);
    chime(k, t + 0.1, 880, 2, 0.4, 0.3, 0.07);
    chime(k, t + 0.2, 1320, 2, 0.4, 0.6, 0.07);
    chime(k, t + 0.2, 1320, 2, 0.4, 0.6, 0.05, k.w);
    return 0.8;
  },
  spawn: (k, t, p) => {
    noise(k, t, 0.25, 0.22, 1200 * p, 4, 'bandpass', 3200 * p);
    return 0.25;
  },
  heartbeat: (k, t) => {
    tone(k, t, 'sine', 70, 50, 0.1, 0.25);
    tone(k, t + 0.16, 'sine', 64, 46, 0.1, 0.18);
    return 0.3;
  },
  menuSelect: (k, t) => {
    tone(k, t, 'square', 520, 780, 0.08, 0.05);
    tone(k, t, 'triangle', 1040, 1560, 0.08, 0.03);
    return 0.1;
  },
  menuMove: (k, t) => {
    tone(k, t, 'square', 440, 440, 0.03, 0.03);
    return 0.05;
  },
  menuBack: (k, t) => {
    tone(k, t, 'square', 520, 330, 0.08, 0.05);
    tone(k, t, 'triangle', 1040, 660, 0.08, 0.03);
    return 0.1;
  },
  doorOpen: (k, t) => {
    // A wooden creak: a narrow band of noise that climbs, over a low groan.
    noise(k, t, 0.32, 0.32, 380, 9, 'bandpass', 640);
    tone(k, t, 'sawtooth', 96, 150, 0.28, 0.05, 0.04);
    noise(k, t + 0.26, 0.08, 0.1, 240, 1, 'lowpass');
    return 0.36;
  },
  doorClose: (k, t) => {
    noise(k, t, 0.12, 0.2, 260, 1, 'lowpass');
    tone(k, t, 'sine', 110, 55, 0.14, 0.16);
    return 0.16;
  },
  doorLocked: (k, t) => {
    // A dull thud and the rattle of a lock that holds.
    noise(k, t, 0.12, 0.24, 220, 1, 'lowpass');
    tone(k, t, 'sine', 95, 50, 0.12, 0.18);
    chime(k, t + 0.07, 1250, 3.1, 0.8, 0.05, 0.035);
    chime(k, t + 0.12, 1100, 3.1, 0.8, 0.06, 0.03);
    return 0.22;
  },
  bossIntro: (k, t) => {
    // Three low tolls.
    for (let i = 0; i < 3; i++) {
      chime(k, t + i * 0.38, 196, 2.4, 0.7, 1.0, 0.13);
      chime(k, t + i * 0.38, 196, 2.4, 0.7, 1.0, 0.06, k.w);
      tone(k, t + i * 0.38, 'sine', 98, 97, 0.7, 0.08, 0.005);
    }
    return 1.9;
  },
  bossPhase: (k, t) => {
    // A sting: a low, sour chord that swells and breaks.
    for (const f of [73.4, 110, 155.6]) {
      tone(k, t, 'sawtooth', f, f * 0.97, 0.7, 0.07, 0.03);
      tone(k, t, 'sawtooth', f * 1.01, f, 0.7, 0.05, 0.03, k.w);
    }
    noise(k, t, 0.5, 0.12, 300, 0.8, 'lowpass', 2400);
    chime(k, t + 0.02, 147, 1.4, 1.2, 0.8, 0.1);
    return 0.9;
  },
  bossDeath: (k, t) => {
    noise(k, t, 0.9, 0.3, 900, 0.6, 'lowpass', 120);
    tone(k, t, 'triangle', 330, 40, 0.9, 0.2, 0.01);
    tone(k, t, 'sine', 80, 36, 0.8, 0.2, 0.01);
    // The air clears: a bright fifth rings on.
    chime(k, t + 0.4, 523, 2, 0.3, 1.2, 0.06, k.w);
    chime(k, t + 0.5, 784, 2, 0.3, 1.2, 0.05, k.w);
    return 1.7;
  },
  trapdoor: (k, t) => {
    noise(k, t, 0.25, 0.12, 900, 2);
    tone(k, t + 0.05, 'triangle', 392, 392, 0.3, 0.06, 0.01);
    tone(k, t + 0.18, 'triangle', 523, 523, 0.4, 0.06, 0.01);
    return 0.6;
  },
  floorDrop: (k, t) => {
    tone(k, t, 'sine', 600, 80, 0.6, 0.14, 0.01);
    noise(k, t, 0.6, 0.06, 3000, 1, 'bandpass', 400);
    return 0.6;
  },
  pickup: (k, t) => {
    tone(k, t, 'square', 660, 990, 0.07, 0.05);
    return 0.08;
  },
  pickupGear: (k, t, p) => {
    // A bright metallic tick.
    chime(k, t, 1760 * p, 2.4, 0.5, 0.07, 0.07);
    chime(k, t + 0.04, 2640 * p, 2.4, 0.5, 0.12, 0.05);
    return 0.16;
  },
  pickupKey: (k, t) => {
    chime(k, t, 880, 3.3, 0.6, 0.06, 0.06);
    chime(k, t + 0.06, 1320, 3.3, 0.6, 0.12, 0.06);
    return 0.18;
  },
  pickupFlare: (k, t) => {
    // A dry rattle, like a stick dropped in a tin.
    noise(k, t, 0.04, 0.08, 2600, 3);
    tone(k, t, 'square', 330, 495, 0.06, 0.05);
    noise(k, t + 0.05, 0.05, 0.05, 3400, 3);
    return 0.12;
  },
  pickupHeart: (k, t) => {
    tone(k, t, 'sine', 440, 660, 0.18, 0.1);
    tone(k, t + 0.08, 'sine', 660, 880, 0.22, 0.07);
    tone(k, t + 0.08, 'sine', 1320, 1760, 0.22, 0.02, 0.004, k.w);
    return 0.32;
  },
  pickupOil: (k, t) => {
    // Two glugs.
    tone(k, t, 'sine', 320, 190, 0.07, 0.1);
    tone(k, t + 0.09, 'sine', 380, 230, 0.08, 0.1);
    return 0.2;
  },
  pickupItem: (k, t) => {
    // A tincture, card or charm: a small bright pluck.
    tone(k, t, 'triangle', 784, 784, 0.1, 0.07, 0.002);
    tone(k, t + 0.07, 'triangle', 1175, 1175, 0.16, 0.06, 0.002);
    return 0.25;
  },
  itemFanfare: (k, t) => {
    const notes = [523, 659, 784, 1047];
    notes.forEach((f, i) => {
      tone(k, t + i * 0.09, 'triangle', f, f, 0.35, 0.07, 0.005);
      tone(k, t + i * 0.09, 'square', f / 2, f / 2, 0.2, 0.02, 0.005);
    });
    // The last note opens into a chord and rings.
    for (const f of [1047, 1319, 1568]) chime(k, t + 0.36, f, 2, 0.25, 0.9, 0.04, k.w);
    tone(k, t + 0.36, 'sine', 1047, 1047, 0.7, 0.05, 0.01);
    return 1.3;
  },
  flareDrop: (k, t) => {
    // The fuse catching.
    noise(k, t, 0.35, 0.16, 3200, 3, 'bandpass', 5200);
    return 0.35;
  },
  explosion: (k, t) => {
    // A deep thump, the roar after it, and grit raining down.
    tone(k, t, 'sine', 130, 28, 0.5, 0.36, 0.002);
    noise(k, t, 0.6, 0.48, 1800, 0.7, 'lowpass', 140);
    noise(k, t + 0.12, 0.5, 0.07, 3600, 1.5, 'bandpass', 1200, k.w);
    return 0.75;
  },
  unlock: (k, t) => {
    tone(k, t, 'square', 330, 330, 0.04, 0.06, 0.002);
    tone(k, t + 0.07, 'square', 495, 495, 0.05, 0.06, 0.002);
    chime(k, t + 0.14, 660, 2, 0.3, 0.25, 0.06);
    return 0.4;
  },
  deny: (k, t) => {
    tone(k, t, 'square', 180, 150, 0.12, 0.06);
    tone(k, t + 0.13, 'square', 150, 120, 0.14, 0.06);
    return 0.28;
  },
  chest: (k, t) => {
    // The latch, the lid, and what's inside.
    noise(k, t, 0.04, 0.12, 1800, 3);
    noise(k, t + 0.03, 0.15, 0.1, 300, 1, 'lowpass', 700);
    tone(k, t + 0.1, 'triangle', 392, 784, 0.25, 0.07, 0.005);
    chime(k, t + 0.3, 1568, 2, 0.3, 0.3, 0.03, k.w);
    return 0.6;
  },
  buy: (k, t) => {
    chime(k, t, 1320, 2.4, 0.4, 0.09, 0.07);
    chime(k, t + 0.08, 1760, 2.4, 0.4, 0.13, 0.07);
    chime(k, t + 0.16, 2093, 2.4, 0.4, 0.25, 0.05);
    return 0.42;
  },
  payout: (k, t) => {
    // Coins tumbling out.
    [1568, 2093, 1760, 2637, 1976].forEach((f, i) => chime(k, t + i * 0.055, f, 2.4, 0.5, 0.1, 0.055));
    return 0.4;
  },
  machineSpin: (k, t) => {
    // A ratchet winding down to a stop, then a small bell.
    let at = 0;
    for (let i = 0; i < 9; i++) {
      noise(k, t + at, 0.02, 0.09, 2200 - i * 120, 4);
      tone(k, t + at, 'square', 300 - i * 12, 260 - i * 12, 0.02, 0.03, 0.001);
      at += 0.03 + i * 0.008;
    }
    chime(k, t + at + 0.03, 1568, 2.76, 0.5, 0.35, 0.06);
    return at + 0.4;
  },
  secretReveal: (k, t) => {
    // Stone grinding aside, then four notes that don't quite resolve.
    noise(k, t, 0.35, 0.14, 160, 1, 'lowpass', 420);
    [392, 494, 622, 831].forEach((f, i) => {
      tone(k, t + 0.1 + i * 0.09, 'sine', f, f, 0.4, 0.06, 0.005);
      tone(k, t + 0.1 + i * 0.09, 'sine', f * 2, f * 2, 0.5, 0.02, 0.005, k.w);
    });
    return 1.0;
  },
  alcoveAppear: (k, t) => {
    // Two notes a half-step apart, beating against each other, and a far-off bell.
    tone(k, t, 'sine', 220, 220, 0.9, 0.07, 0.25);
    tone(k, t, 'sine', 233, 233, 0.9, 0.06, 0.25);
    tone(k, t, 'sine', 110, 110, 0.9, 0.05, 0.25);
    chime(k, t + 0.35, 1760, 2.76, 0.6, 0.9, 0.035, k.w);
    return 1.3;
  },
  // Milestone 4.
  beam: (k, t) => {
    tone(k, t, 'sawtooth', 220, 110, 0.32, 0.07, 0.01);
    tone(k, t, 'square', 440, 330, 0.3, 0.04, 0.01);
    noise(k, t, 0.3, 0.08, 1800, 0.8);
    return 0.35;
  },
  beamReady: (k, t) => {
    tone(k, t, 'triangle', 660, 990, 0.1, 0.05, 0.004);
    return 0.12;
  },
  blast: (k, t, p) => {
    noise(k, t, 0.22, 0.18, 1600 * p, 0.8, 'lowpass', 300 * p);
    tone(k, t, 'sine', 160 * p, 50, 0.18, 0.12, 0.002);
    return 0.25;
  },
  zap: (k, t, p) => {
    tone(k, t, 'square', 1800 * p, 600 * p, 0.06, 0.04, 0.001);
    noise(k, t, 0.04, 0.03, 5000 * p, 3);
    return 0.07;
  },
  freeze: (k, t) => {
    noise(k, t, 0.15, 0.07, 6000, 4);
    chime(k, t, 2400, 1.5, 0.4, 0.18, 0.04);
    return 0.2;
  },
  activeUse: (k, t) => {
    tone(k, t, 'triangle', 392, 784, 0.12, 0.08, 0.004);
    tone(k, t + 0.06, 'sine', 784, 1175, 0.18, 0.05, 0.004);
    return 0.26;
  },
  chargeFull: (k, t) => {
    chime(k, t, 1047, 2, 0.3, 0.09, 0.05);
    chime(k, t + 0.07, 1568, 2, 0.3, 0.16, 0.05);
    return 0.24;
  },
  bell: (k, t) => {
    chime(k, t, 523, 2.76, 0.9, 1.3, 0.14);
    chime(k, t, 523, 2.76, 0.9, 1.3, 0.06, k.w);
    tone(k, t, 'sine', 1308, 1300, 0.8, 0.04, 0.002);
    tone(k, t, 'sine', 261, 260, 1.0, 0.05, 0.002);
    return 1.4;
  },
  dash: (k, t) => {
    noise(k, t, 0.16, 0.1, 1200, 1.2, 'highpass', 3600);
    return 0.16;
  },
  transform: (k, t) => {
    const notes = [392, 523, 659, 784, 1047, 1319];
    notes.forEach((f, i) => tone(k, t + i * 0.07, 'square', f, f, 0.3, 0.045, 0.004));
    notes.forEach((f, i) => chime(k, t + i * 0.07, f * 2, 2, 0.3, 0.4, 0.02, k.w));
    tone(k, t + 0.42, 'triangle', 1568, 1568, 0.9, 0.07, 0.01);
    noise(k, t, 0.5, 0.04, 800, 2, 'bandpass', 6000);
    return 1.5;
  },
  whoosh: (k, t, p) => {
    noise(k, t, 0.1, 0.22, 900 * p, 1.5, 'bandpass', 2400 * p);
    return 0.1;
  },
};

export const SFX_NAMES = Object.keys(VOICES) as SfxName[];

/** Half a second of white noise from a seeded stream. */
export function makeNoise(ctx: BaseAudioContext, next: () => number): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * 0.5);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = next() * 2 - 1;
  return buf;
}

/** A short echo that long sounds and music send a little of themselves to, for a sense of a stone room. */
export function makeEcho(ctx: BaseAudioContext, out: AudioNode): AudioNode {
  const send = ctx.createGain();
  const delay = ctx.createDelay(0.5);
  delay.delayTime.value = 0.19;
  const back = ctx.createGain();
  back.gain.value = 0.38;
  const dull = ctx.createBiquadFilter();
  dull.type = 'lowpass';
  dull.frequency.value = 2600;
  send.connect(delay);
  delay.connect(dull);
  dull.connect(back);
  back.connect(delay);
  dull.connect(out);
  return send;
}

/** Plays one sound into any context (the game's, or an offline one for the level checks). */
export function playVoice(name: SfxName, kit: Kit, t: number, pitch = 1): number {
  return VOICES[name](kit, t, pitch);
}

/** What the music needs from the synth once audio is unlocked. */
export interface AudioRig {
  ctx: AudioContext;
  /** Music goes in here; its volume is the Music slider. */
  music: GainNode;
  echo: AudioNode;
  noise: AudioBuffer;
}

export class Synth {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfx: GainNode | null = null;
  private music: GainNode | null = null;
  private kit: Kit | null = null;
  private musicEcho: AudioNode | null = null;
  private readonly playing = new Map<SfxName, number>();
  private focused = true;
  private volume = 0.6;
  private sfxVolume = 1;
  private musicVolume = 0.7;
  /** Called once, when the first key press lets audio start. */
  onUnlock: (() => void) | null = null;

  constructor(public cosmetic: Rng) {}

  /** Browsers only allow audio after a user gesture; call from the first key press. */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const Ctor =
      globalThis.AudioContext ??
      (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    this.ctx = ctx;
    // Everything passes one gentle limiter, so music under a busy fight can't clip.
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -10;
    limit.knee.value = 8;
    limit.ratio.value = 6;
    limit.attack.value = 0.003;
    limit.release.value = 0.2;
    limit.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.gain.value = this.focused ? this.volume : 0;
    this.master.connect(limit);
    this.sfx = ctx.createGain();
    this.sfx.gain.value = this.sfxVolume;
    this.sfx.connect(this.master);
    this.music = ctx.createGain();
    this.music.gain.value = this.musicVolume;
    this.music.connect(this.master);
    const noiseBuf = makeNoise(ctx, () => this.cosmetic.next());
    this.kit = { c: ctx, o: this.sfx, w: makeEcho(ctx, this.sfx), n: noiseBuf };
    this.onUnlock?.();
  }

  /** The pieces music plays through, once audio is unlocked. */
  rig(): AudioRig | null {
    if (!this.ctx || !this.music || !this.kit) return null;
    this.musicEcho ??= makeEcho(this.ctx, this.music);
    return { ctx: this.ctx, music: this.music, echo: this.musicEcho, noise: this.kit.n };
  }

  /** The three sliders: Master, Effects and Music (0–1 each). */
  setVolumes(master: number, sfx: number, music: number): void {
    this.volume = master;
    this.sfxVolume = sfx;
    this.musicVolume = music;
    const ctx = this.ctx;
    if (!ctx) return;
    if (this.master && this.focused) this.master.gain.setTargetAtTime(master, ctx.currentTime, 0.02);
    this.sfx?.gain.setTargetAtTime(sfx, ctx.currentTime, 0.02);
    this.music?.gain.setTargetAtTime(music, ctx.currentTime, 0.02);
  }

  /** Mute while the window doesn't have focus. */
  setFocused(focused: boolean): void {
    this.focused = focused;
    if (this.master && this.ctx)
      this.master.gain.setTargetAtTime(focused ? this.volume : 0, this.ctx.currentTime, 0.05);
  }

  play(name: SfxName): void {
    const kit = this.kit;
    if (!kit || !this.ctx || !this.focused) return;
    const n = this.playing.get(name) ?? 0;
    if (n >= MAX_INSTANCES) return;
    const pitch = VARIED.has(name) ? 0.95 + this.cosmetic.next() * 0.1 : 1;
    const dur = VOICES[name](kit, this.ctx.currentTime, pitch);
    this.playing.set(name, n + 1);
    globalThis.setTimeout(
      () => this.playing.set(name, Math.max(0, (this.playing.get(name) ?? 1) - 1)),
      dur * 1000,
    );
  }
}
