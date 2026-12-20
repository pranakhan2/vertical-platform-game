/**
 * Building blocks for biome backgrounds:
 *
 *  - `buildCloudLayers`: depth layers of drifting puffy clouds spread over a
 *    stage (each cloud is merged into one mesh and drifts on its own).
 *  - `buildFlankers`: props repeated up both sides of the play column
 *    (scaffolds, buildings, trunks...), each merged into its own mesh so
 *    off-screen ones are frustum-culled.
 *  - `buildGlowDisc`: a sun/moon disc with a soft additive halo.
 *
 * All content is laid out relative to the stage (`ctx.stageStartY`) and uses
 * `ctx.rng`, so a stage always looks the same for a given run seed.
 */
import * as THREE from 'three';
import type { Rng } from '../../core/Rng';
import { puffCloud } from '../../render/geometry';
import { glowMaterial } from '../../render/materials';
import { fastMergeStatic } from './fastMerge';
import type { ModelBuilder } from '../../render/ModelBuilder';
import type { BiomeContext } from '../types';
import type { Drifter } from './motion';
import { NO_SHADOW } from './skinParts';

/**
 * A toon material for background props, lightened by a WHITE emissive "lift"
 * (a cheap stand-in for aerial haze). Props built with the same `lift` differ
 * only in base colour, so `mergeStatic` bakes them into ONE draw call — use
 * one lift value per layer rather than a per-colour emissive.
 */
export function liftedToon(b: ModelBuilder, colour: number, lift: number, options: { transparent?: boolean; opacity?: number } = {}): THREE.MeshToonMaterial {
  return b.toon(colour, { emissive: 0xffffff, emissiveIntensity: lift, ...options });
}

/** One depth layer of clouds. */
export interface CloudLayer {
  /** Depth (m, negative = behind the play plane). */
  z: number;
  /** Clouds in the layer over the whole stage height. */
  count: number;
  /** Cloud size range (m). */
  size: readonly [number, number];
  /** Drift speed (m/s); each cloud gets ±30 %. */
  speed: number;
  /** Half width (m) of the band the clouds wrap within. */
  halfRange: number;
  colour: number;
  /** Emissive lift (0..1): clouds should glow softly rather than look grey. */
  glow?: number;
  /** Optional transparency (thin mist clouds). */
  opacity?: number;
  /** Set false to keep the clouds crisp white even when the biome's fog is tinted. Default true. */
  fog?: boolean;
  /** Override the vertical extent: [bottom, top] in metres relative to the stage start. */
  band?: readonly [number, number];
}

/** Builds drifting cloud layers; update them with `updateDrifters`. */
export function buildCloudLayers(b: ModelBuilder, ctx: BiomeContext, layers: readonly CloudLayer[]): Drifter[] {
  const rng = ctx.rng;
  const drifters: Drifter[] = [];
  for (const layer of layers) {
    const transparent = layer.opacity !== undefined && layer.opacity < 1;
    const material = b.toon(layer.colour, {
      emissive: layer.colour,
      emissiveIntensity: layer.glow ?? 0.25,
      transparent,
      opacity: layer.opacity ?? 1,
      fog: layer.fog ?? true,
    });
    const [bandBottom, bandTop] = layer.band ?? [-20, ctx.stageLength + 20];
    const bottom = ctx.stageStartY + bandBottom;
    const height = bandTop - bandBottom;
    for (let i = 0; i < layer.count; i++) {
      const cloud = puffCloud(rng.next.bind(rng), material, rng.range(layer.size[0], layer.size[1]), rng.int(3, 6));
      cloud.traverse((node) => {
        if ((node as THREE.Mesh).isMesh) b.own((node as THREE.Mesh).geometry);
      });
      // Even vertical spread with jitter so no stretch of sky is empty.
      cloud.position.set(0, bottom + ((i + rng.range(0.1, 0.9)) / layer.count) * height, layer.z + rng.range(-4, 4));
      b.root.add(cloud);
      fastMergeStatic(b, cloud);
      cloud.userData['keepSeparate'] = true;
      drifters.push({ object: cloud, speed: layer.speed * rng.range(0.7, 1.3), halfRange: layer.halfRange, baseX: rng.range(-layer.halfRange, layer.halfRange) });
    }
  }
  return drifters;
}

/** Options for `buildFlankers`. */
export interface FlankerOptions {
  /** Vertical spacing (m) between props on one side. */
  spacing: number;
  /** Distance (m) beyond the column edge: [min, max]. */
  offset: readonly [number, number];
  /** Depth (m): [min, max]. */
  z: readonly [number, number];
  /**
   * Builds one prop into `group` (local origin = its base) using builder `b`.
   * `side` is -1 (left) or 1 (right).
   */
  build(b: ModelBuilder, group: THREE.Group, side: -1 | 1, rng: Rng, index: number): void;
  /** Vertical jitter (m). Default 2. */
  jitter?: number;
}

/**
 * Props up both sides of the column. Each prop is merged into a single mesh
 * (per material batch) and kept separate from the rest of the background, so
 * the renderer can cull the ones that are off screen.
 */
export function buildFlankers(b: ModelBuilder, ctx: BiomeContext, options: FlankerOptions): THREE.Group[] {
  const rng = ctx.rng;
  const groups: THREE.Group[] = [];
  const edge = ctx.columnWidth / 2;
  const jitter = options.jitter ?? 2;
  let index = 0;
  for (let y = ctx.stageStartY - 10; y < ctx.stageStartY + ctx.stageLength + 10; y += options.spacing) {
    for (const side of [-1, 1] as const) {
      const group = b.group(b.root, 'flanker');
      group.position.set(side * (edge + rng.range(options.offset[0], options.offset[1])), y + rng.range(-jitter, jitter), rng.range(options.z[0], options.z[1]));
      options.build(b, group, side, rng, index++);
      // Background props neither cast nor receive shadows; normalising the flags
      // also lets parts built with different flags merge into the same batch.
      group.traverse((node) => {
        node.castShadow = false;
        node.receiveShadow = false;
      });
      fastMergeStatic(b, group);
      group.userData['keepSeparate'] = true;
      groups.push(group);
    }
  }
  return groups;
}

/** A flat sun or moon disc with a soft additive halo. Returns the disc. */
export function buildGlowDisc(b: ModelBuilder, parent: THREE.Object3D, position: THREE.Vector3, radius: number, colour: number, haloColour: number, haloScale = 6, haloOpacity = 0.5): THREE.Mesh {
  const disc = b.mesh(new THREE.CircleGeometry(radius, 40), b.unlit(colour, { fog: false }), parent, NO_SHADOW);
  disc.position.copy(position);
  const halo = new THREE.Sprite(b.own(glowMaterial(haloColour, haloOpacity)));
  halo.scale.setScalar(radius * haloScale);
  halo.position.copy(position).add(new THREE.Vector3(0, 0, 0.5));
  parent.add(halo);
  return disc;
}
