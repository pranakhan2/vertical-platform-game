/**
 * Shared fixtures for the meta-game tests: tiny fake registries and a
 * GameServices-like bundle that `installMeta` accepts (no DOM, no three.js).
 */
import { EventBus } from '../src/core/EventBus';
import type { GameEvents } from '../src/core/events';
import { Registry } from '../src/core/Registry';
import { MemoryStorage, SaveStore } from '../src/core/SaveData';
import type { GameServices } from '../src/core/services';
import type { BiomeDefinition } from '../src/biomes/types';
import type { CharacterDefinition, CostumeDefinition } from '../src/character/types';
import type { CostumeSlot } from '../src/core/types';
import { installMeta } from '../src/meta';

/** A fake costume definition. */
export function costume(id: string, slot: CostumeSlot, priceCoins: number): CostumeDefinition {
  return { id, slot, displayName: id.toUpperCase(), description: '', priceCoins, build: () => undefined };
}

/** A fake character definition. */
export function character(id: string, priceStars: number): CharacterDefinition {
  return { id, displayName: id, description: '', priceStars, look: {} } as unknown as CharacterDefinition;
}

/** A fake biome definition (only id + names are read by meta). */
export function biome(id: string, displayName: string): BiomeDefinition {
  return { id, displayName, riserName: 'Tide' } as unknown as BiomeDefinition;
}

/** Builds registries + save + bus and installs the meta module. */
export function metaSetup(storage = new MemoryStorage()) {
  const events = new EventBus<GameEvents>();
  const save = new SaveStore(storage);
  const costumes = new Registry<CostumeDefinition>('costume');
  for (const c of [costume('hat', 'head', 50), costume('crown', 'head', 300), costume('shades', 'face', 80), costume('cape', 'back', 120)]) {
    costumes.register(c);
  }
  const characters = new Registry<CharacterDefinition>('character');
  characters.register(character('mochi', 0));
  characters.register(character('pip', 10));
  const biomes = new Registry<BiomeDefinition>('biome');
  biomes.register(biome('beach', 'Sandy Beach'));
  biomes.register(biome('forest', 'Forest'));
  const services = {
    events,
    save,
    registries: { costumes, characters, biomes, platformTypes: new Registry('platform type') },
  } as unknown as GameServices;
  const meta = installMeta(services);
  return { events, save, storage, meta, registries: services.registries };
}

/** Emits a stage clear with the given star rating. */
export function emitStageCleared(events: EventBus<GameEvents>, stageIndex: number, stars: number, biomeId = 'beach'): void {
  events.emit('stageCleared', {
    stageIndex,
    biomeId,
    stars,
    breakdown: { reached: true, allStars: stars >= 2, noBubble: stars >= 3 },
    bonusCoins: 0,
  });
}

/** Emits a Perfect landing with a combo count. */
export function emitPerfect(events: EventBus<GameEvents>, combo: number, multiplier = 1): void {
  events.emit('perfect', { combo, multiplier, x: 0, y: 0 });
}
