/**
 * The platform type registry and the built-in types (GDD §4).
 *
 * Adding a platform type:
 *   1. Write a behaviour (see behaviours.ts) implementing `PlatformBehaviour`.
 *   2. Register a `PlatformTypeDefinition` below (or from your own module via
 *      `platformTypes.register(...)` before the game starts).
 *   3. Optionally give it a look: biomes can return a skin for the new id from
 *      `createPlatformSkin`; otherwise the shared default skin is used.
 * The generator picks it up automatically through its `generator` hints.
 *
 * Widths: the `widthRange`s below are the difficulty-0 widths (m) in a 9 m
 * column (WORLD.COLUMN_WIDTH). They were widened ~40% for playtesting
 * ("make landing easier"), e.g. Solid 1.9–2.8 → 2.7–3.9 m. The generator
 * narrows them with difficulty, but only down to GENERATOR.HARD_WIDTH_SCALE.
 * Keep the widest normal platform well under the column width so there is
 * always open sky to jump past it and to wrap around the column edge.
 */
import { Registry } from '../../core/Registry';
import {
  BlinkingBehaviour,
  BouncyBehaviour,
  CrumblingBehaviour,
  FallingBehaviour,
  MovingBehaviour,
  StaticBehaviour,
} from './behaviours';
import { PlatformTypes, type PlatformTypeDefinition } from './types';

/** All registered platform types. */
export const platformTypes = new Registry<PlatformTypeDefinition>('platform type');

/** Registers the built-in types. Called once from main.ts. Idempotent. */
export function registerBuiltInPlatformTypes(): void {
  if (platformTypes.has(PlatformTypes.SOLID)) return;

  platformTypes.register({
    id: PlatformTypes.SOLID,
    displayName: 'Solid',
    generator: {
      baseWeight: 10,
      weightPerDifficulty: -4,
      minDifficulty: 0,
      widthRange: [2.7, 3.9],
      requiresWaiting: false,
      isHazard: false,
      canCarryCollectibles: true,
      usableForBranches: false,
    },
    createBehaviour: (spec) => new StaticBehaviour(spec),
  });

  platformTypes.register({
    id: PlatformTypes.MOVING,
    displayName: 'Moving',
    generator: {
      baseWeight: 2,
      weightPerDifficulty: 3,
      minDifficulty: 0,
      widthRange: [2.5, 3.3],
      requiresWaiting: true,
      isHazard: false,
      canCarryCollectibles: true,
      usableForBranches: true,
    },
    createBehaviour: (spec) => new MovingBehaviour(spec),
  });

  platformTypes.register({
    id: PlatformTypes.CRUMBLING,
    displayName: 'Crumbling',
    generator: {
      baseWeight: 1.5,
      weightPerDifficulty: 2.5,
      minDifficulty: 0,
      widthRange: [2.5, 3.3],
      requiresWaiting: false,
      isHazard: true,
      canCarryCollectibles: true,
      usableForBranches: true,
    },
    createBehaviour: (spec) => new CrumblingBehaviour(spec),
  });

  platformTypes.register({
    id: PlatformTypes.FALLING,
    displayName: 'Falling',
    generator: {
      baseWeight: 0.6,
      weightPerDifficulty: 2,
      minDifficulty: 0.1,
      widthRange: [2.5, 3.2],
      requiresWaiting: false,
      isHazard: true,
      canCarryCollectibles: true,
      usableForBranches: true,
    },
    createBehaviour: (spec) => new FallingBehaviour(spec),
  });

  platformTypes.register({
    id: PlatformTypes.BOUNCY,
    displayName: 'Bouncy',
    generator: {
      baseWeight: 1,
      weightPerDifficulty: 0.5,
      minDifficulty: 0,
      widthRange: [2.2, 2.8],
      requiresWaiting: false,
      isHazard: false,
      canCarryCollectibles: false,
      usableForBranches: false,
    },
    createBehaviour: (spec) => new BouncyBehaviour(spec),
  });

  platformTypes.register({
    id: PlatformTypes.BLINKING,
    displayName: 'Blinking',
    generator: {
      baseWeight: 0.8,
      weightPerDifficulty: 2.2,
      minDifficulty: 0.05,
      widthRange: [2.6, 3.5],
      requiresWaiting: true,
      isHazard: false,
      canCarryCollectibles: true,
      usableForBranches: true,
    },
    createBehaviour: (spec) => new BlinkingBehaviour(spec),
  });

  platformTypes.register({
    id: PlatformTypes.CHECKPOINT,
    displayName: 'Checkpoint',
    generator: {
      // Placed explicitly by the generator every CHECKPOINT_SPACING, never randomly.
      baseWeight: 0,
      weightPerDifficulty: 0,
      minDifficulty: 0,
      widthRange: [5, 5],
      requiresWaiting: false,
      isHazard: false,
      canCarryCollectibles: false,
      usableForBranches: false,
    },
    createBehaviour: (spec) => new StaticBehaviour(spec),
  });
}
