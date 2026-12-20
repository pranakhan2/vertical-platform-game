/**
 * Pip — a sunny orange monster with little horns and an antenna. Unlocked
 * with Stars. Mostly here to prove the character registry works; same
 * physics as everyone else.
 */
import type { CharacterDefinition } from '../types';

export const pip: CharacterDefinition = {
  id: 'pip',
  displayName: 'Pip',
  description: 'Small horns, big dreams. Always first to the Summit.',
  priceStars: 10,
  look: {
    bodyColor: 0xffb45e,
    bellyColor: 0xfff3d6,
    cheekColor: 0xff7d7d,
    eyeColor: 0x3a2318,
    footColor: 0xf08f3c,
    bodyRadiusX: 0.44,
    bodyRadiusY: 0.44,
    eyeScale: 1.08,
    horns: true,
    antenna: true,
  },
};
