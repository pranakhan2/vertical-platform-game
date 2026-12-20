/**
 * Procedural card art for the menus (no image assets):
 *  - `monsterBadge`: a CSS-drawn monster face in the character's own colours,
 *    used on Friends cards and as the wardrobe preview fallback.
 *  - `costumeArt`: an emoji + soft pastel disc for a costume card. The emoji
 *    is guessed from words in the item's id/name ("hat", "crown", "cape"...),
 *    falling back to a per-slot emoji, and the tint is a stable hash of the
 *    id, so every item gets a distinct, consistent look with zero per-item
 *    configuration from the characters team.
 */
import type { CharacterDefinition, CostumeDefinition } from '../character/types';
import type { CostumeSlot } from '../core/types';

/** Default emoji per costume slot. */
export const SLOT_EMOJI: Record<CostumeSlot, string> = { head: '🎩', face: '🕶️', back: '🎒', skin: '🎨' };

/** Player-facing slot names. */
export const SLOT_LABEL: Record<CostumeSlot, string> = { head: 'Hats', face: 'Faces', back: 'Backs', skin: 'Skins' };

/** Keyword → emoji (first match wins, so more specific words come first). */
const KEYWORD_EMOJI: ReadonlyArray<[RegExp, string]> = [
  [/crown|tiara/, '👑'],
  [/party/, '🥳'],
  [/sun ?hat|straw|sombrero/, '👒'],
  [/cap\b|beanie|helmet|hard ?hat/, '⛑️'],
  [/chef/, '👨‍🍳'],
  [/wizard|witch/, '🧙'],
  [/flower|daisy|blossom|petal/, '🌸'],
  [/bow|ribbon/, '🎀'],
  [/ear|bunny/, '🐰'],
  [/antler|horn/, '🦌'],
  [/halo/, '😇'],
  [/frog/, '🐸'],
  [/top ?hat/, '🎩'],
  [/hat/, '🧢'],
  [/heart/, '😍'],
  [/star/, '🤩'],
  [/shade|sunglass/, '🕶️'],
  [/glass|monocle|goggle|spectacle/, '👓'],
  [/mask/, '🎭'],
  [/mustache|moustache|beard/, '🥸'],
  [/blush|freckle|sticker/, '☺️'],
  [/clown|nose/, '🤡'],
  [/cape|cloak/, '🦸'],
  [/wing/, '🪽'],
  [/butterfly/, '🦋'],
  [/jetpack|rocket/, '🚀'],
  [/backpack|bag|pack/, '🎒'],
  [/shell|turtle/, '🐢'],
  [/balloon/, '🎈'],
  [/scarf/, '🧣'],
  [/strawberr/, '🍓'],
  [/mint|leaf|forest|moss/, '🌿'],
  [/galax|space|cosmic|night/, '🌌'],
  [/rainbow/, '🌈'],
  [/gold/, '✨'],
  [/choco|cocoa/, '🍫'],
  [/lemon|banana|sun/, '🍋'],
  [/berry|grape|plum/, '🫐'],
  [/candy|sweet|bubblegum|cotton/, '🍬'],
  [/ocean|sea|wave|aqua/, '🌊'],
  [/cloud|sky/, '☁️'],
  [/fire|lava|ember/, '🔥'],
  [/snow|ice|frost/, '❄️'],
  [/zebra|tiger|stripe/, '🦓'],
  [/dot|spot|leopard/, '🐆'],
];

/** Stable 32-bit hash of a string (FNV-1a). */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** A soft pastel colour derived from an id (same id → same colour). */
export function pastelFor(id: string): string {
  return `hsl(${hash(id) % 360} 85% 86%)`;
}

/** Emoji for a costume. */
export function costumeEmoji(costume: Pick<CostumeDefinition, 'id' | 'displayName' | 'slot'>): string {
  const words = `${costume.id} ${costume.displayName}`.toLowerCase().replace(/[-_]/g, ' ');
  for (const [pattern, emoji] of KEYWORD_EMOJI) if (pattern.test(words)) return emoji;
  return SLOT_EMOJI[costume.slot];
}

/** Markup of a costume's card art. */
export function costumeArt(costume: Pick<CostumeDefinition, 'id' | 'displayName' | 'slot'>): string {
  return `<div class="item-art" style="--tint:${pastelFor(costume.id)}"><span>${costumeEmoji(costume)}</span></div>`;
}

/** 0xRRGGBB → CSS hex. */
function css(color: number | undefined, fallback: string): string {
  return color === undefined ? fallback : `#${color.toString(16).padStart(6, '0')}`;
}

/**
 * Markup of a little CSS monster face in a character's colours (body, belly,
 * cheeks, eye colour; cat/bunny/round ears and horns where defined).
 */
export function monsterBadge(character: Pick<CharacterDefinition, 'id' | 'look'>, size: 'sm' | 'lg' = 'sm'): string {
  const look = character.look;
  const ears = look.ears && look.ears !== 'none' ? `<i class="ear ${look.ears} l"></i><i class="ear ${look.ears} r"></i>` : '';
  const horns = look.horns ? '<i class="horn l"></i><i class="horn r"></i>' : '';
  const antenna = look.antenna ? '<i class="antenna"></i>' : '';
  const style = [
    `--body:${css(look.bodyColor, '#ff9ec4')}`,
    `--belly:${css(look.bellyColor, '#fff1f6')}`,
    `--cheek:${css(look.cheekColor, '#ff7eb6')}`,
    `--eye:${css(look.eyeColor, '#3b2a4f')}`,
    `--ear:${css(look.earColor ?? look.bodyColor, '#ff9ec4')}`,
    `--horn:${css(look.hornColor, '#fff3c4')}`,
  ].join(';');
  return `<div class="monster-badge ${size}" style="${style}">${ears}${horns}${antenna}<div class="mb-body"><i class="mb-belly"></i><i class="mb-eye l"></i><i class="mb-eye r"></i><i class="mb-cheek l"></i><i class="mb-cheek r"></i><i class="mb-mouth"></i></div></div>`;
}
