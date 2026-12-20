/**
 * Monocle (face slot) — a gold-rimmed monocle on the right eye with a chain
 * that dangles down the side of the body.
 */
import * as THREE from 'three';
import type { CostumeDefinition } from '../types';

/** Rim radius relative to the eye's half-width. */
const RIM_SCALE = 1.45;

/** Utterly dapper. */
export const monocle: CostumeDefinition = {
  id: 'monocle',
  slot: 'face',
  displayName: 'Monocle',
  description: 'Indubitably the finest jump, old sport.',
  priceCoins: 600,
  build({ builder: b, anchors, face }) {
    // The rightmost eye (the only one, on a cyclops).
    const eye = face.eyes[face.eyes.length - 1]!;
    const r = eye.radius * RIM_SCALE;
    const group = b.group(anchors.face, 'monocle');
    group.position.set(eye.x, eye.y, eye.z + 0.055);
    group.rotation.z = -0.1;
    const gold = b.toon(0xffc93c, { emissive: 0x7a5200, emissiveIntensity: 0.2 });
    b.mesh(new THREE.TorusGeometry(r, 0.016, 8, 30), gold, group, { cast: false });
    const glass = b.mesh(new THREE.CircleGeometry(r, 24), b.toon(0xe8f7ff, { transparent: true, opacity: 0.3 }), group, { cast: false });
    glass.position.z = -0.003;
    // Chain: a gentle curve from the bottom of the rim down and out to the side.
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(r * 0.5, -r * 0.85, 0),
      new THREE.Vector3(r * 1.1, -r * 2.2, -0.02),
      new THREE.Vector3(r * 1.9, -r * 3.0, -0.06),
      new THREE.Vector3(r * 2.4, -r * 3.3, -0.12),
    ]);
    b.mesh(new THREE.TubeGeometry(curve, 20, 0.006, 5), gold, group, { cast: false });
  },
};
