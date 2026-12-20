/**
 * Input: slingshot pull-back-to-jump (touch or mouse drag) with a keyboard fallback.
 *
 * The Input layer only *describes intent*; it never moves the player.
 *  - `aim` is the live aiming state while a finger / mouse button / Space is held.
 *    The game uses it for the trajectory preview and the crouch pose.
 *  - When the gesture ends with a valid aim, a `LaunchRequest` is queued.
 *    The game consumes it in its fixed-step update (`consumeLaunch`), which
 *    also implements the jump buffer in simulation time.
 *
 * Gestures (GDD §3):
 *  - Slingshot / bow-and-arrow: press anywhere (not on UI buttons) and pull
 *    BACK, away from where you want to go. The monster launches in the
 *    opposite direction of the drag (pull down-left → jump up-right), so the
 *    finger never covers the target. The pull's length is the power; release
 *    to jump. Dragging upward past the start point (which would launch
 *    downward) cancels. The drag is relative: it can start anywhere.
 *    The maths lives in JumpPhysics.aimFromSwipe.
 *  - Keyboard: hold Left/Right (A/D) to tilt the aim, hold Space (or W/Up) to
 *    charge, release to jump. Escape/P toggles pause.
 */
import { PLAYER, SWIPE } from '../config/tuning';
import { aimFromSwipe, type LaunchAim } from '../player/JumpPhysics';
import { clamp } from './math';

/** Which device produced the aim. */
export type AimSource = 'pointer' | 'keyboard';

/** Live aiming state. */
export interface AimState extends LaunchAim {
  /** True while a gesture is in progress. */
  active: boolean;
  /** True when releasing now would launch a jump. */
  valid: boolean;
  source: AimSource;
  /**
   * Screen-space geometry of the current pointer pull, in CSS pixels
   * (clientX/Y). Meaningful only while `active && source === 'pointer'`;
   * used by the pull-back indicator (fx/PullIndicator).
   */
  pull: PullGeometry;
}

/** Where a slingshot pull started and where the finger is now (CSS pixels). */
export interface PullGeometry {
  startX: number;
  startY: number;
  x: number;
  y: number;
}

/** A completed gesture waiting to be turned into a jump. */
export interface LaunchRequest extends LaunchAim {
  source: AimSource;
}

/** Elements matching this selector receive clicks normally instead of starting a pull. */
const UI_SELECTOR = 'button, a, input, select, [data-ui-interactive]';

const JUMP_KEYS = new Set(['Space', 'KeyW', 'ArrowUp']);
const LEFT_KEYS = new Set(['KeyA', 'ArrowLeft']);
const RIGHT_KEYS = new Set(['KeyD', 'ArrowRight']);
const PAUSE_KEYS = new Set(['Escape', 'KeyP']);

export class Input {
  /** Live aim (read-only for consumers). */
  readonly aim: AimState = {
    active: false,
    valid: false,
    angle: 0,
    power: 0,
    source: 'pointer',
    pull: { startX: 0, startY: 0, x: 0, y: 0 },
  };
  /** Called when the pause key is pressed. */
  onPauseKey: (() => void) | null = null;
  /** When false, gestures are ignored (title screen, menus). */
  enabled = true;

  private readonly queue: LaunchRequest[] = [];
  private pointerId: number | null = null;
  private startX = 0;
  private startY = 0;
  private readonly keysDown = new Set<string>();
  private keyCharging = false;
  private keyChargeTime = 0;
  /** Keyboard aim angle persists between jumps so repeated jumps are easy. */
  private keyAngle = 0;
  private readonly cleanup: Array<() => void> = [];

  /** @param target Element receiving pointer events (usually the full-screen game container). */
  constructor(target: HTMLElement) {
    this.listen(target, 'pointerdown', (e) => this.onPointerDown(e as PointerEvent));
    this.listen(window, 'pointermove', (e) => this.onPointerMove(e as PointerEvent));
    this.listen(window, 'pointerup', (e) => this.onPointerUp(e as PointerEvent, false));
    this.listen(window, 'pointercancel', (e) => this.onPointerUp(e as PointerEvent, true));
    this.listen(window, 'keydown', (e) => this.onKeyDown(e as KeyboardEvent));
    this.listen(window, 'keyup', (e) => this.onKeyUp(e as KeyboardEvent));
    this.listen(window, 'blur', () => this.cancel());
    // Stop the page from scrolling / zooming while dragging on mobile.
    target.style.touchAction = 'none';
  }

  /** Takes the oldest pending launch, if any. */
  consumeLaunch(): LaunchRequest | null {
    return this.queue.shift() ?? null;
  }

  /** Drops pending launches and any gesture in progress (e.g. on pause or rescue). */
  cancel(): void {
    this.queue.length = 0;
    this.pointerId = null;
    this.keyCharging = false;
    this.keyChargeTime = 0;
    this.aim.active = false;
    this.aim.valid = false;
    this.aim.power = 0;
  }

  /** Queues a launch programmatically (debug hook / automated tests). */
  injectLaunch(aim: LaunchAim): void {
    this.queue.push({ angle: aim.angle, power: aim.power, source: 'pointer' });
  }

  /** Advances keyboard aiming/charging. Call once per rendered frame. */
  update(dt: number): void {
    const left = [...LEFT_KEYS].some((k) => this.keysDown.has(k));
    const right = [...RIGHT_KEYS].some((k) => this.keysDown.has(k));
    const tilt = (right ? 1 : 0) - (left ? 1 : 0);
    if (tilt !== 0) {
      this.keyAngle = clamp(this.keyAngle + tilt * SWIPE.KEY_AIM_SPEED * dt, -PLAYER.MAX_LAUNCH_ANGLE, PLAYER.MAX_LAUNCH_ANGLE);
    }
    if (this.keyCharging) {
      this.keyChargeTime += dt;
      this.aim.angle = this.keyAngle;
      this.aim.power = Math.min(1, this.keyChargeTime / SWIPE.KEY_CHARGE_TIME);
      this.aim.valid = true;
    }
  }

  /** Removes all listeners. */
  dispose(): void {
    for (const off of this.cleanup) off();
    this.cleanup.length = 0;
  }

  /* ---------------------------------------------------------------------- */

  private listen(target: EventTarget, type: string, handler: (e: Event) => void): void {
    target.addEventListener(type, handler, { passive: false });
    this.cleanup.push(() => target.removeEventListener(type, handler));
  }

  private shortSide(): number {
    return Math.max(1, Math.min(window.innerWidth, window.innerHeight));
  }

  private onPointerDown(e: PointerEvent): void {
    if (!this.enabled || this.pointerId !== null) return;
    if (e.button !== undefined && e.button > 0) return; // left mouse / touch / pen only
    if ((e.target as Element | null)?.closest?.(UI_SELECTOR)) return;
    e.preventDefault();
    this.pointerId = e.pointerId;
    this.startX = e.clientX;
    this.startY = e.clientY;
    Object.assign(this.aim, { active: true, valid: false, angle: 0, power: 0, source: 'pointer' as const });
    Object.assign(this.aim.pull, { startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY });
  }

  private onPointerMove(e: PointerEvent): void {
    if (e.pointerId !== this.pointerId) return;
    this.aim.pull.x = e.clientX;
    this.aim.pull.y = e.clientY;
    // Slingshot: aimFromSwipe launches opposite to this drag vector.
    const aim = aimFromSwipe(e.clientX - this.startX, e.clientY - this.startY, this.shortSide());
    this.aim.angle = aim.angle;
    this.aim.power = aim.power;
    this.aim.valid = aim.valid;
  }

  private onPointerUp(e: PointerEvent, cancelled: boolean): void {
    if (e.pointerId !== this.pointerId) return;
    this.onPointerMove(e);
    this.pointerId = null;
    this.finishGesture(!cancelled && this.aim.valid);
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (PAUSE_KEYS.has(e.code)) {
      if (!e.repeat) this.onPauseKey?.();
      return;
    }
    if (!this.enabled) return;
    if (JUMP_KEYS.has(e.code) || LEFT_KEYS.has(e.code) || RIGHT_KEYS.has(e.code)) e.preventDefault();
    this.keysDown.add(e.code);
    if (JUMP_KEYS.has(e.code) && !e.repeat && !this.keyCharging && this.pointerId === null) {
      this.keyCharging = true;
      this.keyChargeTime = 0;
      Object.assign(this.aim, { active: true, valid: true, angle: this.keyAngle, power: 0, source: 'keyboard' as const });
    }
  }

  private onKeyUp(e: KeyboardEvent): void {
    this.keysDown.delete(e.code);
    if (JUMP_KEYS.has(e.code) && this.keyCharging) {
      this.keyCharging = false;
      this.finishGesture(this.enabled);
    }
  }

  /** Ends the current gesture, queueing a launch when `launch` is true. */
  private finishGesture(launch: boolean): void {
    if (launch) this.queue.push({ angle: this.aim.angle, power: this.aim.power, source: this.aim.source });
    this.aim.active = false;
    this.aim.valid = false;
  }
}
