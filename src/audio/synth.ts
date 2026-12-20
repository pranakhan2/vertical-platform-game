/**
 * Tiny synthesis primitives shared by SFX and music: an enveloped oscillator
 * "tone" and a filtered "noise" burst. Each call builds a short-lived node
 * graph that stops (and is garbage-collected) by itself.
 *
 * Envelopes start at silence and end on an exponential decay to near-zero,
 * which avoids the clicks you get from cutting a waveform mid-cycle.
 */

/** Gain treated as silence (exponential ramps can't reach 0). */
export const SILENT = 0.0001;

/** Converts a MIDI note number to Hz (A4 = 69 = 440 Hz). */
export function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/** Multiplier for a pitch shift in semitones. */
export function semitoneRatio(semitones: number): number {
  return Math.pow(2, semitones / 12);
}

/** Parameters of one enveloped oscillator note. */
export interface ToneSpec {
  type: OscillatorType;
  /** Start frequency (Hz). */
  freq: number;
  /** Optional end frequency (Hz) for a pitch glide over the note. */
  toFreq?: number;
  /** Start time offset from `when` (s). */
  delay?: number;
  /** Total length (s). */
  duration: number;
  /** Peak gain (linear). */
  gain: number;
  /** Attack time (s). Default 0.005. */
  attack?: number;
  /** Optional low-pass cutoff (Hz) to soften bright waveforms. */
  lowpass?: number;
  /** Optional vibrato depth (cents) and rate (Hz). */
  vibratoCents?: number;
  vibratoHz?: number;
}

/** Plays one tone at `when` (AudioContext time) into `destination`. */
export function playTone(ctx: AudioContext, destination: AudioNode, when: number, spec: ToneSpec): void {
  const start = when + (spec.delay ?? 0);
  const end = start + spec.duration;
  const attack = Math.min(spec.attack ?? 0.005, spec.duration * 0.5);

  const osc = ctx.createOscillator();
  osc.type = spec.type;
  osc.frequency.setValueAtTime(spec.freq, start);
  if (spec.toFreq !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(1, spec.toFreq), end);

  const amp = ctx.createGain();
  amp.gain.setValueAtTime(SILENT, start);
  amp.gain.linearRampToValueAtTime(spec.gain, start + attack);
  amp.gain.exponentialRampToValueAtTime(SILENT, end);

  let head: AudioNode = osc;
  if (spec.lowpass !== undefined) {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = spec.lowpass;
    head.connect(filter);
    head = filter;
  }
  head.connect(amp).connect(destination);

  let lfo: OscillatorNode | null = null;
  if (spec.vibratoCents && spec.vibratoHz) {
    lfo = ctx.createOscillator();
    const depth = ctx.createGain();
    lfo.frequency.value = spec.vibratoHz;
    depth.gain.value = spec.vibratoCents;
    lfo.connect(depth).connect(osc.detune);
    lfo.start(start);
    lfo.stop(end + 0.05);
  }
  osc.start(start);
  osc.stop(end + 0.05);
}

/** Parameters of a filtered noise burst (crumbles, splashes, hats). */
export interface NoiseSpec {
  delay?: number;
  duration: number;
  gain: number;
  filter: BiquadFilterType;
  /** Filter frequency at the start (Hz) and optional glide target. */
  freq: number;
  toFreq?: number;
  q?: number;
  attack?: number;
}

/** One second of white noise per context, created lazily and reused. */
const noiseBuffers = new WeakMap<BaseAudioContext, AudioBuffer>();

function noiseBuffer(ctx: AudioContext): AudioBuffer {
  let buffer = noiseBuffers.get(ctx);
  if (!buffer) {
    buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // Cosmetic noise: Math.random is fine here (not gameplay content).
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    noiseBuffers.set(ctx, buffer);
  }
  return buffer;
}

/** Plays a filtered noise burst at `when`. */
export function playNoise(ctx: AudioContext, destination: AudioNode, when: number, spec: NoiseSpec): void {
  const start = when + (spec.delay ?? 0);
  const end = start + spec.duration;
  const source = ctx.createBufferSource();
  source.buffer = noiseBuffer(ctx);
  const filter = ctx.createBiquadFilter();
  filter.type = spec.filter;
  filter.Q.value = spec.q ?? 1;
  filter.frequency.setValueAtTime(spec.freq, start);
  if (spec.toFreq !== undefined) filter.frequency.exponentialRampToValueAtTime(Math.max(20, spec.toFreq), end);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(SILENT, start);
  amp.gain.linearRampToValueAtTime(spec.gain, start + Math.min(spec.attack ?? 0.004, spec.duration * 0.5));
  amp.gain.exponentialRampToValueAtTime(SILENT, end);
  source.connect(filter).connect(amp).connect(destination);
  // Random offset so repeated bursts don't sound identical.
  source.start(start, Math.random() * 0.5);
  source.stop(end + 0.05);
}
