/**
 * Generative music composer tests: notes stay in key, bars are well-formed,
 * moods differ per biome and unknown biomes fall back gracefully.
 */
import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/Rng';
import { BEATS_PER_BAR, Composer, degreeToMidi } from '../src/audio/music/composer';
import { BIOME_MOODS, DEFAULT_MOOD, HOME_MOOD, moodFor } from '../src/audio/music/moods';

/** Pitch classes of a mood's scale. */
function pitchClasses(mood: typeof HOME_MOOD): Set<number> {
  return new Set(mood.scale.map((s) => (mood.root + s) % 12));
}

describe('Composer', () => {
  it('only plays notes from the mood scale, inside the bar', () => {
    for (const mood of [HOME_MOOD, ...Object.values(BIOME_MOODS)]) {
      const composer = new Composer(mood, new Rng(7));
      const classes = pitchClasses(mood);
      for (let bar = 0; bar < 16; bar++) {
        for (const note of composer.nextBar()) {
          expect(note.beat).toBeGreaterThanOrEqual(0);
          expect(note.beat).toBeLessThan(BEATS_PER_BAR);
          if (note.voice !== 'hat') expect(classes.has(((note.midi % 12) + 12) % 12)).toBe(true);
        }
      }
    }
  });

  it('is deterministic for a seed and always has a pad chord', () => {
    const a = new Composer(HOME_MOOD, new Rng(3)).nextBar();
    const b = new Composer(HOME_MOOD, new Rng(3)).nextBar();
    expect(a).toEqual(b);
    expect(a.filter((n) => n.voice === 'pad')).toHaveLength(3);
  });

  it('wraps scale degrees into octaves', () => {
    expect(degreeToMidi(HOME_MOOD, 7)).toBe(HOME_MOOD.root + 12);
    expect(degreeToMidi(HOME_MOOD, -7)).toBe(HOME_MOOD.root - 12);
  });

  it('has a distinct mood for each planned biome and a fallback', () => {
    const ids = ['beach', 'construction', 'city', 'forest', 'sky'];
    const tempos = new Set(ids.map((id) => moodFor(id).bpm));
    expect(tempos.size).toBe(ids.length);
    expect(moodFor('volcano')).toBe(DEFAULT_MOOD);
    expect(moodFor('home')).toBe(HOME_MOOD);
  });
});
