/**
 * Character module entry point: registries, built-in content, and the
 * factory the core uses to build the player's avatar.
 *
 * Owned by the characters team. To add content, import it here and add it to
 * the arrays in `registerBuiltInCharacters()` (order = shop display order).
 */
import { Registry } from '../core/Registry';
import { COSTUME_SLOTS, type CharacterId, type EquippedCostumes } from '../core/types';
import { mochi } from './characters/mochi';
import { pip } from './characters/pip';
import { heartShades } from './costumes/heartShades';
import { partyHat } from './costumes/partyHat';
import { strawberrySkin } from './costumes/strawberrySkin';
import { sunHat } from './costumes/sunHat';
import { tinyCape } from './costumes/tinyCape';
import { MonsterRig } from './MonsterRig';
import type { CharacterDefinition, CostumeDefinition, MonsterAvatar } from './types';

/** All playable characters (shop order). */
export const characters = new Registry<CharacterDefinition>('character');
/** All costumes (shop order). */
export const costumes = new Registry<CostumeDefinition>('costume');

/** Registers built-in characters and costumes. Idempotent. */
export function registerBuiltInCharacters(): void {
  if (characters.size > 0) return;
  for (const character of [mochi, pip]) characters.register(character);
  for (const costume of [partyHat, sunHat, heartShades, tinyCape, strawberrySkin]) costumes.register(costume);
}

/**
 * Builds the avatar for a character wearing the given costumes. Unknown ids
 * (e.g. content removed since the save was written) are skipped gracefully,
 * and costumes in the wrong slot are ignored.
 */
export function createMonster(characterId: CharacterId, equipped: EquippedCostumes): MonsterAvatar {
  const character = characters.get(characterId) ?? characters.require('mochi');
  const worn: CostumeDefinition[] = [];
  for (const slot of COSTUME_SLOTS) {
    const id = equipped[slot];
    const costume = id ? costumes.get(id) : undefined;
    if (costume && costume.slot === slot) worn.push(costume);
  }
  // Skins first so geometry costumes see the final colours.
  worn.sort((a, b) => (a.slot === 'skin' ? -1 : 0) - (b.slot === 'skin' ? -1 : 0));
  return new MonsterRig(character, worn);
}

export type * from './types';
