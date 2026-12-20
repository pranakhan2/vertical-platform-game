/**
 * Music moods: the parameters the generative funk engine uses per biome
 * (GDD §6 biomes, §11 presentation). All moods share one identity — a
 * syncopated drum kit, a plucky filtered bass, off-beat 7th/9th chord stabs
 * and a sparse call-and-response riff — and each biome is a different
 * flavour of it (key, mode, tempo, swing, grooves, kit and timbres).
 *
 * Scales are semitone offsets from the root. Progressions are lists of scale
 * degrees (0-based), one chord per bar; chords are built by stacking scale
 * thirds, so modal colour (dorian's major IV7, mixolydian's ♭VII) comes for
 * free. `root` is the BASS root (octave 2): phone speakers barely reproduce
 * anything below ~80 Hz, so the bass sits where its saw/square harmonics are
 * still heard, and the low-pass envelope keeps it from getting harsh.
 *
 * Biome ids without a mood (e.g. a newly added biome) fall back to DEFAULT_MOOD.
 */
import type { BiomeId } from '../../core/types';
import * as P from './patterns';

/** The mood's flavour percussion voice. */
export type PercKind = 'cowbell' | 'clank' | 'conga' | 'rim' | 'shaker';

/** How the chord stabs are voiced and filtered. */
export type StabStyle = 'clav' | 'wah' | 'keys';

/** Synth drum kit settings. Levels are linear peak gains before the music bus. */
export interface DrumKit {
  /** Kick pitch drop start / end (Hz) and amplitude decay (s). */
  kickFrom: number;
  kickTo: number;
  kickDecay: number;
  /** Level of the noise "click" on the kick's attack, relative to the kick. */
  kickClick: number;
  kickLevel: number;
  /** Snare noise band centre (Hz), body tone (Hz), decay (s); `clap` = layered hand-clap bursts. */
  snareTone: number;
  snareBody: number;
  snareDecay: number;
  clap: boolean;
  snareLevel: number;
  /** Hi-hat high-pass cutoff (Hz) and closed / open decay (s). */
  hatFreq: number;
  hatDecay: number;
  openHatDecay: number;
  hatLevel: number;
  perc: PercKind;
  percLevel: number;
}

/** All parameters of one musical mood. */
export interface MusicMood {
  /** Human-readable name (debugging / tests). */
  name: string;
  /** MIDI note of the bass root (octave 2, ≈ 65–110 Hz). */
  root: number;
  /** Mode as semitone offsets (7 notes, for chord stacking and the bass). */
  scale: readonly number[];
  /** Pentatonic / blues scale the lead riff uses (semitones from the root). */
  leadScale: readonly number[];
  /** Beats per minute (quarter notes); 100–118 across moods. */
  bpm: number;
  /** Swing: how late odd 16th steps land, as a fraction of a 16th (0 straight … 1/3 triplet shuffle). */
  swing: number;
  /** Chords (scale degrees) of the A and B sections, one per bar. */
  progressionA: readonly number[];
  progressionB: readonly number[];
  /** Pattern banks per section; one of each is picked (seeded) every 16-bar cycle. */
  drumsA: readonly P.DrumPattern[];
  drumsB: readonly P.DrumPattern[];
  bassA: readonly string[];
  bassB: readonly string[];
  stabsA: readonly string[];
  stabsB: readonly string[];
  leadRhythms: readonly string[];
  kit: DrumKit;
  bass: {
    wave: OscillatorType;
    /** Resting low-pass cutoff (Hz). */
    cutoff: number;
    /** Cutoff at the attack, as a multiple of `cutoff` — the "pluck"/"slap". */
    envAmount: number;
    /** Time for the filter to fall back to `cutoff` (s). */
    envDecay: number;
    /** Filter resonance (Q): higher = more "squelch". */
    resonance: number;
    /** Fraction of the written length that sounds (lower = more staccato, funkier). */
    gate: number;
    /** Pre-gain into the soft-clip saturator (1 = clean, 3 = gritty). */
    drive: number;
    level: number;
  };
  stab: {
    style: StabStyle;
    wave: OscillatorType;
    /** Filter centre/cutoff (Hz). */
    cutoff: number;
    /** Amplitude decay (s). */
    decay: number;
    /** Chord size: 3 = 3rd/5th/7th, 4 adds the 9th (rootless voicings; the bass has the root). */
    tones: 3 | 4;
    level: number;
  };
  lead: {
    wave: OscillatorType;
    /** Semitones above `root` (multiple of 12). */
    octave: number;
    cutoff: number;
    level: number;
  };
  /** Dub-style echo on stabs and lead: delay (beats), feedback (0..1) and send level. */
  echo: { beats: number; feedback: number; send: number };
  /** Chance (0..1) of a small drum fill at the end of a 4-bar phrase (section ends always fill). */
  fillChance: number;
  /** Sidechain-style dip of bass + stabs on each kick (0..1 of their level). */
  duck: number;
  /** Loudness trim (measured from offline renders) so every mood plays at a similar RMS level. */
  gain: number;
}

/** Natural minor (aeolian). */
const AEOLIAN = [0, 2, 3, 5, 7, 8, 10] as const;
/** Dorian: minor with a bright 6th — the classic funk mode (i7 → IV7 vamps). */
const DORIAN = [0, 2, 3, 5, 7, 9, 10] as const;
/** Mixolydian: major with a flat 7th — sunny but with swagger (dominant I7). */
const MIXOLYDIAN = [0, 2, 4, 5, 7, 9, 10] as const;
/** Minor pentatonic. */
const MINOR_PENTATONIC = [0, 3, 5, 7, 10] as const;
/** Minor blues: minor pentatonic + the ♭5 "blue note". */
const MINOR_BLUES = [0, 3, 5, 6, 7, 10] as const;
/** Dominant pentatonic: major pentatonic with the ♭7 instead of the 6th (mixolydian riffs). */
const DOMINANT_PENTATONIC = [0, 2, 4, 7, 10] as const;

/** A shared mid-weight kit; moods override what makes them distinct. */
const BASE_KIT: DrumKit = {
  kickFrom: 140,
  kickTo: 48,
  kickDecay: 0.32,
  kickClick: 0.35,
  kickLevel: 0.62,
  snareTone: 1900,
  snareBody: 190,
  snareDecay: 0.16,
  clap: false,
  snareLevel: 0.3,
  hatFreq: 7500,
  hatDecay: 0.035,
  openHatDecay: 0.2,
  hatLevel: 0.11,
  perc: 'rim',
  percLevel: 0.06,
};

/** Home/title screen: a mellower lo-fi funk groove in E dorian. */
export const HOME_MOOD: MusicMood = {
  name: 'home',
  root: 40, // E2
  scale: DORIAN,
  leadScale: MINOR_PENTATONIC,
  bpm: 100,
  swing: 0.3,
  progressionA: [0, 0, 4, 3],
  progressionB: [2, 6, 3, 3],
  drumsA: P.DRUMS_HOME,
  drumsB: P.DRUMS_HOME_B,
  bassA: P.BASS_HOME,
  bassB: P.BASS_HOME_B,
  stabsA: P.STABS_KEYS,
  stabsB: P.STABS_SPARSE,
  leadRhythms: P.LEAD_RHYTHMS_LAZY,
  kit: { ...BASE_KIT, kickLevel: 0.5, kickClick: 0.2, snareLevel: 0.2, snareTone: 1500, snareDecay: 0.12, hatLevel: 0.07, perc: 'rim', percLevel: 0.05 },
  bass: { wave: 'sawtooth', cutoff: 300, envAmount: 2.5, envDecay: 0.18, resonance: 3, gate: 0.85, drive: 1.3, level: 0.3 },
  stab: { style: 'keys', wave: 'triangle', cutoff: 1800, decay: 0.45, tones: 4, level: 0.09 },
  lead: { wave: 'triangle', octave: 24, cutoff: 2400, level: 0.09 },
  echo: { beats: 0.75, feedback: 0.35, send: 0.3 },
  fillChance: 0.3,
  duck: 0.3,
  gain: 1.18,
};

/** Fallback for biomes without a dedicated mood. */
export const DEFAULT_MOOD: MusicMood = { ...HOME_MOOD, name: 'default', bpm: 108, swing: 0.15 };

/** Moods by biome id. */
export const BIOME_MOODS: Readonly<Record<BiomeId, MusicMood>> = {
  // Sunny disco-lite: G mixolydian, four-on-the-floor, octave bass, cowbell, bright clav.
  beach: {
    name: 'beach',
    root: 43, // G2
    scale: MIXOLYDIAN,
    leadScale: DOMINANT_PENTATONIC,
    bpm: 116,
    swing: 0.08,
    progressionA: [0, 0, 6, 3],
    progressionB: [5, 1, 4, 6],
    drumsA: P.DRUMS_DISCO,
    drumsB: P.DRUMS_DISCO_B,
    bassA: P.BASS_DISCO,
    bassB: P.BASS_DISCO_B,
    stabsA: P.STABS_OFFBEAT,
    stabsB: P.STABS_CHOP,
    leadRhythms: P.LEAD_RHYTHMS_FUNK,
    kit: { ...BASE_KIT, kickDecay: 0.28, clap: true, snareLevel: 0.26, hatFreq: 8000, hatLevel: 0.1, openHatDecay: 0.17, perc: 'cowbell', percLevel: 0.045 },
    bass: { wave: 'sawtooth', cutoff: 420, envAmount: 3.5, envDecay: 0.12, resonance: 5, gate: 0.6, drive: 1.6, level: 0.26 },
    stab: { style: 'clav', wave: 'square', cutoff: 1600, decay: 0.13, tones: 4, level: 0.06 },
    lead: { wave: 'square', octave: 24, cutoff: 2600, level: 0.055 },
    echo: { beats: 0.75, feedback: 0.25, send: 0.22 },
    fillChance: 0.4,
    duck: 0.35,
    gain: 1.03,
  },
  // Construction: heavier and mechanical — D minor, straight 16ths, punchy kick, clap,
  // clanky metal percussion, gritty square bass and a wah'd saw stab.
  construction: {
    name: 'construction',
    root: 38, // D2
    scale: AEOLIAN,
    leadScale: MINOR_BLUES,
    bpm: 104,
    swing: 0,
    progressionA: [0, 0, 0, 5],
    progressionB: [3, 3, 6, 4],
    drumsA: P.DRUMS_HEAVY,
    drumsB: P.DRUMS_HEAVY_B,
    bassA: P.BASS_HEAVY,
    bassB: P.BASS_HEAVY_B,
    stabsA: P.STABS_PUSH,
    stabsB: P.STABS_CHOP,
    leadRhythms: P.LEAD_RHYTHMS_FUNK,
    kit: { ...BASE_KIT, kickFrom: 170, kickTo: 45, kickDecay: 0.36, kickClick: 0.6, kickLevel: 0.66, clap: true, snareTone: 2200, snareLevel: 0.32, hatFreq: 6800, hatLevel: 0.09, perc: 'clank', percLevel: 0.05 },
    bass: { wave: 'square', cutoff: 320, envAmount: 4, envDecay: 0.1, resonance: 6, gate: 0.55, drive: 2.6, level: 0.24 },
    stab: { style: 'wah', wave: 'sawtooth', cutoff: 1400, decay: 0.18, tones: 3, level: 0.06 },
    lead: { wave: 'sawtooth', octave: 24, cutoff: 1900, level: 0.05 },
    echo: { beats: 0.5, feedback: 0.2, send: 0.15 },
    fillChance: 0.5,
    duck: 0.4,
    gain: 0.75,
  },
  // City at night: electro-funk in F dorian — tight 16th hats, squelchy resonant bass,
  // bandpass "wah" stabs, saw lead with a long dotted-eighth echo.
  city: {
    name: 'city',
    root: 41, // F2
    scale: DORIAN,
    leadScale: MINOR_BLUES,
    bpm: 112,
    swing: 0.12,
    progressionA: [0, 1, 0, 1],
    progressionB: [2, 3, 4, 0],
    drumsA: P.DRUMS_ELECTRO,
    drumsB: P.DRUMS_ELECTRO_B,
    bassA: P.BASS_ELECTRO,
    bassB: P.BASS_ELECTRO_B,
    stabsA: P.STABS_CHOP,
    stabsB: P.STABS_OFFBEAT,
    leadRhythms: P.LEAD_RHYTHMS_FUNK,
    kit: { ...BASE_KIT, kickFrom: 120, kickTo: 44, kickDecay: 0.4, kickClick: 0.25, clap: true, snareTone: 1600, snareDecay: 0.2, snareLevel: 0.26, hatFreq: 9000, hatDecay: 0.028, hatLevel: 0.1, perc: 'rim', percLevel: 0.05 },
    bass: { wave: 'square', cutoff: 360, envAmount: 5, envDecay: 0.14, resonance: 9, gate: 0.65, drive: 1.8, level: 0.22 },
    stab: { style: 'wah', wave: 'sawtooth', cutoff: 1700, decay: 0.15, tones: 4, level: 0.055 },
    lead: { wave: 'sawtooth', octave: 24, cutoff: 2200, level: 0.05 },
    echo: { beats: 0.75, feedback: 0.4, send: 0.3 },
    fillChance: 0.35,
    duck: 0.4,
    gain: 0.92,
  },
  // Forest: earthy, laid-back shuffle in A dorian — congas, rim snare, round bass,
  // mellow electric-piano comps.
  forest: {
    name: 'forest',
    root: 45, // A2
    scale: DORIAN,
    leadScale: MINOR_PENTATONIC,
    bpm: 102,
    swing: 0.28,
    progressionA: [0, 3, 0, 3],
    progressionB: [6, 6, 0, 0],
    drumsA: P.DRUMS_EARTHY,
    drumsB: P.DRUMS_EARTHY_B,
    bassA: P.BASS_EARTHY,
    bassB: P.BASS_EARTHY_B,
    stabsA: P.STABS_KEYS,
    stabsB: P.STABS_SPARSE,
    leadRhythms: P.LEAD_RHYTHMS_LAZY,
    kit: { ...BASE_KIT, kickFrom: 110, kickTo: 50, kickClick: 0.15, kickLevel: 0.55, snareTone: 1300, snareBody: 230, snareDecay: 0.1, snareLevel: 0.2, hatLevel: 0.08, perc: 'conga', percLevel: 0.16 },
    bass: { wave: 'triangle', cutoff: 700, envAmount: 2, envDecay: 0.2, resonance: 2, gate: 0.9, drive: 2, level: 0.34 },
    stab: { style: 'keys', wave: 'triangle', cutoff: 1500, decay: 0.4, tones: 4, level: 0.08 },
    lead: { wave: 'triangle', octave: 24, cutoff: 2000, level: 0.08 },
    echo: { beats: 0.75, feedback: 0.3, send: 0.25 },
    fillChance: 0.25,
    duck: 0.25,
    gain: 0.82,
  },
  // Sky: airy and lighter but still syncopated — C mixolydian, shaker 16ths,
  // sparse bass, soft clav with a long echo.
  sky: {
    name: 'sky',
    root: 36, // C2
    scale: MIXOLYDIAN,
    leadScale: DOMINANT_PENTATONIC,
    bpm: 108,
    swing: 0.18,
    progressionA: [0, 6, 3, 0],
    progressionB: [1, 4, 3, 6],
    drumsA: P.DRUMS_AIRY,
    drumsB: P.DRUMS_AIRY_B,
    bassA: P.BASS_AIRY,
    bassB: P.BASS_AIRY_B,
    stabsA: P.STABS_SPARSE,
    stabsB: P.STABS_OFFBEAT,
    leadRhythms: P.LEAD_RHYTHMS_LAZY,
    kit: { ...BASE_KIT, kickLevel: 0.5, kickClick: 0.2, snareTone: 2400, snareDecay: 0.12, snareLevel: 0.2, hatFreq: 9500, hatLevel: 0.07, perc: 'shaker', percLevel: 0.05 },
    bass: { wave: 'sawtooth', cutoff: 380, envAmount: 2.5, envDecay: 0.16, resonance: 3, gate: 0.7, drive: 1.3, level: 0.3 },
    stab: { style: 'clav', wave: 'triangle', cutoff: 2400, decay: 0.2, tones: 4, level: 0.08 },
    lead: { wave: 'square', octave: 24, cutoff: 2800, level: 0.045 },
    echo: { beats: 0.75, feedback: 0.45, send: 0.35 },
    fillChance: 0.25,
    duck: 0.25,
    gain: 1.27,
  },
};

/** Mood for a biome id (or 'home'). */
export function moodFor(id: BiomeId | 'home'): MusicMood {
  if (id === 'home') return HOME_MOOD;
  return BIOME_MOODS[id] ?? DEFAULT_MOOD;
}
