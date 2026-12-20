/**
 * Royal Crown (head slot) — the legendary hat: gold band, five points with
 * pearls, jewels, and a glint that sweeps around it.
 */
import * as THREE from 'three';
import { sparkleGeometry, twinkle } from './shared';
import type { CostumeDefinition } from '../types';

/** Number of crown points. */
const POINTS = 5;

/** The priciest hat. */
export const crown: CostumeDefinition = {
  id: 'crown',
  slot: 'head',
  displayName: 'Royal Crown',
  description: 'Ruler of the endless tower. Long may it climb.',
  priceCoins: 1200,
  build({ builder: b, anchors }) {
    const crownGroup = b.group(anchors.head, 'crown');
    crownGroup.position.y = -0.03;
    crownGroup.rotation.z = -0.1;
    crownGroup.scale.setScalar(1.15);
    const gold = b.toon(0xffcc33, { emissive: 0x8a5a00, emissiveIntensity: 0.25 });
    const band = b.mesh(new THREE.CylinderGeometry(0.17, 0.16, 0.1, 28, 1, true), b.toon(0xffcc33, { side: THREE.DoubleSide, emissive: 0x8a5a00, emissiveIntensity: 0.25 }), crownGroup);
    band.position.y = 0.05;
    const pearl = b.toon(0xfffaf0, { emissive: 0xffffff, emissiveIntensity: 0.2 });
    const spike = new THREE.ConeGeometry(0.045, 0.11, 8);
    const pearlGeometry = new THREE.SphereGeometry(0.022, 8, 6);
    for (let i = 0; i < POINTS; i++) {
      const angle = (i / POINTS) * Math.PI * 2;
      const x = Math.sin(angle) * 0.163;
      const z = Math.cos(angle) * 0.163;
      const point = b.mesh(spike, gold, crownGroup);
      point.position.set(x, 0.145, z);
      const ball = b.mesh(pearlGeometry, pearl, crownGroup);
      ball.position.set(x, 0.21, z);
    }
    // Jewels around the band (front one biggest).
    const jewels = [0xff4f7b, 0x4fb8ff, 0x58d98a];
    const gem = new THREE.OctahedronGeometry(0.03, 0);
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2;
      const g = b.mesh(gem, b.toon(jewels[i % jewels.length]!, { emissive: jewels[i % jewels.length]!, emissiveIntensity: 0.3 }), crownGroup, {
        cast: false,
      });
      g.position.set(Math.sin(angle) * 0.172, 0.05, Math.cos(angle) * 0.172);
      g.scale.setScalar(i === 0 ? 1.3 : 0.9);
      g.scale.z *= 0.5;
      g.lookAt(Math.sin(angle) * 2, 0.05, Math.cos(angle) * 2);
    }
    const glint = b.mesh(sparkleGeometry(0.05), b.toon(0xffffff, { emissive: 0xffffff, emissiveIntensity: 1, transparent: true }), crownGroup, {
      cast: false,
    });
    let time = 0;
    return {
      update(dt) {
        time += dt;
        // The glint hops between the points, flashing on each.
        const index = Math.floor(time * 0.8) % POINTS;
        const angle = (index / POINTS) * Math.PI * 2;
        glint.position.set(Math.sin(angle) * 0.19, 0.22, Math.cos(angle) * 0.19 + 0.02);
        const flash = twinkle(time, 0, Math.PI * 1.6);
        glint.scale.setScalar(0.2 + flash);
        glint.rotation.z = time * 2;
        (glint.material as THREE.MeshToonMaterial).opacity = flash;
      },
    };
  },
};
