/**
 * Small motion helpers shared by the biome backgrounds and risers:
 * wrap-around drifting (clouds, birds, balloons) and an extra, controllable
 * parallax for very distant layers.
 *
 * Why extra parallax? Real 3D depth already gives parallax, but a layer at
 * z = -140 still scrolls by the full 120 m of a stage as the camera climbs,
 * so a skyline or a distant forest would slide out of view half-way up.
 * `followCamera` lets such a layer trail the camera so it stays on screen
 * for the whole stage while still moving (slowly) relative to it.
 */
import type * as THREE from 'three';

/** Wraps `value` into [-halfRange, halfRange). */
export function wrapAround(value: number, halfRange: number): number {
  const span = halfRange * 2;
  return ((((value + halfRange) % span) + span) % span) - halfRange;
}

/** Something that drifts sideways and wraps around inside a band. */
export interface Drifter {
  object: THREE.Object3D;
  /** Horizontal speed (m/s); negative drifts left. */
  speed: number;
  /** Half width (m) of the band it wraps within (centred on x = 0). */
  halfRange: number;
  /** x (m) at time 0. */
  baseX: number;
}

/** Moves every drifter to its position at `time` (s). Cheap: one write per object. */
export function updateDrifters(drifters: readonly Drifter[], time: number): void {
  for (const d of drifters) d.object.position.x = wrapAround(d.baseX + time * d.speed, d.halfRange);
}

/**
 * Positions a far layer so it trails the camera vertically.
 *
 * @param layer  the layer group (its children are laid out around local y = 0)
 * @param anchorY world y the layer sits at when the camera is at `anchorY`
 *                (normally the stage start)
 * @param cameraY current camera height (m)
 * @param follow 0 = a normal world object, 1 = glued to the camera. 0.6–0.9
 *               reads as "very far away".
 */
export function followCamera(layer: THREE.Object3D, anchorY: number, cameraY: number, follow: number): void {
  layer.position.y = anchorY + (cameraY - anchorY) * follow;
}
