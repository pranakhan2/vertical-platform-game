/**
 * Music moods: the parameters the generative music player uses per biome
 * (GDD §6 biomes, §11 presentation). Changing biome changes key, scale,
 * tempo, chord progression and timbre, so each place has its own feel while
 * the music stays gentle background.
 *
 * Scales are semitone offsets from the root. Progressions are lists of scale
 * degrees (0-based) — one chord per bar, built by stacking scale thirds.
 * Biome ids without a mood (e.g. a newly added biome) fall back to DEFAULT_MOOD.
 */
import type { BiomeId } from '../../core/types';

/** All parameters of one musical mood. */
export interface MusicMood {
  /** MIDI note of the key's root (around C3–A3 for pads). */
  root: number;
  /** Scale as semitone offsets (7 notes for chord stacking). */
  scale: readonly number[];
  /** Beats per minute (quarter notes). */
  bpm: number;
  /** Chord per bar as a scale degree. */
  progression: readonly number[];
  /** Waveforms of the pad, the melody and the bass. */
  padWave: OscillatorType;
  leadWave: OscillatorType;
  bassWave: OscillatorType;
  /** Low-pass cutoff for the pad (Hz): lower = warmer / foggier. */
  padCutoff: number;
  /** Chance (0..1) that an eighth-note step plays a melody note. */
  leadDensity: number;
  /** Melody octave offset above the root (semitones, multiple of 12). */
  leadOctave: number;
  /** Soft hi-hat ticks on off-beats. */
  hats: boolean;
  /** Swing amount 0..0.5 of an eighth note (lazy, laid-back feel). */
  swing: number;
}

/** Major scale. */
const MAJOR = [0, 2, 4, 5, 7, 9, 11] as const;
/** Mixolydian: major with a flat 7th — sunny, a bit cheeky. */
const MIXOLYDIAN = [0, 2, 4, 5, 7, 9, 10] as const;
/** Dorian: minor with a bright 6th — cool, jazzy evening. */
const DORIAN = [0, 2, 3, 5, 7, 9, 10] as const;
/** Lydian: major with a raised 4th — dreamy, floaty. */
const LYDIAN = [0, 2, 4, 6, 7, 9, 11] as const;

/** Home/title screen: slow and cosy. */
export const HOME_MOOD: MusicMood = {
  root: 53, // F3
  scale: MAJOR,
  bpm: 78,
  progression: [0, 3, 5, 4],
  padWave: 'triangle',
  leadWave: 'sine',
  bassWave: 'sine',
  padCutoff: 1400,
  leadDensity: 0.3,
  leadOctave: 24,
  hats: false,
  swing: 0.1,
};

/** Fallback for biomes without a dedicated mood. */
export const DEFAULT_MOOD: MusicMood = { ...HOME_MOOD, bpm: 92, leadDensity: 0.4, hats: true };

/** Moods by biome id. */
export const BIOME_MOODS: Readonly<Record<BiomeId, MusicMood>> = {
  // Sunny beach: bouncy major, ukulele-ish plucks, a little swing.
  beach: {
    root: 55, // G3
    scale: MAJOR,
    bpm: 100,
    progression: [0, 4, 5, 3],
    padWave: 'triangle',
    leadWave: 'triangle',
    bassWave: 'sine',
    padCutoff: 1800,
    leadDensity: 0.45,
    leadOctave: 24,
    hats: true,
    swing: 0.18,
  },
  // Construction site: mixolydian, chunky square lead, steady and busy.
  construction: {
    root: 50, // D3
    scale: MIXOLYDIAN,
    bpm: 108,
    progression: [0, 6, 3, 0],
    padWave: 'sawtooth',
    leadWave: 'square',
    bassWave: 'triangle',
    padCutoff: 900,
    leadDensity: 0.5,
    leadOctave: 24,
    hats: true,
    swing: 0,
  },
  // City at dusk: dorian, mellow and jazzy, swung.
  city: {
    root: 57, // A3
    scale: DORIAN,
    bpm: 90,
    progression: [0, 3, 6, 4],
    padWave: 'sawtooth',
    leadWave: 'triangle',
    bassWave: 'triangle',
    padCutoff: 700,
    leadDensity: 0.38,
    leadOctave: 24,
    hats: true,
    swing: 0.28,
  },
  // Forest: lydian, flutey sine lead, slower and airy, no hats.
  forest: {
    root: 52, // E3
    scale: LYDIAN,
    bpm: 84,
    progression: [0, 1, 5, 0],
    padWave: 'triangle',
    leadWave: 'sine',
    bassWave: 'sine',
    padCutoff: 1200,
    leadDensity: 0.35,
    leadOctave: 24,
    hats: false,
    swing: 0.08,
  },
  // Sky: very open, slow, high and sparkly.
  sky: {
    root: 60, // C4
    scale: LYDIAN,
    bpm: 72,
    progression: [0, 4, 1, 3],
    padWave: 'sine',
    leadWave: 'sine',
    bassWave: 'sine',
    padCutoff: 2400,
    leadDensity: 0.28,
    leadOctave: 24,
    hats: false,
    swing: 0,
  },
};

/** Mood for a biome id (or 'home'). */
export function moodFor(id: BiomeId | 'home'): MusicMood {
  if (id === 'home') return HOME_MOOD;
  return BIOME_MOODS[id] ?? DEFAULT_MOOD;
}
