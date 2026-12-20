/**
 * Mochi — the starter monster: a round lavender blob with a cream belly,
 * little round ears and a puffy tail. Free (always owned).
 */
import type { CharacterDefinition } from '../types';

/** The starter character. */
export const mochi: CharacterDefinition = {
  id: 'mochi',
  displayName: 'Mochi',
  description: 'A squishy little climber who loves the sea breeze.',
  priceStars: 0,
  look: {
    bodyColor: 0xb59cff,
    bellyColor: 0xfff1df,
    cheekColor: 0xff8fb1,
    eyeColor: 0x2d2340,
    footColor: 0x8f74f0,
    ears: 'round',
    earColor: 0xa48af7,
    tail: true,
  },
};
