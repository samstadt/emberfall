import { describe, expect, it } from 'vitest';
import {
  compilePattern,
  loopSteps,
  midiHz,
  moodOctave,
  semitones,
  stepSeconds,
  TRACK_IDS,
  validateMusic,
  type MusicDef,
} from '../src/audio/score';
import { loadGameData, RAW_DATA } from '../src/schema';

const data = loadGameData();

describe('music patterns (§28)', () => {
  it('reads scale steps, octaves and accidentals', () => {
    expect(semitones('0', 'minor')).toBe(0);
    expect(semitones('2', 'minor')).toBe(3);
    expect(semitones('2', 'major')).toBe(4);
    expect(semitones('7', 'minor')).toBe(12);
    expect(semitones('-1', 'minor')).toBe(-2);
    expect(semitones('-7', 'major')).toBe(-12);
    expect(semitones('6', 'harmonic')).toBe(11);
    expect(semitones('3#', 'major')).toBe(6);
    expect(semitones('1b', 'major')).toBe(1);
    expect(semitones('x', 'major')).toBeNull();
    expect(midiHz(69)).toBeCloseTo(440);
    expect(midiHz(57)).toBeCloseTo(220);
    expect(stepSeconds(120)).toBeCloseTo(0.125);
  });

  it('turns a pattern into notes with holds, rests and chords', () => {
    const c = compilePattern('0 _ _ . | 2+4 . 7 _', 'minor', false);
    expect(c.errors).toEqual([]);
    expect(c.length).toBe(8);
    expect(c.events).toEqual([
      { step: 0, steps: 3, notes: [0], drums: [] },
      { step: 4, steps: 1, notes: [3, 7], drums: [] },
      { step: 6, steps: 2, notes: [12], drums: [] },
    ]);
  });

  it('reads drum letters, and says what it could not read', () => {
    const d = compilePattern('k . h k+s', 'minor', true);
    expect(d.errors).toEqual([]);
    expect(d.events.map((e) => e.drums.join(''))).toEqual(['k', 'h', 'ks']);
    expect(compilePattern('k . q .', 'minor', true).errors[0]).toContain('"q" is not a drum');
    expect(compilePattern('0 . zz .', 'minor', false).errors[0]).toContain('"zz" is not a note');
    expect(compilePattern('. _ 0 .', 'minor', false).errors[0]).toContain('no note before it');
  });
});

describe('music.json', () => {
  it('passes its checks and has every track the game asks for', () => {
    expect(validateMusic(RAW_DATA.music)).toEqual([]);
    for (const id of TRACK_IDS) expect(data.music.tracks[id], id).toBeDefined();
    // One track per biome that has floors of its own.
    for (const b of data.biomes) if (b.id !== 'lantern') expect(data.music.tracks[b.id], b.id).toBeDefined();
  });

  it('lays a darker mood over every track but the win, and checks its numbers', () => {
    const mood = data.music.mood!;
    expect(mood.skip).toEqual(['victory']);
    expect(mood.tempo).toBeLessThan(1);
    expect(mood.drone).toBeGreaterThan(0);
    expect(mood.toll).toBeGreaterThan(0);
    // No bright major or dorian keys left outside the win.
    for (const [id, t] of Object.entries(data.music.tracks))
      if (id !== 'victory') expect(['minor', 'phrygian', 'harmonic'], id).toContain(t.scale);
    const bad = { ...(RAW_DATA.music as object), mood: { ...mood, tempo: 3, skip: 'victory' } };
    const errors = validateMusic(bad);
    expect(errors.some((e) => e.includes('mood.tempo'))).toBe(true);
    expect(errors.some((e) => e.includes('mood.skip'))).toBe(true);
  });

  it("puts the mood's drone where laptop speakers reach (65 Hz and up)", () => {
    const lowest = data.music.mood!.lowest;
    expect(midiHz(lowest)).toBeGreaterThanOrEqual(65);
    for (const [id, t] of Object.entries(data.music.tracks)) {
      const note = t.root + moodOctave(t.root, lowest) * 12;
      expect(note, id).toBeGreaterThanOrEqual(lowest);
      expect(midiHz(note), id).toBeLessThan(130);
    }
  });

  it('follows §28: combat in 0.5 s, out 2 s, 40% quieter when paused', () => {
    expect(data.music.combatIn).toBe(0.5);
    expect(data.music.combatOut).toBe(2);
    expect(data.music.pauseDuck).toBe(0.4);
  });

  it('gives each biome a calm layer and a combat layer', () => {
    for (const id of ['belfry', 'gearworks', 'chandlery', 'archive', 'well']) {
      const t = data.music.tracks[id]!;
      expect(t.calm.length, id).toBeGreaterThan(0);
      expect(t.combat.length, id).toBeGreaterThan(0);
      expect(t.loop ?? true, id).toBe(true);
    }
    expect(data.music.tracks['gameover']!.loop).toBe(false);
    expect(data.music.tracks['victory']!.loop).toBe(false);
  });

  it('loops every track on a whole number of bars', () => {
    for (const [id, t] of Object.entries(data.music.tracks)) {
      const n = loopSteps(t);
      expect(n % 16, id).toBe(0);
      expect(n, id).toBeLessThanOrEqual(4096);
    }
  });

  it('reports bad data in words', () => {
    const bad = JSON.parse(JSON.stringify(RAW_DATA.music)) as MusicDef;
    delete (bad.tracks as Record<string, unknown>)['boss'];
    bad.tracks['title']!.bpm = 500;
    bad.tracks['title']!.calm[0]!.pattern = '0 . . 9z';
    bad.tracks['belfry']!.calm[0]!.octave = 9;
    const errors = validateMusic(bad).join('\n');
    expect(errors).toContain('tracks.boss: missing');
    expect(errors).toContain('tracks.title.bpm');
    expect(errors).toContain('"9z" is not a note');
    expect(errors).toContain('tracks.belfry.calm[0].octave');
  });
});
