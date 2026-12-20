/**
 * Character & costume contracts (owned by the characters team; consumed by
 * the core and the meta-game shop).
 *
 * - A `CharacterDefinition` describes a monster: mostly data (`MonsterLook`)
 *   plus an optional `decorate` hook for unique parts. All characters share
 *   the same physics (GDD §10: purely cosmetic).
 * - A `CostumeDefinition` is an item for one slot (`head`, `face`, `back`,
 *   `skin`). Geometry costumes attach to the matching anchor on the rig; skin
 *   costumes recolour the rig's materials (and may add small details).
 * - `MonsterAvatar` is what the core drives every frame. `MonsterRig`
 *   (MonsterRig.ts) is the standard implementation.
 *
 * To add a character: create `src/character/characters/<id>.ts` exporting a
 * CharacterDefinition and register it in `src/character/index.ts`.
 * To add a costume: create `src/character/costumes/<id>.ts` exporting a
 * CostumeDefinition and register it in `src/character/index.ts`.
 * The shop (src/meta) lists whatever is registered.
 *
 * Rig coordinate frame: origin at the monster's feet, +y up, facing +z (the
 * camera). The body is roughly 0.9 m wide and 0.85 m tall.
 */
import type * as THREE from 'three';
import type { ModelBuilder } from '../render/ModelBuilder';
import type { CharacterId, CostumeId, CostumeSlot } from '../core/types';

/** Ear styles the standard rig can build. */
export type EarStyle = 'none' | 'round' | 'cat' | 'bunny';

/** Data describing a monster's appearance for the standard rig. Colours are 0xRRGGBB. */
export interface MonsterLook {
  bodyColor: number;
  bellyColor: number;
  cheekColor: number;
  /** Pupil colour. */
  eyeColor: number;
  footColor: number;
  /** Ellipsoid radii of the body (m). Defaults: 0.46 wide, 0.42 half-height, 0.42 deep. */
  bodyRadiusX?: number;
  bodyRadiusY?: number;
  bodyRadiusZ?: number;
  /** Eye size multiplier (1 = default big cute eyes). */
  eyeScale?: number;
  ears?: EarStyle;
  earColor?: number;
  horns?: boolean;
  hornColor?: number;
  /** A little antenna with a bobble on top. */
  antenna?: boolean;
  tail?: boolean;
}

/** Live expression the rig can show. */
export type MonsterExpression = 'neutral' | 'happy' | 'joy' | 'surprised' | 'focused';

/** Per-frame motion info the core sends to the avatar. */
export interface MonsterMotionState {
  /** Velocity (m/s). */
  vx: number;
  vy: number;
  grounded: boolean;
  /** True while the player is dragging to aim (and standing). */
  aiming: boolean;
  /** Aim angle (degrees from vertical, + = right) and power 0..1, valid while aiming. */
  aimAngle: number;
  aimPower: number;
  /** 0..1 rescue bubble size (0 = no bubble). */
  bubble: number;
}

/** Recolourable materials of the standard rig (what skin costumes edit). */
export interface MonsterMaterials {
  body: THREE.MeshToonMaterial;
  belly: THREE.MeshToonMaterial;
  cheek: THREE.MeshToonMaterial;
  foot: THREE.MeshToonMaterial;
  ear: THREE.MeshToonMaterial;
  eye: THREE.MeshToonMaterial;
}

/** Attachment points on the rig. All are children of the squash pivot, so they squash with the body. */
export interface MonsterAnchors {
  /** Top of the head, +y up. Hats go here. */
  head: THREE.Object3D;
  /** Centre of the face on the body surface, +z out of the face. Glasses go here (eyes at x ≈ ±0.15). */
  face: THREE.Object3D;
  /** Centre of the back, +z points INTO the body. Capes/backpacks go here. */
  back: THREE.Object3D;
  /** Body centre (for skin details that wrap the body). */
  body: THREE.Object3D;
}

/** What costume and decoration hooks receive. */
export interface CostumeBuildContext {
  /** Builder that owns the costume's resources (disposed with the rig). */
  builder: ModelBuilder;
  anchors: MonsterAnchors;
  materials: MonsterMaterials;
  /** The resolved look (defaults filled in). */
  look: Required<MonsterLook>;
}

/** Optional per-frame animation returned by a costume (e.g. a fluttering cape). */
export interface CostumeAnimator {
  update(dt: number, motion: MonsterMotionState): void;
}

/** A playable monster. */
export interface CharacterDefinition {
  readonly id: CharacterId;
  readonly displayName: string;
  readonly description: string;
  /** Price in Stars (0 = starter). */
  readonly priceStars: number;
  readonly look: MonsterLook;
  /** Optional unique extra parts (built after the standard body). */
  decorate?(ctx: CostumeBuildContext): CostumeAnimator | void;
}

/** A wearable item. */
export interface CostumeDefinition {
  readonly id: CostumeId;
  readonly slot: CostumeSlot;
  readonly displayName: string;
  readonly description: string;
  /** Price in coins (GDD §9: 50–1500). */
  readonly priceCoins: number;
  /**
   * Builds the item. Head/face/back items attach meshes to the matching
   * anchor; skin items usually recolour `ctx.materials`.
   */
  build(ctx: CostumeBuildContext): CostumeAnimator | void;
}

/** The interface the core uses to drive a monster. */
export interface MonsterAvatar {
  /** Root object; the core positions it at the player's feet. */
  readonly root: THREE.Object3D;
  /** Per-frame animation. */
  update(dt: number, motion: MonsterMotionState): void;
  /** Take-off impulse (stretch). */
  onJump(power: number): void;
  /** Touch-down impulse (squash) with the downward speed at impact (m/s). */
  onLand(impactSpeed: number): void;
  /** Briefly show an expression (e.g. 'joy' on a Perfect). */
  showExpression(expression: MonsterExpression, seconds: number): void;
  dispose(): void;
}
