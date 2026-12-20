/**
 * Starry Night skin (skin slot) — a deep-blue night-sky body with glowing
 * little stars that twinkle.
 */
import * as THREE from 'three';
import { Rng } from '../../core/Rng';
import { alignToNormal } from '../BodySurface';
import { recolour, sparkleGeometry, twinkle } from './shared';
import type { CostumeDefinition } from '../types';

/** Fixed seed for the constellation. */
const STAR_SEED = 1987;
/** Number of twinkling stars. */
const STARS = 26;

/** A night-sky skin. */
export const starrySkin: CostumeDefinition = {
  id: 'starry-skin',
  slot: 'skin',
  displayName: 'Starry Night',
  description: 'A whole night sky, in monster form.',
  priceCoins: 650,
  build({ builder: b, anchors, materials, surface }) {
    recolour(materials, { body: 0x3a3f8f, ear: 0x2f3478, belly: 0x5a63c0, foot: 0x262a66, cheek: 0xff8fd0 });
    const rng = new Rng(STAR_SEED);
    const sparkle = sparkleGeometry(1);
    const stars: Array<{ mesh: THREE.Mesh; size: number; phase: number }> = [];
    // Two materials so not every star glows identically.
    const gold = b.toon(0xfff3a0, { emissive: 0xffe46b, emissiveIntensity: 0.9 });
    const white = b.toon(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.8 });
    let attempts = 0;
    while (stars.length < STARS && attempts++ < 200) {
      const theta = rng.range(-Math.PI, Math.PI);
      const phi = rng.range(-0.9, 1.35);
      // Stars may sit closer to the face than other skin details (a night sky has stars everywhere), but never on the eyes/mouth.
      if (Math.abs(theta) < 0.7 && phi > -0.5 && phi < 0.5) continue;
      const { position, normal } = surface.placement(theta, phi, 0.006);
      const mesh = b.mesh(sparkle, rng.chance(0.5) ? gold : white, anchors.body, { cast: false });
      mesh.position.copy(position);
      alignToNormal(mesh, normal);
      stars.push({ mesh, size: rng.range(0.03, 0.05), phase: rng.range(0, Math.PI * 2) });
    }
    let time = 0;
    return {
      update(dt) {
        time += dt;
        for (const star of stars) star.mesh.scale.setScalar(star.size * (0.55 + 0.9 * twinkle(time, star.phase, 2)));
      },
    };
  },
};
