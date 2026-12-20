/**
 * Small shared primitive types used across module boundaries.
 *
 * These are deliberately tiny and stable: biomes, characters, meta-game and UI
 * all reference them, so changing one is a cross-team change.
 */

/** Identifier of a platform type, e.g. 'solid', 'moving'. See src/world/platforms. */
export type PlatformTypeId = string;

/** Identifier of a biome, e.g. 'beach'. See src/biomes. */
export type BiomeId = string;

/** Identifier of a playable monster character, e.g. 'mochi'. See src/character. */
export type CharacterId = string;

/** Identifier of a costume item, e.g. 'party-hat'. See src/character/costumes. */
export type CostumeId = string;

/** The four costume slots (GDD §10). One item per slot. */
export type CostumeSlot = 'head' | 'face' | 'back' | 'skin';

/** All costume slots, in display order. */
export const COSTUME_SLOTS: readonly CostumeSlot[] = ['head', 'face', 'back', 'skin'];

/** Map of slot → equipped costume id (or null when the slot is empty). */
export type EquippedCostumes = Record<CostumeSlot, CostumeId | null>;

/** How well a landing was placed on its platform. */
export type LandingQuality = 'perfect' | 'good' | 'edge';

/**
 * Top-level game state machine.
 *  - title:   title screen, world visible in the background, no simulation of the player
 *  - playing: normal gameplay
 *  - rescue:  Bubble Rescue animation in progress (input ignored)
 *  - paused:  simulation frozen, pause menu open
 */
export type GameStateName = 'title' | 'playing' | 'rescue' | 'paused';

/** A 2D point/vector on the gameplay plane (z = 0). */
export interface Vec2 {
  x: number;
  y: number;
}

/** A 3D point in world space. */
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}
