/**
 * Party Hat (head slot) — a striped cone with a pompom. The cheapest item,
 * so a new player can afford it within the first few minutes (GDD §9).
 */
import * as THREE from 'three';
import type { CostumeDefinition } from '../types';

export const partyHat: CostumeDefinition = {
  id: 'party-hat',
  slot: 'head',
  displayName: 'Party Hat',
  description: 'Every climb is a celebration.',
  priceCoins: 50,
  build({ builder: b, anchors }) {
    const hat = b.group(anchors.head, 'party-hat');
    hat.position.set(0.06, -0.02, 0);
    hat.rotation.z = -0.22;
    const cone = b.mesh(new THREE.ConeGeometry(0.15, 0.36, 20), b.toon(0xff7eb6), hat);
    cone.position.y = 0.18;
    // Stripes: thin rings stacked up the cone.
    const stripe = b.toon(0xfff6a8);
    for (const [y, radius] of [
      [0.07, 0.122],
      [0.17, 0.083],
      [0.27, 0.043],
    ] as const) {
      const ring = b.mesh(new THREE.TorusGeometry(radius, 0.016, 6, 20), stripe, hat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = y;
    }
    const pompom = b.mesh(new THREE.IcosahedronGeometry(0.06, 1), b.toon(0xfff6a8), hat);
    pompom.position.y = 0.38;
  },
};
