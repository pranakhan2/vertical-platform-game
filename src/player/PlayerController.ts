/**
 * PlayerController — the monster's physics for slingshot pull-to-jump (GDD §3).
 *
 * Rules:
 *  - The monster never walks. Standing on a platform it stays put and rides
 *    along with moving platforms.
 *  - A launch request (from a released pull) jumps immediately when
 *    standing (or within coyote time after the platform vanished); otherwise
 *    it is buffered for PLAYER.JUMP_BUFFER seconds and fires on touchdown.
 *  - In the air: pure ballistic arc (JumpPhysics), no steering, horizontal
 *    screen wrap, one-way platform landings.
 *
 * The controller reports what happened in a `PlayerStepResult`; the Game
 * turns that into events, FX and scoring.
 */
import { PLAYER } from '../config/tuning';
import { wrapX } from '../core/math';
import type { PlatformTypeId } from '../core/types';
import type { LaunchRequest } from '../core/Input';
import type { PlatformEntity } from '../world/PlatformEntity';
import type { World } from '../world/World';
import { integrateVerticalVelocity, launchVelocity, type LaunchAim } from './JumpPhysics';

/** A jump that happened this step. */
export interface JumpInfo extends LaunchAim {
  x: number;
  y: number;
  fromPlatformType: PlatformTypeId | null;
  bounced: boolean;
}

/** A landing that happened this step. */
export interface LandingInfo {
  platform: PlatformEntity;
  /** Feet x relative to the platform centre at touchdown (m). */
  offset: number;
  impactSpeed: number;
  isNewPlatform: boolean;
}

/** Everything notable from one physics step. */
export interface PlayerStepResult {
  jump: JumpInfo | null;
  landing: LandingInfo | null;
  /** True when the platform disappeared from under the monster. */
  lostFooting: boolean;
}

export class PlayerController {
  /** Feet position (m). */
  x = 0;
  y = 0;
  /** Velocity (m/s). */
  vx = 0;
  vy = 0;
  grounded = false;
  /** Id of the platform stood on (when grounded). */
  groundId: number | null = null;
  /** Id of the platform the last jump started from. */
  private jumpedFromId: number | null = null;
  private coyoteTimer = 0;
  private buffered: { request: LaunchRequest; timeLeft: number } | null = null;

  /** Places the monster standing on a platform (spawn, rescue, teleport). */
  placeOn(platform: PlatformEntity): void {
    this.x = platform.x;
    this.y = platform.y;
    this.vx = 0;
    this.vy = 0;
    this.grounded = true;
    this.groundId = platform.spec.id;
    this.jumpedFromId = platform.spec.id;
    this.coyoteTimer = 0;
    this.buffered = null;
  }

  /** Puts the monster at a point in mid-air (used by the rescue bubble). */
  placeInAir(x: number, y: number): void {
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.grounded = false;
    this.groundId = null;
    this.coyoteTimer = 0;
  }

  /** True when a jump request would launch right now. */
  get canJump(): boolean {
    return this.grounded || this.coyoteTimer > 0;
  }

  /** Launch-speed multiplier the next jump would get (bouncy platforms), for the preview. */
  jumpMultiplier(world: World): number {
    if (!this.grounded || this.groundId === null) return 1;
    return world.getPlatform(this.groundId)?.behaviour.jumpSpeedMultiplier ?? 1;
  }

  /**
   * Advances one fixed step.
   * @param request A newly released pull this step, if any.
   */
  step(dt: number, world: World, request: LaunchRequest | null): PlayerStepResult {
    const result: PlayerStepResult = { jump: null, landing: null, lostFooting: false };

    // 1. Stay glued to (and ride along with) the platform we stand on.
    if (this.grounded) {
      const platform = this.groundId !== null ? world.getPlatform(this.groundId) : undefined;
      if (!platform || !platform.solid) {
        platform?.behaviour.onLeave();
        this.grounded = false;
        this.groundId = null;
        this.coyoteTimer = PLAYER.COYOTE_TIME;
        this.vx = 0;
        this.vy = 0;
        result.lostFooting = true;
      } else {
        this.x = wrapX(this.x + platform.deltaX);
        this.y = platform.y;
      }
    } else if (this.coyoteTimer > 0) {
      this.coyoteTimer -= dt;
    }

    // 2. Jump now, or buffer the request until touchdown.
    if (request) this.buffered = { request, timeLeft: PLAYER.JUMP_BUFFER };
    if (this.buffered) {
      if (this.canJump) {
        result.jump = this.launch(this.buffered.request, world);
        this.buffered = null;
      } else {
        this.buffered.timeLeft -= dt;
        if (this.buffered.timeLeft <= 0) this.buffered = null;
      }
    }

    // 3. Ballistic flight with one-way landings.
    if (!this.grounded) {
      const previousY = this.y;
      this.vy = integrateVerticalVelocity(this.vy, dt);
      this.x = wrapX(this.x + this.vx * dt);
      this.y += this.vy * dt;
      if (this.vy <= 0) {
        const hit = world.findLanding(this.x, previousY, this.y, PLAYER.FOOT_HALF_WIDTH);
        if (hit) result.landing = this.land(hit.platform, hit.y);
      }
      // A buffered pull fires on the same step we touch down.
      if (result.landing && this.buffered) {
        result.jump = this.launch(this.buffered.request, world);
        this.buffered = null;
      }
    }
    return result;
  }

  private launch(request: LaunchRequest, world: World): JumpInfo {
    const platform = this.grounded && this.groundId !== null ? world.getPlatform(this.groundId) : undefined;
    const multiplier = platform?.behaviour.jumpSpeedMultiplier ?? 1;
    const velocity = launchVelocity(request, multiplier);
    platform?.behaviour.onLeave();
    this.vx = velocity.x;
    this.vy = velocity.y;
    this.jumpedFromId = this.groundId;
    this.grounded = false;
    this.groundId = null;
    this.coyoteTimer = 0;
    return {
      angle: request.angle,
      power: request.power,
      x: this.x,
      y: this.y,
      fromPlatformType: platform?.spec.typeId ?? null,
      bounced: multiplier > 1,
    };
  }

  private land(platform: PlatformEntity, surfaceY: number): LandingInfo {
    const impactSpeed = -this.vy;
    this.y = surfaceY;
    this.vx = 0;
    this.vy = 0;
    this.grounded = true;
    this.groundId = platform.spec.id;
    platform.behaviour.onLand();
    return {
      platform,
      offset: this.x - platform.x,
      impactSpeed,
      isNewPlatform: platform.spec.id !== this.jumpedFromId,
    };
  }
}
