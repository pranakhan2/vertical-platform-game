/**
 * Strawberry skin (skin slot) — recolours the monster red with a pale belly
 * and scatters little seeds. Demonstrates a skin costume editing the rig's
 * materials (`ctx.materials`) plus adding small details.
 */
import * as THREE from 'three';
import type { CostumeDefinition } from '../types';

export const strawberrySkin: CostumeDefinition = {
  id: 'strawberry-skin',
  slot: 'skin',
  displayName: 'Strawberry',
  description: 'Sweet, seedy, and very red.',
  priceCoins: 400,
  build({ builder: b, anchors, materials, look }) {
    materials.body.color.setHex(0xff5f7a);
    materials.ear.color.setHex(0xff5f7a);
    materials.foot.color.setHex(0x5cc46a);
    materials.belly.color.setHex(0xffe1e6);
    materials.cheek.color.setHex(0xffb3c4);
    // Seeds dotted over the upper body, avoiding the face area.
    const seed = new THREE.SphereGeometry(1, 6, 4);
    const seedMaterial = b.toon(0xfff2a0);
    const { bodyRadiusX: rx, bodyRadiusY: ry, bodyRadiusZ: rz } = look;
    const directions: Array<[number, number]> = [
      [-2.2, 0.5], [-1.6, 0.9], [-2.6, -0.2], [2.2, 0.5], [1.6, 0.9], [2.6, -0.2],
      [3.1, 0.4], [-3.1, 0.4], [0.2, 1.25], [-0.5, 1.15], [0.9, 1.1], [2.9, -0.6], [-2.9, -0.6],
    ];
    for (const [theta, phi] of directions) {
      // theta: angle around y (0 = front), phi: elevation (radians).
      const x = Math.sin(theta) * Math.cos(phi) * rx;
      const y = Math.sin(phi) * ry;
      const z = Math.cos(theta) * Math.cos(phi) * rz;
      const dot = b.mesh(seed, seedMaterial, anchors.body, { cast: false });
      dot.scale.set(0.018, 0.028, 0.018);
      dot.position.set(x * 1.0, y * 1.0, z * 1.0);
      dot.lookAt(x * 2, y * 2, z * 2);
    }
  },
};
