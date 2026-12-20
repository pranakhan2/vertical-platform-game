/**
 * Construction Site — stage 2 of the cycle: climbing a skyscraper that's
 * still being built, with wet cement being poured below (GDD §6).
 */
import type { BiomeDefinition } from '../types';
import { createConstructionBackground } from './background';
import { CONSTRUCTION_PALETTE } from './palette';
import { createConstructionPlatformSkin } from './platformSkins';
import { createCement } from './riser';

/** The Construction Site biome definition. */
export const construction: BiomeDefinition = {
  id: 'construction',
  displayName: 'Construction Site',
  riserName: 'Wet Cement',
  palette: CONSTRUCTION_PALETTE,
  createBackground: createConstructionBackground,
  createPlatformSkin: (request) => createConstructionPlatformSkin(request),
  createRiser: createCement,
  // Girders and crane-hauled trolleys: more moving platforms, a few more
  // brick stacks that crumble, fewer bouncy tyres (GDD §6 "swinging crane platforms").
  platformWeights: { moving: 1.5, crumbling: 1.3, bouncy: 0.7 },
  // Warm sawdust motes floating lazily upward.
  ambient: { color: 0xfff0d0, count: 45, size: 0.07, verticalSpeed: 0.18, sway: 0.5, opacity: 0.65 },
};
