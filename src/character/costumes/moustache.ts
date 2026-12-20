/**
 * Fancy Moustache (face slot) — a curly handlebar moustache above the mouth.
 */
import * as THREE from 'three';
import { faceSurfaceZ } from './shared';
import type { CostumeDefinition } from '../types';

/** A distinguished moustache. */
export const moustache: CostumeDefinition = {
  id: 'moustache',
  slot: 'face',
  displayName: 'Fancy Moustache',
  description: 'Instantly 40% more distinguished.',
  priceCoins: 160,
  build(ctx) {
    const { builder: b, anchors, face } = ctx;
    const y = face.mouth.y + 0.042;
    const group = b.group(anchors.face, 'moustache');
    group.position.set(face.mouth.x, y, faceSurfaceZ(ctx, face.mouth.x, y) + 0.012);
    const hair = b.toon(0x5a3a2a);
    const blob = new THREE.SphereGeometry(1, 14, 10);
    for (const side of [-1, 1]) {
      // Main lobe sweeping out from the middle...
      const lobe = b.mesh(blob, hair, group, { cast: false });
      lobe.scale.set(0.075, 0.03, 0.022);
      lobe.position.set(side * 0.058, 0, 0);
      lobe.rotation.z = side * 0.25;
      // ...ending in a curl that turns up.
      const curl = b.mesh(new THREE.TorusGeometry(0.022, 0.011, 6, 14, Math.PI * 1.3), hair, group, { cast: false });
      curl.position.set(side * 0.13, 0.028, -0.004);
      // Mirror the right-hand curl for the left side (three.js fixes the winding of mirrored meshes).
      curl.rotation.z = -1.2;
      curl.scale.x = side;
    }
  },
};
