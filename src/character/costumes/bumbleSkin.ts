/**
 * Bumble skin (skin slot) — bumblebee yellow with chocolate stripes wrapping
 * the back and sides (they stop short of the face).
 */
import { decalMaterial, recolour } from './shared';
import type { CostumeDefinition } from '../types';

/** Stripe elevations (rad) and half-thickness (rad). */
const STRIPES = [0.55, 0.12, -0.3, -0.7];
const STRIPE_HALF = 0.09;
/** Stripes leave this angle (rad) either side of the front clear for the face. */
const FACE_GAP = 0.95;

/** Bumblebee stripes. */
export const bumbleSkin: CostumeDefinition = {
  id: 'bumble-skin',
  slot: 'skin',
  displayName: 'Bumble',
  description: 'Buzzing with climbing energy.',
  priceCoins: 260,
  build({ builder: b, anchors, materials, surface }) {
    recolour(materials, { body: 0xffd23f, ear: 0x4a3426, belly: 0xfff1b5, foot: 0x4a3426, cheek: 0xff8f6b });
    const stripe = decalMaterial(b, 0x4a3426);
    for (const phi of STRIPES) {
      b.mesh(
        surface.bandGeometry({
          phiMin: phi - STRIPE_HALF,
          phiMax: phi + STRIPE_HALF,
          thetaMin: FACE_GAP,
          thetaMax: Math.PI * 2 - FACE_GAP,
          offset: 0.004,
          segmentsAround: 32,
          segmentsUp: 2,
        }),
        stripe,
        anchors.body,
        { cast: false },
      );
    }
  },
};
