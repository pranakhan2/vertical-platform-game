/**
 * Daisy (head slot) — a big white flower tucked behind one ear, swaying.
 */
import * as THREE from 'three';
import { jiggleAnimator } from '../springs';
import type { CostumeDefinition } from '../types';

/** Number of petals around the centre. */
const PETALS = 9;

/** A single flower clip. */
export const daisy: CostumeDefinition = {
  id: 'daisy',
  slot: 'head',
  displayName: 'Daisy Clip',
  description: 'Picked fresh from the cliff meadow.',
  priceCoins: 120,
  build({ builder: b, anchors, surface, look }) {
    // Sit on the upper-right of the head, on the surface, facing out and toward the camera.
    const y = look.bodyRadiusY * 0.66;
    const x = surface.halfWidthAt(y) * 0.66;
    const clip = b.group(anchors.body, 'daisy');
    clip.position.set(x, y, surface.frontZ(x, y) * 0.8);
    clip.rotation.set(-0.2, 0.45, -0.5);
    clip.scale.setScalar(1.35);
    const petal = b.toon(0xffffff);
    const petalGeometry = new THREE.SphereGeometry(1, 10, 8);
    for (let i = 0; i < PETALS; i++) {
      const angle = (i / PETALS) * Math.PI * 2;
      const p = b.mesh(petalGeometry, petal, clip, { cast: false });
      p.scale.set(0.035, 0.075, 0.015);
      p.position.set(Math.sin(angle) * 0.075, Math.cos(angle) * 0.075, 0);
      p.rotation.z = -angle;
    }
    const centre = b.mesh(new THREE.SphereGeometry(0.045, 12, 10), b.toon(0xffc83d), clip);
    centre.scale.z = 0.6;
    centre.position.z = 0.01;
    const leaf = b.mesh(new THREE.SphereGeometry(1, 8, 6), b.toon(0x7ccf6a), clip, { cast: false });
    leaf.scale.set(0.03, 0.065, 0.012);
    leaf.position.set(-0.08, -0.08, -0.01);
    leaf.rotation.z = 0.8;
    return jiggleAnimator(clip, 1, { stiffness: 120, damping: 5, gain: 0.03, limit: 0.35 });
  },
};
