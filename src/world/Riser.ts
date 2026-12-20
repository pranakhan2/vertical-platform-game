/**
 * Riser logic: the slow, non-scary thing rising from below (GDD §6).
 *
 * Pure gameplay maths; the look comes from the biome's `RiserVisual`.
 *
 * Interpretation of the GDD's casual rules:
 *  - Base speed is slow and grows a little per loop (clamped).
 *  - Rubber band, near side: as it gets within EASE_DISTANCE of the player it
 *    slows down (to EASE_MIN_FACTOR), so it nudges rather than chases.
 *  - Rubber band, far side: it never lags more than MAX_LAG_BELOW_SCREEN under
 *    the bottom of the screen, so it stays a visible presence.
 *  - It pauses completely while the player stands on a checkpoint.
 *  - After a rescue it restarts RESET_GAP below the checkpoint.
 */
import { RISER } from '../config/tuning';
import { clamp01, lerp } from '../core/math';

/** Rise speed (m/s) before rubber-banding, for a loop index. */
export function riserBaseSpeed(loopIndex: number): number {
  return Math.min(RISER.MAX_SPEED, RISER.BASE_SPEED + RISER.SPEED_PER_LOOP * loopIndex);
}

/** Inputs for one riser step. */
export interface RiserStepInput {
  dt: number;
  /** Player feet height (m). */
  playerY: number;
  /** World y of the bottom edge of the screen (m). */
  screenBottomY: number;
  /** True while the player stands on a checkpoint. */
  onCheckpoint: boolean;
  loopIndex: number;
}

export class Riser {
  /** World height of the surface (m). */
  y: number;

  constructor(startY: number) {
    this.y = startY;
  }

  /** Current effective speed (m/s) for the given situation (without moving). */
  speedFor(input: Omit<RiserStepInput, 'dt' | 'screenBottomY'>): number {
    if (input.onCheckpoint) return 0;
    const gap = input.playerY - this.y;
    // 0 when far away, 1 when touching: ease off as it gets close.
    const closeness = 1 - clamp01(gap / RISER.EASE_DISTANCE);
    return riserBaseSpeed(input.loopIndex) * lerp(1, RISER.EASE_MIN_FACTOR, closeness);
  }

  /** Advances the surface. */
  update(input: RiserStepInput): void {
    this.y += this.speedFor(input) * input.dt;
    const lowest = input.screenBottomY - RISER.MAX_LAG_BELOW_SCREEN;
    if (this.y < lowest) this.y = lowest;
  }

  /** True when the player's feet are under the surface. */
  isTouching(playerFeetY: number): boolean {
    return playerFeetY < this.y - RISER.TOUCH_DEPTH;
  }

  /** Places the surface below a checkpoint after a rescue. */
  resetBelow(checkpointY: number): void {
    this.y = checkpointY - RISER.RESET_GAP;
  }
}
