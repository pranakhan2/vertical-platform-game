/**
 * Mint Sorbet skin (skin slot) — a cool pastel-mint recolour. The cheapest
 * skin: a gentle first taste of the skin slot.
 */
import { recolour } from './shared';
import type { CostumeDefinition } from '../types';

/** Pastel mint recolour. */
export const mintSkin: CostumeDefinition = {
  id: 'mint-skin',
  slot: 'skin',
  displayName: 'Mint Sorbet',
  description: 'Cool, fresh, and a little bit sparkly-minty.',
  priceCoins: 70,
  build({ materials }) {
    recolour(materials, { body: 0xa6efd6, ear: 0x8fe3c6, belly: 0xf3fff9, foot: 0x6fd3b4, cheek: 0xff9ec0 });
  },
};
