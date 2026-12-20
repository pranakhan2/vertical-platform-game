/**
 * Audio contract (owned by the audio team).
 *
 * `AudioBus` is the interface the rest of the game may depend on. The real
 * implementation is `SynthAudioBus` (./SynthAudioBus.ts): every sound is
 * synthesised with the Web Audio API — there are no audio files. Cues are
 * triggered from EventBus events in ./index.ts; nothing in core calls audio.
 */
import type { BiomeId } from '../core/types';

/** Named sound cues. */
export type SoundCue =
  | 'aimTick'
  | 'jump'
  | 'bounce'
  | 'land'
  | 'perfect'
  | 'coin'
  | 'star'
  | 'checkpoint'
  | 'stageClear'
  | 'newBest'
  | 'bubble'
  | 'pop'
  | 'crumble'
  | 'platformFall'
  | 'uiTap'
  | 'purchase'
  | 'questProgress'
  | 'questComplete'
  | 'questClaim'
  | 'achievement';

/** Optional per-play parameters. */
export interface CueOptions {
  /** 0..1, scales loudness (and for some cues brightness). Default 1. */
  intensity?: number;
  /** Pitch offset in semitones (e.g. rising Perfect combos). Default 0. */
  semitones?: number;
}

/** The audio interface. */
export interface AudioBus {
  /** Plays a cue. */
  play(cue: SoundCue, options?: CueOptions): void;
  /** Sound effects: on/off and volume 0..1. */
  setSfx(enabled: boolean, volume: number): void;
  /** Music: on/off and volume 0..1. */
  setMusic(enabled: boolean, volume: number): void;
  /** Switches the background music mood (by biome id; unknown ids use a default mood). */
  setMood(moodId: BiomeId | 'home'): void;
  /** Quiets/stops music while the game is paused (SFX keep working for menus). */
  setPaused(paused: boolean): void;
  /** Must be called from a user gesture: creates/resumes the AudioContext. */
  unlock(): void;
  /** Suspends/resumes the whole context (tab hidden / visible). */
  setSuspended(suspended: boolean): void;
}

/** Silent implementation (tests, or when Web Audio is unavailable). */
export class NoopAudioBus implements AudioBus {
  play(): void {}
  setSfx(): void {}
  setMusic(): void {}
  setMood(): void {}
  setPaused(): void {}
  unlock(): void {}
  setSuspended(): void {}
}
