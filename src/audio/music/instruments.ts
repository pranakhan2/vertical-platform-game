/**
 * Music instruments: the synth drum kit, plucky bass, chord stabs and lead
 * the MusicPlayer plays the Composer's notes on.
 *
 * Every voice is a tiny, short-lived node graph built from oscillators and
 * the shared noise buffer (./synth.ts); it stops and disconnects itself when
 * it ends. Each function returns the time its voice is silent again, which
 * the player uses to cap polyphony on phones.
 *
 * Works on any BaseAudioContext (live or offline rendering).
 */
import type { DrumKit, MusicMood, PercKind } from './moods';
import { createEnvelopeGain, disconnectOnEnd, midiToHz, noiseBuffer, playNoise, playTone, semitoneRatio, SILENT, STOP_TAIL } from '../synth';

/** Kick pitch-drop time (s): fast enough to read as a "thump", not a "boing". */
const KICK_PITCH_TIME = 0.07;
/** Kick click: high-passed noise tick length (s) and cutoff (Hz). */
const KICK_CLICK_TIME = 0.012;
const KICK_CLICK_FREQ = 3000;
/** Snare body (tone) decay (s) and pitch drop ratio. */
const SNARE_BODY_DECAY = 0.08;
const SNARE_BODY_DROP = 0.7;
/** Hand-clap: number of quick bursts, their spacing (s) and the band-pass centre (Hz). */
const CLAP_BURSTS = 3;
const CLAP_SPACING = 0.011;
const CLAP_FREQ = 1400;
/** Attack time used by percussive voices (s). */
const HIT_ATTACK = 0.001;
/** Bass: attack (s), level held at the end of the note (fraction), release (s), slide time (s). */
const BASS_ATTACK = 0.004;
const BASS_SUSTAIN = 0.55;
const BASS_RELEASE = 0.04;
const BASS_GLIDE = 0.06;
/** Stabs: attack (s), detune spread between chord tones (cents) for a bit of width. */
const STAB_ATTACK = 0.004;
const STAB_DETUNE_CENTS = 6;
/** Wah stab: filter sweeps from this fraction of the cutoff up to this multiple, then back. */
const WAH_FROM = 0.35;
const WAH_TO = 1.8;
const WAH_Q = 5;
/** Clav stab band-pass Q (low = bright and wide). */
const CLAV_Q = 1.2;
/** Lead: attack (s), release (s), and the bluesy scoop (semitones below, s) on longer notes. */
const LEAD_ATTACK = 0.008;
const LEAD_RELEASE = 0.06;
const LEAD_SCOOP_SEMITONES = -1;
const LEAD_SCOOP_TIME = 0.04;
const LEAD_SCOOP_MIN_LENGTH = 0.25;

/** Frequencies of the flavour percussion voices (Hz). */
const PERC = {
  cowbell: { a: 587, b: 845, band: 900, decay: 0.12 },
  /** Inharmonic partials (not a chord) are what makes metal sound like metal. */
  clank: { partials: [317, 461, 733], band: 2600, decay: 0.09 },
  conga: { high: 330, low: 220, drop: 0.8, decay: 0.18 },
  rim: { tone: 1700, decay: 0.03 },
  shaker: { band: 6500, decay: 0.05 },
} as const;

/** Applies an attack-then-exponential-decay envelope to `param`. */
function hitEnvelope(param: AudioParam, start: number, peak: number, attack: number, end: number): void {
  param.setValueAtTime(SILENT, start);
  param.linearRampToValueAtTime(peak, start + attack);
  param.exponentialRampToValueAtTime(SILENT, end);
}

/** Kick: a sine whose pitch drops fast (the punch), plus a short noise click (the attack on small speakers). */
export function playKick(ctx: BaseAudioContext, out: AudioNode, t: number, gain: number, kit: DrumKit): number {
  const end = t + kit.kickDecay;
  const osc = ctx.createOscillator();
  osc.frequency.setValueAtTime(kit.kickFrom, t);
  osc.frequency.exponentialRampToValueAtTime(kit.kickTo, t + KICK_PITCH_TIME);
  const amp = createEnvelopeGain(ctx);
  hitEnvelope(amp.gain, t, gain, HIT_ATTACK, end);
  osc.connect(amp).connect(out);
  osc.start(t);
  osc.stop(end + STOP_TAIL);
  disconnectOnEnd(osc, [osc, amp]);
  if (kit.kickClick > 0) playNoise(ctx, out, t, { filter: 'highpass', freq: KICK_CLICK_FREQ, duration: KICK_CLICK_TIME, gain: gain * kit.kickClick, attack: HIT_ATTACK });
  return end;
}

/** Snare (or clap): band-passed noise for the rattle plus a short pitched body. */
export function playSnare(ctx: BaseAudioContext, out: AudioNode, t: number, gain: number, kit: DrumKit): number {
  const end = t + kit.snareDecay;
  if (kit.clap) {
    // A clap is several hands a few ms apart: re-trigger the envelope a few times, then let the tail ring.
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = CLAP_FREQ;
    const amp = createEnvelopeGain(ctx);
    amp.gain.setValueAtTime(SILENT, t);
    for (let i = 0; i < CLAP_BURSTS; i++) {
      const at = t + i * CLAP_SPACING;
      amp.gain.setValueAtTime(SILENT, at);
      amp.gain.linearRampToValueAtTime(gain, at + HIT_ATTACK);
      amp.gain.exponentialRampToValueAtTime(gain * 0.2, at + CLAP_SPACING * 0.95);
    }
    amp.gain.setValueAtTime(gain, t + CLAP_BURSTS * CLAP_SPACING);
    amp.gain.exponentialRampToValueAtTime(SILENT, end);
    source.connect(filter).connect(amp).connect(out);
    source.start(t);
    source.stop(end + STOP_TAIL);
    disconnectOnEnd(source, [source, filter, amp]);
  } else {
    playNoise(ctx, out, t, { filter: 'bandpass', freq: kit.snareTone, q: 0.8, duration: kit.snareDecay, gain, attack: HIT_ATTACK });
  }
  playTone(ctx, out, t, { type: 'triangle', freq: kit.snareBody, toFreq: kit.snareBody * SNARE_BODY_DROP, duration: SNARE_BODY_DECAY, gain: gain * 0.6, attack: HIT_ATTACK });
  return end;
}

/** Closed or open hi-hat: high-passed noise. */
export function playHat(ctx: BaseAudioContext, out: AudioNode, t: number, gain: number, kit: DrumKit, open: boolean): number {
  const duration = open ? kit.openHatDecay : kit.hatDecay;
  playNoise(ctx, out, t, { filter: 'highpass', freq: kit.hatFreq, duration, gain, attack: HIT_ATTACK });
  return t + duration;
}

/** The mood's flavour percussion. `velocity` also picks low/high conga. */
export function playPerc(ctx: BaseAudioContext, out: AudioNode, t: number, gain: number, kind: PercKind, accent: boolean): number {
  switch (kind) {
    case 'cowbell': {
      const p = PERC.cowbell;
      bandpassedOscillators(ctx, out, t, [p.a, p.b], 'square', p.band, 3, gain, p.decay);
      return t + p.decay;
    }
    case 'clank': {
      const p = PERC.clank;
      bandpassedOscillators(ctx, out, t, p.partials, 'square', p.band, 2, gain, p.decay);
      playNoise(ctx, out, t, { filter: 'highpass', freq: p.band, duration: p.decay * 0.5, gain: gain * 0.5, attack: HIT_ATTACK });
      return t + p.decay;
    }
    case 'conga': {
      const p = PERC.conga;
      const freq = accent ? p.low : p.high;
      playTone(ctx, out, t, { type: 'sine', freq, toFreq: freq * p.drop, duration: p.decay, gain, attack: HIT_ATTACK });
      return t + p.decay;
    }
    case 'rim': {
      const p = PERC.rim;
      playTone(ctx, out, t, { type: 'triangle', freq: p.tone, duration: p.decay, gain, attack: HIT_ATTACK });
      playNoise(ctx, out, t, { filter: 'bandpass', freq: p.tone * 2, duration: p.decay, gain: gain * 0.6, attack: HIT_ATTACK });
      return t + p.decay;
    }
    case 'shaker': {
      const p = PERC.shaker;
      playNoise(ctx, out, t, { filter: 'bandpass', freq: p.band, q: 1, duration: p.decay, gain, attack: p.decay * 0.3 });
      return t + p.decay;
    }
  }
}

/** Several oscillators summed through one band-pass and one envelope (cowbell, clank). */
function bandpassedOscillators(ctx: BaseAudioContext, out: AudioNode, t: number, freqs: readonly number[], type: OscillatorType, band: number, q: number, gain: number, decay: number): void {
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = band;
  filter.Q.value = q;
  const amp = createEnvelopeGain(ctx);
  hitEnvelope(amp.gain, t, gain, HIT_ATTACK, t + decay);
  filter.connect(amp).connect(out);
  const nodes: AudioNode[] = [filter, amp];
  const oscs = freqs.map((f) => {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = f;
    osc.connect(filter);
    osc.start(t);
    osc.stop(t + decay + STOP_TAIL);
    nodes.push(osc);
    return osc;
  });
  disconnectOnEnd(oscs[0]!, nodes);
}

/**
 * Bass: saw/square through a resonant low-pass whose cutoff starts high and
 * falls back quickly — the "pluck"/"slap" that makes a bass line funky.
 * `glideFromMidi` slides the pitch in from the previous note.
 */
export function playBass(ctx: BaseAudioContext, out: AudioNode, t: number, duration: number, midi: number, gain: number, mood: MusicMood, glideFromMidi?: number): number {
  const spec = mood.bass;
  const end = t + duration + BASS_RELEASE;
  const osc = ctx.createOscillator();
  osc.type = spec.wave;
  const freq = midiToHz(midi);
  if (glideFromMidi !== undefined) {
    osc.frequency.setValueAtTime(midiToHz(glideFromMidi), t);
    osc.frequency.exponentialRampToValueAtTime(freq, t + Math.min(BASS_GLIDE, duration));
  } else {
    osc.frequency.setValueAtTime(freq, t);
  }
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.Q.value = spec.resonance;
  filter.frequency.setValueAtTime(spec.cutoff * spec.envAmount, t);
  filter.frequency.exponentialRampToValueAtTime(spec.cutoff, t + spec.envDecay);
  const amp = createEnvelopeGain(ctx);
  amp.gain.setValueAtTime(SILENT, t);
  amp.gain.linearRampToValueAtTime(gain, t + BASS_ATTACK);
  amp.gain.exponentialRampToValueAtTime(Math.max(SILENT, gain * BASS_SUSTAIN), t + Math.max(BASS_ATTACK * 2, duration));
  amp.gain.exponentialRampToValueAtTime(SILENT, end);
  osc.connect(filter).connect(amp).connect(out);
  osc.start(t);
  osc.stop(end + STOP_TAIL);
  disconnectOnEnd(osc, [osc, filter, amp]);
  return end;
}

/**
 * Chord stab: all chord tones through one shared filter + envelope.
 *  - clav: bright band-pass, very short — the percussive funk "chk".
 *  - wah:  resonant band-pass swept up and back down, like a wah pedal.
 *  - keys: soft low-passed electric-piano comp with a longer decay.
 */
export function playStab(ctx: BaseAudioContext, out: AudioNode, t: number, holdSeconds: number, chord: readonly number[], gain: number, mood: MusicMood): number {
  const spec = mood.stab;
  const decay = spec.style === 'keys' ? Math.max(spec.decay, holdSeconds) : spec.decay + holdSeconds * 0.5;
  const end = t + decay;
  const filter = ctx.createBiquadFilter();
  switch (spec.style) {
    case 'clav':
      filter.type = 'bandpass';
      filter.Q.value = CLAV_Q;
      filter.frequency.value = spec.cutoff;
      break;
    case 'wah':
      filter.type = 'bandpass';
      filter.Q.value = WAH_Q;
      filter.frequency.setValueAtTime(spec.cutoff * WAH_FROM, t);
      filter.frequency.exponentialRampToValueAtTime(spec.cutoff * WAH_TO, t + decay * 0.35);
      filter.frequency.exponentialRampToValueAtTime(spec.cutoff * WAH_FROM, end);
      break;
    case 'keys':
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(spec.cutoff, t);
      filter.frequency.exponentialRampToValueAtTime(spec.cutoff * 0.4, end);
      break;
  }
  const amp = createEnvelopeGain(ctx);
  // Equal-power-ish scaling so 4-note chords aren't louder than 3-note ones.
  hitEnvelope(amp.gain, t, gain / Math.sqrt(chord.length), STAB_ATTACK, end);
  filter.connect(amp).connect(out);
  const nodes: AudioNode[] = [filter, amp];
  const oscs = chord.map((midi, i) => {
    const osc = ctx.createOscillator();
    osc.type = spec.wave;
    osc.frequency.value = midiToHz(midi);
    osc.detune.value = (i % 2 === 0 ? 1 : -1) * STAB_DETUNE_CENTS;
    osc.connect(filter);
    osc.start(t);
    osc.stop(end + STOP_TAIL);
    nodes.push(osc);
    return osc;
  });
  disconnectOnEnd(oscs[0]!, nodes);
  return end;
}

/** Lead riff note: low-passed saw/square/triangle; longer notes scoop up into pitch (a bluesy bend). */
export function playLead(ctx: BaseAudioContext, out: AudioNode, t: number, duration: number, midi: number, gain: number, mood: MusicMood): number {
  const spec = mood.lead;
  const end = t + duration + LEAD_RELEASE;
  const freq = midiToHz(midi);
  const osc = ctx.createOscillator();
  osc.type = spec.wave;
  if (duration >= LEAD_SCOOP_MIN_LENGTH) {
    osc.frequency.setValueAtTime(freq * semitoneRatio(LEAD_SCOOP_SEMITONES), t);
    osc.frequency.exponentialRampToValueAtTime(freq, t + LEAD_SCOOP_TIME);
  } else {
    osc.frequency.setValueAtTime(freq, t);
  }
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = spec.cutoff;
  const amp = createEnvelopeGain(ctx);
  amp.gain.setValueAtTime(SILENT, t);
  amp.gain.linearRampToValueAtTime(gain, t + LEAD_ATTACK);
  amp.gain.setValueAtTime(gain, t + Math.max(LEAD_ATTACK, duration));
  amp.gain.exponentialRampToValueAtTime(SILENT, end);
  osc.connect(filter).connect(amp).connect(out);
  osc.start(t);
  osc.stop(end + STOP_TAIL);
  disconnectOnEnd(osc, [osc, filter, amp]);
  return end;
}
