/**
 * Generative funk composer tests: patterns are well-formed, notes stay in key
 * and in sane registers, every groove has a kick on 1 and a backbeat snare,
 * swing stays in bounds, output is deterministic for a seed, and every biome
 * (plus home) has a distinct mood.
 */
import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/Rng';
import { ARRANGEMENT, BEATS_PER_BAR, Composer, CYCLE_BARS, degreeToMidi, MAX_SWING, stabVoicing, stepToBeat, type MusicNote } from '../src/audio/music/composer';
import { BIOME_MOODS, DEFAULT_MOOD, HOME_MOOD, moodFor, type MusicMood } from '../src/audio/music/moods';
import { BIG_FILL, cellVelocity, parseSteps, parseTokens, SMALL_FILL, STEPS_PER_BAR } from '../src/audio/music/patterns';

const BIOME_IDS = ['beach', 'construction', 'city', 'forest', 'sky'] as const;
const ALL_MOODS: MusicMood[] = [HOME_MOOD, DEFAULT_MOOD, ...BIOME_IDS.map((id) => moodFor(id))];

/** Pitch classes of `scale` rooted at `root`. */
function pitchClasses(root: number, scale: readonly number[]): Set<number> {
  return new Set(scale.map((s) => (root + s) % 12));
}
const pc = (midi: number) => ((midi % 12) + 12) % 12;

/** Composes `bars` bars (two full cycles by default). */
function compose(mood: MusicMood, seed = 7, bars = CYCLE_BARS * 2): MusicNote[][] {
  const composer = new Composer(mood, new Rng(seed));
  return Array.from({ length: bars }, () => composer.nextBar());
}

describe('patterns', () => {
  it('every pattern of every mood parses to 16 steps', () => {
    for (const mood of ALL_MOODS) {
      for (const d of [...mood.drumsA, ...mood.drumsB]) for (const lane of [d.kick, d.snare, d.hat, d.perc]) expect(parseSteps(lane)).toHaveLength(STEPS_PER_BAR);
      for (const line of [...mood.bassA, ...mood.bassB]) expect(parseTokens(line)).toHaveLength(STEPS_PER_BAR);
      for (const s of [...mood.stabsA, ...mood.stabsB, ...mood.leadRhythms]) expect(parseSteps(s)).toHaveLength(STEPS_PER_BAR);
    }
    expect(() => parseSteps('x...')).toThrow();
  });

  it('every groove (and fill) has a kick on beat 1 and the snare on 2 and 4', () => {
    for (const mood of ALL_MOODS) {
      for (const d of [...mood.drumsA, ...mood.drumsB]) {
        const kick = parseSteps(d.kick);
        const snare = parseSteps(d.snare);
        expect(cellVelocity(kick[0]!), `${mood.name} kick`).not.toBeNull();
        for (const step of [4, 12]) expect(cellVelocity(snare[step]!) ?? 0, `${mood.name} snare ${step}`).toBeGreaterThan(0.5);
      }
    }
    for (const fill of [SMALL_FILL, BIG_FILL]) {
      expect(parseSteps(fill.kick)[0]).toBe('_');
      const at12 = parseSteps(fill.snare)[12]!;
      expect(at12 === '_' || (cellVelocity(at12) ?? 0) > 0.5).toBe(true);
    }
  });
});

describe('Composer', () => {
  it('keeps bass and stabs in the mode and the lead in its pentatonic/blues scale', () => {
    for (const mood of ALL_MOODS) {
      const mode = pitchClasses(mood.root, mood.scale);
      const lead = pitchClasses(mood.root, mood.leadScale);
      for (const bar of compose(mood)) {
        for (const note of bar) {
          if (note.voice === 'bass') expect(mode.has(pc(note.midi)), `${mood.name} bass ${note.midi}`).toBe(true);
          if (note.voice === 'bass' && note.glideFrom !== undefined) expect(mode.has(pc(note.glideFrom))).toBe(true);
          if (note.voice === 'stab') for (const m of note.chord!) expect(mode.has(pc(m)), `${mood.name} stab ${m}`).toBe(true);
          if (note.voice === 'lead') expect(lead.has(pc(note.midi)), `${mood.name} lead ${note.midi}`).toBe(true);
        }
      }
    }
  });

  it('keeps every voice in a sane register', () => {
    for (const mood of ALL_MOODS) {
      for (const bar of compose(mood)) {
        for (const note of bar) {
          // Bass: roughly E1..E4 — audible on phones, never muddy-sub or squeaky.
          if (note.voice === 'bass') {
            expect(note.midi).toBeGreaterThanOrEqual(28);
            expect(note.midi).toBeLessThanOrEqual(64);
          }
          if (note.voice === 'stab') {
            for (const m of note.chord!) {
              expect(m).toBeGreaterThanOrEqual(52);
              expect(m).toBeLessThanOrEqual(84);
            }
          }
          if (note.voice === 'lead') {
            expect(note.midi).toBeGreaterThanOrEqual(55);
            expect(note.midi).toBeLessThanOrEqual(90);
          }
        }
      }
    }
  });

  it('places every note inside the bar, sorted by onset', () => {
    for (const mood of ALL_MOODS) {
      for (const bar of compose(mood)) {
        for (let i = 0; i < bar.length; i++) {
          expect(bar[i]!.beat).toBeGreaterThanOrEqual(0);
          expect(bar[i]!.beat).toBeLessThan(BEATS_PER_BAR);
          expect(bar[i]!.beats).toBeGreaterThan(0);
          expect(bar[i]!.velocity).toBeGreaterThan(0);
          expect(bar[i]!.velocity).toBeLessThanOrEqual(1);
          if (i > 0) expect(bar[i]!.beat).toBeGreaterThanOrEqual(bar[i - 1]!.beat);
        }
      }
    }
  });

  it('has a kick on beat 1 of every bar and a backbeat snare outside the drop-outs', () => {
    for (const mood of ALL_MOODS) {
      compose(mood).forEach((bar, i) => {
        const plan = ARRANGEMENT[i % CYCLE_BARS]!;
        expect(bar.some((n) => n.voice === 'kick' && n.step === 0)).toBe(true);
        const snares = bar.filter((n) => n.voice === 'snare' && n.velocity > 0.5).map((n) => n.step);
        if (plan.drums === 'groove') expect(snares).toEqual(expect.arrayContaining([4, 12]));
        else expect(snares).toHaveLength(0);
      });
    }
  });

  it('is deterministic for a seed and varies with the seed', () => {
    expect(compose(BIOME_MOODS.city!, 3)).toEqual(compose(BIOME_MOODS.city!, 3));
    expect(compose(BIOME_MOODS.city!, 3)).not.toEqual(compose(BIOME_MOODS.city!, 4));
  });

  it('plays a lead riff only where the arrangement asks for it, and answers resolve to the root', () => {
    for (const mood of ALL_MOODS) {
      compose(mood).forEach((bar, i) => {
        const plan = ARRANGEMENT[i % CYCLE_BARS]!;
        const lead = bar.filter((n) => n.voice === 'lead');
        if (!plan.lead) expect(lead).toHaveLength(0);
        else expect(lead.length).toBeGreaterThan(0);
        if (plan.lead?.part === 'response') expect(pc(lead[lead.length - 1]!.midi)).toBe(pc(mood.root));
      });
    }
  });

  it('restarts the arrangement on a mood change', () => {
    const composer = new Composer(HOME_MOOD, new Rng(1));
    for (let i = 0; i < 5; i++) composer.nextBar();
    composer.setMood(BIOME_MOODS.beach!);
    expect(composer.barInCycle).toBe(0);
    expect(composer.current).toBe(BIOME_MOODS.beach);
  });
});

describe('theory helpers', () => {
  it('wraps scale degrees into octaves', () => {
    expect(degreeToMidi(HOME_MOOD, 7)).toBe(HOME_MOOD.root + 12);
    expect(degreeToMidi(HOME_MOOD, -7)).toBe(HOME_MOOD.root - 12);
  });

  it('builds rootless 7th/9th voicings', () => {
    // E dorian, i chord: G B D F# (3rd, 5th, 7th, 9th).
    expect(stabVoicing(HOME_MOOD, 0).map(pc)).toEqual([7, 11, 2, 6]);
  });

  it('swings only the odd 16ths, within bounds', () => {
    expect(stepToBeat(0, 0.3)).toBe(0);
    expect(stepToBeat(4, 0.3)).toBe(1);
    expect(stepToBeat(1, 0.3)).toBeCloseTo((1 + 0.3) / 4);
    expect(stepToBeat(1, 5)).toBeCloseTo((1 + MAX_SWING) / 4); // clamped
    for (const mood of ALL_MOODS) {
      expect(mood.swing).toBeGreaterThanOrEqual(0);
      expect(mood.swing).toBeLessThanOrEqual(MAX_SWING);
    }
  });
});

describe('moods', () => {
  it('defines a distinct mood for every biome and home, with a fallback', () => {
    for (const id of BIOME_IDS) expect(BIOME_MOODS[id], id).toBeDefined();
    const moods = [HOME_MOOD, ...BIOME_IDS.map((id) => moodFor(id))];
    expect(new Set(moods.map((m) => m.bpm)).size).toBe(moods.length);
    expect(new Set(moods.map((m) => `${m.root}/${m.scale.join()}`)).size).toBe(moods.length);
    expect(moodFor('volcano')).toBe(DEFAULT_MOOD);
    expect(moodFor('home')).toBe(HOME_MOOD);
  });

  it('keeps tempos in the funk range and the menu groove the mellowest', () => {
    for (const mood of ALL_MOODS) {
      expect(mood.bpm).toBeGreaterThanOrEqual(100);
      expect(mood.bpm).toBeLessThanOrEqual(118);
    }
    expect(HOME_MOOD.bpm).toBe(Math.min(...ALL_MOODS.map((m) => m.bpm)));
  });
});
