/**
 * The written side of the music (§28): what `music.json` holds and how its patterns are read. No Web Audio in
 * here, so it can be checked by tests; `music.ts` does the playing.
 *
 * A track has a tempo, a key and two layers of parts. The **calm** layer always plays; the **combat** layer
 * fades in while enemies are alive. A part is one instrument playing a pattern on a loop: one token for each
 * sixteenth note, separated by spaces (`|` between bars is only for the eye).
 *
 *   .        rest
 *   _        hold the note before it for another step
 *   0 1 2 …  a note: a step of the track's scale, 0 being the key note (7 is the octave above, -1 the note below)
 *   2#  2b   that note raised or lowered a half-step
 *   0+2+4    several at once (a chord)
 *   k s h o t   for the `drums` voice: kick, snare, closed hat, open hat, tick (and `k+h` together)
 *
 * Parts may be different lengths; each loops on its own.
 */

export const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  harmonic: [0, 2, 3, 5, 7, 8, 11],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
} as const;
export type ScaleName = keyof typeof SCALES;

export const VOICE_NAMES = ['pad', 'bass', 'pluck', 'bell', 'lead', 'organ', 'drums'] as const;
export type VoiceName = (typeof VOICE_NAMES)[number];

export const DRUMS = ['k', 's', 'h', 'o', 't'] as const;
export type Drum = (typeof DRUMS)[number];

/** The tracks the game asks for by name (§28). Biome tracks use the biome's id. */
export const TRACK_IDS = [
  'title',
  'belfry',
  'gearworks',
  'chandlery',
  'archive',
  'well',
  'miniboss',
  'boss',
  'finale',
  'gameover',
  'victory',
] as const;
export type TrackId = (typeof TRACK_IDS)[number];

export interface PartDef {
  voice: VoiceName;
  /** Octaves above (or below) the track's key note. */
  octave?: number;
  /** Loudness of this part, 0–1. */
  gain: number;
  pattern: string;
}

export interface TrackDef {
  name: string;
  bpm: number;
  /** The key note as a MIDI number (60 is middle C). */
  root: number;
  scale: ScaleName;
  /** false: play once and stop (game over, victory). */
  loop?: boolean;
  calm: PartDef[];
  combat: PartDef[];
}

export interface MusicDef {
  /** How loud the music is against the sound effects, 0–1, before the Music slider. */
  level: number;
  /** Seconds for the combat layer to come in and to go out (§28: 0.5 and 2). */
  combatIn: number;
  combatOut: number;
  /** How much quieter the music is in the pause menu (§28: 0.4). */
  pauseDuck: number;
  /** Seconds to fade between tracks. */
  crossfade: number;
  /** The darker colour laid over every track but the ones it names (see music.ts). */
  mood?: MoodDef;
  tracks: Record<string, TrackDef>;
}

/**
 * What makes the music ominous across the board, on top of each track as written: a slower tempo, a low drone
 * on the key note and its fifth under everything, a low bell that tolls every few bars, and a filter that takes
 * the brightness off the top.
 */
export interface MoodDef {
  /** Tempo multiplier (1: as written). */
  tempo: number;
  /** Loudness of the drone (0: none). */
  drone: number;
  /** Loudness of the toll (0: none) and how many bars apart it rings. */
  toll: number;
  tollBars: number;
  /** Lowpass cutoff over the whole track, in Hz. */
  cutoff: number;
  /** The lowest MIDI note the drone and toll go down to (laptop speakers play little under about 65 Hz). */
  lowest: number;
  /** Tracks left as written (the win). */
  skip: string[];
}

/** How many octaves below a track's key note the mood's drone sits: one, unless that would go under `lowest`. */
export function moodOctave(root: number, lowest: number): number {
  return root - 12 >= lowest ? -1 : 0;
}

/** One thing a part plays: when (in steps from the top of its loop), for how long, and what. */
export interface NoteEvent {
  step: number;
  steps: number;
  /** Half-steps above the track's key note (pitched voices). */
  notes: number[];
  drums: Drum[];
}

export interface Compiled {
  length: number;
  events: NoteEvent[];
  errors: string[];
}

const NOTE = /^(-?\d+)([#b]?)$/;

/** Half-steps above the key note for a scale step such as `4`, `-1` or `2#`. */
export function semitones(token: string, scale: ScaleName): number | null {
  const m = NOTE.exec(token);
  if (!m) return null;
  const deg = Number(m[1]);
  const s = SCALES[scale];
  const oct = Math.floor(deg / s.length);
  const idx = ((deg % s.length) + s.length) % s.length;
  return s[idx]! + oct * 12 + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}

/** Reads a pattern into events. Problems are listed in `errors` (and that token plays as a rest). */
export function compilePattern(pattern: string, scale: ScaleName, drums: boolean): Compiled {
  const tokens = pattern.split(/\s+/).filter((t) => t !== '' && t !== '|');
  const events: NoteEvent[] = [];
  const errors: string[] = [];
  let last: NoteEvent | null = null;
  tokens.forEach((tok, step) => {
    if (tok === '.') {
      last = null;
      return;
    }
    if (tok === '_') {
      if (last) last.steps++;
      else errors.push(`step ${step + 1}: "_" has no note before it to hold`);
      return;
    }
    const ev: NoteEvent = { step, steps: 1, notes: [], drums: [] };
    for (const part of tok.split('+')) {
      if (drums) {
        if ((DRUMS as readonly string[]).includes(part)) ev.drums.push(part as Drum);
        else errors.push(`step ${step + 1}: "${part}" is not a drum (${DRUMS.join(' ')})`);
      } else {
        const n = semitones(part, scale);
        if (n === null) errors.push(`step ${step + 1}: "${part}" is not a note`);
        else ev.notes.push(n);
      }
    }
    if (ev.notes.length || ev.drums.length) {
      events.push(ev);
      last = ev;
    } else last = null;
  });
  return { length: tokens.length, events, errors };
}

/** Frequency of a MIDI note number. */
export function midiHz(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

/** Seconds one sixteenth-note step lasts. */
export function stepSeconds(bpm: number): number {
  return 60 / bpm / 4;
}

/** How many steps a track runs before every part is back at its start together (capped). */
export function loopSteps(track: TrackDef): number {
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
  let n = 1;
  for (const p of [...track.calm, ...track.combat]) {
    const len = compilePattern(p.pattern, track.scale, p.voice === 'drums').length;
    if (len > 0) n = Math.min(4096, (n * len) / gcd(n, len));
  }
  return n;
}

/** Everything wrong with music.json, as readable lines (none if it's fine). */
export function validateMusic(data: unknown): string[] {
  const errors: string[] = [];
  const fail = (path: string, msg: string): void => void errors.push(`music.json: ${path}: ${msg}`);
  if (typeof data !== 'object' || data === null) return ['music.json: root: expected an object'];
  const root = data as Record<string, unknown>;
  for (const [key, min, max] of [
    ['level', 0.01, 1],
    ['combatIn', 0, 10],
    ['combatOut', 0, 10],
    ['pauseDuck', 0, 1],
    ['crossfade', 0, 10],
  ] as const) {
    const v = root[key];
    if (typeof v !== 'number' || v < min || v > max) fail(key, `expected a number from ${min} to ${max}`);
  }
  const mood = root['mood'];
  if (mood !== undefined) {
    if (typeof mood !== 'object' || mood === null) fail('mood', 'expected an object');
    else {
      const m = mood as Record<string, unknown>;
      for (const [key, min, max] of [
        ['tempo', 0.5, 1.5],
        ['drone', 0, 1],
        ['toll', 0, 1],
        ['tollBars', 1, 16],
        ['cutoff', 200, 20000],
        ['lowest', 24, 60],
      ] as const) {
        const v = m[key];
        if (typeof v !== 'number' || v < min || v > max)
          fail(`mood.${key}`, `expected a number from ${min} to ${max}`);
      }
      if (!Array.isArray(m['skip']) || !m['skip'].every((x) => typeof x === 'string'))
        fail('mood.skip', 'expected a list of track ids');
    }
  }
  const tracks = root['tracks'];
  if (typeof tracks !== 'object' || tracks === null) {
    fail('tracks', 'expected an object');
    return errors;
  }
  const all = tracks as Record<string, unknown>;
  for (const id of TRACK_IDS)
    if (!(id in all)) fail(`tracks.${id}`, 'missing (the game asks for it by name)');
  for (const [id, raw] of Object.entries(all)) {
    const p = `tracks.${id}`;
    if (typeof raw !== 'object' || raw === null) {
      fail(p, 'expected an object');
      continue;
    }
    const t = raw as Record<string, unknown>;
    if (typeof t['name'] !== 'string' || !t['name']) fail(`${p}.name`, 'expected a name');
    if (typeof t['bpm'] !== 'number' || t['bpm'] < 30 || t['bpm'] > 240)
      fail(`${p}.bpm`, 'expected 30 to 240');
    if (typeof t['root'] !== 'number' || !Number.isInteger(t['root']) || t['root'] < 24 || t['root'] > 84)
      fail(`${p}.root`, 'expected a MIDI note from 24 to 84');
    const scale = t['scale'];
    const scaleOk = typeof scale === 'string' && scale in SCALES;
    if (!scaleOk) fail(`${p}.scale`, `must be one of ${Object.keys(SCALES).join(', ')}`);
    if (t['loop'] !== undefined && typeof t['loop'] !== 'boolean')
      fail(`${p}.loop`, 'expected true or false');
    let parts = 0;
    for (const layer of ['calm', 'combat'] as const) {
      const list = t[layer];
      if (!Array.isArray(list)) {
        fail(`${p}.${layer}`, 'expected a list of parts');
        continue;
      }
      list.forEach((rawPart, i) => {
        const pp = `${p}.${layer}[${i}]`;
        if (typeof rawPart !== 'object' || rawPart === null) return fail(pp, 'expected an object');
        const part = rawPart as Record<string, unknown>;
        const voice = part['voice'];
        if (typeof voice !== 'string' || !(VOICE_NAMES as readonly string[]).includes(voice))
          return fail(`${pp}.voice`, `must be one of ${VOICE_NAMES.join(', ')}`);
        if (typeof part['gain'] !== 'number' || part['gain'] <= 0 || part['gain'] > 1)
          fail(`${pp}.gain`, 'expected more than 0, up to 1');
        const oct = part['octave'];
        if (oct !== undefined && (typeof oct !== 'number' || !Number.isInteger(oct) || oct < -3 || oct > 3))
          fail(`${pp}.octave`, 'expected a whole number from -3 to 3');
        if (typeof part['pattern'] !== 'string') return fail(`${pp}.pattern`, 'expected a pattern');
        if (!scaleOk) return;
        const c = compilePattern(part['pattern'], scale as ScaleName, voice === 'drums');
        for (const e of c.errors) fail(`${pp}.pattern`, e);
        if (c.length === 0 || c.length % 4 !== 0 || c.length > 256)
          fail(`${pp}.pattern`, `has ${c.length} steps; expected a multiple of 4, up to 256`);
        if (c.events.length === 0) fail(`${pp}.pattern`, 'plays nothing');
        // Keep every note where the voices sound like themselves.
        if (voice !== 'drums' && typeof t['root'] === 'number')
          for (const ev of c.events)
            for (const n of ev.notes) {
              const midi = t['root'] + (typeof oct === 'number' ? oct : 0) * 12 + n;
              if (midi < 24 || midi > 100)
                fail(`${pp}.pattern`, `step ${ev.step + 1}: note ${midi} is out of range (24 to 100)`);
            }
        parts++;
      });
    }
    if (Array.isArray(t['calm']) && t['calm'].length === 0) fail(`${p}.calm`, 'needs at least one part');
    if (parts > 10) fail(p, `has ${parts} parts; keep it to 10 or fewer`);
  }
  return errors;
}
