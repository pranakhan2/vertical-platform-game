/**
 * Pure jump maths for the slingshot (pull-back-to-jump) mechanic.
 *
 * One module owns "how a launch flies" so that three different consumers
 * agree exactly:
 *   1. PlayerController integrates the real jump each physics step,
 *   2. TrajectoryPreview draws the dotted aim arc while the player drags,
 *   3. LevelGenerator proves each platform is reachable (the "launch envelope").
 *
 * No three.js here; everything is plain numbers so it is unit-testable.
 *
 * Conventions: angle in degrees from vertical (0 = straight up, + = right),
 * power in [0, 1].
 */
import { PLAYER, SWIPE } from '../config/tuning';
import { clamp, clamp01, degToRad, radToDeg } from '../core/math';
import type { Vec2 } from '../core/types';

/** A launch request: where to aim and how hard. */
export interface LaunchAim {
  /** Degrees from vertical, + = right. Clamped to ±PLAYER.MAX_LAUNCH_ANGLE. */
  angle: number;
  /** 0..1 */
  power: number;
}

/** Physics constants the maths needs; defaults come from tuning. Injectable for tests. */
export interface JumpParams {
  gravity: number;
  fallGravityMultiplier: number;
  maxFallSpeed: number;
  minLaunchSpeed: number;
  maxLaunchSpeed: number;
  powerCurve: number;
  maxLaunchAngle: number;
}

/** The live tuning as JumpParams. */
export const DEFAULT_JUMP_PARAMS: JumpParams = {
  gravity: PLAYER.GRAVITY,
  fallGravityMultiplier: PLAYER.FALL_GRAVITY_MULTIPLIER,
  maxFallSpeed: PLAYER.MAX_FALL_SPEED,
  minLaunchSpeed: PLAYER.MIN_LAUNCH_SPEED,
  maxLaunchSpeed: PLAYER.MAX_LAUNCH_SPEED,
  powerCurve: PLAYER.POWER_CURVE,
  maxLaunchAngle: PLAYER.MAX_LAUNCH_ANGLE,
};

/** Maps power 0..1 to launch speed (m/s), applying the power curve. */
export function launchSpeed(power: number, params: JumpParams = DEFAULT_JUMP_PARAMS): number {
  const shaped = Math.pow(clamp01(power), params.powerCurve);
  return params.minLaunchSpeed + (params.maxLaunchSpeed - params.minLaunchSpeed) * shaped;
}

/**
 * Initial velocity vector for an aim.
 * @param speedMultiplier e.g. PLAYER.BOUNCE_SPEED_MULTIPLIER when jumping off a trampoline.
 */
export function launchVelocity(aim: LaunchAim, speedMultiplier = 1, params: JumpParams = DEFAULT_JUMP_PARAMS): Vec2 {
  const angle = degToRad(clamp(aim.angle, -params.maxLaunchAngle, params.maxLaunchAngle));
  const speed = launchSpeed(aim.power, params) * speedMultiplier;
  return { x: Math.sin(angle) * speed, y: Math.cos(angle) * speed };
}

/** Gravity (positive, m/s²) to apply for a given vertical velocity. */
export function gravityFor(vy: number, params: JumpParams = DEFAULT_JUMP_PARAMS): number {
  return vy > 0 ? params.gravity : params.gravity * params.fallGravityMultiplier;
}

/**
 * Advances vertical velocity by one step. Shared by the controller and the
 * preview so they integrate identically.
 */
export function integrateVerticalVelocity(vy: number, dt: number, params: JumpParams = DEFAULT_JUMP_PARAMS): number {
  return Math.max(vy - gravityFor(vy, params) * dt, -params.maxFallSpeed);
}

/**
 * Closed-form position after `t` seconds of flight (ignoring terminal velocity,
 * which only matters for long falls). Handles the rise/fall gravity split.
 */
export function positionAt(velocity: Vec2, t: number, params: JumpParams = DEFAULT_JUMP_PARAMS): Vec2 {
  const x = velocity.x * t;
  const gUp = params.gravity;
  if (velocity.y <= 0) {
    const gDown = gUp * params.fallGravityMultiplier;
    return { x, y: velocity.y * t - 0.5 * gDown * t * t };
  }
  const timeToApex = velocity.y / gUp;
  if (t <= timeToApex) return { x, y: velocity.y * t - 0.5 * gUp * t * t };
  const apex = (velocity.y * velocity.y) / (2 * gUp);
  const fallTime = t - timeToApex;
  const gDown = gUp * params.fallGravityMultiplier;
  return { x, y: apex - 0.5 * gDown * fallTime * fallTime };
}

/** Height of the apex above the launch point (m). */
export function apexHeight(velocity: Vec2, params: JumpParams = DEFAULT_JUMP_PARAMS): number {
  return velocity.y > 0 ? (velocity.y * velocity.y) / (2 * params.gravity) : 0;
}

/**
 * Time (s) at which the arc, on its way DOWN, passes height `dy` relative to
 * the launch point. Returns null if the apex never reaches `dy`.
 */
export function descendingTimeAtHeight(velocity: Vec2, dy: number, params: JumpParams = DEFAULT_JUMP_PARAMS): number | null {
  const apex = apexHeight(velocity, params);
  if (apex < dy) return null;
  const timeToApex = Math.max(0, velocity.y) / params.gravity;
  const gDown = params.gravity * params.fallGravityMultiplier;
  return timeToApex + Math.sqrt((2 * (apex - dy)) / gDown);
}

/**
 * Samples the first `fraction` of the flight (until the arc returns to launch
 * height) into `count` evenly spaced points, relative to the launch point.
 * Used by the trajectory preview.
 */
export function sampleArc(velocity: Vec2, count: number, fraction: number, params: JumpParams = DEFAULT_JUMP_PARAMS): Vec2[] {
  const flightTime = descendingTimeAtHeight(velocity, 0, params) ?? 0.5;
  const points: Vec2[] = [];
  for (let i = 1; i <= count; i++) {
    const t = (i / count) * flightTime * fraction;
    points.push(positionAt(velocity, t, params));
  }
  return points;
}

/**
 * The launch envelope: the furthest horizontal distance (m) at which the
 * player can land on a platform `dy` metres above (negative = below), using
 * at most `maxPower` and `maxAngle`, while the apex clears the platform by at
 * least `apexClearance` (one-way platforms are only landable from above).
 *
 * Because the landing distance varies continuously from 0 (straight up) to
 * this maximum as the angle sweeps, ANY horizontal distance in [0, result] is
 * reachable — that is the property the level generator relies on.
 *
 * Returns 0 when the height is unreachable even straight up.
 */
export function maxHorizontalReach(
  dy: number,
  maxPower: number,
  maxAngle: number,
  apexClearance: number,
  params: JumpParams = DEFAULT_JUMP_PARAMS,
): number {
  const speed = launchSpeed(maxPower, params);
  let best = 0;
  // 0.5° steps are plenty precise for level design purposes.
  for (let angle = 0; angle <= maxAngle + 1e-6; angle += 0.5) {
    const rad = degToRad(angle);
    const velocity = { x: Math.sin(rad) * speed, y: Math.cos(rad) * speed };
    if (apexHeight(velocity, params) < dy + apexClearance) continue;
    const t = descendingTimeAtHeight(velocity, dy, params);
    if (t === null) continue;
    best = Math.max(best, velocity.x * t);
  }
  return best;
}

/** Result of interpreting a drag gesture. */
export interface SwipeAim extends LaunchAim {
  /** False when the drag is too short or would launch downward: no jump. */
  valid: boolean;
}

/**
 * Converts a slingshot pull (drag vector in screen pixels) into an aim.
 *
 * @param dragX Pixels the finger moved to the RIGHT since pointer-down.
 * @param dragY Pixels the finger moved DOWN since pointer-down (screen convention).
 * @param shortSide The shorter screen dimension in pixels; pull lengths scale with it.
 *
 * Slingshot / bow-and-arrow control: the player pulls BACK, away from the
 * target, and the monster launches in the OPPOSITE direction of the drag
 * (pull down-left → jump up-right). This keeps the finger below and behind
 * the monster so it never covers where the jump is going. The launch angle is
 * clamped into the upward cone; if the launch direction would point more than
 * SWIPE.CANCEL_ANGLE away from straight up (i.e. the player dragged UPWARD)
 * the aim is cancelled. The pull's length maps to power.
 */
export function aimFromSwipe(dragX: number, dragY: number, shortSide: number, params: JumpParams = DEFAULT_JUMP_PARAMS): SwipeAim {
  const length = Math.hypot(dragX, dragY);
  const deadzone = SWIPE.DEADZONE_FRACTION * shortSide;
  const fullPower = SWIPE.FULL_POWER_FRACTION * shortSide;
  // Launch vector = negated drag. In world terms "up" is -screenY, so the
  // launch's upward component is -(-dragY) = dragY, and its rightward
  // component is -dragX. atan2(right, up): 0 = up, +90 = right, ±180 = down.
  const rawAngle = radToDeg(Math.atan2(-dragX, dragY));
  const angle = clamp(rawAngle, -params.maxLaunchAngle, params.maxLaunchAngle);
  const power = clamp01((length - deadzone) / (fullPower - deadzone));
  const valid = length >= deadzone && Math.abs(rawAngle) <= SWIPE.CANCEL_ANGLE;
  return { angle, power, valid };
}
