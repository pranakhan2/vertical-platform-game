/**
 * Seeded pseudo-random number generator.
 *
 * Everything procedural (level layout, background props, cloud shapes) uses
 * an `Rng` instead of `Math.random()` so that the same seed always produces
 * the same world. This makes runs reproducible and the generator testable.
 *
 * The algorithm is mulberry32: tiny, fast, and statistically good enough for
 * games (not for cryptography).
 */

/** A deterministic random source. Create one per independent stream. */
export class Rng {
  private state: number;

  /** @param seed Any integer; equal seeds produce equal sequences. */
  constructor(seed: number) {
    // Force to an unsigned 32-bit integer so fractional/negative seeds behave.
    this.state = seed >>> 0;
  }

  /** Returns a float in [0, 1). */
  next(): number {
    // mulberry32 — see https://gist.github.com/tommyettinger/46a874533244883189143505d203312c
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Returns a float in [min, max). */
  range(min: number, max: number): number {
    return min + (max - min) * this.next();
  }

  /** Returns an integer in [min, max] (both inclusive). */
  int(min: number, max: number): number {
    return Math.floor(this.range(min, max + 1));
  }

  /** Returns true with the given probability (0..1). */
  chance(probability: number): boolean {
    return this.next() < probability;
  }

  /** Returns -1 or +1 with equal probability. */
  sign(): number {
    return this.next() < 0.5 ? -1 : 1;
  }

  /** Picks a uniformly random element. Throws on an empty array. */
  pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new Error('Rng.pick: empty array');
    return items[Math.floor(this.next() * items.length)]!;
  }

  /**
   * Picks a key from a weight table. Keys with weight <= 0 are never picked.
   * Returns undefined when all weights are zero.
   */
  weighted<K extends string>(weights: ReadonlyMap<K, number>): K | undefined {
    let total = 0;
    for (const w of weights.values()) if (w > 0) total += w;
    if (total <= 0) return undefined;
    let roll = this.next() * total;
    for (const [key, w] of weights) {
      if (w <= 0) continue;
      roll -= w;
      if (roll < 0) return key;
    }
    // Floating point rounding can leave a tiny remainder; fall back to the last positive key.
    let last: K | undefined;
    for (const [key, w] of weights) if (w > 0) last = key;
    return last;
  }

  /** Derives an independent child generator (e.g. one per biome background). */
  fork(salt: number): Rng {
    return new Rng(hashSeed(this.state, salt));
  }
}

/**
 * Mixes two integers into a well-distributed 32-bit seed. Useful for deriving
 * per-stage or per-object seeds from a run seed: `hashSeed(runSeed, stageIndex)`.
 */
export function hashSeed(a: number, b: number): number {
  let h = (a ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (b >>> 0), 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** A fresh random seed for a new run (uses Math.random; only call at run start). */
export function randomSeed(): number {
  return Math.floor(Math.random() * 0xffffffff) >>> 0;
}
