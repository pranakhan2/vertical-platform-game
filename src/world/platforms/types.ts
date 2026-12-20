/**
 * Platform contracts: the data the level generator produces (`PlatformSpec`),
 * the runtime logic each type plugs in (`PlatformBehaviour`), and the
 * registrable definition tying them together (`PlatformTypeDefinition`).
 *
 * How a platform works end to end:
 *   LevelGenerator --PlatformSpec--> World --createBehaviour--> PlatformBehaviour
 *                                         --biome skin factory--> PlatformSkin (visuals)
 * Each frame the World ticks the behaviour, moves the skin by the behaviour's
 * offset and applies the generic visual tells in `PlatformVisualState`
 * (wobble, fade, landing squash) so every biome skin gets them for free.
 *
 * Geometry convention: `spec.y` is the TOP surface (what you stand on) and
 * `spec.x` the centre. Skins are built with their top at local y = 0.
 */
import type { PlatformTypeId } from '../../core/types';

/** Per-instance parameters the generator rolls for behaviours. */
export interface PlatformParams {
  /** Moving: half travel distance (m). */
  moveAmplitude?: number;
  /** Moving: angular speed (rad/s). */
  moveSpeed?: number;
  /** Moving / blinking: phase offset (0..1 of a cycle) so neighbours aren't in sync. */
  phase?: number;
  /** Blinking: full cycle length (s). */
  blinkPeriod?: number;
}

/** One platform, as data. Produced by the generator; deterministic per seed. */
export interface PlatformSpec {
  /** Unique, increasing id within a run. */
  id: number;
  typeId: PlatformTypeId;
  /** Centre x of the anchor position (m). Platforms always lie fully inside the column. */
  x: number;
  /** Top surface y (m). */
  y: number;
  /** Width (m). */
  width: number;
  /** Stage this platform belongs to (decides its biome skin). */
  stageIndex: number;
  /** True for checkpoint/summit platforms. */
  isCheckpoint: boolean;
  /** True for the Summit checkpoint that ends a stage. */
  isSummit: boolean;
  /** True for side-route platforms that are not part of the guaranteed path. */
  isBranch: boolean;
  params: PlatformParams;
}

/**
 * Generic visual state that every skin receives; the World applies the
 * standard tells automatically (see PlatformEntity), skins may add more.
 */
export interface PlatformVisualState {
  /** 0..1 shaking intensity (crumbling warning). */
  wobble: number;
  /** 0..1 overall visibility (blinking, respawn fade). */
  opacity: number;
  /** 0..1 flicker warning that the platform is about to vanish. */
  warning: number;
  /** 0..1 impulse when landed on, decays quickly; drives a little squash. */
  impact: number;
  /** Rotation (radians around z) e.g. a falling platform tumbling. */
  tilt: number;
  /** True while broken / despawned (skin hidden). */
  hidden: boolean;
}

/** Runtime behaviour of one platform instance. */
export interface PlatformBehaviour {
  /** Displacement from the spec anchor (m). The platform is drawn and collides at anchor + offset. */
  readonly offsetX: number;
  readonly offsetY: number;
  /** Whether the platform can currently be landed on / stood on. */
  readonly solid: boolean;
  /** Visual state for skins. */
  readonly visual: PlatformVisualState;
  /** Launch-speed multiplier for jumps taken from this platform (bouncy > 1). */
  readonly jumpSpeedMultiplier: number;
  /** Advances the behaviour. `dt` in seconds. */
  update(dt: number): void;
  /** Called when the player lands on it. */
  onLand(): void;
  /** Called when the player leaves it (jumps off or it disappears). */
  onLeave(): void;
  /**
   * True on the frame the platform broke/fell (so the World can emit
   * `platformBroke` and spawn crumbs). Reset by the World after reading.
   */
  consumeBrokeFlag(): boolean;
}

/** Hints the level generator uses when choosing and placing this type. */
export interface PlatformGeneratorHints {
  /** Relative weight at difficulty 0 (0 = never on the main route at that difficulty). */
  baseWeight: number;
  /** Weight added per unit of difficulty (difficulty is 0..1). */
  weightPerDifficulty: number;
  /** Type is only used at or above this difficulty. */
  minDifficulty: number;
  /** Width range (m) at difficulty 0; scaled narrower with difficulty. */
  widthRange: readonly [number, number];
  /**
   * The player may need to wait before jumping TO it (it moves / blinks), so
   * the previous platform must be one you can safely stand on.
   */
  requiresWaiting: boolean;
  /** You must leave it soon (crumbling/falling): the next platform must not require waiting. */
  isHazard: boolean;
  /** Can coins/stars be placed above it? */
  canCarryCollectibles: boolean;
  /** Good candidate for risky star side-routes. */
  usableForBranches: boolean;
}

/** A registrable platform type. */
export interface PlatformTypeDefinition {
  /** Unique id, e.g. 'solid'. Biome skins and weights refer to it. */
  readonly id: PlatformTypeId;
  /** For debug overlays and docs. */
  readonly displayName: string;
  readonly generator: PlatformGeneratorHints;
  /** Creates the runtime behaviour for one instance. */
  createBehaviour(spec: PlatformSpec): PlatformBehaviour;
}

/** Ids of the built-in platform types, for convenient typed references. */
export const PlatformTypes = {
  SOLID: 'solid',
  MOVING: 'moving',
  CRUMBLING: 'crumbling',
  FALLING: 'falling',
  BOUNCY: 'bouncy',
  BLINKING: 'blinking',
  CHECKPOINT: 'checkpoint',
} as const;
