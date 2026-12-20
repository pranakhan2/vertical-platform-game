/**
 * MusicPlayer — schedules the Composer's bars on the Web Audio clock.
 *
 * Classic look-ahead scheduling: a coarse JS timer wakes every
 * TICK_MS and schedules any bar that starts within SCHEDULE_AHEAD seconds
 * using sample-accurate AudioContext times, so timer jitter never makes the
 * music stutter.
 *
 * Mood changes take effect at the next bar line (the composer restarts its
 * progression), and a short dip of the music gain smooths the hand-over.
 */
import { midiToHz, playNoise, playTone } from '../synth';
import { BEATS_PER_BAR, Composer, type MusicNote } from './composer';
import { moodFor, type MusicMood } from './moods';

/** Scheduler wake-up interval (ms). */
const TICK_MS = 100;
/** How far ahead bars are scheduled (s). Must exceed TICK_MS comfortably. */
const SCHEDULE_AHEAD = 0.6;
/** Delay before the first bar after starting (s), so the first notes aren't clipped. */
const START_DELAY = 0.1;
/** Per-voice peak gains (before the music bus volume). */
const VOICE_GAIN = { pad: 0.05, bass: 0.13, lead: 0.07, hat: 0.025 } as const;
/** Crossfade dip when the mood changes: depth (0..1) and time (s). */
const MOOD_DIP_DEPTH = 0.35;
const MOOD_DIP_TIME = 0.6;

/** Plays endless generative background music into `output`. */
export class MusicPlayer {
  private readonly composer = new Composer(moodFor('home'));
  private timer: ReturnType<typeof setInterval> | null = null;
  private nextBarTime = 0;
  /** Gain node all music goes through (owned here, connected by the caller's bus). */
  readonly output: GainNode;

  constructor(private readonly ctx: AudioContext) {
    this.output = ctx.createGain();
  }

  /** True while scheduling. */
  get playing(): boolean {
    return this.timer !== null;
  }

  /** Starts (or keeps) playing. */
  start(): void {
    if (this.timer) return;
    this.nextBarTime = this.ctx.currentTime + START_DELAY;
    this.timer = setInterval(() => this.schedule(), TICK_MS);
    this.schedule();
  }

  /** Stops scheduling new bars (already-scheduled notes ring out briefly). */
  stop(): void {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
  }

  /** Changes mood at the next bar line. */
  setMood(mood: MusicMood): void {
    if (mood === this.composer.current) return;
    this.composer.setMood(mood);
    // Gentle dip so the change of key doesn't feel abrupt.
    const gain = this.output.gain;
    const now = this.ctx.currentTime;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(gain.value, now);
    gain.linearRampToValueAtTime(1 - MOOD_DIP_DEPTH, now + MOOD_DIP_TIME / 2);
    gain.linearRampToValueAtTime(1, now + MOOD_DIP_TIME);
  }

  /** Stops and disconnects. */
  dispose(): void {
    this.stop();
    this.output.disconnect();
  }

  private schedule(): void {
    // If the context was suspended for a while, don't try to catch up.
    if (this.nextBarTime < this.ctx.currentTime) this.nextBarTime = this.ctx.currentTime + START_DELAY;
    while (this.nextBarTime < this.ctx.currentTime + SCHEDULE_AHEAD) {
      const mood = this.composer.current;
      const beatSeconds = 60 / mood.bpm;
      for (const note of this.composer.nextBar()) this.playNote(note, this.nextBarTime, beatSeconds, mood);
      this.nextBarTime += BEATS_PER_BAR * beatSeconds;
    }
  }

  private playNote(note: MusicNote, barStart: number, beatSeconds: number, mood: MusicMood): void {
    const when = barStart + note.beat * beatSeconds;
    const duration = note.beats * beatSeconds;
    const gain = VOICE_GAIN[note.voice] * note.velocity;
    switch (note.voice) {
      case 'pad':
        playTone(this.ctx, this.output, when, {
          type: mood.padWave,
          freq: midiToHz(note.midi),
          duration,
          gain,
          attack: duration * 0.3,
          lowpass: mood.padCutoff,
          vibratoCents: 6,
          vibratoHz: 4,
        });
        break;
      case 'bass':
        playTone(this.ctx, this.output, when, { type: mood.bassWave, freq: midiToHz(note.midi), duration, gain, attack: 0.02, lowpass: 600 });
        break;
      case 'lead':
        playTone(this.ctx, this.output, when, { type: mood.leadWave, freq: midiToHz(note.midi), duration, gain, attack: 0.015, lowpass: 3000 });
        break;
      case 'hat':
        playNoise(this.ctx, this.output, when, { filter: 'highpass', freq: 7000, duration, gain });
        break;
    }
  }
}
