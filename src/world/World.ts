/**
 * The live level: spawns platforms/pickups ahead of the camera, despawns
 * them behind, and answers gameplay queries (landing tests, pickups).
 *
 * Data flow:
 *   LevelGenerator → specs (cheap data, kept for a while)
 *   specs within the active window → PlatformEntity / CollectibleEntity (scene objects)
 *
 * The active window is [min(cameraBottom, lastCheckpoint) - margin, cameraTop + SPAWN_AHEAD].
 * Keeping everything above the last checkpoint alive guarantees the route is
 * intact after a Bubble Rescue. Specs far below the checkpoint are pruned, so
 * memory stays flat during an endless climb.
 */
import * as THREE from 'three';
import { WORLD } from '../config/tuning';
import { Rng, hashSeed } from '../core/Rng';
import type { PlatformSkin } from '../biomes/types';
import { CollectibleEntity, CollectibleVisuals } from './Collectibles';
import { LevelGenerator, type CollectibleSpec, type StageWeightResolver } from './LevelGenerator';
import { PlatformEntity } from './PlatformEntity';
import { platformTypes } from './platforms/registry';
import type { PlatformSpec } from './platforms/types';

/** Creates the skin for a platform (provided by the BiomeDirector). */
export type SkinFactory = (spec: PlatformSpec, rng: Rng) => PlatformSkin;

/** Result of a landing test. */
export interface LandingHit {
  platform: PlatformEntity;
  /** Top surface y at the moment of contact. */
  y: number;
}

/** Specs further than this (m) below the active window are forgotten. */
const PRUNE_DISTANCE = 30;

export class World {
  /** Scene group holding all platforms and pickups. */
  readonly root = new THREE.Group();
  readonly generator: LevelGenerator;

  private readonly specs = new Map<number, PlatformSpec>();
  private readonly collectibleSpecs = new Map<number, CollectibleSpec>();
  private readonly platforms = new Map<number, PlatformEntity>();
  private readonly collectibles = new Map<number, CollectibleEntity>();
  /** Ids of pickups already collected this run (never respawn). */
  private readonly collectedIds = new Set<number>();
  private readonly visuals = new CollectibleVisuals();

  constructor(
    readonly seed: number,
    biomeCount: number,
    stageWeights: StageWeightResolver,
    private readonly skinFactory: SkinFactory,
  ) {
    this.root.name = 'world';
    this.generator = new LevelGenerator({ seed, types: platformTypes.all(), biomeCount, stageWeights });
  }

  /** All live platform entities. */
  get activePlatforms(): IterableIterator<PlatformEntity> {
    return this.platforms.values();
  }

  /** Number of live scene objects (for leak checks in tests/debug). */
  get liveCounts(): { platforms: number; collectibles: number; specs: number } {
    return { platforms: this.platforms.size, collectibles: this.collectibles.size, specs: this.specs.size };
  }

  /** Looks up a live platform by id. */
  getPlatform(id: number): PlatformEntity | undefined {
    return this.platforms.get(id);
  }

  /** All specs currently known (live or not), e.g. for teleporting. */
  knownSpecs(): IterableIterator<PlatformSpec> {
    return this.specs.values();
  }

  /** Total stars generated for a stage. */
  starsInStage(stageIndex: number): number {
    return this.generator.starsInStage(stageIndex);
  }

  /**
   * Ensures generation and spawning cover [low, high] and despawns the rest.
   * Call once per frame with the camera bounds.
   */
  updateWindow(low: number, high: number): void {
    const chunk = this.generator.generateUpTo(high + WORLD.SPAWN_AHEAD);
    for (const spec of chunk.platforms) this.specs.set(spec.id, spec);
    for (const spec of chunk.collectibles) this.collectibleSpecs.set(spec.id, spec);

    const spawnHigh = high + WORLD.SPAWN_AHEAD;
    for (const spec of this.specs.values()) {
      const inside = spec.y >= low && spec.y <= spawnHigh;
      const live = this.platforms.get(spec.id);
      if (inside && !live) this.spawnPlatform(spec);
      else if (!inside && live) this.despawnPlatform(spec.id);
      else if (spec.y < low - PRUNE_DISTANCE) this.specs.delete(spec.id);
    }

    for (const spec of this.collectibleSpecs.values()) {
      if (this.collectedIds.has(spec.id)) continue;
      const ridesPlatform = spec.platformId !== null;
      const host = ridesPlatform ? this.platforms.get(spec.platformId!) ?? null : null;
      // Pickups on a platform live exactly as long as their platform does.
      const inside = ridesPlatform ? host !== null : spec.y >= low && spec.y <= spawnHigh;
      const live = this.collectibles.get(spec.id);
      if (inside && !live) {
        this.collectibles.set(spec.id, new CollectibleEntity(spec, this.visuals, this.root, host));
      } else if (!inside && live && !live.collected) {
        live.dispose();
        this.collectibles.delete(spec.id);
      }
      const anchorY = ridesPlatform ? this.specs.get(spec.platformId!)?.y ?? -Infinity : spec.y;
      if (!inside && anchorY < low - PRUNE_DISTANCE) this.collectibleSpecs.delete(spec.id);
    }
  }

  /** Ticks all live platforms and pickups. */
  update(dt: number): void {
    for (const platform of this.platforms.values()) platform.update(dt);
    for (const [id, pickup] of this.collectibles) {
      pickup.update(dt);
      if (pickup.finished) {
        pickup.dispose();
        this.collectibles.delete(id);
      }
    }
  }

  /**
   * One-way platform landing test for a falling point moving from
   * `prevFeetY` to `feetY` at horizontal position `x`. Returns the highest
   * solid platform whose top was crossed from above, or null.
   *
   * The platform's own motion this step (deltaY) is accounted for, so a
   * platform moving up into the feet still counts as a landing.
   */
  findLanding(x: number, prevFeetY: number, feetY: number, footHalfWidth: number): LandingHit | null {
    let best: LandingHit | null = null;
    for (const platform of this.platforms.values()) {
      if (!platform.solid) continue;
      if (Math.abs(x - platform.x) > platform.halfWidth + footHalfWidth) continue;
      const top = platform.y;
      const previousTop = top - platform.deltaY;
      // Small tolerance so resting exactly on the surface counts.
      const wasAbove = prevFeetY >= previousTop - 0.02;
      const isBelow = feetY <= top;
      if (wasAbove && isBelow && (!best || top > best.y)) best = { platform, y: top };
    }
    return best;
  }

  /**
   * Collects every pickup within `radius` of (x, y). Returns the specs
   * collected this call (each one is only ever returned once per run).
   */
  collectNear(x: number, y: number, radius: number): CollectibleSpec[] {
    const collected: CollectibleSpec[] = [];
    const radiusSq = radius * radius;
    for (const pickup of this.collectibles.values()) {
      if (pickup.collected) continue;
      const dx = pickup.x - x;
      const dy = pickup.y - y;
      if (dx * dx + dy * dy > radiusSq) continue;
      pickup.collect();
      this.collectedIds.add(pickup.spec.id);
      collected.push(pickup.spec);
    }
    return collected;
  }

  /** World position of a live pickup (for FX), or null. */
  pickupPosition(id: number): { x: number; y: number } | null {
    const pickup = this.collectibles.get(id);
    return pickup ? { x: pickup.x, y: pickup.y } : null;
  }

  private spawnPlatform(spec: PlatformSpec): void {
    const type = platformTypes.require(spec.typeId);
    const behaviour = type.createBehaviour(spec);
    const skin = this.skinFactory(spec, new Rng(hashSeed(this.seed, spec.id)));
    const entity = new PlatformEntity(spec, behaviour, skin, this.root);
    this.platforms.set(spec.id, entity);
    // Re-attach pickups that ride on this platform.
    for (const pickup of this.collectibles.values()) {
      if (pickup.spec.platformId === spec.id) pickup.setHost(entity);
    }
  }

  private despawnPlatform(id: number): void {
    const entity = this.platforms.get(id);
    if (!entity) return;
    entity.dispose();
    this.platforms.delete(id);
    for (const [pickupId, pickup] of this.collectibles) {
      if (pickup.spec.platformId === id) {
        pickup.dispose();
        this.collectibles.delete(pickupId);
      }
    }
  }

  /** Frees every scene object (end of run). */
  dispose(): void {
    for (const id of [...this.platforms.keys()]) this.despawnPlatform(id);
    for (const pickup of this.collectibles.values()) pickup.dispose();
    this.collectibles.clear();
    this.visuals.dispose();
    this.root.removeFromParent();
  }
}
