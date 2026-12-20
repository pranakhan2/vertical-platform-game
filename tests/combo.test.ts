/**
 * Landing quality and combo multiplier tests.
 */
import { describe, expect, it } from 'vitest';
import { COMBO } from '../src/config/tuning';
import { classifyLanding, ComboTracker, multiplierForStreak } from '../src/player/Combo';

describe('classifyLanding', () => {
  it('classifies centre, middle and edge landings', () => {
    expect(classifyLanding(0, 1.2)).toBe('perfect');
    expect(classifyLanding(0.6, 1.2)).toBe('good');
    expect(classifyLanding(1.1, 1.2)).toBe('edge');
  });
  it('keeps the Perfect zone roughly the same absolute size on the widened platforms', () => {
    // A typical solid platform is now ~3.3 m wide (half-width 1.65 m); its
    // Perfect zone should stay a small target (well under half a metre).
    const halfWidth = 1.65;
    expect(classifyLanding(0.35, halfWidth)).toBe('perfect');
    expect(classifyLanding(0.45, halfWidth)).toBe('good');
  });
  it('uses the absolute minimum radius on narrow platforms', () => {
    expect(classifyLanding(COMBO.PERFECT_MIN_DISTANCE - 0.01, 0.5)).toBe('perfect');
  });
});

describe('ComboTracker', () => {
  it('builds the multiplier from consecutive perfects and caps it', () => {
    expect(multiplierForStreak(0)).toBe(1);
    expect(multiplierForStreak(COMBO.PERFECTS_PER_STEP)).toBe(2);
    expect(multiplierForStreak(1000)).toBe(COMBO.MAX_MULTIPLIER);
  });

  it('counts perfects only on new platforms', () => {
    const combo = new ComboTracker();
    combo.onLanding('perfect', true);
    combo.onLanding('perfect', false); // hop in place: ignored
    expect(combo.streak).toBe(1);
    combo.onLanding('good', false); // also ignored
    expect(combo.streak).toBe(1);
  });

  it('resets on a non-perfect landing on a new platform', () => {
    const combo = new ComboTracker();
    combo.onLanding('perfect', true);
    combo.onLanding('perfect', true);
    const update = combo.onLanding('edge', true);
    expect(update.changed).toBe(true);
    expect(combo.streak).toBe(0);
    expect(combo.multiplier).toBe(1);
  });

  it('times out', () => {
    const combo = new ComboTracker();
    combo.onLanding('perfect', true);
    expect(combo.update(COMBO.TIMEOUT - 0.1)).toBe(false);
    expect(combo.update(0.2)).toBe(true);
    expect(combo.streak).toBe(0);
  });
});
