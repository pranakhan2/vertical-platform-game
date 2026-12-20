/**
 * SynthAudioBus — the Web Audio implementation of `AudioBus`.
 *
 * Signal chain:
 *
 *   SFX recipes ──► sfxBus ──┐
 *                            ├─► master ──► limiter ──► speakers
 *   MusicPlayer ─► musicBus ─┘
 *
 * - The limiter is a DynamicsCompressor with a high ratio and fast attack,
 *   so stacks of coin chirps + fanfare + music never clip.
 * - On/off toggles ramp the bus gains (no clicks) and stop the music
 *   scheduler when music is off, so nothing runs needlessly.
 * - The AudioContext is created lazily on the first user gesture
 *   (`unlock`), as browsers require; until then every call is a cheap no-op.
 * - Per-cue minimum intervals stop rapid repeats (e.g. 10 coins in one
 *   frame) from becoming a harsh buzz.
 */
import type { AudioBus, CueOptions, SoundCue } from './AudioBus';
import { MusicPlayer } from './music/MusicPlayer';
import { moodFor } from './music/moods';
import { SFX } from './sfx';
import { semitoneRatio } from './synth';

/** Overall loudness of the mix before the limiter (headroom for stacking). */
const MASTER_GAIN = 0.8;
/**
 * Music sits well under the effects. The funk arrangement is denser than the
 * old ambient one, so it is trimmed a little lower: measured in-game, effects
 * still peak ~12 dB above the music's average level.
 */
const MUSIC_LEVEL = 0.4;
/** Volume ramp time for toggles / pause ducking (s). */
const RAMP_TIME = 0.25;
/** Music level while the game is paused (fraction of normal). */
const PAUSED_MUSIC_FRACTION = 0;
/** Limiter settings: threshold (dB), ratio, attack and release (s). */
const LIMITER = { threshold: -8, knee: 4, ratio: 16, attack: 0.002, release: 0.15 } as const;
/** Minimum seconds between two plays of the same cue. */
const MIN_INTERVAL: Partial<Record<SoundCue, number>> = {
  aimTick: 0.03,
  coin: 0.035,
  land: 0.05,
  questProgress: 0.2,
  crumble: 0.08,
};

/** Synthesised audio for the whole game. */
export class SynthAudioBus implements AudioBus {
  private ctx: AudioContext | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private music: MusicPlayer | null = null;
  private sfxEnabled = true;
  private sfxVolume = 0.8;
  private musicEnabled = true;
  private musicVolume = 0.6;
  private paused = false;
  private suspended = false;
  private moodId: string = 'home';
  private readonly lastPlayed = new Map<SoundCue, number>();

  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && !this.suspended) void this.ctx.resume();
      return;
    }
    try {
      const ctx = new AudioContext();
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = LIMITER.threshold;
      limiter.knee.value = LIMITER.knee;
      limiter.ratio.value = LIMITER.ratio;
      limiter.attack.value = LIMITER.attack;
      limiter.release.value = LIMITER.release;
      limiter.connect(ctx.destination);
      const master = ctx.createGain();
      master.gain.value = MASTER_GAIN;
      master.connect(limiter);
      this.sfxBus = ctx.createGain();
      this.sfxBus.connect(master);
      this.musicBus = ctx.createGain();
      this.musicBus.connect(master);
      this.music = new MusicPlayer(ctx);
      this.music.output.connect(this.musicBus);
      this.ctx = ctx;
      this.applyLevels(true);
      if (ctx.state === 'suspended') void ctx.resume();
    } catch {
      this.ctx = null; // Web Audio unavailable: stay silent.
    }
  }

  play(cue: SoundCue, options: CueOptions = {}): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus || !this.sfxEnabled || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const minGap = MIN_INTERVAL[cue];
    if (minGap !== undefined && now - (this.lastPlayed.get(cue) ?? -1) < minGap) return;
    this.lastPlayed.set(cue, now);
    const intensity = Math.max(0.2, Math.min(1, options.intensity ?? 1));
    SFX[cue](ctx, this.sfxBus, now, intensity, semitoneRatio(options.semitones ?? 0));
  }

  setSfx(enabled: boolean, volume: number): void {
    this.sfxEnabled = enabled;
    this.sfxVolume = volume;
    this.applyLevels(false);
  }

  setMusic(enabled: boolean, volume: number): void {
    this.musicEnabled = enabled;
    this.musicVolume = volume;
    this.applyLevels(false);
  }

  setMood(moodId: string): void {
    this.moodId = moodId;
    this.music?.setMood(moodFor(moodId));
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    this.applyLevels(false);
  }

  setSuspended(suspended: boolean): void {
    this.suspended = suspended;
    if (!this.ctx) return;
    if (suspended) void this.ctx.suspend();
    else void this.ctx.resume();
  }

  /** Ramps bus gains to match the settings and starts/stops the music scheduler. */
  private applyLevels(immediate: boolean): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus || !this.musicBus || !this.music) return;
    const sfx = this.sfxEnabled ? this.sfxVolume : 0;
    const musicWanted = this.musicEnabled && this.musicVolume > 0;
    const music = musicWanted ? this.musicVolume * MUSIC_LEVEL * (this.paused ? PAUSED_MUSIC_FRACTION : 1) : 0;
    ramp(ctx, this.sfxBus.gain, sfx, immediate);
    ramp(ctx, this.musicBus.gain, music, immediate);
    if (musicWanted && !this.paused) {
      this.music.setMood(moodFor(this.moodId));
      this.music.start();
    } else {
      // Let the fade finish before the scheduler stops (notes already queued ring out under it).
      this.music.stop();
    }
  }
}

/** Smoothly moves an AudioParam to `value` (or jumps when `immediate`). */
function ramp(ctx: AudioContext, param: AudioParam, value: number, immediate: boolean): void {
  const now = ctx.currentTime;
  param.cancelScheduledValues(now);
  if (immediate) {
    param.setValueAtTime(value, now);
    return;
  }
  param.setValueAtTime(param.value, now);
  param.linearRampToValueAtTime(value, now + RAMP_TIME);
}
