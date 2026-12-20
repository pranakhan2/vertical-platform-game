/**
 * The biome contract (owned by the biomes team; consumed by the core).
 *
 * A biome is pure presentation + a few generator hints. The game runs one
 * biome per Stage, cycling through the biome registry in registration order
 * (stage N uses biome N mod count). To add a biome:
 *
 *   1. Create `src/biomes/<id>/index.ts` exporting a `BiomeDefinition`
 *      (copy `beach/` as a template).
 *   2. Register it in `src/biomes/index.ts` → `registerBuiltInBiomes()`.
 *      The array order there is the stage order.
 *
 * Nothing in core needs to change. The core takes care of:
 *  - blending sky gradient / fog / lights between consecutive biomes over
 *    `BIOMES.BLEND_DISTANCE` metres around each stage boundary,
 *  - creating one background instance per visible stage and cross-fading
 *    them (`presence` 0..1), disposing them when no longer visible,
 *  - skinning each platform with the biome of the stage it belongs to,
 *  - swapping the riser visual when the player enters a stage of another biome,
 *  - running the optional ambient particles.
 *
 * Coordinate conventions: gameplay is the plane z = 0, x ∈ [-columnWidth/2,
 * columnWidth/2]. The camera looks down -z from z ≈ +25..+40 (it moves back on
 * wide screens). Background content should sit at z < -2; the riser surface
 * may come forward to about z = +4. +y is up; heights are metres.
 */
import type * as THREE from 'three';
import type { Rng } from '../core/Rng';
import type { BiomeId, PlatformTypeId } from '../core/types';
import type { PlatformSpec, PlatformVisualState } from '../world/platforms/types';

/** Colours and lighting for a biome. Numbers are 0xRRGGBB in sRGB. */
export interface BiomePalette {
  /** Sky gradient colour at the top of the screen. */
  skyTop: number;
  /** Sky gradient colour at the bottom of the screen (usually matches fog). */
  skyBottom: number;
  /** Fog colour: distant objects fade towards it. */
  fog: number;
  /** Fog start / end distance from the camera (m). Typical: 30 / 140. */
  fogNear: number;
  fogFar: number;
  /** Key light ("sun") colour and intensity. Intensity ~2–3 looks right. */
  sunColor: number;
  sunIntensity: number;
  /** Hemisphere fill light: sky colour, ground colour, intensity (~1–1.6). */
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  /** CSS colour the UI may use to tint banners for this biome. */
  uiAccent: string;
}

/** Context handed to every biome factory. */
export interface BiomeContext {
  /** Seeded RNG unique to this instance (stage) — use it for all randomness. */
  rng: Rng;
  /** The stage this instance is for. */
  stageIndex: number;
  /** How many times the full biome cycle has repeated (0-based). */
  loopIndex: number;
  /** World y where this stage starts / its length (m). Lay content out relative to these. */
  stageStartY: number;
  stageLength: number;
  /** Width of the play column (m). */
  columnWidth: number;
  /** The game camera (read-only: don't move it). Useful to size things to the frustum. */
  camera: THREE.PerspectiveCamera;
}

/** Per-frame view information passed to backgrounds and risers. */
export interface BiomeViewState {
  /** Seconds since last frame (real time, already clamped). */
  dt: number;
  /** Seconds since the game started (monotonic, for animation). */
  time: number;
  /** Camera position (m). */
  cameraX: number;
  cameraY: number;
  /** Visible world height and width (m) at z = 0. */
  viewHeight: number;
  viewWidth: number;
  /**
   * 0..1 how present this instance is. The core already fades all materials
   * by this value (see render/fade.ts); use it for anything extra (e.g. sounds).
   */
  presence: number;
}

/** A live background (parallax layers, clouds, props) for one stage. */
export interface BiomeBackground {
  /** Root object the core adds to the scene and fades. */
  readonly root: THREE.Object3D;
  /** Animate (drifting clouds, bobbing boats...). Called every rendered frame. */
  update(view: BiomeViewState): void;
  /** Free geometries/materials. The core removes `root` from the scene for you. */
  dispose(): void;
}

/** What the core asks a biome to skin. */
export interface PlatformSkinRequest {
  spec: PlatformSpec;
  /** Seeded RNG for this platform (deterministic decoration). */
  rng: Rng;
}

/**
 * The look of one platform instance. Built with its TOP surface at local
 * y = 0, centred on x = 0, spanning `spec.width` along x, around z = 0
 * (depth ~1.2–1.6 m looks good).
 *
 * The core applies generic tells to `root` automatically: position offset,
 * wobble (rotation jitter), fade (opacity via render/fade.ts), landing squash
 * and tilt. Do NOT share materials between instances (fading is per
 * instance); sharing geometries is fine — list them in `sharedResources` so
 * dispose() keeps them.
 */
export interface PlatformSkin {
  readonly root: THREE.Object3D;
  /** Optional extra animation driven by the behaviour's visual state. */
  update?(dt: number, visual: PlatformVisualState, time: number): void;
  dispose(): void;
}

/** The rising hazard's visual (tide, cement, fog...). */
export interface RiserVisual {
  readonly root: THREE.Object3D;
  /** `surfaceY` is the world height of the riser's top surface (m). */
  update(surfaceY: number, view: BiomeViewState): void;
  dispose(): void;
}

/** Simple ambient particle settings (sparkles, petals, dust...), rendered by the core. */
export interface AmbientParticleConfig {
  color: number;
  /** Particles alive around the camera at once. ~30–80. */
  count: number;
  /** Particle size (m). */
  size: number;
  /** Vertical speed (m/s); negative = falling (snow/petals), positive = rising (bubbles). */
  verticalSpeed: number;
  /** Horizontal sway amplitude (m). */
  sway: number;
  /** 0..1 */
  opacity: number;
}

/** A registrable biome. */
export interface BiomeDefinition {
  readonly id: BiomeId;
  /** Shown in the HUD / stage banner, e.g. "Sandy Beach". */
  readonly displayName: string;
  /** Name of this biome's riser for UI copy, e.g. "Tide". */
  readonly riserName: string;
  readonly palette: BiomePalette;
  /** Builds the background for one stage. */
  createBackground(ctx: BiomeContext): BiomeBackground;
  /**
   * Optional custom platform skins. Return null to fall back to the shared
   * default skin (see world/platforms/defaultSkin.ts; you can also call
   * `createDefaultPlatformSkin` yourself with different colours).
   */
  createPlatformSkin?(request: PlatformSkinRequest, ctx: BiomeContext): PlatformSkin | null;
  /** Builds the riser visual (one instance at a time). */
  createRiser(ctx: BiomeContext): RiserVisual;
  /**
   * Optional multipliers on the generator's platform type weights for stages
   * of this biome, e.g. `{ bouncy: 2 }` for a trampoline-happy biome.
   * Keys are platform type ids; missing = 1.
   */
  readonly platformWeights?: Partial<Record<PlatformTypeId, number>>;
  /** Optional ambient particles. */
  readonly ambient?: AmbientParticleConfig;
}
