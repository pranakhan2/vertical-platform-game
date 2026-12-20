/**
 * Runtime behaviours of the built-in platform types (GDD §4).
 *
 * Each class implements `PlatformBehaviour`: it owns timers and offsets, and
 * exposes `solid` + `visual` for the World and skins. Behaviours know nothing
 * about rendering or the player; the World calls `onLand` / `onLeave`.
 *
 * To add a new behaviour, extend `BaseBehaviour` (or implement the interface
 * directly) and register a `PlatformTypeDefinition` in `builtins.ts`.
 */
import { PLATFORMS, PLAYER } from '../../config/tuning';
import { clamp01 } from '../../core/math';
import type { PlatformBehaviour, PlatformSpec, PlatformVisualState } from './types';

/** How fast the landing-impact pulse decays (units/s): 1 → 0 in ~0.25 s. */
const IMPACT_DECAY = 4;
/** Seconds for a respawned platform to fade back in. */
const RESPAWN_FADE_TIME = 0.4;
/** Opacity of a blinking platform while "off" (a ghost, so the rhythm stays readable). */
const BLINK_GHOST_OPACITY = 0.16;

/** Shared plumbing: visual state, impact pulse, broke flag. */
export abstract class BaseBehaviour implements PlatformBehaviour {
  offsetX = 0;
  offsetY = 0;
  solid = true;
  jumpSpeedMultiplier = 1;
  readonly visual: PlatformVisualState = { wobble: 0, opacity: 1, warning: 0, impact: 0, tilt: 0, hidden: false };
  protected broke = false;

  constructor(protected readonly spec: PlatformSpec) {}

  update(dt: number): void {
    this.visual.impact = Math.max(0, this.visual.impact - IMPACT_DECAY * dt);
  }

  onLand(): void {
    this.visual.impact = 1;
  }

  onLeave(): void {}

  consumeBrokeFlag(): boolean {
    const value = this.broke;
    this.broke = false;
    return value;
  }
}

/** Solid & checkpoint: just stands there. */
export class StaticBehaviour extends BaseBehaviour {}

/**
 * Bouncy: a trampoline. Landing gives a big squishy squash (visual), and any
 * jump taken from it is boosted by PLAYER.BOUNCE_SPEED_MULTIPLIER — the
 * preview arc shows the boosted path, so the player aims the shortcut.
 */
export class BouncyBehaviour extends BaseBehaviour {
  override jumpSpeedMultiplier: number = PLAYER.BOUNCE_SPEED_MULTIPLIER;

  override onLand(): void {
    super.onLand();
    // Extra-strong impact pulse reads as "boing".
    this.visual.impact = 1.6;
  }
}

/** Moving: slides left/right on a sine wave around its anchor. */
export class MovingBehaviour extends BaseBehaviour {
  private time: number;
  private readonly amplitude: number;
  private readonly speed: number;

  constructor(spec: PlatformSpec) {
    super(spec);
    this.amplitude = spec.params.moveAmplitude ?? PLATFORMS.MOVE_AMPLITUDE_MIN;
    this.speed = spec.params.moveSpeed ?? PLATFORMS.MOVE_SPEED_EASY;
    // Start part-way through the cycle so neighbouring movers aren't in lock-step.
    this.time = ((spec.params.phase ?? 0) * Math.PI * 2) / this.speed;
    this.offsetX = Math.sin(this.time * this.speed) * this.amplitude;
  }

  override update(dt: number): void {
    super.update(dt);
    this.time += dt;
    this.offsetX = Math.sin(this.time * this.speed) * this.amplitude;
  }
}

/**
 * Shared "break then respawn" cycle used by crumbling and falling platforms.
 * States: idle → triggered (countdown) → gone (respawn timer) → fading in → idle.
 */
abstract class BreakableBehaviour extends BaseBehaviour {
  protected state: 'idle' | 'triggered' | 'gone' | 'respawning' = 'idle';
  protected timer = 0;

  override onLand(): void {
    super.onLand();
    if (this.state === 'idle') {
      this.state = 'triggered';
      this.timer = 0;
    }
  }

  /** Enters the "gone" state. */
  protected breakNow(): void {
    this.state = 'gone';
    this.timer = 0;
    this.solid = false;
    this.broke = true;
  }

  /** Handles gone → respawning → idle. Returns true while not in those states. */
  protected updateRespawn(dt: number): boolean {
    if (this.state === 'gone') {
      this.timer += dt;
      if (this.timer >= PLATFORMS.RESPAWN_TIME) {
        this.state = 'respawning';
        this.timer = 0;
        this.resetPose();
        this.visual.hidden = false;
        this.visual.opacity = 0;
      }
      return false;
    }
    if (this.state === 'respawning') {
      this.timer += dt;
      this.visual.opacity = clamp01(this.timer / RESPAWN_FADE_TIME);
      if (this.timer >= RESPAWN_FADE_TIME) {
        this.state = 'idle';
        this.solid = true;
        this.visual.opacity = 1;
      }
      return false;
    }
    return true;
  }

  /** Restores offsets/tilt for a fresh respawn. */
  protected resetPose(): void {
    this.offsetY = 0;
    this.visual.tilt = 0;
    this.visual.wobble = 0;
  }
}

/** Crumbling: wobbles for CRUMBLE_DELAY after landing, then breaks; respawns later. */
export class CrumblingBehaviour extends BreakableBehaviour {
  override update(dt: number): void {
    super.update(dt);
    if (!this.updateRespawn(dt)) return;
    if (this.state === 'triggered') {
      this.timer += dt;
      // Wobble ramps up so the "about to go" moment is readable.
      this.visual.wobble = clamp01(0.35 + (this.timer / PLATFORMS.CRUMBLE_DELAY) * 0.65);
      if (this.timer >= PLATFORMS.CRUMBLE_DELAY) {
        this.breakNow();
        this.visual.hidden = true;
        this.visual.wobble = 0;
      }
    }
  }
}

/** Falling: a short grace period after landing, then drops away and tumbles; respawns later. */
export class FallingBehaviour extends BreakableBehaviour {
  private fallSpeed = 0;

  override update(dt: number): void {
    super.update(dt);
    if (this.state === 'gone') {
      // Keep animating the drop while invisible-ish, then wait for respawn.
      this.fallSpeed += PLATFORMS.FALL_GRAVITY * dt;
      this.offsetY -= this.fallSpeed * dt;
      this.visual.tilt += dt * 1.2;
      this.visual.opacity = clamp01(1 - this.timer / 0.9);
      this.visual.hidden = this.visual.opacity <= 0;
    }
    if (!this.updateRespawn(dt)) return;
    if (this.state === 'triggered') {
      this.timer += dt;
      // A little shiver during the grace period.
      this.visual.wobble = 0.4;
      if (this.timer >= PLATFORMS.FALL_DELAY) {
        this.breakNow();
        this.fallSpeed = 0;
        this.visual.wobble = 0;
      }
    }
  }

  protected override resetPose(): void {
    super.resetPose();
    this.fallSpeed = 0;
  }
}

/** Blinking: solid for part of a fixed cycle, a ghost for the rest; flickers before vanishing. */
export class BlinkingBehaviour extends BaseBehaviour {
  private time: number;
  private readonly period: number;

  constructor(spec: PlatformSpec) {
    super(spec);
    this.period = spec.params.blinkPeriod ?? PLATFORMS.BLINK_PERIOD;
    this.time = (spec.params.phase ?? 0) * this.period;
    this.apply();
  }

  override update(dt: number): void {
    super.update(dt);
    this.time += dt;
    this.apply();
  }

  /** Derives solid/opacity/warning from the position in the cycle. */
  private apply(): void {
    const t = this.time % this.period;
    const onTime = this.period * PLATFORMS.BLINK_ON_FRACTION;
    const fade = 0.15; // s, quick fade between states so it doesn't pop
    if (t < onTime) {
      this.solid = true;
      const untilOff = onTime - t;
      this.visual.warning = untilOff < PLATFORMS.BLINK_WARNING ? 1 - untilOff / PLATFORMS.BLINK_WARNING : 0;
      this.visual.opacity = Math.min(1, BLINK_GHOST_OPACITY + t / fade);
    } else {
      this.solid = false;
      this.visual.warning = 0;
      const sinceOff = t - onTime;
      this.visual.opacity = Math.max(BLINK_GHOST_OPACITY, 1 - sinceOff / fade);
    }
  }
}
