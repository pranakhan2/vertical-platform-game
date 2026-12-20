/**
 * Sandy Beach — the first biome and the reference implementation of the
 * BiomeDefinition contract. Copy this folder to start a new biome.
 */
import type { BiomeDefinition } from '../types';
import { createBeachBackground } from './background';
import { BEACH_PALETTE } from './palette';
import { createBeachPlatformSkin } from './platformSkins';
import { createTide } from './riser';

export const beach: BiomeDefinition = {
  id: 'beach',
  displayName: 'Sandy Beach',
  riserName: 'Tide',
  palette: BEACH_PALETTE,
  createBackground: createBeachBackground,
  createPlatformSkin: (request) => createBeachPlatformSkin(request),
  createRiser: createTide,
  // Beach balls and pool rings everywhere: slightly more trampolines (GDD §6).
  platformWeights: { bouncy: 1.4 },
  // Tiny sparkles of sea spray drifting upward.
  ambient: { color: 0xffffff, count: 40, size: 0.08, verticalSpeed: 0.35, sway: 0.4, opacity: 0.7 },
};
