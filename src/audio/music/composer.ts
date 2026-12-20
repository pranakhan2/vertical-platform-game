/**
 * Generative funk composer: turns a MusicMood into one bar of notes at a time.
 *
 * Pure logic (no Web Audio), so it is unit-tested; the MusicPlayer schedules
 * the notes on the audio clock. Music is arranged in 16-bar cycles (see
 * ARRANGEMENT): an A section, the same with the lead riff, a B section with
 * its own chords/grooves, a two-bar drop-out (no snare, kick only on 1) and a
 * build back in with a big fill. At the start of every cycle a seeded Rng
 * picks the groove variants and writes a fresh riff, so a long session keeps
 * changing while staying the same song.
 *
 * Per bar:
 *  - drums: kick / snare / closed + open hats / flavour perc from the 16-step
 *           groove, with ghost notes, accents, a little seeded velocity
 *           humanising, and fills overlaid at phrase ends.
 *  - bass:  the 16-step bass line resolved against the bar's chord (chord
 *           tones counted in scale steps, so always in key) with slides.
 *  - stab:  rootless 7th/9th chord stabs on the off-beats.
 *  - lead:  a one-bar riff "call" and an "answer" that resolves to the root.
 *
 * Swing delays every odd 16th step by `mood.swing` of a step.
 */
import { Rng } from '../../core/Rng';
import type { MusicMood } from './moods';
import {
  BASS_TOKEN_STEPS,
  BIG_FILL,
  cellVelocity,
  GHOST_VELOCITY,
  parseSteps,
  parseTokens,
  SMALL_FILL,
  STEPS_PER_BAR,
  STEPS_PER_BEAT,
  type DrumFill,
  type DrumPattern,
} from './patterns';

/** Beats per bar (4/4). */
export const BEATS_PER_BAR = STEPS_PER_BAR / STEPS_PER_BEAT;
/** Largest allowed swing (fraction of a 16th): beyond half a step the groove turns into flams. */
export const MAX_SWING = 0.5;
/** Bars in one arrangement cycle. */
export const CYCLE_BARS = 16;
/** Chord degrees above this are played an octave down in the bass, so it never wanders up. */
const BASS_FOLD_DEGREE = 3;
/** Lowest MIDI note of a stab voicing: keeps chords out of the bass's way but below the lead. */
const STAB_LOWEST = 52;
/** Semitones in an octave. */
const OCTAVE = 12;
/** Length of a dead (muted) bass note, in steps. */
const DEAD_NOTE_STEPS = 0.5;
/** Lead notes sound for this fraction of their written length (slightly detached = funkier). */
const LEAD_GATE = 0.85;
/** Seeded velocity humanising for hats and ghost notes (± fraction). */
const HUMANISE = 0.12;
/** Riff random walk: allowed moves in lead-scale steps (repeats weighted toward small steps). */
const RIFF_MOVES = [-2, -1, -1, 0, 1, 1, 2] as const;
/** Extra lead-scale steps above one octave the riff may climb to. */
const RIFF_HEADROOM = 2;
/** Default seed of the music Rng (arbitrary constant: "musi" in ASCII). */
const DEFAULT_SEED = 0x6d75_7369;

/** Which instrument plays a note. */
export type MusicVoice = 'kick' | 'snare' | 'hat' | 'openHat' | 'perc' | 'bass' | 'stab' | 'lead';

/** One note of a composed bar. Times/durations are in beats from the bar start. */
export interface MusicNote {
  voice: MusicVoice;
  /** MIDI note (0 for drums). For stabs: the lowest chord tone. */
  midi: number;
  /** 16th-note grid position 0..15 (before swing). */
  step: number;
  /** Onset in beats from the bar start, swing applied. */
  beat: number;
  /** Duration in beats. */
  beats: number;
  /** 0..1 relative loudness. */
  velocity: number;
  /** Bass: MIDI note to slide in from. */
  glideFrom?: number;
  /** Stabs: every chord tone (MIDI). */
  chord?: readonly number[];
}

/** What each bar of the 16-bar cycle does. */
export interface BarPlan {
  section: 'A' | 'B';
  /** 'groove' = full kit; 'drop' = break-down (kick on 1 only, no snare). */
  drums: 'groove' | 'drop';
  /** Lead riff part, or null for no lead. */
  lead: null | { motif: 'A' | 'B'; part: 'call' | 'response' };
  /** Fill at the end of the bar: 'small' happens by chance (mood.fillChance), 'big' always. */
  fill: null | 'small' | 'big';
}

const NO_LEAD = null;
const CALL_A = { motif: 'A', part: 'call' } as const;
const RESP_A = { motif: 'A', part: 'response' } as const;
const CALL_B = { motif: 'B', part: 'call' } as const;
const RESP_B = { motif: 'B', part: 'response' } as const;

/** The 16-bar arrangement: A (bars 1-4), A + riff (5-8), B + riff (9-12), drop-out (13-14), build (15-16). */
export const ARRANGEMENT: readonly BarPlan[] = [
  { section: 'A', drums: 'groove', lead: NO_LEAD, fill: null },
  { section: 'A', drums: 'groove', lead: NO_LEAD, fill: null },
  { section: 'A', drums: 'groove', lead: NO_LEAD, fill: null },
  { section: 'A', drums: 'groove', lead: NO_LEAD, fill: 'small' },
  { section: 'A', drums: 'groove', lead: CALL_A, fill: null },
  { section: 'A', drums: 'groove', lead: NO_LEAD, fill: null },
  { section: 'A', drums: 'groove', lead: CALL_A, fill: null },
  { section: 'A', drums: 'groove', lead: RESP_A, fill: 'big' },
  { section: 'B', drums: 'groove', lead: CALL_B, fill: null },
  { section: 'B', drums: 'groove', lead: NO_LEAD, fill: null },
  { section: 'B', drums: 'groove', lead: CALL_B, fill: null },
  { section: 'B', drums: 'groove', lead: RESP_B, fill: 'small' },
  { section: 'B', drums: 'drop', lead: NO_LEAD, fill: null },
  { section: 'B', drums: 'drop', lead: NO_LEAD, fill: null },
  { section: 'B', drums: 'groove', lead: CALL_A, fill: null },
  { section: 'B', drums: 'groove', lead: RESP_A, fill: 'big' },
];

/** A riff: one rhythm, a "call" melody and an "answer" that resolves. Melodies are lead-scale indices. */
interface Motif {
  rhythm: string;
  call: number[];
  response: number[];
}

/** The seeded choices that hold for one 16-bar cycle. */
interface CycleChoice {
  drums: Record<'A' | 'B', DrumPattern>;
  bass: Record<'A' | 'B', string>;
  stabs: Record<'A' | 'B', string>;
  motifs: Record<'A' | 'B', Motif>;
}

/** MIDI note of a scale degree relative to the mood root (degrees beyond 7 wrap into octaves). */
export function degreeToMidi(mood: MusicMood, degree: number): number {
  return mood.root + scaleOffset(mood.scale, degree);
}

/** MIDI note of a lead-scale index (above the mood's lead octave). */
export function leadIndexToMidi(mood: MusicMood, index: number): number {
  return mood.root + mood.lead.octave + scaleOffset(mood.leadScale, index);
}

/** Semitones of the n-th note of a scale, wrapping into octaves (n may be negative). */
function scaleOffset(scale: readonly number[], n: number): number {
  const size = scale.length;
  const octave = Math.floor(n / size);
  return octave * OCTAVE + scale[((n % size) + size) % size]!;
}

/** Onset in beats of a 16th step, with swing pushing the odd ("e"/"a") steps late. */
export function stepToBeat(step: number, swing: number): number {
  const s = Math.max(0, Math.min(MAX_SWING, swing));
  return (step + (step % 2 === 1 ? s : 0)) / STEPS_PER_BEAT;
}

/** Rootless chord voicing (3rd, 5th, 7th[, 9th]) of a scale degree, placed from STAB_LOWEST up. */
export function stabVoicing(mood: MusicMood, chordDegree: number): number[] {
  const offsets = mood.stab.tones === 4 ? [2, 4, 6, 8] : [2, 4, 6];
  const notes = offsets.map((o) => degreeToMidi(mood, chordDegree + o));
  const lowest = Math.min(...notes);
  // Shift whole octaves so the lowest tone lands in [STAB_LOWEST, STAB_LOWEST + 12).
  const shift = Math.ceil((STAB_LOWEST - lowest) / OCTAVE) * OCTAVE;
  return notes.map((n) => n + shift);
}

/** Stateful composer for one mood (mood changes restart the arrangement). */
export class Composer {
  private bar = 0;
  private cycle: CycleChoice;
  /** Last sounded bass note, so a slide at the start of a bar has somewhere to come from. */
  private lastBass: number | null = null;
  /** True when the previous bar ended in a big fill (the next downbeat gets a crash). */
  private crashNext = false;

  constructor(
    private mood: MusicMood,
    private readonly rng: Rng = new Rng(DEFAULT_SEED),
  ) {
    this.cycle = this.chooseCycle();
  }

  /** Switches mood; the new mood starts from the top of its arrangement on the next bar. */
  setMood(mood: MusicMood): void {
    if (mood === this.mood) return;
    this.mood = mood;
    this.bar = 0;
    this.lastBass = null;
    this.crashNext = false;
    this.cycle = this.chooseCycle();
  }

  /** Current mood. */
  get current(): MusicMood {
    return this.mood;
  }

  /** Position (0..CYCLE_BARS-1) of the next bar to be composed. */
  get barInCycle(): number {
    return this.bar % CYCLE_BARS;
  }

  /** Composes the next bar. Notes are sorted by onset. */
  nextBar(): MusicNote[] {
    const index = this.bar % CYCLE_BARS;
    if (index === 0 && this.bar > 0) this.cycle = this.chooseCycle();
    this.bar++;
    const plan = ARRANGEMENT[index]!;
    const mood = this.mood;
    const progression = plan.section === 'A' ? mood.progressionA : mood.progressionB;
    const chordDegree = progression[index % progression.length]!;

    const notes: MusicNote[] = [];
    this.composeDrums(plan, notes);
    this.composeBass(this.cycle.bass[plan.section], chordDegree, notes);
    this.composeStabs(this.cycle.stabs[plan.section], chordDegree, notes);
    if (plan.lead) this.composeLead(this.cycle.motifs[plan.lead.motif], plan.lead.part, notes);
    return notes.sort((a, b) => a.beat - b.beat);
  }

  private chooseCycle(): CycleChoice {
    const m = this.mood;
    const r = this.rng;
    return {
      drums: { A: r.pick(m.drumsA), B: r.pick(m.drumsB) },
      bass: { A: r.pick(m.bassA), B: r.pick(m.bassB) },
      stabs: { A: r.pick(m.stabsA), B: r.pick(m.stabsB) },
      motifs: { A: this.makeMotif(), B: this.makeMotif() },
    };
  }

  /** Writes a riff: a small random walk over the lead scale; the answer lands on a root. */
  private makeMotif(): Motif {
    const scaleSize = this.mood.leadScale.length;
    const top = scaleSize + RIFF_HEADROOM;
    const rhythm = this.rng.pick(this.mood.leadRhythms);
    const count = parseSteps(rhythm).filter((c) => cellVelocity(c) !== null).length;
    let index = this.rng.int(1, scaleSize); // start somewhere above the root for a "question"
    const call: number[] = [];
    for (let i = 0; i < count; i++) {
      if (i > 0) index = Math.max(0, Math.min(top, index + this.rng.pick(RIFF_MOVES)));
      call.push(index);
    }
    const response = call.slice();
    const last = response.length - 1;
    // Resolve the answer to the nearer root (low or octave), approached by step.
    response[last] = call[last]! >= scaleSize / 2 + 1 ? scaleSize : 0;
    if (last > 0) response[last - 1] = Math.max(0, Math.min(top, response[last]! + 1));
    return { rhythm, call, response };
  }

  private composeDrums(plan: BarPlan, out: MusicNote[]): void {
    const groove = this.cycle.drums[plan.section];
    const fill: DrumFill | null =
      plan.fill === 'big' ? BIG_FILL : plan.fill === 'small' && this.rng.chance(this.mood.fillChance) ? SMALL_FILL : null;
    const lane = (groovePattern: string, fillPattern: string | undefined): string[] => {
      const cells = parseSteps(groovePattern);
      if (!fillPattern) return cells;
      return parseSteps(fillPattern).map((c, i) => (c === '_' ? cells[i]! : c));
    };
    const kick = lane(groove.kick, fill?.kick);
    const snare = lane(groove.snare, fill?.snare);
    const hat = lane(groove.hat, fill?.hat);
    const perc = parseSteps(groove.perc);
    const drop = plan.drums === 'drop';
    const swing = this.mood.swing;

    for (let step = 0; step < STEPS_PER_BAR; step++) {
      const beat = stepToBeat(step, swing);
      const k = cellVelocity(kick[step]!);
      if (k !== null && (!drop || step === 0)) out.push(drum('kick', step, beat, k));
      const s = cellVelocity(snare[step]!);
      if (s !== null && !drop) out.push(drum('snare', step, beat, s === GHOST_VELOCITY ? this.humanise(s) : s));
      const h = cellVelocity(hat[step]!);
      const crash = step === 0 && this.crashNext;
      if (crash) out.push(drum('openHat', step, beat, 1));
      else if (h !== null) out.push(drum(hat[step] === 'O' || hat[step] === 'o' ? 'openHat' : 'hat', step, beat, this.humanise(h)));
      const p = cellVelocity(perc[step]!);
      if (p !== null) out.push(drum('perc', step, beat, this.humanise(p)));
    }
    this.crashNext = plan.fill === 'big';
  }

  private composeBass(line: string, chordDegree: number, out: MusicNote[]): void {
    const mood = this.mood;
    const tokens = parseTokens(line);
    const bassRoot = chordDegree <= BASS_FOLD_DEGREE ? chordDegree : chordDegree - mood.scale.length;
    for (let step = 0; step < STEPS_PER_BAR; step++) {
      const token = tokens[step]!;
      if (token === '.' || token === '-') continue;
      if (token === 'x') {
        // Dead note: a muted, percussive thump on the root.
        out.push({ voice: 'bass', midi: degreeToMidi(mood, bassRoot), step, beat: stepToBeat(step, mood.swing), beats: DEAD_NOTE_STEPS / STEPS_PER_BEAT, velocity: GHOST_VELOCITY });
        continue;
      }
      const slide = token.startsWith('~');
      const letter = slide ? token.slice(1) : token;
      const offset = BASS_TOKEN_STEPS[letter.toLowerCase()];
      if (offset === undefined) throw new Error(`Unknown bass token "${token}" in "${line}"`);
      let length = 1;
      while (step + length < STEPS_PER_BAR && tokens[step + length] === '-') length++;
      const midi = degreeToMidi(mood, bassRoot + offset);
      const note: MusicNote = {
        voice: 'bass',
        midi,
        step,
        beat: stepToBeat(step, mood.swing),
        beats: (length * mood.bass.gate) / STEPS_PER_BEAT,
        velocity: letter === letter.toUpperCase() ? 1 : 0.8,
      };
      if (slide && this.lastBass !== null && this.lastBass !== midi) note.glideFrom = this.lastBass;
      out.push(note);
      this.lastBass = midi;
    }
  }

  private composeStabs(pattern: string, chordDegree: number, out: MusicNote[]): void {
    const chord = stabVoicing(this.mood, chordDegree);
    const cells = parseSteps(pattern);
    for (let step = 0; step < STEPS_PER_BAR; step++) {
      const v = cellVelocity(cells[step]!);
      if (v === null) continue;
      let length = 1;
      while (step + length < STEPS_PER_BAR && cells[step + length] === '-') length++;
      out.push({ voice: 'stab', midi: chord[0]!, chord, step, beat: stepToBeat(step, this.mood.swing), beats: length / STEPS_PER_BEAT, velocity: this.humanise(v) });
    }
  }

  private composeLead(motif: Motif, part: 'call' | 'response', out: MusicNote[]): void {
    const melody = part === 'call' ? motif.call : motif.response;
    const cells = parseSteps(motif.rhythm);
    let n = 0;
    for (let step = 0; step < STEPS_PER_BAR; step++) {
      const v = cellVelocity(cells[step]!);
      if (v === null) continue;
      let length = 1;
      while (step + length < STEPS_PER_BAR && cells[step + length] === '-') length++;
      out.push({
        voice: 'lead',
        midi: leadIndexToMidi(this.mood, melody[n++]!),
        step,
        beat: stepToBeat(step, this.mood.swing),
        beats: (length * LEAD_GATE) / STEPS_PER_BEAT,
        velocity: v,
      });
    }
  }

  /** Small seeded velocity variation so repeated hits don't sound machine-gunned. */
  private humanise(velocity: number): number {
    return Math.min(1, velocity * (1 + this.rng.range(-HUMANISE, HUMANISE)));
  }
}

/** A drum hit note. */
function drum(voice: MusicVoice, step: number, beat: number, velocity: number): MusicNote {
  return { voice, midi: 0, step, beat, beats: 1 / STEPS_PER_BEAT, velocity };
}
