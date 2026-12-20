/**
 * Chef Hat (head slot) — a tall puffy toque.
 */
import * as THREE from 'three';
import { jiggleAnimator } from '../springs';
import type { CostumeDefinition } from '../types';

/** Puffs of the toque top as [x, y, z, radius]. */
const PUFFS: ReadonlyArray<readonly [number, number, number, number]> = [
  [0, 0.27, 0, 0.13],
  [-0.1, 0.22, 0.03, 0.1],
  [0.1, 0.22, 0.03, 0.1],
  [0, 0.22, -0.09, 0.1],
  [0, 0.21, 0.1, 0.09],
];

/** A tall white chef's hat. */
export const chefHat: CostumeDefinition = {
  id: 'chef-hat',
  slot: 'head',
  displayName: 'Chef Hat',
  description: 'Today’s special: a perfectly timed jump.',
  priceCoins: 380,
  build({ builder: b, anchors }) {
    const hat = b.group(anchors.head, 'chef-hat');
    hat.position.y = -0.04;
    hat.rotation.z = 0.08;
    const cloth = b.toon(0xffffff);
    const band = b.mesh(new THREE.CylinderGeometry(0.16, 0.17, 0.16, 24), cloth, hat);
    band.position.y = 0.08;
    const puff = new THREE.IcosahedronGeometry(1, 2);
    for (const [x, y, z, r] of PUFFS) {
      const p = b.mesh(puff, cloth, hat);
      p.position.set(x, y, z);
      p.scale.setScalar(r);
    }
    // A thin pleat line where band meets puff.
    const seam = b.mesh(new THREE.TorusGeometry(0.165, 0.012, 6, 24), b.toon(0xe9eef5), hat, { cast: false });
    seam.rotation.x = Math.PI / 2;
    seam.position.y = 0.155;
    return jiggleAnimator(hat, 0, { stiffness: 130, damping: 6, gain: 0.025, limit: 0.35 });
  },
};
