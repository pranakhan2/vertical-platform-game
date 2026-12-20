/**
 * Level generator tests: determinism and the reachability guarantee.
 */
import { describe, expect, it } from 'vitest';
import { GENERATOR, PLAYER, WORLD } from '../src/config/tuning';
import { wrappedDeltaX } from '../src/core/math';
import { isReachable, LevelGenerator, reachFor } from '../src/world/LevelGenerator';
import { platformTypes, registerBuiltInPlatformTypes } from '../src/world/platforms/registry';
import { PlatformTypes, type PlatformSpec } from '../src/world/platforms/types';

registerBuiltInPlatformTypes();

function generate(seed: number, height: number, biomeCount = 1) {
  const generator = new LevelGenerator({ seed, types: platformTypes.all(), biomeCount });
  const chunk = generator.generateUpTo(height);
  return { generator, ...chunk };
}

/** The main route = all non-branch platforms, in generation order. */
function mainRoute(platforms: PlatformSpec[]): PlatformSpec[] {
  return platforms.filter((p) => !p.isBranch);
}

describe('LevelGenerator', () => {
  it('is deterministic for a seed, regardless of generation increments', () => {
    const a = generate(1234, 600);
    const b = new LevelGenerator({ seed: 1234, types: platformTypes.all() });
    const pieces: PlatformSpec[] = [];
    for (let y = 10; y <= 600; y += 37) pieces.push(...b.generateUpTo(y).platforms);
    pieces.push(...b.generateUpTo(600).platforms);
    expect(pieces).toEqual(a.platforms);
  });

  it('produces different levels for different seeds', () => {
    const a = generate(1, 200).platforms.map((p) => p.x);
    const b = generate(2, 200).platforms.map((p) => p.x);
    expect(a).not.toEqual(b);
  });

  it('has a usable comfortable reach for every gap it may generate', () => {
    for (let dy = 0; dy <= GENERATOR.MAX_GAP_HARD; dy += 0.1) {
      expect(reachFor(dy)).toBeGreaterThan(1.2);
    }
  });

  it('keeps every main-route platform reachable from the previous one (many seeds, deep climb)', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const route = mainRoute(generate(seed, 1200).platforms);
      for (let i = 1; i < route.length; i++) {
        const from = route[i - 1]!;
        const to = route[i]!;
        const dy = to.y - from.y;
        expect(dy, `seed ${seed} #${i} gap`).toBeGreaterThan(0.5);
        expect(dy, `seed ${seed} #${i} gap`).toBeLessThanOrEqual(GENERATOR.MAX_GAP_HARD + 1e-6);
        expect(isReachable(from, to), `seed ${seed} #${i} reach dx=${wrappedDeltaX(from.x, to.x).toFixed(2)} dy=${dy.toFixed(2)}`).toBe(true);
      }
    }
  });

  it('never asks for more than the comfortable apex height', () => {
    const comfortSpeed = PLAYER.MIN_LAUNCH_SPEED + (PLAYER.MAX_LAUNCH_SPEED - PLAYER.MIN_LAUNCH_SPEED) * GENERATOR.COMFORT_POWER;
    const comfortApex = (comfortSpeed * comfortSpeed) / (2 * PLAYER.GRAVITY);
    expect(GENERATOR.MAX_GAP_HARD + GENERATOR.APEX_CLEARANCE).toBeLessThan(comfortApex);
  });

  it('keeps platforms (including their movement range) inside the column', () => {
    const { platforms } = generate(99, 1000);
    for (const p of platforms) {
      const travel = p.params.moveAmplitude ?? 0;
      expect(Math.abs(p.x) + p.width / 2 + travel).toBeLessThanOrEqual(WORLD.COLUMN_WIDTH / 2 + 1e-6);
    }
  });

  it('keeps platforms comfortably wide through the whole difficulty ramp', () => {
    // Deep enough that difficulty is clamped at 1 (the narrowest it gets).
    for (let seed = 1; seed <= 10; seed++) {
      const regular = mainRoute(generate(seed, 3000).platforms).filter((p) => !p.isCheckpoint);
      for (const p of regular) {
        // Narrowest possible: Bouncy 2.2 m × HARD_WIDTH_SCALE.
        expect(p.width, `seed ${seed} ${p.typeId} at ${p.y.toFixed(1)} m`).toBeGreaterThanOrEqual(1.85);
        // Leave at least half the column open so the route can zig-zag and wrap.
        expect(p.width).toBeLessThanOrEqual(WORLD.COLUMN_WIDTH / 2);
      }
    }
  });

  it('keeps checkpoints wider than any regular platform type can roll', () => {
    const widest = Math.max(
      ...platformTypes
        .all()
        .filter((t) => t.id !== PlatformTypes.CHECKPOINT)
        .map((t) => t.generator.widthRange[1]),
    );
    expect(GENERATOR.CHECKPOINT_WIDTH).toBeGreaterThan(widest);
    expect(GENERATOR.SUMMIT_WIDTH).toBeGreaterThan(GENERATOR.CHECKPOINT_WIDTH);
  });

  it('places checkpoints every CHECKPOINT_SPACING and Summits at stage ends', () => {
    const { platforms } = generate(7, 500);
    const checkpoints = platforms.filter((p) => p.isCheckpoint).map((p) => p.y);
    expect(checkpoints.slice(0, 6)).toEqual([0, 40, 80, 120, 160, 200]);
    const summits = platforms.filter((p) => p.isSummit);
    expect(summits.map((s) => s.y)).toEqual([120, 240, 360, 480]);
    // A Summit belongs to the stage it completes.
    expect(summits[0]!.stageIndex).toBe(0);
  });

  it('never follows a hazard with a platform that requires waiting', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const route = mainRoute(generate(seed, 1500).platforms);
      for (let i = 1; i < route.length; i++) {
        const prev = platformTypes.require(route[i - 1]!.typeId);
        const next = platformTypes.require(route[i]!.typeId);
        if (prev.generator.isHazard) expect(next.generator.requiresWaiting).toBe(false);
      }
    }
  });

  it('only uses solid platforms during onboarding', () => {
    const route = mainRoute(generate(5, 100).platforms).filter((p) => p.y < GENERATOR.ONBOARDING_HEIGHT && !p.isCheckpoint);
    expect(route.length).toBeGreaterThan(3);
    for (const p of route) expect(p.typeId).toBe(PlatformTypes.SOLID);
  });

  it('places stars on side branches and records them per stage', () => {
    const { generator, collectibles, platforms } = generate(11, 245);
    const stars = collectibles.filter((c) => c.kind === 'star');
    expect(stars.length).toBeGreaterThan(0);
    for (const star of stars) {
      const host = platforms.find((p) => p.id === star.platformId);
      expect(host?.isBranch).toBe(true);
    }
    expect(generator.starsInStage(0) + generator.starsInStage(1)).toBe(stars.length);
  });

  it('gets harder (more special platforms) in later loops', () => {
    const special = (from: number, to: number) => {
      const route = mainRoute(generate(3, to).platforms).filter((p) => p.y >= from && !p.isCheckpoint);
      return route.filter((p) => p.typeId !== PlatformTypes.SOLID).length / route.length;
    };
    expect(special(600, 840)).toBeGreaterThan(special(20, 120));
  });
});
