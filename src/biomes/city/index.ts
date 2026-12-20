/**
 * City — stage 3 of the cycle: hopping between rooftops, awnings and neon
 * signs at dusk while a soft evening fog rolls in below (GDD §6).
 */
import type { BiomeDefinition } from '../types';
import { createCityBackground } from './background';
import { CITY_PALETTE } from './palette';
import { createCityPlatformSkin } from './platformSkins';
import { createEveningFog } from './riser';

/** The City biome definition. */
export const city: BiomeDefinition = {
  id: 'city',
  displayName: 'Dusky City',
  riserName: 'Evening Fog',
  palette: CITY_PALETTE,
  createBackground: createCityBackground,
  createPlatformSkin: (request) => createCityPlatformSkin(request),
  createRiser: createEveningFog,
  // Awnings (bouncy) and neon signs (blinking) are the city's signature (GDD §6).
  platformWeights: { bouncy: 1.6, blinking: 1.5, crumbling: 0.8 },
  // Warm window-light motes drifting up through the dusk.
  ambient: { color: 0xffe2b8, count: 40, size: 0.07, verticalSpeed: 0.22, sway: 0.35, opacity: 0.7 },
};
