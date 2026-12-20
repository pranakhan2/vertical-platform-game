/**
 * Polka Dots skin (skin slot) — creamy dots scattered all over the body
 * (but never on the face), on a soft coral recolour.
 */
import { Rng } from '../../core/Rng';
import { decalMaterial, inFaceWindow, recolour } from './shared';
import type { CostumeDefinition } from '../types';

/** Fixed seed: every Polka monster has the same pattern. */
const DOT_SEED = 4242;
/** Number of dots. */
const DOTS = 26;

/** Polka dot skin. */
export const polkaSkin: CostumeDefinition = {
  id: 'polka-skin',
  slot: 'skin',
  displayName: 'Polka Dots',
  description: 'Spotted: one extremely fashionable monster.',
  priceCoins: 180,
  build({ builder: b, anchors, materials, surface }) {
    recolour(materials, { body: 0xff9a8c, ear: 0xff8a7c, belly: 0xffeee6, foot: 0xe9736a });
    const dot = decalMaterial(b, 0xfff5e6);
    const rng = new Rng(DOT_SEED);
    let placed = 0;
    // Golden-angle spiral: spreads dots evenly over the sphere of directions without clumps.
    for (let i = 0; placed < DOTS && i < DOTS * 4; i++) {
      const t = (i + 0.5) / (DOTS * 2);
      const phi = Math.asin(1 - 2 * t) * 0.92;
      const theta = ((i * 2.39996) % (Math.PI * 2)) - Math.PI;
      if (inFaceWindow(theta, phi)) continue;
      const radius = rng.range(0.035, 0.05);
      b.mesh(surface.patchGeometry({ theta, phi, halfWidth: radius, halfHeight: radius, offset: 0.004, rings: 2, segments: 14 }), dot, anchors.body, {
        cast: false,
      });
      placed++;
    }
  },
};
