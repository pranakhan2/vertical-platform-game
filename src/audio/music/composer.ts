/**
 * Generative composer: turns a MusicMood into one bar of notes at a time.
 *
 * Pure logic (no Web Audio), so it is unit-tested. Each bar (4 beats):
 *  - pad:  the bar's chord (root, third, fifth stacked from the scale), held.
 *  - bass: chord root on beats 1 and 3 (an octave below the pad).
 *  - lead: a gentle random walk over the scale on eighth notes, favouring
 *          small steps and chord tones on strong beats, so it always sounds
 *          consonant; it rests often (density) to stay in the background.
 *  - hats: soft off-beat ticks when the mood wants a pulse.
 *
 * The melody walk is seeded (core Rng) and its position carries across bars,
 * giving phrases rather than unrelated blips.
 */
import { Rng } from '../../core/Rng';
import type { MusicMood } from './moods';

/** Beats per bar (4/4). */
export const BEATS_PER_BAR = 4;
/** Melody steps per beat (eighth notes). */
const STEPS_PER_BEAT = 2;
/** Melody random-walk bounds in scale steps relative to the chord root (integers). */
const LEAD_MIN = -3;
const LEAD_MAX = 7;

/** Which instrument plays a note. */
export type MusicVoice = 'pad' | 'bass' | 'lead' | 'hat';

/** One note of a composed bar. Times/durations are in beats from the bar start. */
export interface MusicNote {
  voice: MusicVoice;
  /** MIDI note (ignored for hats). */
  midi: number;
  beat: number;
  beats: number;
  /** 0..1 relative loudness. */
  velocity: number;
}

/** MIDI note of a scale degree (degrees beyond 7 wrap into higher octaves). */
export function degreeToMidi(mood: MusicMood, degree: number): number {
  const n = mood.scale.length;
  const octave = Math.floor(degree / n);
  const index = ((degree % n) + n) % n;
  return mood.root + octave * 12 + mood.scale[index]!;
}

/** Stateful composer for one mood. */
export class Composer {
  private bar = 0;
  /** Current melody position in scale degrees relative to the chord root. */
  private leadDegree = 4;

  constructor(
    private mood: MusicMood,
    private readonly rng: Rng = new Rng(0x6d75_7369),
  ) {}

  /** Switches mood; the new mood starts from its first chord on the next bar. */
  setMood(mood: MusicMood): void {
    if (mood === this.mood) return;
    this.mood = mood;
    this.bar = 0;
  }

  /** Current mood. */
  get current(): MusicMood {
    return this.mood;
  }

  /** Composes the next bar. */
  nextBar(): MusicNote[] {
    const mood = this.mood;
    const chordDegree = mood.progression[this.bar % mood.progression.length]!;
    this.bar++;
    const notes: MusicNote[] = [];

    // Pad: triad stacked in thirds from the chord degree, held the whole bar.
    for (const offset of [0, 2, 4]) {
      notes.push({ voice: 'pad', midi: degreeToMidi(mood, chordDegree + offset), beat: 0, beats: BEATS_PER_BAR, velocity: 0.8 });
    }
    // Bass: chord root an octave down on beats 1 and 3.
    const bassMidi = degreeToMidi(mood, chordDegree) - 12;
    notes.push({ voice: 'bass', midi: bassMidi, beat: 0, beats: 1.5, velocity: 1 });
    notes.push({ voice: 'bass', midi: bassMidi, beat: 2, beats: 1.5, velocity: 0.8 });

    // Lead: random walk on eighths.
    const steps = BEATS_PER_BAR * STEPS_PER_BEAT;
    for (let step = 0; step < steps; step++) {
      const strong = step % STEPS_PER_BEAT === 0;
      if (!this.rng.chance(strong ? mood.leadDensity * 1.3 : mood.leadDensity * 0.7)) continue;
      // Mostly small steps (-2..+2); snap to chord tones on strong beats.
      this.leadDegree += this.rng.int(-2, 2);
      this.leadDegree = Math.max(LEAD_MIN, Math.min(LEAD_MAX, this.leadDegree));
      if (strong) this.leadDegree = Math.round(this.leadDegree / 2) * 2; // 0, 2, 4 ... = chord tones
      const beat = step / STEPS_PER_BEAT + (step % 2 === 1 ? mood.swing / STEPS_PER_BEAT : 0);
      notes.push({
        voice: 'lead',
        midi: degreeToMidi(mood, chordDegree + this.leadDegree) + mood.leadOctave - 12,
        beat,
        beats: strong ? 0.9 : 0.45,
        velocity: strong ? 0.9 : 0.6,
      });
    }

    if (mood.hats) {
      for (let beat = 0; beat < BEATS_PER_BAR; beat++) {
        notes.push({ voice: 'hat', midi: 0, beat: beat + 0.5 + mood.swing / STEPS_PER_BEAT, beats: 0.1, velocity: beat % 2 ? 1 : 0.7 });
      }
    }
    return notes;
  }
}
