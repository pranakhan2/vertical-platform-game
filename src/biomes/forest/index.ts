/**
 * Forest — stage 4 of the cycle: climbing giant trees past mushrooms, leaves
 * and fireflies while golden honey sap oozes up from below (GDD §6).
 */
import type { BiomeDefinition } from '../types';
import { createForestBackground } from './background';
import { FOREST_PALETTE } from './palette';
import { createForestPlatformSkin } from './platformSkins';
import { createHoneySap } from './riser';

/** The Forest biome definition. */
export const forest: BiomeDefinition = {
  id: 'forest',
  displayName: 'Whispering Forest',
  riserName: 'Honey Sap',
  palette: FOREST_PALETTE,
  createBackground: createForestBackground,
  createPlatformSkin: (request) => createForestPlatformSkin(request),
  createRiser: createHoneySap,
  // Leaves that fall and mushrooms that bounce are the forest's signature (GDD §6).
  platformWeights: { falling: 1.6, bouncy: 1.4, moving: 0.8 },
  // Fireflies: warm yellow-green glows drifting slowly upward.
  ambient: { color: 0xeaff8a, count: 50, size: 0.11, verticalSpeed: 0.12, sway: 0.7, opacity: 0.85 },
};
