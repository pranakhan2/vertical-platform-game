/**
 * Sky — stage 5 of the cycle: above the clouds among balloons, kites and
 * rainbows, with stars coming out as you climb, and a sleepy storm cloud
 * puffing up from below (GDD §6). After the sky the cycle loops to the beach.
 */
import type { BiomeDefinition } from '../types';
import { createSkyBackground } from './background';
import { SKY_PALETTE } from './palette';
import { createSkyPlatformSkin } from './platformSkins';
import { createStormCloud } from './riser';

/** The Sky biome definition. */
export const sky: BiomeDefinition = {
  id: 'sky',
  displayName: 'Cotton Candy Sky',
  riserName: 'Sleepy Storm Cloud',
  palette: SKY_PALETTE,
  createBackground: createSkyBackground,
  createPlatformSkin: (request) => createSkyPlatformSkin(request),
  createRiser: createStormCloud,
  // Wispy clouds crumble, stardust blinks, rainbows bounce (GDD §6).
  platformWeights: { crumbling: 1.4, blinking: 1.3, bouncy: 1.2, falling: 0.8 },
  // Tiny glittering stardust drifting down.
  ambient: { color: 0xfff6d0, count: 45, size: 0.07, verticalSpeed: -0.15, sway: 0.5, opacity: 0.8 },
};
