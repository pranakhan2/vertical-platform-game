/**
 * Blip — a one-eyed, pear-shaped blob with mint spots and an antenna.
 */
import type { CharacterDefinition } from '../types';

/** Spots are the body colour, this much darker (HSL lightness), so they follow skins too. */
const SPOT_DARKEN = -0.1;
/** Spots as [theta, phi, radius]: around the sides and back, away from the big eye. */
const SPOTS: ReadonlyArray<readonly [number, number, number]> = [
  [1.25, 0.35, 0.05],
  [1.6, -0.2, 0.07],
  [-1.3, 0.1, 0.06],
  [-1.7, -0.45, 0.045],
  [2.4, 0.5, 0.06],
  [-2.5, 0.25, 0.07],
  [3.0, -0.3, 0.05],
  [0.75, 0.95, 0.04],
  [-0.9, 0.9, 0.05],
];

/** The cyclops monster. */
export const blip: CharacterDefinition = {
  id: 'blip',
  displayName: 'Blip',
  description: 'One big eye, zero bad days. Sees every Perfect coming.',
  priceStars: 30,
  look: {
    bodyColor: 0x8fe3c0,
    bellyColor: 0xe6fff3,
    cheekColor: 0xff9eb5,
    eyeColor: 0x1d3b33,
    footColor: 0x4fbf94,
    bodyRadiusX: 0.45,
    bodyRadiusY: 0.44,
    bodyRadiusZ: 0.42,
    bodyShape: 'pear',
    eyeCount: 1,
    antenna: true,
    earColor: 0x4fbf94,
  },
  decorate({ builder: b, anchors, surface, materials }) {
    const spot = b.toon(materials.body.color.clone().offsetHSL(0, 0, SPOT_DARKEN));
    spot.polygonOffset = true;
    spot.polygonOffsetFactor = -2;
    for (const [theta, phi, radius] of SPOTS) {
      const geometry = surface.patchGeometry({ theta, phi, halfWidth: radius, halfHeight: radius, offset: 0.004, rings: 2, segments: 14 });
      b.mesh(geometry, spot, anchors.body, { cast: false });
    }
  },
};
