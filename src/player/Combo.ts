/**
 * Landing quality and the Perfect-combo multiplier (GDD §5).
 *
 * - `classifyLanding` decides whether a touchdown was Perfect / Good / Edge
 *   from how far the feet are from the platform centre.
 * - `ComboTracker` counts consecutive Perfects on *different* platforms and
 *   turns that streak into a coin multiplier (x1 → x5). Any non-Perfect
 *   landing on a new platform, a rescue, or a long pause without a Perfect
 *   resets it.
 *
 * Pure logic, no rendering: easy to unit test.
 */
import { COMBO } from '../config/tuning';
import type { LandingQuality } from '../core/types';

/**
 * Classifies a landing.
 * @param offsetFromCentre Horizontal distance (m) between feet and platform centre.
 * @param halfWidth Half the platform width (m).
 */
export function classifyLanding(offsetFromCentre: number, halfWidth: number): LandingQuality {
  const distance = Math.abs(offsetFromCentre);
  const perfectRadius = Math.max(COMBO.PERFECT_FRACTION * halfWidth, COMBO.PERFECT_MIN_DISTANCE);
  if (distance <= perfectRadius) return 'perfect';
  if (distance >= COMBO.EDGE_FRACTION * halfWidth) return 'edge';
  return 'good';
}

/** Coin multiplier for a streak of consecutive Perfects. */
export function multiplierForStreak(streak: number): number {
  return Math.min(COMBO.MAX_MULTIPLIER, 1 + Math.floor(streak / COMBO.PERFECTS_PER_STEP));
}

/** What changed after feeding a landing into the tracker. */
export interface ComboUpdate {
  /** True when the combo count or multiplier changed. */
  changed: boolean;
  /** True when this landing was a counted Perfect. */
  perfect: boolean;
}

/** Tracks the current Perfect streak and its timeout. */
export class ComboTracker {
  /** Consecutive Perfects. */
  streak = 0;
  /** Seconds left before the combo times out (only meaningful when streak > 0). */
  timeLeft = 0;

  /** Current coin multiplier (1..MAX). */
  get multiplier(): number {
    return multiplierForStreak(this.streak);
  }

  /**
   * Feeds a landing.
   * @param isNewPlatform Re-landing on the platform you just left (a hop in place)
   *   neither builds nor breaks the combo, so it cannot be farmed.
   */
  onLanding(quality: LandingQuality, isNewPlatform: boolean): ComboUpdate {
    if (!isNewPlatform) return { changed: false, perfect: false };
    if (quality === 'perfect') {
      this.streak += 1;
      this.timeLeft = COMBO.TIMEOUT;
      return { changed: true, perfect: true };
    }
    const changed = this.streak > 0;
    this.streak = 0;
    return { changed, perfect: false };
  }

  /** Ticks the timeout. Returns true when the combo just expired. */
  update(dt: number): boolean {
    if (this.streak === 0) return false;
    this.timeLeft -= dt;
    if (this.timeLeft > 0) return false;
    this.streak = 0;
    this.timeLeft = 0;
    return true;
  }

  /** Clears the combo (rescue / new run). Returns true if anything changed. */
  reset(): boolean {
    const changed = this.streak > 0;
    this.streak = 0;
    this.timeLeft = 0;
    return changed;
  }
}
