/**
 * Round Glasses (face slot) — thin round frames over each eye. Works for
 * one-eyed monsters too (a single lens), because it reads `ctx.face`.
 */
import * as THREE from 'three';
import type { CostumeDefinition } from '../types';

/** Lens radius relative to the eye's half-width. */
const LENS_SCALE = 1.42;
/** How far in front of the eye surface the frame floats (m). */
const FRAME_LIFT = 0.055;

/** Bookish specs. */
export const roundGlasses: CostumeDefinition = {
  id: 'round-glasses',
  slot: 'face',
  displayName: 'Round Specs',
  description: 'For reading the wind.',
  priceCoins: 80,
  build({ builder: b, anchors, face }) {
    const glasses = b.group(anchors.face, 'round-glasses');
    const frame = b.toon(0x6b4a3a);
    const lens = b.toon(0xdff4ff, { transparent: true, opacity: 0.28 });
    for (const eye of face.eyes) {
      const r = eye.radius * LENS_SCALE;
      const ring = b.mesh(new THREE.TorusGeometry(r, 0.012, 8, 28), frame, glasses, { cast: false });
      ring.position.set(eye.x, eye.y, eye.z + FRAME_LIFT);
      const glass = b.mesh(new THREE.CircleGeometry(r, 24), lens, glasses, { cast: false });
      glass.position.copy(ring.position);
      glass.position.z -= 0.003;
    }
    const first = face.eyes[0]!;
    const last = face.eyes[face.eyes.length - 1]!;
    const r = first.radius * LENS_SCALE;
    if (face.eyes.length > 1) {
      // Bridge: a little arc between the lenses.
      const gap = last.x - first.x - 2 * r;
      const bridge = b.mesh(new THREE.TorusGeometry(Math.max(0.02, gap / 2 + 0.01), 0.01, 6, 12, Math.PI), frame, glasses, { cast: false });
      bridge.position.set((first.x + last.x) / 2, first.y + r * 0.2, first.z + FRAME_LIFT);
    }
    // Temple arms heading back toward the sides of the head.
    for (const [eye, side] of [
      [first, -1],
      [last, 1],
    ] as const) {
      const arm = b.mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.16, 5), frame, glasses, { cast: false });
      arm.rotation.set(Math.PI / 2, 0, 0);
      arm.rotation.y = side * 0.5;
      arm.position.set(eye.x + side * (r + 0.03), eye.y + r * 0.3, eye.z + FRAME_LIFT - 0.06);
    }
  },
};
