/**
 * Camera follow logic (pure numbers; GameRenderer applies the result).
 *
 * The camera keeps the monster in the lower part of the screen (LOOK_UP),
 * leans ahead when rising fast, follows upward briskly and downward lazily —
 * so a missed jump visibly drops out of the frame, which is what triggers a
 * Bubble Rescue — and sways a touch horizontally for depth.
 */
import { CAMERA } from '../config/tuning';
import { clamp, damp } from './math';

/** How the camera should currently behave. */
export type CameraMode = 'follow' | 'rescue';

export class CameraRig {
  /** Focus point on the gameplay plane (m). */
  x: number = 0;
  y: number = CAMERA.LOOK_UP;

  /** Jumps straight to a target without smoothing (new run, teleport). */
  snapTo(playerX: number, playerY: number): void {
    this.x = playerX * CAMERA.SWAY;
    this.y = playerY + CAMERA.LOOK_UP;
  }

  /**
   * Smoothly follows the player.
   * @param playerVy Vertical velocity, for look-ahead.
   */
  update(dt: number, playerX: number, playerY: number, playerVy: number, mode: CameraMode): void {
    const lookAhead = clamp(playerVy * CAMERA.LOOK_AHEAD_PER_SPEED, 0, CAMERA.LOOK_AHEAD_MAX);
    const targetY = playerY + CAMERA.LOOK_UP + lookAhead;
    const rate = mode === 'rescue' ? CAMERA.FOLLOW_RESCUE_RATE : targetY > this.y ? CAMERA.FOLLOW_UP_RATE : CAMERA.FOLLOW_DOWN_RATE;
    this.y += (targetY - this.y) * damp(rate, dt);
    this.x += (playerX * CAMERA.SWAY - this.x) * damp(2, dt);
  }

  /** World y of the bottom / top screen edge given the visible height. */
  bottom(viewHeight: number): number {
    return this.y - viewHeight / 2;
  }
  top(viewHeight: number): number {
    return this.y + viewHeight / 2;
  }
}
