/**
 * Music (§28): a small step sequencer on Web Audio that plays the tracks written in `src/data/music.json`
 * (how they're written is in score.ts). Nothing is loaded from audio files.
 *
 * Each track has a calm layer and a combat layer. The combat layer comes in over half a second while enemies
 * are alive and leaves over two seconds after a clear. The whole thing drops by 40% in the pause menu. Music
 * never touches the game's random streams.
 */
import {
  compilePattern,
  loopSteps,
  midiHz,
  moodOctave,
  stepSeconds,
  type Drum,
  type MoodDef,
  type MusicDef,
  type NoteEvent,
  type PartDef,
  type TrackDef,
  type VoiceName,
} from './score';
import type { AudioRig } from './synth';

/** What the instruments play through. */
export interface MusicOut {
  c: BaseAudioContext;
  echo: AudioNode;
  noise: AudioBuffer;
}

interface Part {
  def: PartDef;
  length: number;
  at: Map<number, NoteEvent>;
  out: GainNode;
}

interface Playing {
  id: string;
  def: TrackDef;
  /** The whole track (fades between tracks). */
  gain: GainNode;
  combat: GainNode;
  parts: Part[];
  step: number;
  /** When the next step plays, in the context's time. */
  next: number;
  stepSec: number;
  /** Steps a track that doesn't loop plays before it stops. */
  total: number;
  done: boolean;
}

function shape(
  c: BaseAudioContext,
  out: AudioNode,
  t: number,
  a: number,
  hold: number,
  r: number,
  peak: number,
) {
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + a);
  g.gain.setValueAtTime(peak, t + a + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + r);
  g.connect(out);
  return g;
}

function osc(c: BaseAudioContext, type: OscillatorType, hz: number, t: number, end: number, cents = 0) {
  const o = c.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(hz, t);
  if (cents) o.detune.setValueAtTime(cents, t);
  o.start(t);
  o.stop(end + 0.05);
  return o;
}

/** A little of a note goes to the echo, so plucked and rung notes hang in the room. */
function send(m: MusicOut, from: AudioNode, amount: number): void {
  const g = m.c.createGain();
  g.gain.value = amount;
  from.connect(g);
  g.connect(m.echo);
}

/** Plays one note of a pitched voice into a part's output. */
function playNote(m: MusicOut, out: AudioNode, voice: VoiceName, hz: number, t: number, dur: number): void {
  const c = m.c;
  switch (voice) {
    case 'pad': {
      // Two saws a hair apart behind a low filter: a soft, slow swell.
      const a = Math.min(0.35, dur * 0.4);
      const r = 0.5;
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(Math.min(1400, hz * 3.2), t);
      f.Q.value = 0.5;
      const g = shape(c, out, t, a, Math.max(0.01, dur - a), r, 0.085);
      f.connect(g);
      osc(c, 'sawtooth', hz, t, t + dur + r, -7).connect(f);
      osc(c, 'sawtooth', hz, t, t + dur + r, 7).connect(f);
      break;
    }
    case 'bass': {
      const g = shape(c, out, t, 0.008, Math.max(0.01, dur - 0.03), 0.07, 0.3);
      osc(c, 'triangle', hz, t, t + dur + 0.07).connect(g);
      const sub = c.createGain();
      sub.gain.value = 0.6;
      osc(c, 'sine', hz, t, t + dur + 0.07).connect(sub);
      sub.connect(g);
      break;
    }
    case 'pluck': {
      const r = Math.min(0.6, dur + 0.22);
      const g = shape(c, out, t, 0.004, 0.01, r, 0.2);
      osc(c, 'triangle', hz, t, t + r + 0.02).connect(g);
      send(m, g, 0.25);
      break;
    }
    case 'bell': {
      // A struck bell: a sine whose pitch is shaken by a faster sine that dies away.
      const r = Math.max(0.9, dur + 0.7);
      const car = osc(c, 'sine', hz, t, t + r);
      const mod = osc(c, 'sine', hz * 3.5, t, t + r);
      const amt = c.createGain();
      amt.gain.setValueAtTime(hz * 0.9, t);
      amt.gain.exponentialRampToValueAtTime(hz * 0.02, t + r);
      mod.connect(amt);
      amt.connect(car.frequency);
      const g = shape(c, out, t, 0.003, 0.01, r, 0.14);
      car.connect(g);
      send(m, g, 0.4);
      break;
    }
    case 'lead': {
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(2200, t);
      const g = shape(c, out, t, 0.02, Math.max(0.01, dur - 0.04), 0.1, 0.085);
      f.connect(g);
      const o = osc(c, 'square', hz, t, t + dur + 0.1);
      // A slow wobble once the note has settled.
      const wob = osc(c, 'sine', 5.5, t, t + dur + 0.1);
      const depth = c.createGain();
      depth.gain.setValueAtTime(0, t);
      depth.gain.linearRampToValueAtTime(hz * 0.005, t + Math.min(0.25, dur));
      wob.connect(depth);
      depth.connect(o.frequency);
      o.connect(f);
      send(m, g, 0.3);
      break;
    }
    case 'organ': {
      const g = shape(c, out, t, 0.04, Math.max(0.01, dur - 0.04), 0.16, 0.08);
      for (const [mult, level] of [
        [1, 1],
        [2, 0.5],
        [3, 0.25],
        [0.5, 0.4],
      ] as const) {
        const part = c.createGain();
        part.gain.value = level;
        osc(c, 'sine', hz * mult, t, t + dur + 0.16).connect(part);
        part.connect(g);
      }
      send(m, g, 0.2);
      break;
    }
    case 'drums':
      break;
  }
}

function burst(
  m: MusicOut,
  out: AudioNode,
  t: number,
  dur: number,
  peak: number,
  type: BiquadFilterType,
  hz: number,
) {
  const src = m.c.createBufferSource();
  src.buffer = m.noise;
  const f = m.c.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(hz, t);
  f.Q.value = 0.9;
  const g = shape(m.c, out, t, 0.002, 0.001, dur, peak);
  src.connect(f);
  f.connect(g);
  src.start(t, (t * 0.61) % 0.3);
  src.stop(t + dur + 0.05);
}

function playDrum(m: MusicOut, out: AudioNode, drum: Drum, t: number): void {
  const c = m.c;
  switch (drum) {
    case 'k': {
      const o = c.createOscillator();
      o.frequency.setValueAtTime(150, t);
      o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
      o.connect(shape(c, out, t, 0.002, 0.01, 0.16, 0.5));
      o.start(t);
      o.stop(t + 0.25);
      break;
    }
    case 's': {
      burst(m, out, t, 0.13, 0.22, 'bandpass', 1900);
      const o = c.createOscillator();
      o.type = 'triangle';
      o.frequency.setValueAtTime(200, t);
      o.frequency.exponentialRampToValueAtTime(120, t + 0.08);
      o.connect(shape(c, out, t, 0.002, 0.005, 0.08, 0.12));
      o.start(t);
      o.stop(t + 0.15);
      break;
    }
    case 'h':
      burst(m, out, t, 0.035, 0.09, 'highpass', 7000);
      break;
    case 'o':
      burst(m, out, t, 0.2, 0.08, 'highpass', 6000);
      break;
    case 't': {
      // A clock's tick.
      burst(m, out, t, 0.015, 0.07, 'bandpass', 3200);
      const o = c.createOscillator();
      o.type = 'square';
      o.frequency.setValueAtTime(1900, t);
      o.connect(shape(c, out, t, 0.001, 0.002, 0.015, 0.03));
      o.start(t);
      o.stop(t + 0.04);
      break;
    }
  }
}

/** Builds a track's parts and wiring, silent until scheduled. */
function prepare(
  m: MusicOut,
  out: AudioNode,
  id: string,
  def: TrackDef,
  combat: boolean,
  at: number,
  mood?: MoodDef,
): Playing {
  const dark = mood && !mood.skip.includes(id) ? mood : undefined;
  const gain = m.c.createGain();
  gain.gain.value = 1;
  if (dark) {
    // The mood's filter: the whole track loses its brightest edge.
    const f = m.c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = dark.cutoff;
    f.Q.value = 0.6;
    gain.connect(f);
    f.connect(out);
  } else gain.connect(out);
  const combatGain = m.c.createGain();
  combatGain.gain.value = combat ? 1 : 0;
  combatGain.connect(gain);
  const parts: Part[] = [];
  const add = (p: PartDef, layer: AudioNode): void => {
    const c = compilePattern(p.pattern, def.scale, p.voice === 'drums');
    if (c.length === 0) return;
    const partOut = m.c.createGain();
    partOut.gain.value = p.gain;
    partOut.connect(layer);
    parts.push({ def: p, length: c.length, at: new Map(c.events.map((e) => [e.step, e])), out: partOut });
  };
  for (const p of def.calm) add(p, gain);
  for (const p of def.combat) add(p, combatGain);
  if (dark) {
    // A drone on the key note and its fifth, low but where laptop speakers still reach (moodOctave), held under
    // everything two bars at a time; and a low bell on the key note every few bars. A track that plays once gets
    // one drone note as long as the track, so nothing rings on after it ends.
    const hold = (steps: number, first: string): string =>
      [first, ...Array<string>(steps - 1).fill('_')].join(' ');
    const rest = (steps: number, first: string): string =>
      [first, ...Array<string>(steps - 1).fill('.')].join(' ');
    const octave = moodOctave(def.root, dark.lowest);
    const once = def.loop === false;
    const droneSteps = once ? loopSteps(def) : 32;
    if (dark.drone > 0)
      add({ voice: 'pad', octave, gain: dark.drone, pattern: hold(droneSteps, '0+4') }, gain);
    if (dark.toll > 0 && (!once || loopSteps(def) >= 16 * dark.tollBars))
      add({ voice: 'bell', octave, gain: dark.toll, pattern: rest(16 * dark.tollBars, '0') }, gain);
  }
  return {
    id,
    def,
    gain,
    combat: combatGain,
    parts,
    step: 0,
    next: at,
    stepSec: stepSeconds(dark ? def.bpm * dark.tempo : def.bpm),
    total: loopSteps(def),
    done: false,
  };
}

/** Schedules every step of a track that starts before `until`. */
function schedule(m: MusicOut, p: Playing, until: number): void {
  while (!p.done && p.next < until) {
    for (const part of p.parts) {
      const ev = part.at.get(p.step % part.length);
      if (!ev) continue;
      const dur = ev.steps * p.stepSec;
      if (part.def.voice === 'drums') for (const d of ev.drums) playDrum(m, part.out, d, p.next);
      else
        for (const n of ev.notes)
          playNote(
            m,
            part.out,
            part.def.voice,
            midiHz(p.def.root + (part.def.octave ?? 0) * 12 + n),
            p.next,
            dur,
          );
    }
    p.step++;
    p.next += p.stepSec;
    if (p.def.loop === false && p.step >= p.total) p.done = true;
  }
}

const TICK_MS = 40;
const AHEAD = 0.25;

export class MusicPlayer {
  private wanted: string | null = null;
  private current: Playing | null = null;
  private combat = false;
  private ducked = false;
  private duck: GainNode | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly def: MusicDef,
    /** The synth's audio pieces; null until the first key press unlocks sound. */
    private readonly rig: () => AudioRig | null,
  ) {}

  /** The track that is playing (or will, once sound is unlocked). */
  get track(): string | null {
    return this.wanted;
  }

  get trackIds(): string[] {
    return Object.keys(this.def.tracks);
  }

  /** True once a track that plays once (game over, the win) has played to its end. */
  get finished(): boolean {
    return this.current !== null && this.current.id === this.wanted && this.current.done;
  }

  /** Plays a track from its start, even if it is the one playing or the one that just finished. */
  replay(id: string): void {
    const old = this.current;
    if (old && old.id === id) {
      old.done = true;
      old.id = '';
    }
    this.play(id);
    this.tick();
  }

  /** Changes track (with a short fade), or stops with `null`. Asking for the track already playing does nothing. */
  play(id: string | null): void {
    if (id !== null && !this.def.tracks[id]) id = null;
    if (id === this.wanted && this.timer) return;
    this.wanted = id;
    this.timer ??= setInterval(() => this.tick(), TICK_MS);
    this.tick();
  }

  /** Enemies alive: bring the combat layer in (0.5 s), or let it go (2 s). */
  setCombat(on: boolean): void {
    if (on === this.combat) return;
    this.combat = on;
    const rig = this.rig();
    const p = this.current;
    if (!rig || !p) return;
    const now = rig.ctx.currentTime;
    const g = p.combat.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(on ? 1 : 0, now + (on ? this.def.combatIn : this.def.combatOut));
  }

  /** The pause menu: music drops by 40%. */
  setDucked(on: boolean): void {
    this.ducked = on;
    const rig = this.rig();
    if (rig && this.duck) this.duck.gain.setTargetAtTime(this.level(), rig.ctx.currentTime, 0.08);
  }

  private level(): number {
    return this.def.level * (this.ducked ? 1 - this.def.pauseDuck : 1);
  }

  private tick(): void {
    const rig = this.rig();
    if (!rig) return;
    const now = rig.ctx.currentTime;
    if (!this.duck) {
      this.duck = rig.ctx.createGain();
      this.duck.gain.value = this.level();
      this.duck.connect(rig.music);
    }
    const m: MusicOut = { c: rig.ctx, echo: rig.echo, noise: rig.noise };
    if ((this.current?.id ?? null) !== this.wanted) {
      const old = this.current;
      if (old) {
        // Notes already scheduled ring out under the fade.
        old.done = true;
        old.gain.gain.cancelScheduledValues(now);
        old.gain.gain.setValueAtTime(old.gain.gain.value, now);
        old.gain.gain.linearRampToValueAtTime(0, now + this.def.crossfade);
        setTimeout(() => old.gain.disconnect(), (this.def.crossfade + 2.5) * 1000);
      }
      const def = this.wanted ? this.def.tracks[this.wanted] : undefined;
      this.current =
        def && this.wanted
          ? prepare(m, this.duck, this.wanted, def, this.combat, now + 0.08, this.def.mood)
          : null;
      if (this.current) {
        const g = this.current.gain.gain;
        g.setValueAtTime(0, now);
        g.linearRampToValueAtTime(1, now + Math.min(0.4, this.def.crossfade));
      }
    }
    const p = this.current;
    if (!p || p.done) return;
    // After a stall (a hidden tab), pick up from now and don't play the missed steps in a burst.
    if (p.next < now - 0.1) p.next = now + 0.05;
    schedule(m, p, now + AHEAD);
  }
}

/** Renders a track from its start into an offline context (for the level checks and the debug console). */
export function renderTrack(
  m: MusicOut,
  out: AudioNode,
  id: string,
  def: TrackDef,
  seconds: number,
  combat: boolean,
  mood?: MoodDef,
): void {
  const p = prepare(m, out, id, def, combat, 0.02, mood);
  schedule(m, p, seconds);
}
