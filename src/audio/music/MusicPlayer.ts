/**
 * MusicPlayer — schedules the Composer's bars on the Web Audio clock and owns
 * the music mix.
 *
 * Classic look-ahead scheduling: a coarse JS timer wakes every TICK_MS and
 * schedules any bar that starts within SCHEDULE_AHEAD seconds using
 * sample-accurate AudioContext times, so timer jitter never makes the groove
 * stutter. `scheduleUntil` is public so the same engine can be rendered into
 * an OfflineAudioContext (automated loudness / rhythm checks) without timers.
 *
 * Mix (all persistent nodes, created once):
 *
 *   drums ───────────────────────────────────────────────┐
 *   bass ─► drive ─► soft-clip ─► makeup ─┐              │
 *   stabs ────────────────────────────────┴─► duck ──────┼─► trim ─► output
 *   lead ─────────────────────────────────────────────── ┤
 *   stabs + lead ─► echo send ─► delay ⇄ feedback(LP) ───┘
 *
 * - `duck` dips bass + stabs on every kick (sidechain-style), which keeps the
 *   low end from stacking into clipping and makes the groove "pump".
 * - The soft-clipper gives the bass grit; `makeup` undoes its input gain so
 *   quiet notes stay at the same level and only peaks get rounded off.
 * - Mood changes take effect at the next bar line: the composer restarts its
 *   arrangement and the mood's mix settings are applied at that bar's start,
 *   with a short dip of the output to smooth the hand-over.
 * - Polyphony is capped (MAX_VOICES); drums' kick/snare and the bass always
 *   play, decoration (hats, perc, stabs, lead) is skipped when the cap is hit.
 */
import { BEATS_PER_BAR, Composer, type MusicNote } from './composer';
import { moodFor, type MusicMood } from './moods';
import { playBass, playHat, playKick, playLead, playPerc, playSnare, playStab } from './instruments';
import { ACCENT_VELOCITY } from './patterns';

/** Scheduler wake-up interval (ms). */
const TICK_MS = 100;
/** How far ahead bars are scheduled (s). Must exceed TICK_MS comfortably. */
const SCHEDULE_AHEAD = 0.6;
/** Delay before the first bar after starting (s), so the first notes aren't clipped. */
const START_DELAY = 0.1;
/** Most voices allowed to sound at once (CPU budget for phones). */
export const MAX_VOICES = 32;
/** Mood change dip: depth (0..1) at the bar line and recovery time (s). */
const MOOD_DIP_DEPTH = 0.4;
const MOOD_DIP_TIME = 0.5;
/** Sidechain duck: time to reach the dip and to recover (s). */
const DUCK_ATTACK = 0.008;
const DUCK_RELEASE = 0.16;
/** Soft-clip curve resolution (samples). */
const SHAPER_SAMPLES = 1024;
/** Echo: longest delay (s), and the low-pass on the repeats (Hz) so echoes get darker, not harsher. */
const ECHO_MAX_SECONDS = 2;
const ECHO_DAMPING_HZ = 2500;
/** Headroom of the whole music mix: keeps kick + bass peaks around -6 dBFS before the music bus. */
const MIX_HEADROOM = 0.6;
/** Time constant for mix-setting changes at a bar line (s): fast, but click-free. */
const SETTING_GLIDE = 0.02;

/** Plays endless generative background music into `output`. */
export class MusicPlayer {
  private readonly composer: Composer;
  private timer: ReturnType<typeof setInterval> | null = null;
  private nextBarTime = 0;
  /** Mood whose mix settings are applied to the persistent nodes. */
  private appliedMood: MusicMood | null = null;
  /** End times of sounding voices (pruned as scheduling moves forward). */
  private voiceEnds: number[] = [];
  /** The duck must not be re-triggered before its previous dip has recovered. */
  private duckFreeAt = 0;

  /** Gain node all music goes through (owned here, connected by the caller's bus). */
  readonly output: GainNode;
  private readonly trim: GainNode;
  private readonly drums: GainNode;
  private readonly duck: GainNode;
  private readonly bassDrive: GainNode;
  private readonly bassShaper: WaveShaperNode;
  private readonly bassMakeup: GainNode;
  private readonly stabs: GainNode;
  private readonly lead: GainNode;
  private readonly echoSend: GainNode;
  private readonly echoDelay: DelayNode;
  private readonly echoFeedback: GainNode;
  private readonly echoDamping: BiquadFilterNode;

  /**
   * @param ctx A live AudioContext, or an OfflineAudioContext for rendering checks.
   * @param mood Starting mood (default: home).
   */
  constructor(
    private readonly ctx: BaseAudioContext,
    mood: MusicMood = moodFor('home'),
  ) {
    this.composer = new Composer(mood);
    this.output = ctx.createGain();
    this.trim = ctx.createGain();
    this.trim.connect(this.output);

    this.drums = ctx.createGain();
    this.drums.connect(this.trim);

    this.duck = ctx.createGain();
    this.duck.connect(this.trim);
    this.bassDrive = ctx.createGain();
    this.bassShaper = ctx.createWaveShaper();
    this.bassShaper.curve = softClipCurve(SHAPER_SAMPLES);
    this.bassShaper.oversample = '2x';
    this.bassMakeup = ctx.createGain();
    this.bassDrive.connect(this.bassShaper).connect(this.bassMakeup).connect(this.duck);
    this.stabs = ctx.createGain();
    this.stabs.connect(this.duck);

    this.lead = ctx.createGain();
    this.lead.connect(this.trim);

    this.echoSend = ctx.createGain();
    this.echoDelay = ctx.createDelay(ECHO_MAX_SECONDS);
    this.echoFeedback = ctx.createGain();
    this.echoDamping = ctx.createBiquadFilter();
    this.echoDamping.type = 'lowpass';
    this.echoDamping.frequency.value = ECHO_DAMPING_HZ;
    this.stabs.connect(this.echoSend);
    this.lead.connect(this.echoSend);
    this.echoSend.connect(this.echoDelay);
    this.echoDelay.connect(this.echoDamping).connect(this.echoFeedback).connect(this.echoDelay);
    this.echoDamping.connect(this.trim);

    this.applyMoodSettings(mood, 0, true);
  }

  /** True while scheduling. */
  get playing(): boolean {
    return this.timer !== null;
  }

  /** Current mood. */
  get mood(): MusicMood {
    return this.composer.current;
  }

  /** Starts (or keeps) playing on the live clock. */
  start(): void {
    if (this.timer) return;
    this.nextBarTime = this.ctx.currentTime + START_DELAY;
    this.timer = setInterval(() => this.tick(), TICK_MS);
    this.tick();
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
    if (!this.playing) return;
    // Dip into the bar line where the new mood starts, then come back up.
    const gain = this.output.gain;
    const now = this.ctx.currentTime;
    const barLine = Math.max(now, this.nextBarTime);
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(gain.value, now);
    gain.linearRampToValueAtTime(1 - MOOD_DIP_DEPTH, barLine);
    gain.linearRampToValueAtTime(1, barLine + MOOD_DIP_TIME);
  }

  /**
   * Composes and schedules every bar that starts before `endTime` (context
   * seconds). The live scheduler calls this from its timer; offline renders
   * call it once for the whole render.
   */
  scheduleUntil(endTime: number): void {
    while (this.nextBarTime < endTime) {
      const mood = this.composer.current;
      const barStart = this.nextBarTime;
      if (mood !== this.appliedMood) this.applyMoodSettings(mood, barStart, false);
      const beatSeconds = 60 / mood.bpm;
      for (const note of this.composer.nextBar()) this.playNote(note, barStart, beatSeconds, mood);
      this.nextBarTime += BEATS_PER_BAR * beatSeconds;
    }
  }

  /** Stops and disconnects every persistent node. */
  dispose(): void {
    this.stop();
    for (const node of [this.output, this.trim, this.drums, this.duck, this.bassDrive, this.bassShaper, this.bassMakeup, this.stabs, this.lead, this.echoSend, this.echoDelay, this.echoFeedback, this.echoDamping]) {
      node.disconnect();
    }
  }

  private tick(): void {
    // If the context was suspended for a while, don't try to catch up.
    if (this.nextBarTime < this.ctx.currentTime) this.nextBarTime = this.ctx.currentTime + START_DELAY;
    this.scheduleUntil(this.ctx.currentTime + SCHEDULE_AHEAD);
  }

  /** Sets the mood's mix (drive, echo, trim) at `time` (a bar line). */
  private applyMoodSettings(mood: MusicMood, time: number, immediate: boolean): void {
    this.appliedMood = mood;
    const beatSeconds = 60 / mood.bpm;
    const set = (param: AudioParam, value: number) => {
      if (immediate) param.setValueAtTime(value, time);
      else param.setTargetAtTime(value, time, SETTING_GLIDE);
    };
    set(this.bassDrive.gain, mood.bass.drive);
    set(this.bassMakeup.gain, 1 / mood.bass.drive);
    set(this.echoDelay.delayTime, Math.min(ECHO_MAX_SECONDS, mood.echo.beats * beatSeconds));
    set(this.echoFeedback.gain, mood.echo.feedback);
    set(this.echoSend.gain, mood.echo.send);
    set(this.trim.gain, MIX_HEADROOM * mood.gain);
  }

  private playNote(note: MusicNote, barStart: number, beatSeconds: number, mood: MusicMood): void {
    const when = barStart + note.beat * beatSeconds;
    const duration = note.beats * beatSeconds;
    const essential = note.voice === 'kick' || note.voice === 'snare' || note.voice === 'bass';
    // Notes arrive sorted by onset, so everything ending before `when` is done.
    this.voiceEnds = this.voiceEnds.filter((end) => end > when);
    if (!essential && this.voiceEnds.length >= MAX_VOICES) return;

    const kit = mood.kit;
    const v = note.velocity;
    let end: number;
    switch (note.voice) {
      case 'kick':
        end = playKick(this.ctx, this.drums, when, kit.kickLevel * v, kit);
        this.duckOnKick(when, mood.duck * v);
        break;
      case 'snare':
        end = playSnare(this.ctx, this.drums, when, kit.snareLevel * v, kit);
        break;
      case 'hat':
      case 'openHat':
        end = playHat(this.ctx, this.drums, when, kit.hatLevel * v, kit, note.voice === 'openHat');
        break;
      case 'perc':
        end = playPerc(this.ctx, this.drums, when, kit.percLevel * v, kit.perc, v >= ACCENT_VELOCITY);
        break;
      case 'bass':
        end = playBass(this.ctx, this.bassDrive, when, duration, note.midi, mood.bass.level * v, mood, note.glideFrom);
        break;
      case 'stab':
        end = playStab(this.ctx, this.stabs, when, duration, note.chord ?? [note.midi], mood.stab.level * v, mood);
        break;
      case 'lead':
        end = playLead(this.ctx, this.lead, when, duration, note.midi, mood.lead.level * v, mood);
        break;
    }
    this.voiceEnds.push(end);
  }

  /** Sidechain-style dip of bass + stabs at a kick. */
  private duckOnKick(when: number, depth: number): void {
    if (depth <= 0 || when < this.duckFreeAt) return;
    const gain = this.duck.gain;
    gain.setValueAtTime(1, when);
    gain.linearRampToValueAtTime(1 - depth, when + DUCK_ATTACK);
    gain.linearRampToValueAtTime(1, when + DUCK_RELEASE);
    this.duckFreeAt = when + DUCK_RELEASE;
  }
}

/** tanh soft-clip transfer curve on [-1, 1]: linear for quiet input, rounds off peaks (warm grit, no hard clipping). */
function softClipCurve(samples: number): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(samples);
  for (let i = 0; i < samples; i++) {
    const x = (i / (samples - 1)) * 2 - 1;
    curve[i] = Math.tanh(x);
  }
  return curve;
}
