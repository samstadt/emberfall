/**
 * Level checks for the debug build: renders every sound and every track offline and measures how loud each
 * is, so nothing ships silent or clipping. Run from the browser console: `await emberfallAudioCheck()`.
 */
import { renderTrack } from './music';
import type { MusicDef } from './score';
import { makeEcho, makeNoise, playVoice, SFX_NAMES } from './synth';

export interface Level {
  name: string;
  /** Seconds until it has died away. */
  seconds: number;
  peak: number;
  rms: number;
}

const RATE = 44100;

function measure(name: string, buf: AudioBuffer): Level {
  const d = buf.getChannelData(0);
  let peak = 0;
  let last = 0;
  for (let i = 0; i < d.length; i++) {
    const v = Math.abs(d[i]!);
    if (v > peak) peak = v;
    if (v > 0.002) last = i;
  }
  let sum = 0;
  for (let i = 0; i <= last; i++) sum += d[i]! * d[i]!;
  return { name, seconds: last / RATE, peak, rms: Math.sqrt(sum / Math.max(1, last + 1)) };
}

/** A fixed noise source, so the check gives the same numbers every time. */
function noiseSource(): () => number {
  let s = 0x2f6e2b1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

export async function audioLevels(music: MusicDef, trackSeconds = 16): Promise<Level[]> {
  const out: Level[] = [];
  for (const name of SFX_NAMES) {
    const ctx = new OfflineAudioContext(1, RATE * 4, RATE);
    const kit = {
      c: ctx,
      o: ctx.destination,
      w: makeEcho(ctx, ctx.destination),
      n: makeNoise(ctx, noiseSource()),
    };
    playVoice(name, kit, 0.01);
    out.push(measure(`sfx ${name}`, await ctx.startRendering()));
  }
  for (const [id, def] of Object.entries(music.tracks)) {
    for (const combat of [false, true]) {
      if (combat && def.combat.length === 0) continue;
      const ctx = new OfflineAudioContext(1, RATE * trackSeconds, RATE);
      // Through the same trim the game uses, so music and effects can be compared.
      const trim = ctx.createGain();
      trim.gain.value = music.level;
      trim.connect(ctx.destination);
      const m = { c: ctx, echo: makeEcho(ctx, trim), noise: makeNoise(ctx, noiseSource()) };
      renderTrack(m, trim, id, def, trackSeconds, combat, music.mood);
      out.push(measure(`music ${id}${combat ? ' +combat' : ''}`, await ctx.startRendering()));
    }
  }
  return out;
}
