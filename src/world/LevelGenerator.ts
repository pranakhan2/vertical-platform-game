/**
 * Endless, deterministic level generator.
 *
 * Produces plain data (`PlatformSpec`, `CollectibleSpec`) on demand as the
 * camera climbs. The same seed always yields the same level, independent of
 * how fast or in which increments it is generated (one RNG stream, consumed
 * strictly in order).
 *
 * Structure (GDD §8):
 *  - Stages of WORLD.STAGE_LENGTH metres; stage N uses biome N mod biomeCount.
 *  - A checkpoint every WORLD.CHECKPOINT_SPACING; the one at a stage boundary is
 *    that stage's Summit (wider, flagged `isSummit`).
 *  - A main route of platforms where each one is provably reachable from the
 *    previous one using a *comfortable* pull (see `reachFor`).
 *  - Occasional risky side branches carrying Stars, plus coins.
 *  - Difficulty grows with the loop index and is clamped to [0, 1].
 *
 * Reachability guarantee: for consecutive main-route platforms A → B with
 * vertical gap dy and wrapped horizontal distance dx,
 *     dx <= reach(dy) + max(0, B.width / 2 - LANDING_MARGIN)
 * where reach(dy) is the launch envelope of JumpPhysics.maxHorizontalReach at
 * COMFORT_POWER / COMFORT_ANGLE, scaled by REACH_SAFETY. Moving platforms are
 * checked at their anchor (both platforms pass through their anchors, so the
 * configuration recurs and the player can wait for it). Platforms that require
 * waiting (moving, blinking) are never placed after hazards (crumbling,
 * falling) where the player cannot wait.
 */
import { GENERATOR, PLATFORMS, WORLD } from '../config/tuning';
import { Rng } from '../core/Rng';
import { clamp, clamp01, lerp, wrappedDeltaX } from '../core/math';
import type { PlatformTypeId } from '../core/types';
import { maxHorizontalReach } from '../player/JumpPhysics';
import { PlatformTypes, type PlatformSpec, type PlatformTypeDefinition } from './platforms/types';

/** A coin or star, as data. */
export interface CollectibleSpec {
  id: number;
  kind: 'coin' | 'star';
  /** World position (or offset from the platform anchor when `platformId` is set). */
  x: number;
  y: number;
  stageIndex: number;
  /** When set, the collectible rides along with this platform (x/y are relative to its anchor top). */
  platformId: number | null;
}

/** Output of one generation call. */
export interface GeneratedChunk {
  platforms: PlatformSpec[];
  collectibles: CollectibleSpec[];
}

/** Optional per-stage weight multipliers, typically from the stage's biome. */
export type StageWeightResolver = (stageIndex: number) => Partial<Record<PlatformTypeId, number>> | undefined;

/** Options for constructing a generator. */
export interface LevelGeneratorOptions {
  seed: number;
  /** Platform types available, e.g. `platformTypes.all()`. */
  types: readonly PlatformTypeDefinition[];
  /** Number of biomes in the cycle (difficulty grows per full loop). Default 1. */
  biomeCount?: number;
  /** Biome-specific weight multipliers per stage. */
  stageWeights?: StageWeightResolver;
}

/**
 * A wide target can be landed on near its edge, not just its centre. This is
 * how far (m) inside the edge we still consider a comfortable landing.
 */
const LANDING_MARGIN = 1.0;
/** Attempts at finding a random x that satisfies the constraints before falling back. */
const PLACEMENT_ATTEMPTS = 14;
/** Height (m) of coin arcs above the straight line between two platforms, at the middle. */
const ARC_BULGE = 0.8;
/** Height (m) coins float above a platform top. */
const COIN_HOVER = 0.55;

/** Stage index for a height. */
export function stageIndexAt(y: number): number {
  return Math.max(0, Math.floor(y / WORLD.STAGE_LENGTH));
}

/** Difficulty 0..1 at a height, given how many biomes make one loop. */
export function difficultyAt(y: number, biomeCount: number): number {
  const stagesClimbed = Math.max(0, y) / WORLD.STAGE_LENGTH;
  const loops = stagesClimbed / Math.max(1, biomeCount);
  return clamp01(loops * GENERATOR.DIFFICULTY_PER_LOOP);
}

/** Loop index (how many times all biomes were cycled) for a stage. */
export function loopIndexForStage(stageIndex: number, biomeCount: number): number {
  return Math.floor(stageIndex / Math.max(1, biomeCount));
}

/**
 * Comfortable horizontal reach (m) for a vertical gap `dy` — the generator's
 * reachability budget. Memoised in 5 cm buckets because it is called a lot.
 */
const reachCache = new Map<number, number>();
export function reachFor(dy: number): number {
  const key = Math.round(dy * 20);
  let reach = reachCache.get(key);
  if (reach === undefined) {
    reach =
      maxHorizontalReach(key / 20, GENERATOR.COMFORT_POWER, GENERATOR.COMFORT_ANGLE, GENERATOR.APEX_CLEARANCE) *
      GENERATOR.REACH_SAFETY;
    reachCache.set(key, reach);
  }
  return reach;
}

/** True when `to` is reachable from `from` under the generator's guarantee. */
export function isReachable(from: Pick<PlatformSpec, 'x' | 'y'>, to: Pick<PlatformSpec, 'x' | 'y' | 'width'>): boolean {
  const dy = to.y - from.y;
  const dx = Math.abs(wrappedDeltaX(from.x, to.x));
  if (dy <= 0) return true; // dropping down is always possible (one-way platforms)
  const reach = reachFor(dy);
  if (reach <= 0) return false;
  return dx <= reach + Math.max(0, to.width / 2 - LANDING_MARGIN) + 1e-6;
}

/** The endless generator. Call `generateUpTo(y)` as the camera climbs. */
export class LevelGenerator {
  readonly seed: number;
  private readonly rng: Rng;
  private readonly types: Map<PlatformTypeId, PlatformTypeDefinition>;
  private readonly biomeCount: number;
  private readonly stageWeights: StageWeightResolver | undefined;

  private nextPlatformId = 1;
  private nextCollectibleId = 1;
  /** Last platform of the main route. */
  private last: PlatformSpec;
  private hazardStreak = 0;
  /** Heights at which the current stage still wants a star branch. */
  private pendingStarHeights: number[] = [];
  private starStage = -1;
  /** Stars generated per stage (for the "all stars" stage rating). */
  private readonly starsPerStage = new Map<number, number>();
  private generatedHeight = 0;
  /** Items produced but not yet handed out (the start platform). */
  private pending: GeneratedChunk = { platforms: [], collectibles: [] };

  constructor(options: LevelGeneratorOptions) {
    this.seed = options.seed;
    this.rng = new Rng(options.seed);
    this.types = new Map(options.types.map((t) => [t.id, t]));
    this.biomeCount = Math.max(1, options.biomeCount ?? 1);
    this.stageWeights = options.stageWeights;
    if (!this.types.has(PlatformTypes.SOLID) || !this.types.has(PlatformTypes.CHECKPOINT)) {
      throw new Error('LevelGenerator needs the built-in "solid" and "checkpoint" platform types');
    }
    // The run starts on a wide checkpoint at height 0.
    this.last = this.makePlatform(PlatformTypes.CHECKPOINT, 0, 0, GENERATOR.CHECKPOINT_WIDTH, {
      isCheckpoint: true,
    });
    this.pending.platforms.push(this.last);
  }

  /** Highest main-route platform generated so far (m). */
  get height(): number {
    return this.generatedHeight;
  }

  /** Number of stars placed in a stage (only final once the stage is fully generated). */
  starsInStage(stageIndex: number): number {
    return this.starsPerStage.get(stageIndex) ?? 0;
  }

  /** Generates everything up to (at least) height `y` and returns only the NEW items. */
  generateUpTo(y: number): GeneratedChunk {
    const out = this.pending;
    this.pending = { platforms: [], collectibles: [] };
    while (this.last.y < y) this.step(out);
    this.generatedHeight = this.last.y;
    return out;
  }

  /* ---------------------------------------------------------------------- */
  /* Main route                                                             */
  /* ---------------------------------------------------------------------- */

  /** Places the next main-route platform (and maybe a branch + collectibles). */
  private step(out: GeneratedChunk): void {
    const prev = this.last;
    const difficulty = difficultyAt(prev.y, this.biomeCount);
    const maxGap = lerp(GENERATOR.MAX_GAP_EASY, GENERATOR.MAX_GAP_HARD, difficulty);
    const minGap = lerp(GENERATOR.MIN_GAP_EASY, GENERATOR.MIN_GAP_HARD, difficulty);
    const nextCheckpointY = (Math.floor(prev.y / WORLD.CHECKPOINT_SPACING + 1e-6) + 1) * WORLD.CHECKPOINT_SPACING;

    let platform: PlatformSpec;
    if (nextCheckpointY - prev.y <= maxGap) {
      platform = this.placeCheckpoint(prev, nextCheckpointY);
    } else {
      const gap = this.rng.range(minGap, maxGap);
      // Never end up just below a checkpoint (it would be an awkward tiny hop).
      const y = Math.min(prev.y + gap, nextCheckpointY - GENERATOR.MIN_GAP_EASY * 0.75);
      platform = this.placeRegular(prev, y, difficulty);
    }
    out.platforms.push(platform);

    this.maybeAddCoins(prev, platform, out);
    this.maybeAddStarBranch(prev, platform, out);

    this.last = platform;
  }

  /** Places a checkpoint (or Summit, at stage boundaries) at exactly `y`. */
  private placeCheckpoint(prev: PlatformSpec, y: number): PlatformSpec {
    const isSummit = Math.abs(y % WORLD.STAGE_LENGTH) < 1e-6;
    const width = isSummit ? GENERATOR.SUMMIT_WIDTH : GENERATOR.CHECKPOINT_WIDTH;
    const x = this.chooseX(prev, y, width, 0, 0);
    this.hazardStreak = 0;
    // A Summit belongs to the stage it completes, so it is skinned like that stage.
    const stageIndex = isSummit ? stageIndexAt(y) - 1 : stageIndexAt(y);
    return this.makePlatform(PlatformTypes.CHECKPOINT, x, y, width, { isCheckpoint: true, isSummit, stageIndex });
  }

  /** Places a regular platform at height `y`. */
  private placeRegular(prev: PlatformSpec, y: number, difficulty: number): PlatformSpec {
    const prevType = this.types.get(prev.typeId)!;
    let type = this.chooseType(prev, prevType, y, difficulty);
    let width = this.rollWidth(type, difficulty);
    let params = this.rollParams(type, width, difficulty);
    let x = this.chooseX(prev, y, width, params.moveAmplitude ?? 0, GENERATOR.MIN_SIDE_STEP);
    if (Number.isNaN(x)) {
      // Could not satisfy the constraints with this type: fall back to a plain solid.
      type = this.types.get(PlatformTypes.SOLID)!;
      width = this.rollWidth(type, difficulty);
      params = {};
      x = this.chooseX(prev, y, width, 0, 0);
    }
    this.hazardStreak = type.generator.isHazard ? this.hazardStreak + 1 : 0;
    return this.makePlatform(type.id, x, y, width, { params });
  }

  /** Weighted type choice respecting the casual-play rules. */
  private chooseType(prev: PlatformSpec, prevType: PlatformTypeDefinition, y: number, difficulty: number): PlatformTypeDefinition {
    const solid = this.types.get(PlatformTypes.SOLID)!;
    if (y < GENERATOR.ONBOARDING_HEIGHT) return solid;

    const biomeWeights = this.stageWeights?.(stageIndexAt(y));
    const weights = new Map<PlatformTypeId, number>();
    for (const type of this.types.values()) {
      const hints = type.generator;
      if (type.id === PlatformTypes.CHECKPOINT) continue;
      if (difficulty < hints.minDifficulty) continue;
      // You can't wait on a hazard, so don't follow one with a "wait for it" platform.
      if (prevType.generator.isHazard && hints.requiresWaiting) continue;
      if (hints.isHazard && this.hazardStreak >= GENERATOR.MAX_HAZARD_STREAK) continue;
      // Two trampolines in a row feel random rather than rewarding.
      if (type.id === PlatformTypes.BOUNCY && prev.typeId === PlatformTypes.BOUNCY) continue;
      const multiplier = biomeWeights?.[type.id] ?? 1;
      const weight = Math.max(0, hints.baseWeight + hints.weightPerDifficulty * difficulty) * multiplier;
      if (weight > 0) weights.set(type.id, weight);
    }
    const id = this.rng.weighted(weights);
    return id ? this.types.get(id)! : solid;
  }

  private rollWidth(type: PlatformTypeDefinition, difficulty: number): number {
    const [min, max] = type.generator.widthRange;
    return this.rng.range(min, max) * lerp(1, GENERATOR.HARD_WIDTH_SCALE, difficulty);
  }

  private rollParams(type: PlatformTypeDefinition, width: number, difficulty: number): PlatformSpec['params'] {
    if (type.id === PlatformTypes.MOVING) {
      // Keep the whole travel inside the column.
      const room = WORLD.COLUMN_WIDTH / 2 - width / 2 - 0.2;
      const amplitude = Math.min(room, this.rng.range(PLATFORMS.MOVE_AMPLITUDE_MIN, PLATFORMS.MOVE_AMPLITUDE_MAX));
      const speed = lerp(PLATFORMS.MOVE_SPEED_EASY, PLATFORMS.MOVE_SPEED_HARD, difficulty) * this.rng.range(0.85, 1.15);
      return { moveAmplitude: amplitude, moveSpeed: speed, phase: this.rng.next() };
    }
    if (type.id === PlatformTypes.BLINKING) {
      return { blinkPeriod: PLATFORMS.BLINK_PERIOD * this.rng.range(0.9, 1.1), phase: this.rng.next() };
    }
    return {};
  }

  /**
   * Picks an anchor x for a platform at height `y` that is reachable from
   * `prev`, keeps the platform (and its movement range) inside the column, and
   * preferably steps sideways by at least `minStep`. Returns NaN if impossible.
   */
  private chooseX(prev: PlatformSpec, y: number, width: number, amplitude: number, minStep: number): number {
    const limit = WORLD.COLUMN_WIDTH / 2 - width / 2 - amplitude;
    if (limit < 0) return Number.NaN;
    const candidate = { x: 0, y, width };
    for (let attempt = 0; attempt < PLACEMENT_ATTEMPTS; attempt++) {
      candidate.x = this.rng.range(-limit, limit);
      const step = Math.abs(wrappedDeltaX(prev.x, candidate.x));
      if (step >= minStep && isReachable(prev, candidate)) return candidate.x;
    }
    // Fallback: as close to directly above as the column allows.
    candidate.x = clamp(prev.x, -limit, limit);
    return isReachable(prev, candidate) ? candidate.x : Number.NaN;
  }

  /* ---------------------------------------------------------------------- */
  /* Collectibles                                                           */
  /* ---------------------------------------------------------------------- */

  private maybeAddCoins(prev: PlatformSpec, platform: PlatformSpec, out: GeneratedChunk): void {
    const type = this.types.get(platform.typeId)!;
    if (platform.isCheckpoint) {
      if (platform.isSummit) {
        // A little row of reward coins on every Summit.
        for (let i = -2; i <= 2; i++) this.addCollectible(out, 'coin', i * 0.7, 0.6, platform);
      }
      return;
    }
    if (!type.generator.canCarryCollectibles || !this.rng.chance(GENERATOR.COIN_CHANCE)) return;

    const bothStatic = prev.typeId !== PlatformTypes.MOVING && platform.typeId !== PlatformTypes.MOVING;
    if (bothStatic && this.rng.chance(GENERATOR.COIN_ARC_CHANCE)) {
      // A gentle arc of coins hinting at the jump from prev to this platform.
      const dx = wrappedDeltaX(prev.x, platform.x);
      for (const t of [0.35, 0.55, 0.75]) {
        const x = prev.x + dx * t;
        if (Math.abs(x) > WORLD.COLUMN_WIDTH / 2 - 0.3) continue; // skip coins that would sit on the wrap seam
        // Parabola through both platforms, bulging ARC_BULGE above the straight line at its middle.
        const y = lerp(prev.y, platform.y, t) + 4 * ARC_BULGE * t * (1 - t) + COIN_HOVER;
        this.addCollectible(out, 'coin', x, y, null, stageIndexAt(platform.y));
      }
      return;
    }
    const count = this.rng.int(1, platform.width >= GENERATOR.COIN_ROW_WIDE_PLATFORM ? 3 : 2);
    const spacing = 0.55;
    for (let i = 0; i < count; i++) {
      const offset = (i - (count - 1) / 2) * spacing;
      this.addCollectible(out, 'coin', offset, COIN_HOVER, platform);
    }
  }

  /** Plans star heights for a new stage. */
  private planStars(stageIndex: number): void {
    this.starStage = stageIndex;
    this.pendingStarHeights = [];
    const start = stageIndex * WORLD.STAGE_LENGTH;
    const band = WORLD.STAGE_LENGTH / GENERATOR.STARS_PER_STAGE;
    for (let i = 0; i < GENERATOR.STARS_PER_STAGE; i++) {
      // Keep stars away from the very start (onboarding) and the summit.
      this.pendingStarHeights.push(start + band * i + this.rng.range(band * 0.25, band * 0.8));
    }
  }

  /**
   * When the route passes a planned star height, spawns a risky side platform
   * next to it carrying a Star. The branch hangs off `prev` (which must be
   * safe to stand on, so the player can choose to take the detour).
   */
  private maybeAddStarBranch(prev: PlatformSpec, platform: PlatformSpec, out: GeneratedChunk): void {
    const stageIndex = stageIndexAt(platform.y);
    if (stageIndex !== this.starStage) this.planStars(stageIndex);
    const target = this.pendingStarHeights[0];
    if (target === undefined || platform.y < target) return;
    const prevType = this.types.get(prev.typeId)!;
    if (prevType.generator.isHazard || platform.isCheckpoint || prev.y < GENERATOR.ONBOARDING_HEIGHT) return;
    this.pendingStarHeights.shift();

    const branchTypes = [...this.types.values()].filter((t) => t.generator.usableForBranches);
    if (branchTypes.length === 0) return;
    const type = this.rng.pick(branchTypes);
    const difficulty = difficultyAt(prev.y, this.biomeCount);
    const width = this.rollWidth(type, difficulty) * 0.85;
    const params = this.rollParams(type, width, difficulty);
    const y = prev.y + this.rng.range(1.5, 2.3);
    const limit = WORLD.COLUMN_WIDTH / 2 - width / 2 - (params.moveAmplitude ?? 0);
    if (limit < 0) return;

    for (let attempt = 0; attempt < PLACEMENT_ATTEMPTS; attempt++) {
      const x = this.rng.range(-limit, limit);
      const candidate = { x, y, width };
      if (!isReachable(prev, candidate)) continue;
      // Keep clear of the main platform so the two don't overlap.
      const apart = Math.abs(wrappedDeltaX(x, platform.x)) - (width + platform.width) / 2 - (params.moveAmplitude ?? 0);
      if (Math.abs(y - platform.y) < 1.3 && apart < 0.6) continue;
      const branch = this.makePlatform(type.id, x, y, width, { params, isBranch: true });
      out.platforms.push(branch);
      this.addCollectible(out, 'star', 0, 0.75, branch);
      this.starsPerStage.set(stageIndex, this.starsInStage(stageIndex) + 1);
      return;
    }
  }

  private addCollectible(
    out: GeneratedChunk,
    kind: CollectibleSpec['kind'],
    x: number,
    y: number,
    platform: PlatformSpec | null,
    stageIndex = platform?.stageIndex ?? 0,
  ): void {
    out.collectibles.push({ id: this.nextCollectibleId++, kind, x, y, stageIndex, platformId: platform?.id ?? null });
  }

  private makePlatform(
    typeId: PlatformTypeId,
    x: number,
    y: number,
    width: number,
    extra: Partial<Pick<PlatformSpec, 'isCheckpoint' | 'isSummit' | 'isBranch' | 'params' | 'stageIndex'>>,
  ): PlatformSpec {
    return {
      id: this.nextPlatformId++,
      typeId,
      x,
      y,
      width,
      stageIndex: extra.stageIndex ?? stageIndexAt(y),
      isCheckpoint: extra.isCheckpoint ?? false,
      isSummit: extra.isSummit ?? false,
      isBranch: extra.isBranch ?? false,
      params: extra.params ?? {},
    };
  }
}
