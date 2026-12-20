/**
 * Audio contract + a tiny synthesised implementation (no audio files).
 *
 * Owned by the audio team. `AudioBus` is the interface the rest of the game
 * may depend on; `SynthAudioBus` is a minimal placeholder that plays short
 * chirpy blips with the Web Audio API so the game isn't silent. Replace or
 * extend it freely — cues are triggered from EventBus events in ./index.ts.
 */

/** Named sound cues. Extend freely. */
export type SoundCue =
  | 'jump'
  | 'land'
  | 'perfect'
  | 'coin'
  | 'star'
  | 'checkpoint'
  | 'stageClear'
  | 'bubble'
  | 'pop'
  | 'crumble'
  | 'uiClick';

/** The audio interface. */
export interface AudioBus {
  /** Plays a cue. `intensity` 0..1 may scale volume/pitch. */
  play(cue: SoundCue, intensity?: number): void;
  /** Master SFX volume 0..1. */
  setSfxVolume(volume: number): void;
  /** Music volume 0..1 (no music yet). */
  setMusicVolume(volume: number): void;
  /** Must be called from a user gesture on browsers that block autoplay. */
  unlock(): void;
}

/** Silent implementation (tests, or when Web Audio is unavailable). */
export class NoopAudioBus implements AudioBus {
  play(): void {}
  setSfxVolume(): void {}
  setMusicVolume(): void {}
  unlock(): void {}
}

/** One synthesised blip: oscillator type, start/end frequency (Hz), duration (s), gain. */
interface Blip {
  type: OscillatorType;
  from: number;
  to: number;
  duration: number;
  gain: number;
  /** Optional delay (s) for arpeggios. */
  delay?: number;
}

/** Cue recipes. Pitches are kept bright and soft: "chirpy" (GDD §11). */
const CUES: Record<SoundCue, Blip[]> = {
  jump: [{ type: 'sine', from: 420, to: 760, duration: 0.12, gain: 0.25 }],
  land: [{ type: 'sine', from: 220, to: 140, duration: 0.08, gain: 0.2 }],
  perfect: [
    { type: 'triangle', from: 880, to: 880, duration: 0.08, gain: 0.18 },
    { type: 'triangle', from: 1320, to: 1320, duration: 0.12, gain: 0.18, delay: 0.07 },
  ],
  coin: [
    { type: 'square', from: 990, to: 990, duration: 0.05, gain: 0.07 },
    { type: 'square', from: 1480, to: 1480, duration: 0.09, gain: 0.07, delay: 0.05 },
  ],
  star: [
    { type: 'triangle', from: 660, to: 660, duration: 0.1, gain: 0.2 },
    { type: 'triangle', from: 880, to: 880, duration: 0.1, gain: 0.2, delay: 0.08 },
    { type: 'triangle', from: 1320, to: 1320, duration: 0.18, gain: 0.2, delay: 0.16 },
  ],
  checkpoint: [
    { type: 'sine', from: 523, to: 523, duration: 0.12, gain: 0.2 },
    { type: 'sine', from: 784, to: 784, duration: 0.2, gain: 0.2, delay: 0.1 },
  ],
  stageClear: [
    { type: 'triangle', from: 523, to: 523, duration: 0.14, gain: 0.22 },
    { type: 'triangle', from: 659, to: 659, duration: 0.14, gain: 0.22, delay: 0.12 },
    { type: 'triangle', from: 784, to: 784, duration: 0.14, gain: 0.22, delay: 0.24 },
    { type: 'triangle', from: 1046, to: 1046, duration: 0.35, gain: 0.22, delay: 0.36 },
  ],
  bubble: [{ type: 'sine', from: 300, to: 900, duration: 0.35, gain: 0.2 }],
  pop: [{ type: 'sine', from: 900, to: 300, duration: 0.07, gain: 0.25 }],
  crumble: [{ type: 'sawtooth', from: 160, to: 90, duration: 0.15, gain: 0.06 }],
  uiClick: [{ type: 'sine', from: 660, to: 660, duration: 0.04, gain: 0.15 }],
};

/** Minimal Web Audio synth. */
export class SynthAudioBus implements AudioBus {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxVolume = 0.8;

  unlock(): void {
    if (this.context) {
      void this.context.resume();
      return;
    }
    try {
      this.context = new AudioContext();
      this.master = this.context.createGain();
      this.master.gain.value = this.sfxVolume;
      this.master.connect(this.context.destination);
    } catch {
      this.context = null;
    }
  }

  setSfxVolume(volume: number): void {
    this.sfxVolume = volume;
    if (this.master) this.master.gain.value = volume;
  }

  setMusicVolume(): void {
    // No music yet.
  }

  play(cue: SoundCue, intensity = 1): void {
    const ctx = this.context;
    if (!ctx || !this.master || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    for (const blip of CUES[cue]) {
      const start = now + (blip.delay ?? 0);
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = blip.type;
      oscillator.frequency.setValueAtTime(blip.from, start);
      oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, blip.to), start + blip.duration);
      // Quick attack, smooth decay: avoids clicks.
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(blip.gain * Math.max(0.2, intensity), start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + blip.duration);
      oscillator.connect(gain).connect(this.master);
      oscillator.start(start);
      oscillator.stop(start + blip.duration + 0.02);
    }
  }
}
