/**
 * Pure jump maths for the slingshot (pull-back-to-jump) mechanic.
 *
 * One module owns "how a launch flies" so that three different consumers
 * agree exactly:
 *   1. PlayerController integrates the real jump each physics step,
 *   2. TrajectoryPreview draws the dashed aim path while the player drags,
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
 * @param out Optional vector to write into (the per-frame aim preview avoids allocating).
 */
export function launchVelocity(
  aim: LaunchAim,
  speedMultiplier = 1,
  params: JumpParams = DEFAULT_JUMP_PARAMS,
  out: Vec2 = { x: 0, y: 0 },
): Vec2 {
  const angle = degToRad(clamp(aim.angle, -params.maxLaunchAngle, params.maxLaunchAngle));
  const speed = launchSpeed(aim.power, params) * speedMultiplier;
  out.x = Math.sin(angle) * speed;
  out.y = Math.cos(angle) * speed;
  return out;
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
 * @param out Optional vector to write into, so per-frame callers (the aim
 *   preview) can avoid allocating; a new one is returned when omitted.
 */
export function positionAt(velocity: Vec2, t: number, params: JumpParams = DEFAULT_JUMP_PARAMS, out: Vec2 = { x: 0, y: 0 }): Vec2 {
  out.x = velocity.x * t;
  const gUp = params.gravity;
  const gDown = gUp * params.fallGravityMultiplier;
  if (velocity.y <= 0) {
    out.y = velocity.y * t - 0.5 * gDown * t * t;
    return out;
  }
  const timeToApex = velocity.y / gUp;
  if (t <= timeToApex) {
    out.y = velocity.y * t - 0.5 * gUp * t * t;
    return out;
  }
  const apex = (velocity.y * velocity.y) / (2 * gUp);
  const fallTime = t - timeToApex;
  out.y = apex - 0.5 * gDown * fallTime * fallTime;
  return out;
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

/** One dash of the aim preview, relative to the launch point. */
export interface ArcDash {
  /** Centre of the dash (m). */
  x: number;
  y: number;
  /** Unit tangent of the arc at the dash (direction of travel). */
  dirX: number;
  dirY: number;
  /** Arc length from the launch point to the dash centre, as a fraction of the previewed length (0..1). */
  along: number;
}

/** Options for {@link layoutArcDashes}. All distances are arc lengths in metres. */
export interface ArcDashLayout {
  /** Fraction of the flight time (until the arc falls back to launch height) to cover. */
  fraction: number;
  /** Distance between consecutive dash centres. */
  spacing: number;
  /** No dash centre is placed closer to the launch point than this (keeps the monster clear). */
  startOffset: number;
  /** Extra shift along the arc in [0, spacing): animating it makes the dashes "march". */
  phase: number;
  /** Straight segments used to approximate the curve when measuring its length. */
  samples: number;
}

/** Fallback flight time (s) if the landing time cannot be solved (never for upward launches). */
const FALLBACK_FLIGHT_TIME = 0.5;
/* Scratch vectors: layoutArcDashes runs every frame while aiming and must not allocate. */
const scratchA: Vec2 = { x: 0, y: 0 };
const scratchB: Vec2 = { x: 0, y: 0 };

/**
 * Lays out evenly spaced dashes along the first `fraction` of a launch's arc,
 * writing into the preallocated `out` array (its length caps the dash count).
 * Returns how many entries were written.
 *
 * Why arc length rather than time: equal time steps bunch up near the apex
 * (where the monster is slowest) and spread out on fast launches, so dashes
 * would overlap or leave big holes. The curve is approximated by `samples`
 * chords — plenty at this scale — measured once for the total length (needed
 * for the fade), then walked again to drop a dash every `spacing` metres.
 */
export function layoutArcDashes(
  velocity: Vec2,
  layout: ArcDashLayout,
  out: ArcDash[],
  params: JumpParams = DEFAULT_JUMP_PARAMS,
): number {
  const duration = (descendingTimeAtHeight(velocity, 0, params) ?? FALLBACK_FLIGHT_TIME) * layout.fraction;
  const steps = Math.max(1, layout.samples);

  // Pass 1: total previewed length.
  let total = 0;
  positionAt(velocity, 0, params, scratchA);
  for (let i = 1; i <= steps; i++) {
    positionAt(velocity, (i / steps) * duration, params, scratchB);
    total += Math.hypot(scratchB.x - scratchA.x, scratchB.y - scratchA.y);
    scratchA.x = scratchB.x;
    scratchA.y = scratchB.y;
  }
  if (total <= 0 || out.length === 0) return 0;

  // Pass 2: walk the chords, emitting a dash whenever the next target length is reached.
  let count = 0;
  let target = layout.startOffset + layout.phase;
  let travelled = 0;
  positionAt(velocity, 0, params, scratchA);
  for (let i = 1; i <= steps && count < out.length; i++) {
    positionAt(velocity, (i / steps) * duration, params, scratchB);
    const dx = scratchB.x - scratchA.x;
    const dy = scratchB.y - scratchA.y;
    const chord = Math.hypot(dx, dy);
    while (chord > 0 && target <= travelled + chord && target <= total && count < out.length) {
      const k = (target - travelled) / chord;
      const dash = out[count++]!;
      dash.x = scratchA.x + dx * k;
      dash.y = scratchA.y + dy * k;
      dash.dirX = dx / chord;
      dash.dirY = dy / chord;
      dash.along = target / total;
      target += layout.spacing;
    }
    travelled += chord;
    scratchA.x = scratchB.x;
    scratchA.y = scratchB.y;
  }
  return count;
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
