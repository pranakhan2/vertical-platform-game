/**
 * Star Shades (face slot) — sparkly yellow star-shaped sunglasses.
 */
import * as THREE from 'three';
import { starGeometry } from '../../render/geometry';
import { sparkleGeometry, twinkle } from './shared';
import type { CostumeDefinition } from '../types';

/** Star outer radius relative to the eye's half-width. */
const STAR_SCALE = 1.85;

/** Pop-star sunglasses. */
export const starShades: CostumeDefinition = {
  id: 'star-shades',
  slot: 'face',
  displayName: 'Star Shades',
  description: 'For when you ARE the Summit.',
  priceCoins: 350,
  build({ builder: b, anchors, face }) {
    const glasses = b.group(anchors.face, 'star-shades');
    const frame = b.toon(0xffd23f, { emissive: 0x8a6a00, emissiveIntensity: 0.2 });
    const lens = b.toon(0x3a2a6a, { transparent: true, opacity: 0.85 });
    for (const eye of face.eyes) {
      const r = eye.radius * STAR_SCALE;
      const rim = b.mesh(starGeometry(r, r * 0.55, 0.025), frame, glasses, { cast: false });
      rim.position.set(eye.x, eye.y - r * 0.08, eye.z + 0.05);
      const glass = b.mesh(starGeometry(r * 0.78, r * 0.43, 0.01), lens, glasses, { cast: false });
      glass.position.set(eye.x, eye.y - r * 0.08, eye.z + 0.07);
    }
    if (face.eyes.length > 1) {
      const first = face.eyes[0]!;
      const last = face.eyes[face.eyes.length - 1]!;
      const bridge = b.mesh(new THREE.CylinderGeometry(0.012, 0.012, Math.max(0.04, last.x - first.x - 0.12), 6), frame, glasses, {
        cast: false,
      });
      bridge.rotation.z = Math.PI / 2;
      bridge.position.set(0, first.y + 0.02, Math.max(first.z, last.z) + 0.05);
    }
    // A glint on the first lens.
    const first = face.eyes[0]!;
    const glint = b.mesh(sparkleGeometry(0.04), b.toon(0xffffff, { emissive: 0xffffff, emissiveIntensity: 1, transparent: true }), glasses, {
      cast: false,
    });
    glint.position.set(first.x - first.radius * 0.7, first.y + first.radius * 0.7, first.z + 0.09);
    let time = 0;
    return {
      update(dt) {
        time += dt;
        const flash = twinkle(time, 0, 2);
        glint.scale.setScalar(0.3 + flash);
        (glint.material as THREE.MeshToonMaterial).opacity = flash;
      },
    };
  },
};
