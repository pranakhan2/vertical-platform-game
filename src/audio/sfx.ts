/**
 * Sound-effect recipes: one small function per cue, built from the tone and
 * noise primitives in ./synth.ts. The palette is "chirpy and soft"
 * (GDD §11): mostly sine/triangle voices, bright pitches, short envelopes,
 * and major-key intervals so nothing sounds like failure — even a Bubble
 * Rescue is a playful up-swoop.
 *
 * Every recipe receives `ratio` (a pitch multiplier from the cue's semitone
 * offset) and `intensity` (0..1 loudness/brightness).
 */
import type { SoundCue } from './AudioBus';
import { midiToHz, playNoise, playTone } from './synth';

/** Signature of a cue recipe. */
export type SfxRecipe = (ctx: AudioContext, out: AudioNode, when: number, intensity: number, ratio: number) => void;

/** Note helper: MIDI note → Hz with a pitch ratio applied. */
const note = (midi: number, ratio = 1) => midiToHz(midi) * ratio;

/** Plays a quick ascending arpeggio of MIDI notes. */
function arpeggio(ctx: AudioContext, out: AudioNode, when: number, notes: number[], step: number, spec: { type: OscillatorType; gain: number; duration: number; ratio?: number }): void {
  notes.forEach((midi, i) =>
    playTone(ctx, out, when, { type: spec.type, freq: note(midi, spec.ratio), delay: i * step, duration: spec.duration, gain: spec.gain }),
  );
}

/** All recipes, by cue. */
export const SFX: Record<SoundCue, SfxRecipe> = {
  // A tiny tick while dragging; the caller raises the pitch with power.
  aimTick: (ctx, out, t, i, r) => playTone(ctx, out, t, { type: 'sine', freq: 900 * r, duration: 0.035, gain: 0.06 * i }),

  // Springy up-chirp; higher and longer for stronger jumps (ratio from power).
  jump: (ctx, out, t, i, r) => {
    playTone(ctx, out, t, { type: 'sine', freq: 330 * r, toFreq: 720 * r, duration: 0.13, gain: 0.22 * i });
    playTone(ctx, out, t, { type: 'triangle', freq: 660 * r, toFreq: 1300 * r, duration: 0.09, gain: 0.05 * i });
  },

  // Boing: a wobbly glide with vibrato.
  bounce: (ctx, out, t, i) => {
    playTone(ctx, out, t, { type: 'sine', freq: 220, toFreq: 880, duration: 0.32, gain: 0.25 * i, vibratoCents: 60, vibratoHz: 18 });
    playTone(ctx, out, t, { type: 'triangle', freq: 440, toFreq: 1320, duration: 0.2, gain: 0.06 * i, delay: 0.03 });
  },

  // Soft pat: low sine thump plus a puff of noise.
  land: (ctx, out, t, i) => {
    playTone(ctx, out, t, { type: 'sine', freq: 190, toFreq: 110, duration: 0.09, gain: 0.22 * i });
    playNoise(ctx, out, t, { filter: 'lowpass', freq: 900, duration: 0.06, gain: 0.05 * i });
  },

  // Sparkly two-note "ding-ding"; ratio climbs with the combo.
  perfect: (ctx, out, t, i, r) => {
    playTone(ctx, out, t, { type: 'triangle', freq: note(81, r), duration: 0.09, gain: 0.16 * i });
    playTone(ctx, out, t, { type: 'triangle', freq: note(88, r), delay: 0.06, duration: 0.18, gain: 0.16 * i });
    playTone(ctx, out, t, { type: 'sine', freq: note(100, r), delay: 0.06, duration: 0.12, gain: 0.04 * i });
  },

  // Classic coin: two quick square-ish notes, softened with a low-pass.
  coin: (ctx, out, t, i, r) => {
    playTone(ctx, out, t, { type: 'square', freq: note(83, r), duration: 0.05, gain: 0.05 * i, lowpass: 4000 });
    playTone(ctx, out, t, { type: 'square', freq: note(88, r), delay: 0.045, duration: 0.12, gain: 0.05 * i, lowpass: 4000 });
  },

  star: (ctx, out, t, i) => arpeggio(ctx, out, t, [76, 81, 85, 88, 93], 0.05, { type: 'triangle', gain: 0.14 * i, duration: 0.22 }),

  checkpoint: (ctx, out, t, i) => arpeggio(ctx, out, t, [72, 76, 79], 0.08, { type: 'sine', gain: 0.18 * i, duration: 0.25 }),

  // Fanfare: arpeggio up to a held chord with a little sparkle on top.
  stageClear: (ctx, out, t, i) => {
    arpeggio(ctx, out, t, [72, 76, 79, 84], 0.11, { type: 'triangle', gain: 0.16 * i, duration: 0.2 });
    for (const midi of [72, 76, 79, 84]) {
      playTone(ctx, out, t, { type: 'triangle', freq: note(midi), delay: 0.46, duration: 0.9, gain: 0.08 * i, attack: 0.02, vibratoCents: 8, vibratoHz: 5 });
    }
    arpeggio(ctx, out, t + 0.5, [96, 100, 103, 108], 0.05, { type: 'sine', gain: 0.04 * i, duration: 0.15 });
  },

  newBest: (ctx, out, t, i) => arpeggio(ctx, out, t, [79, 84, 88, 91], 0.07, { type: 'triangle', gain: 0.14 * i, duration: 0.2 }),

  // Bubble rescue: a rising "bloop" with vibrato — surprised, not sad.
  bubble: (ctx, out, t, i) => {
    playTone(ctx, out, t, { type: 'sine', freq: 260, toFreq: 780, duration: 0.4, gain: 0.2 * i, vibratoCents: 40, vibratoHz: 9 });
    playTone(ctx, out, t, { type: 'sine', freq: 520, toFreq: 1040, delay: 0.12, duration: 0.25, gain: 0.07 * i });
  },

  pop: (ctx, out, t, i) => {
    playTone(ctx, out, t, { type: 'sine', freq: 1200, toFreq: 300, duration: 0.07, gain: 0.25 * i });
    playNoise(ctx, out, t, { filter: 'highpass', freq: 3000, duration: 0.04, gain: 0.06 * i });
  },

  // Crumbly cookie: band-passed noise sliding down.
  crumble: (ctx, out, t, i) => {
    playNoise(ctx, out, t, { filter: 'bandpass', freq: 1400, toFreq: 300, q: 1.5, duration: 0.22, gain: 0.12 * i });
    playTone(ctx, out, t, { type: 'triangle', freq: 180, toFreq: 90, duration: 0.15, gain: 0.05 * i });
  },

  // Falling platform: a cartoon slide-whistle down.
  platformFall: (ctx, out, t, i) =>
    playTone(ctx, out, t, { type: 'sine', freq: 900, toFreq: 220, duration: 0.45, gain: 0.1 * i, vibratoCents: 25, vibratoHz: 7 }),

  uiTap: (ctx, out, t, i) => {
    playTone(ctx, out, t, { type: 'sine', freq: 740, toFreq: 880, duration: 0.05, gain: 0.12 * i });
  },

  // Ka-ching: coin shimmer then a happy major third.
  purchase: (ctx, out, t, i) => {
    arpeggio(ctx, out, t, [84, 88, 91, 96], 0.04, { type: 'square', gain: 0.035 * i, duration: 0.1 });
    playTone(ctx, out, t, { type: 'triangle', freq: note(76), delay: 0.18, duration: 0.35, gain: 0.14 * i });
    playTone(ctx, out, t, { type: 'triangle', freq: note(80), delay: 0.18, duration: 0.35, gain: 0.12 * i });
  },

  questProgress: (ctx, out, t, i, r) => playTone(ctx, out, t, { type: 'sine', freq: note(88, r), duration: 0.08, gain: 0.06 * i }),

  questComplete: (ctx, out, t, i) => arpeggio(ctx, out, t, [76, 79, 84], 0.07, { type: 'triangle', gain: 0.15 * i, duration: 0.25 }),

  questClaim: (ctx, out, t, i) => {
    arpeggio(ctx, out, t, [84, 88, 91, 96, 100], 0.045, { type: 'square', gain: 0.035 * i, duration: 0.09 });
    playTone(ctx, out, t, { type: 'triangle', freq: note(72), delay: 0.22, duration: 0.4, gain: 0.14 * i });
  },

  // Achievement: a bright little "ta-da" (I → V → I octave).
  achievement: (ctx, out, t, i) => {
    arpeggio(ctx, out, t, [72, 79, 84], 0.09, { type: 'triangle', gain: 0.16 * i, duration: 0.18 });
    for (const midi of [84, 88, 91]) {
      playTone(ctx, out, t, { type: 'triangle', freq: note(midi), delay: 0.28, duration: 0.7, gain: 0.07 * i, attack: 0.02, vibratoCents: 10, vibratoHz: 6 });
    }
  },
};
