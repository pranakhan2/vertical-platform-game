/**
 * Heart Shades (face slot) — heart-shaped sunglasses over the eyes.
 */
import * as THREE from 'three';
import { heartGeometry } from '../../render/geometry';
import type { CostumeDefinition } from '../types';

export const heartShades: CostumeDefinition = {
  id: 'heart-shades',
  slot: 'face',
  displayName: 'Heart Shades',
  description: 'Too cool for the tide.',
  priceCoins: 120,
  build({ builder: b, anchors }) {
    const glasses = b.group(anchors.face, 'heart-shades');
    glasses.position.z = 0.03;
    const frame = b.toon(0xff4f8b);
    const lens = b.toon(0x5a2a55, { transparent: true, opacity: 0.85 });
    const heart = heartGeometry(0.26, 0.03);
    for (const side of [-1, 1]) {
      const rim = b.mesh(heart, frame, glasses, { cast: false });
      rim.position.set(side * 0.155, 0, -0.01);
      const glass = b.mesh(heart, lens, glasses, { cast: false });
      glass.scale.setScalar(0.78);
      glass.position.set(side * 0.155, 0.005, 0.012);
    }
    const bridge = b.mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.09, 6), frame, glasses, { cast: false });
    bridge.rotation.z = Math.PI / 2;
    bridge.position.set(0, 0.03, -0.005);
  },
};
