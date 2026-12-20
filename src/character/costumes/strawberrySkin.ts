/**
 * Strawberry skin (skin slot) — recolours the monster red with a pale belly
 * and scatters little seeds. Demonstrates a skin costume editing the rig's
 * materials (`ctx.materials`) plus adding small details placed with
 * `ctx.surface` so they sit on any body shape.
 */
import * as THREE from 'three';
import { alignToNormal } from '../BodySurface';
import { inFaceWindow, recolour } from './shared';
import type { CostumeDefinition } from '../types';

/** Seed directions as [theta (around y, 0 = front), phi (elevation)]. */
const SEEDS: ReadonlyArray<readonly [number, number]> = [
  [-2.2, 0.5], [-1.6, 0.9], [-2.6, -0.2], [2.2, 0.5], [1.6, 0.9], [2.6, -0.2],
  [3.1, 0.4], [-3.1, 0.4], [0.2, 1.25], [-0.5, 1.15], [0.9, 1.1], [2.9, -0.6], [-2.9, -0.6],
  [1.3, -0.1], [-1.3, -0.1], [1.2, 0.45], [-1.2, 0.45],
];

/** A juicy strawberry skin with a leafy top. */
export const strawberrySkin: CostumeDefinition = {
  id: 'strawberry-skin',
  slot: 'skin',
  displayName: 'Strawberry',
  description: 'Sweet, seedy, and very red.',
  priceCoins: 400,
  build({ builder: b, anchors, materials, surface }) {
    recolour(materials, { body: 0xff5f7a, ear: 0xff5f7a, foot: 0x5cc46a, belly: 0xffe1e6, cheek: 0xffb3c4 });
    const seed = new THREE.SphereGeometry(1, 6, 4);
    const seedMaterial = b.toon(0xfff2a0);
    for (const [theta, phi] of SEEDS) {
      if (inFaceWindow(theta, phi)) continue;
      const { position, normal } = surface.placement(theta, phi, 0.002);
      const dot = b.mesh(seed, seedMaterial, anchors.body, { cast: false });
      dot.scale.set(0.018, 0.028, 0.012);
      dot.position.copy(position);
      alignToNormal(dot, normal);
    }
    // Little leaf crown on top.
    const leaf = b.toon(0x5cc46a);
    const leafGeometry = new THREE.SphereGeometry(1, 8, 6);
    for (let i = 0; i < 5; i++) {
      const angle = (i / 5) * Math.PI * 2;
      const l = b.mesh(leafGeometry, leaf, anchors.head);
      l.scale.set(0.035, 0.012, 0.08);
      l.position.set(Math.sin(angle) * 0.06, 0.02, Math.cos(angle) * 0.06);
      l.rotation.y = angle;
      l.rotation.x = -0.35;
    }
  },
};
