/**
 * One live platform in the scene: spec (data) + behaviour (logic) + skin (looks).
 *
 * The entity is the only place where behaviour state is turned into visuals:
 * it positions the skin at anchor + offset and applies the generic tells
 * every skin gets for free (wobble, fade, landing squash, tilt).
 */
import type * as THREE from 'three';
import { setGroupOpacity } from '../render/fade';
import type { PlatformSkin } from '../biomes/types';
import type { PlatformBehaviour, PlatformSpec } from './platforms/types';

/** How strongly a landing squashes the platform (fraction of height). */
const LANDING_SQUASH = 0.12;
/** Wobble amplitude: rotation (rad) and horizontal jitter (m) at wobble = 1. */
const WOBBLE_ROTATION = 0.07;
const WOBBLE_JITTER = 0.05;
/** Wobble frequency (rad/s). */
const WOBBLE_FREQUENCY = 38;

export class PlatformEntity {
  /** Current centre x / top y (anchor + behaviour offset). */
  x: number;
  y: number;
  /** Position change during the last update (used to carry the player along). */
  deltaX = 0;
  deltaY = 0;
  private time = 0;
  private lastOpacity = -1;

  constructor(
    readonly spec: PlatformSpec,
    readonly behaviour: PlatformBehaviour,
    readonly skin: PlatformSkin,
    parent: THREE.Object3D,
  ) {
    this.x = spec.x + behaviour.offsetX;
    this.y = spec.y + behaviour.offsetY;
    parent.add(skin.root);
    this.syncVisual(0);
  }

  /** Half the platform width (m). */
  get halfWidth(): number {
    return this.spec.width / 2;
  }

  /** Can it be landed on right now? */
  get solid(): boolean {
    return this.behaviour.solid;
  }

  /** Advances behaviour and visuals. */
  update(dt: number): void {
    this.time += dt;
    const oldX = this.x;
    const oldY = this.y;
    this.behaviour.update(dt);
    this.x = this.spec.x + this.behaviour.offsetX;
    this.y = this.spec.y + this.behaviour.offsetY;
    this.deltaX = this.x - oldX;
    this.deltaY = this.y - oldY;
    this.syncVisual(dt);
  }

  /** Applies behaviour visual state to the skin root. */
  private syncVisual(dt: number): void {
    const visual = this.behaviour.visual;
    const root = this.skin.root;
    const wobble = visual.wobble * Math.sin(this.time * WOBBLE_FREQUENCY);
    root.position.set(this.x + wobble * WOBBLE_JITTER, this.y, 0);
    root.rotation.z = wobble * WOBBLE_ROTATION + visual.tilt;

    // A quick squash on landing; width grows slightly so volume feels preserved.
    const squash = visual.impact * LANDING_SQUASH;
    root.scale.set(1 + squash * 0.4, 1 - squash, 1);

    // Warning flicker: rapid opacity dip while `warning` is high.
    const flicker = visual.warning > 0 ? 1 - visual.warning * 0.5 * (0.5 + 0.5 * Math.sin(this.time * 40)) : 1;
    const opacity = visual.hidden ? 0 : visual.opacity * flicker;
    // Only touch materials when the value actually changes (cheap for static platforms).
    if (Math.abs(opacity - this.lastOpacity) > 0.003) {
      setGroupOpacity(root, opacity);
      this.lastOpacity = opacity;
    }
    this.skin.update?.(dt, visual, this.time);
  }

  /** Removes the skin from the scene and frees it. */
  dispose(): void {
    this.skin.root.removeFromParent();
    this.skin.dispose();
  }
}
