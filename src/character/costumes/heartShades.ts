/**
 * Heart Shades (face slot) — heart-shaped sunglasses over the eyes (or the
 * eye, on cyclopes).
 */
import * as THREE from 'three';
import { heartGeometry } from '../../render/geometry';
import type { CostumeDefinition } from '../types';

/** Heart size relative to the eye's half-width. */
const HEART_SCALE = 3.1;

/** Pink heart sunglasses. */
export const heartShades: CostumeDefinition = {
  id: 'heart-shades',
  slot: 'face',
  displayName: 'Heart Shades',
  description: 'Too cool for the tide.',
  priceCoins: 120,
  build({ builder: b, anchors, face }) {
    const glasses = b.group(anchors.face, 'heart-shades');
    const frame = b.toon(0xff4f8b);
    const lens = b.toon(0x5a2a55, { transparent: true, opacity: 0.85 });
    for (const eye of face.eyes) {
      const heart = heartGeometry(eye.radius * HEART_SCALE, 0.03);
      const rim = b.mesh(heart, frame, glasses, { cast: false });
      rim.position.set(eye.x, eye.y, eye.z + 0.045);
      const glass = b.mesh(heart, lens, glasses, { cast: false });
      glass.scale.setScalar(0.78);
      glass.position.set(eye.x, eye.y + 0.005, eye.z + 0.067);
    }
    if (face.eyes.length > 1) {
      const first = face.eyes[0]!;
      const last = face.eyes[face.eyes.length - 1]!;
      const bridge = b.mesh(new THREE.CylinderGeometry(0.012, 0.012, Math.max(0.04, last.x - first.x - 0.15), 6), frame, glasses, {
        cast: false,
      });
      bridge.rotation.z = Math.PI / 2;
      bridge.position.set((first.x + last.x) / 2, first.y + 0.03, Math.max(first.z, last.z) + 0.05);
    }
  },
};
