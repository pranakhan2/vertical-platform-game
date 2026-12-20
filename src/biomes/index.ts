/**
 * Biome module entry point. Owned by the biomes team.
 *
 * `registerBuiltInBiomes()` registers every biome in STAGE ORDER: stage 0
 * uses the first, stage 1 the second, ... and the cycle repeats (a Loop).
 * To add a biome, import it and append it to the list below — nothing else in
 * the codebase needs to change.
 */
import { beach } from './beach';
import { city } from './city';
import { construction } from './construction';
import { forest } from './forest';
import { sky } from './sky';
import { biomes } from './registry';

/** Registers built-in biomes in stage order. Idempotent. */
export function registerBuiltInBiomes(): void {
  if (biomes.size > 0) return;
  for (const biome of [beach, construction, city, forest, sky]) biomes.register(biome);
}

export { biomes, biomeForStage } from './registry';
export type * from './types';
