/**
 * Tiny spring helpers for the monster's secondary motion (ears, antennae,
 * tails, pompoms, balloons...). Used by MonsterRig and by costume animators.
 *
 * The model: an appendage on a moving body is a damped pendulum,
 *
 *     θ'' = −k·(θ − θ_rest) − c·θ' − a_body(t) / L
 *
 * where a_body is the body's acceleration. Integrating the last term over a
 * frame gives a velocity *kick* of −Δv_body / L. So instead of differentiating
 * velocity into a noisy acceleration we simply feed the change in body
 * velocity each frame (`Jiggle.kick`). That is frame-rate independent and
 * handles the instant velocity jumps of take-off and landing naturally: ears
 * flop, then wobble back with an underdamped overshoot.
 */
import type * as THREE from 'three';
import type { CostumeAnimator, MonsterMotionState, RigMotionState } from './types';

/** Largest integration step (s). Stiff springs go unstable with big dt; we sub-step. */
const MAX_STEP = 1 / 120;

/** A 1D damped spring (semi-implicit Euler, sub-stepped for stability). */
export class Spring {
  /** Current value. */
  value = 0;
  /** Current rate of change. */
  velocity = 0;

  /**
   * @param stiffness k (1/s²). √k is the natural angular frequency.
   * @param damping c (1/s). c < 2√k is underdamped (wobbly), which is what we want.
   */
  constructor(
    public stiffness: number,
    public damping: number,
  ) {}

  /** Advances the spring toward `target` by `dt` seconds and returns the new value. */
  step(target: number, dt: number): number {
    let remaining = Math.min(dt, 0.1);
    while (remaining > 1e-6) {
      const h = Math.min(remaining, MAX_STEP);
      const acceleration = (target - this.value) * this.stiffness - this.velocity * this.damping;
      this.velocity += acceleration * h;
      this.value += this.velocity * h;
      remaining -= h;
    }
    return this.value;
  }
}

/** Tuning for a `Jiggle`. */
export interface JiggleOptions {
  /** Spring stiffness (1/s²). Default 160 (≈2 Hz wobble). */
  stiffness?: number;
  /** Spring damping (1/s). Default 7. */
  damping?: number;
  /** Radians of bend per m/s change of body velocity (≈ 1/L). Default 0.06. */
  gain?: number;
  /** Max bend (rad) either way. Default 0.9. */
  limit?: number;
}

/**
 * A two-axis jiggle: bends an object about its local x (forward/back) and z
 * (sideways) axes in response to body velocity changes and squash, on top of
 * its rest rotation. Call `update` every frame.
 */
export class Jiggle {
  private readonly bendX: Spring;
  private readonly bendZ: Spring;
  private readonly restX: number;
  private readonly restZ: number;
  private readonly gain: number;
  private readonly limit: number;
  private lastVx = 0;
  private lastVy = 0;
  private lastSquashVelocity = 0;
  private primed = false;

  /**
   * @param object The part to bend (its current rotation is the rest pose).
   * @param splay Sign/strength of the outward bend on vertical kicks:
   *   +1 for a right-side ear, −1 for a left one, 0 for centred parts.
   */
  constructor(
    private readonly object: THREE.Object3D,
    private readonly splay = 0,
    options: JiggleOptions = {},
  ) {
    this.bendX = new Spring(options.stiffness ?? 160, options.damping ?? 7);
    this.bendZ = new Spring(options.stiffness ?? 160, options.damping ?? 7);
    this.gain = options.gain ?? 0.06;
    this.limit = options.limit ?? 0.9;
    this.restX = object.rotation.x;
    this.restZ = object.rotation.z;
  }

  /**
   * @param extraZ Additional sideways rest offset this frame (e.g. a tail wag).
   * @param extraX Additional forward/back rest offset this frame.
   */
  update(dt: number, motion: MonsterMotionState | RigMotionState, extraZ = 0, extraX = 0): void {
    const squashVelocity = 'squashVelocity' in motion ? motion.squashVelocity : 0;
    if (!this.primed) {
      this.lastVx = motion.vx;
      this.lastVy = motion.vy;
      this.lastSquashVelocity = squashVelocity;
      this.primed = true;
    }
    const dvx = motion.vx - this.lastVx;
    // The squash spring's velocity is the body top's vertical speed relative to the feet, so it adds to vy.
    const dvy = motion.vy - this.lastVy + (squashVelocity - this.lastSquashVelocity) * 0.5;
    this.lastVx = motion.vx;
    this.lastVy = motion.vy;
    this.lastSquashVelocity = squashVelocity;

    // Kicks (see file header): moving right bends the tip left (+z rotation tips toward −x);
    // a sudden upward speed-up pushes the tip down = outward for side parts, backward for centred ones.
    this.bendZ.velocity += (dvx - this.splay * dvy) * this.gain * 12;
    this.bendX.velocity += (this.splay === 0 ? -dvy : 0) * this.gain * 12;
    const z = this.bendZ.step(0, dt);
    const x = this.bendX.step(0, dt);
    const clampBend = (v: number) => Math.max(-this.limit, Math.min(this.limit, v));
    this.object.rotation.z = this.restZ + clampBend(z) + extraZ;
    this.object.rotation.x = this.restX + clampBend(x) + extraX;
  }
}

/**
 * Convenience for costumes: makes a part bounce with the body.
 *
 *   build(ctx) { const pom = ...; return jiggleAnimator(pomPivot, 0, { stiffness: 120 }); }
 */
export function jiggleAnimator(object: THREE.Object3D, splay = 0, options?: JiggleOptions): CostumeAnimator {
  const jiggle = new Jiggle(object, splay, options);
  return { update: (dt, motion) => jiggle.update(dt, motion) };
}

/** Runs several costume animators as one. */
export function combineAnimators(...animators: Array<CostumeAnimator | void>): CostumeAnimator {
  const list = animators.filter((a): a is CostumeAnimator => !!a);
  return { update: (dt, motion) => list.forEach((a) => a.update(dt, motion)) };
}
