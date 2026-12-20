/**
 * Miso — a ginger tabby cat-monster: pointy ears, a "w" mouth, whiskers,
 * tabby stripes on the forehead, white socks and a curly tail.
 */
import * as THREE from 'three';
import type { CharacterDefinition } from '../types';

/** Tabby stripes are the body colour, this much darker/more saturated (HSL), so they follow skins. */
const STRIPE_DARKEN = -0.12;
const STRIPE_SATURATE = 0.1;
/** Whisker colour. */
const WHISKER_COLOR = 0x8a5a3a;

/** The cat-ish monster. */
export const miso: CharacterDefinition = {
  id: 'miso',
  displayName: 'Miso',
  description: 'Lands on its feet. Usually. Purrs on Perfects.',
  priceStars: 15,
  look: {
    bodyColor: 0xffc48a,
    bellyColor: 0xfff6ea,
    cheekColor: 0xff9aa2,
    eyeColor: 0x2b1d14,
    footColor: 0xfff1e2,
    bodyRadiusX: 0.45,
    bodyRadiusY: 0.41,
    ears: 'cat',
    tail: true,
    tailStyle: 'cat',
    mouthStyle: 'cat',
  },
  decorate({ builder: b, anchors, surface, look, face, materials }) {
    // Three tabby stripes on the forehead, the middle one longest.
    const stripe = b.toon(materials.body.color.clone().offsetHSL(0, STRIPE_SATURATE, STRIPE_DARKEN));
    stripe.polygonOffset = true;
    stripe.polygonOffsetFactor = -2;
    for (const [x, length] of [
      [-0.09, 0.05],
      [0, 0.07],
      [0.09, 0.05],
    ] as const) {
      const top = look.bodyRadiusY * 0.78;
      const { theta, phi } = surface.anglesAt(x, top);
      const geometry = surface.patchGeometry({ theta, phi, halfWidth: 0.018, halfHeight: length, offset: 0.004, rings: 2, segments: 10 });
      b.mesh(geometry, stripe, anchors.body, { cast: false });
    }
    // Side stripes: two per flank.
    for (const side of [-1, 1]) {
      for (const phi of [0.15, -0.15]) {
        const geometry = surface.patchGeometry({
          theta: side * 1.45,
          phi,
          halfWidth: 0.07,
          halfHeight: 0.02,
          offset: 0.004,
          rings: 2,
          segments: 12,
        });
        b.mesh(geometry, stripe, anchors.body, { cast: false });
      }
    }
    // Whiskers: thin sticks fanning out from beside the mouth.
    const whisker = b.toon(WHISKER_COLOR);
    const whiskerGeometry = new THREE.CylinderGeometry(0.004, 0.004, 0.16, 4);
    whiskerGeometry.rotateZ(Math.PI / 2);
    const spread = (face.eyes.length > 1 ? Math.abs(face.eyes[0]!.x) : 0.15) + 0.12;
    for (const side of [-1, 1]) {
      for (const tilt of [0.12, -0.08]) {
        const w = b.mesh(whiskerGeometry, whisker, anchors.face, { cast: false });
        w.position.set(side * spread, face.mouth.y + 0.02 + tilt * 0.2, face.mouth.z - 0.04);
        w.rotation.z = side * tilt;
        w.rotation.y = -side * 0.35;
      }
    }
  },
};
