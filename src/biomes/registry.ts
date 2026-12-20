/**
 * The biome registry. Registration order = stage order (stage N uses biome
 * N mod count). Populated by `registerBuiltInBiomes()` in ./index.ts.
 */
import { Registry } from '../core/Registry';
import type { BiomeDefinition } from './types';

/** All registered biomes, in stage order. */
export const biomes = new Registry<BiomeDefinition>('biome');

/** The biome used by a stage. Throws if no biome is registered. */
export function biomeForStage(stageIndex: number): BiomeDefinition {
  const all = biomes.all();
  if (all.length === 0) throw new Error('No biomes registered');
  const index = ((stageIndex % all.length) + all.length) % all.length;
  return all[index]!;
}
