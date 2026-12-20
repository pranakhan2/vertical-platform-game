/**
 * Character module entry point: registries, built-in content, and the
 * factory the core uses to build the player's avatar.
 *
 * Owned by the characters team. To add content, import it here and add it to
 * the arrays in `registerBuiltInCharacters()` (order = shop display order;
 * costumes are listed cheapest-first within each slot).
 *
 * For a rotating 3D preview of a look (Wardrobe), see `MonsterPreview.ts`.
 */
import { Registry } from '../core/Registry';
import { COSTUME_SLOTS, type CharacterId, type EquippedCostumes } from '../core/types';
import { blip } from './characters/blip';
import { ember } from './characters/ember';
import { floof } from './characters/floof';
import { miso } from './characters/miso';
import { mochi } from './characters/mochi';
import { pip } from './characters/pip';
import { wobble } from './characters/wobble';
import { backpack } from './costumes/backpack';
import { balloon } from './costumes/balloon';
import { beanie } from './costumes/beanie';
import { bumbleSkin } from './costumes/bumbleSkin';
import { chefHat } from './costumes/chefHat';
import { clownNose } from './costumes/clownNose';
import { crown } from './costumes/crown';
import { daisy } from './costumes/daisy';
import { fairyWings } from './costumes/fairyWings';
import { goldenSkin } from './costumes/goldenSkin';
import { headphones } from './costumes/headphones';
import { heartShades } from './costumes/heartShades';
import { jetpack } from './costumes/jetpack';
import { mintSkin } from './costumes/mintSkin';
import { monocle } from './costumes/monocle';
import { moustache } from './costumes/moustache';
import { partyHat } from './costumes/partyHat';
import { polkaSkin } from './costumes/polkaSkin';
import { propellerCap } from './costumes/propellerCap';
import { rainbowSkin } from './costumes/rainbowSkin';
import { roundGlasses } from './costumes/roundGlasses';
import { snailShell } from './costumes/snailShell';
import { starrySkin } from './costumes/starrySkin';
import { starShades } from './costumes/starShades';
import { strawberrySkin } from './costumes/strawberrySkin';
import { sunHat } from './costumes/sunHat';
import { tinyCape } from './costumes/tinyCape';
import { MonsterRig } from './MonsterRig';
import type { CharacterDefinition, CostumeDefinition, MonsterAvatar, Rarity } from './types';

/** All playable characters (shop order). */
export const characters = new Registry<CharacterDefinition>('character');
/** All costumes (shop order). */
export const costumes = new Registry<CostumeDefinition>('costume');

/** Built-in characters, cheapest first (Mochi is the free starter). */
const BUILT_IN_CHARACTERS: readonly CharacterDefinition[] = [mochi, pip, miso, floof, blip, wobble, ember];

/** Built-in costumes, grouped by slot, cheapest first within a slot. */
const BUILT_IN_COSTUMES: readonly CostumeDefinition[] = [
  // head
  partyHat, beanie, daisy, sunHat, headphones, chefHat, propellerCap, crown,
  // face
  roundGlasses, heartShades, moustache, clownNose, starShades, monocle,
  // back
  backpack, balloon, tinyCape, snailShell, fairyWings, jetpack,
  // skin
  mintSkin, polkaSkin, bumbleSkin, strawberrySkin, starrySkin, rainbowSkin, goldenSkin,
];

/** Registers built-in characters and costumes. Idempotent. */
export function registerBuiltInCharacters(): void {
  if (characters.size > 0) return;
  for (const character of BUILT_IN_CHARACTERS) characters.register(character);
  for (const costume of BUILT_IN_COSTUMES) costumes.register(costume);
}

/** Price thresholds (coins, inclusive lower bounds) for derived rarity tiers. */
const RARITY_FROM: ReadonlyArray<readonly [Rarity, number]> = [
  ['legendary', 1000],
  ['epic', 500],
  ['rare', 200],
  ['common', 0],
];

/**
 * Rarity tier of a costume for shop badges: its explicit `rarity`, otherwise
 * derived from the price (common < 200 ≤ rare < 500 ≤ epic < 1000 ≤ legendary).
 */
export function costumeRarity(costume: CostumeDefinition): Rarity {
  if (costume.rarity) return costume.rarity;
  for (const [rarity, from] of RARITY_FROM) if (costume.priceCoins >= from) return rarity;
  return 'common';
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

export { MonsterPreview } from './MonsterPreview';
export type { MonsterPreviewOptions } from './MonsterPreview';
export type * from './types';
