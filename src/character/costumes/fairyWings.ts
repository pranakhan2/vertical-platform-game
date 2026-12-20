/**
 * Fairy Wings (back slot) — four translucent pastel wings that flutter
 * gently on the ground and buzz in the air.
 */
import * as THREE from 'three';
import type { CostumeDefinition } from '../types';

/** Flap speeds (rad/s) and amplitude (rad). */
const FLAP_IDLE = 4;
const FLAP_AIR = 22;
const FLAP_AMPLITUDE = 0.3;
/** Wings as [length, width, elevation angle (rad), colour]. */
const WINGS: ReadonlyArray<readonly [number, number, number, number]> = [
  [0.36, 0.17, 0.55, 0xb9a6ff],
  [0.24, 0.12, -0.45, 0xffb3df],
];

/** Shimmering fairy wings. */
export const fairyWings: CostumeDefinition = {
  id: 'fairy-wings',
  slot: 'back',
  displayName: 'Fairy Wings',
  description: 'Sparkly, flappy, and only slightly magical.',
  priceCoins: 700,
  build({ builder: b, anchors }) {
    const root = b.group(anchors.back, 'fairy-wings');
    root.position.set(0, 0.12, -0.02);
    const petal = new THREE.CircleGeometry(1, 24);
    // Shift the disc so its edge (not centre) sits at the hinge.
    petal.translate(1, 0, 0);
    const vein = b.toon(0xffffff, { transparent: true, opacity: 0.8 });
    const hinges: Array<{ hinge: THREE.Group; side: number }> = [];
    for (const side of [-1, 1]) {
      const hinge = b.group(root, 'wing-hinge');
      // Angle the wings back a little and outward so they show beside the body.
      hinge.rotation.y = side * 0.35;
      for (const [length, width, elevation, colour] of WINGS) {
        const wing = b.mesh(
          petal,
          b.toon(colour, { transparent: true, opacity: 0.6, side: THREE.DoubleSide, emissive: colour, emissiveIntensity: 0.35 }),
          hinge,
          { cast: false },
        );
        wing.scale.set(side * length, width, 1);
        wing.rotation.z = side * elevation;
        const rib = b.mesh(new THREE.CylinderGeometry(0.006, 0.004, length * 1.7, 4), vein, hinge, { cast: false });
        rib.rotation.z = side * elevation - Math.PI / 2;
        rib.position.set(Math.cos(elevation) * length * 0.85 * side, Math.sin(elevation) * length * 0.85, 0.003);
      }
      hinges.push({ hinge, side });
    }
    let phase = 0;
    return {
      update(dt, motion) {
        const flying = !motion.grounded || motion.bubble > 0;
        phase += dt * (flying ? FLAP_AIR : FLAP_IDLE);
        const flap = Math.sin(phase) * FLAP_AMPLITUDE * (flying ? 1 : 0.5);
        for (const { hinge, side } of hinges) hinge.rotation.y = side * (0.35 + flap);
      },
    };
  },
};
