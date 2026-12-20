/**
 * Sun Hat (head slot) — a floppy straw hat with a ribbon. Beach themed.
 */
import * as THREE from 'three';
import { jiggleAnimator } from '../springs';
import type { CostumeDefinition } from '../types';

/** A wide straw hat. */
export const sunHat: CostumeDefinition = {
  id: 'sun-hat',
  slot: 'head',
  displayName: 'Sun Hat',
  description: 'Shade for sunny summits.',
  priceCoins: 150,
  build({ builder: b, anchors }) {
    const hat = b.group(anchors.head, 'sun-hat');
    hat.position.y = -0.05;
    hat.rotation.z = 0.12;
    const straw = b.toon(0xf6d58e);
    const brim = b.mesh(new THREE.CylinderGeometry(0.42, 0.44, 0.03, 32), straw, hat);
    brim.position.y = 0.02;
    const crown = b.mesh(new THREE.SphereGeometry(0.22, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), straw, hat);
    crown.scale.y = 0.75;
    crown.position.y = 0.02;
    const ribbon = b.mesh(new THREE.CylinderGeometry(0.222, 0.222, 0.05, 32, 1, true), b.toon(0xff8fa3, { side: THREE.DoubleSide }), hat);
    ribbon.position.y = 0.05;
    const bow = b.mesh(new THREE.SphereGeometry(0.05, 10, 8), b.toon(0xff8fa3), hat);
    bow.scale.set(1.4, 0.8, 0.6);
    bow.position.set(0.2, 0.06, 0.1);
    // The wide brim flops a little on landings.
    return jiggleAnimator(hat, 0, { stiffness: 160, damping: 8, gain: 0.02, limit: 0.25 });
  },
};
