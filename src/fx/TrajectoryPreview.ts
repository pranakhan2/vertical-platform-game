/**
 * The dotted aim arc shown while the player drags (GDD §3, slingshot pull-to-jump).
 *
 * Uses JumpPhysics.sampleArc — the exact same maths as the real jump — and
 * draws only the first SWIPE.PREVIEW_ARC_FRACTION of the flight so it hints
 * rather than solves. Dots shrink and fade along the arc and wrap around the
 * column edges just like the monster does.
 */
import * as THREE from 'three';
import { SWIPE } from '../config/tuning';
import { wrapX } from '../core/math';
import { launchVelocity, sampleArc, type LaunchAim } from '../player/JumpPhysics';

/** Height (m) above the feet where the arc starts (roughly the body centre). */
const ARC_ORIGIN_HEIGHT = 0.4;
/** Colour of strong vs weak (very low power) aims. */
const COLOUR_STRONG = 0xffffff;
const COLOUR_WEAK = 0xcfd6ff;

export class TrajectoryPreview {
  readonly object = new THREE.Group();
  private readonly dots: THREE.Mesh[] = [];
  private readonly materials: THREE.MeshBasicMaterial[] = [];
  private readonly geometry = new THREE.SphereGeometry(1, 12, 8);
  private time = 0;

  constructor() {
    this.object.name = 'trajectory-preview';
    for (let i = 0; i < SWIPE.PREVIEW_DOTS; i++) {
      const material = new THREE.MeshBasicMaterial({ color: COLOUR_STRONG, transparent: true, depthWrite: false, fog: false });
      const dot = new THREE.Mesh(this.geometry, material);
      dot.renderOrder = 30;
      this.materials.push(material);
      this.dots.push(dot);
      this.object.add(dot);
    }
    this.object.visible = false;
  }

  /** Hides the arc. */
  hide(): void {
    this.object.visible = false;
  }

  /**
   * Shows the arc for an aim launched from feet position (x, y).
   * @param speedMultiplier e.g. the bouncy boost, so the preview matches the real jump.
   */
  show(x: number, y: number, aim: LaunchAim, speedMultiplier: number, dt: number): void {
    this.time += dt;
    this.object.visible = true;
    const velocity = launchVelocity(aim, speedMultiplier);
    const points = sampleArc(velocity, SWIPE.PREVIEW_DOTS, SWIPE.PREVIEW_ARC_FRACTION);
    const weak = aim.power < SWIPE.WEAK_POWER;
    points.forEach((point, i) => {
      const dot = this.dots[i]!;
      const t = i / (points.length - 1);
      // Gentle "marching" pulse along the arc keeps it lively.
      const pulse = 1 + 0.15 * Math.sin(this.time * 10 - i * 0.9);
      dot.position.set(wrapX(x + point.x), y + ARC_ORIGIN_HEIGHT + point.y, 0.5);
      dot.scale.setScalar(SWIPE.PREVIEW_DOT_RADIUS * (1 - t * 0.55) * pulse);
      const material = this.materials[i]!;
      material.opacity = 0.95 * (1 - t * 0.8);
      material.color.setHex(weak ? COLOUR_WEAK : COLOUR_STRONG);
    });
  }

  dispose(): void {
    this.geometry.dispose();
    for (const m of this.materials) m.dispose();
    this.object.removeFromParent();
  }
}
