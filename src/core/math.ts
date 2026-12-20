/**
 * Small math helpers shared by gameplay and rendering code.
 *
 * Pure functions only; no three.js dependency so they can be unit tested and
 * used in the level generator.
 */
import { WORLD } from '../config/tuning';

/** Clamps `value` into [min, max]. */
export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

/** Clamps into [0, 1]. */
export function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

/** Linear interpolation from a to b by t (unclamped). */
export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Inverse lerp: where `value` lies between a and b, as 0..1 (unclamped). */
export function inverseLerp(a: number, b: number, value: number): number {
  return a === b ? 0 : (value - a) / (b - a);
}

/** Hermite smoothstep: 0 below edge0, 1 above edge1, smooth in between. */
export function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = clamp01(inverseLerp(edge0, edge1, value));
  return t * t * (3 - 2 * t);
}

/**
 * Frame-rate independent exponential smoothing factor.
 * `current += (target - current) * damp(rate, dt)` approaches the target at
 * the same speed no matter how dt is sliced. `rate` is in 1/s.
 */
export function damp(rate: number, dt: number): number {
  return 1 - Math.exp(-rate * dt);
}

/** Converts degrees to radians. */
export function degToRad(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/** Converts radians to degrees. */
export function radToDeg(radians: number): number {
  return (radians * 180) / Math.PI;
}

/**
 * Wraps an x coordinate into the play column [-W/2, W/2).
 * Used for the horizontal screen wrap of the player.
 */
export function wrapX(x: number, columnWidth: number = WORLD.COLUMN_WIDTH): number {
  const half = columnWidth / 2;
  const shifted = (((x + half) % columnWidth) + columnWidth) % columnWidth;
  return shifted - half;
}

/**
 * Shortest signed horizontal offset from `fromX` to `toX`, taking the
 * screen wrap into account. Result is in [-W/2, W/2).
 * Example (W = 9): from 4 to -4 is +1 (through the right edge), not -8.
 */
export function wrappedDeltaX(fromX: number, toX: number, columnWidth: number = WORLD.COLUMN_WIDTH): number {
  return wrapX(toX - fromX, columnWidth);
}
