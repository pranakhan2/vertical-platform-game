/**
 * Bubble Rescue sequencing (GDD §7).
 *
 * When the player touches the riser or falls off the bottom of the screen,
 * the monster pops into a bubble, floats to the last checkpoint and pops out.
 * This class only computes the bubble's path and phase over time; the Game
 * applies it to the player and triggers FX/events at phase changes.
 *
 * Phases: inflate (bubble grows in place) → float (eased path with a gentle
 * sideways sway) → pop (bubble bursts above the checkpoint) → done.
 */
import { RESCUE } from '../config/tuning';
import { clamp01, lerp } from '../core/math';
import type { RescueCause } from '../core/events';
import type { Vec2 } from '../core/types';

export type RescuePhase = 'inflate' | 'float' | 'pop' | 'done';

/** Height (m) above the checkpoint top where the bubble pops. */
const POP_HEIGHT = 0.9;
/** Upward hop (m) while the bubble inflates. */
const INFLATE_HOP = 0.3;
/** Sideways sway (m) while floating. */
const SWAY_AMPLITUDE = 0.35;

/** Smooth ease-in-out (cubic). */
function easeInOut(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export class BubbleRescue {
  private time = 0;
  /** Current bubble centre / feet position (m). */
  readonly position: Vec2;

  constructor(
    readonly cause: RescueCause,
    readonly from: Vec2,
    /** Checkpoint top-centre the player is returned to. */
    readonly to: Vec2,
  ) {
    this.position = { ...from };
  }

  /** Total sequence length (s). */
  static get duration(): number {
    return RESCUE.INFLATE_TIME + RESCUE.FLOAT_TIME + RESCUE.POP_TIME;
  }

  /** Current phase. */
  get phase(): RescuePhase {
    if (this.time < RESCUE.INFLATE_TIME) return 'inflate';
    if (this.time < RESCUE.INFLATE_TIME + RESCUE.FLOAT_TIME) return 'float';
    if (this.time < BubbleRescue.duration) return 'pop';
    return 'done';
  }

  /** 0..1 bubble scale (grows during inflate, bursts during pop). */
  get bubbleScale(): number {
    const phase = this.phase;
    if (phase === 'inflate') return clamp01(this.time / RESCUE.INFLATE_TIME);
    if (phase === 'float') return 1;
    return 0;
  }

  /** Advances time; returns the phase *after* the step. */
  update(dt: number): RescuePhase {
    this.time += dt;
    const floatT = clamp01((this.time - RESCUE.INFLATE_TIME) / RESCUE.FLOAT_TIME);
    const eased = easeInOut(floatT);
    const targetY = this.to.y + POP_HEIGHT;
    // Path: ease from start to above the checkpoint, swaying side to side.
    this.position.x = lerp(this.from.x, this.to.x, eased) + Math.sin(floatT * Math.PI * 2) * SWAY_AMPLITUDE * (1 - eased);
    this.position.y = lerp(this.from.y + INFLATE_HOP, targetY, eased);
    if (this.phase === 'inflate') {
      // Little upward hop as the bubble forms.
      this.position.y = this.from.y + clamp01(this.time / RESCUE.INFLATE_TIME) * INFLATE_HOP;
    }
    return this.phase;
  }
}
