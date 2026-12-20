/**
 * Generic ordered registry of definitions keyed by `id`.
 *
 * Used for every extensible content type: biomes, platform types, characters
 * and costumes. Content modules call `registry.register(def)` once at start-up
 * (from their folder's `index.ts`); the game only ever looks things up here,
 * so new content never requires editing core files.
 *
 * Registration order is preserved and meaningful where documented (e.g. the
 * biome registry order is the order stages cycle through biomes).
 */

/** Anything with a unique string id. */
export interface Identified {
  readonly id: string;
}

/** An ordered id → definition map. */
export class Registry<T extends Identified> {
  private readonly items = new Map<string, T>();

  /** @param kind Human-readable name used in error messages ("biome", "costume"...). */
  constructor(private readonly kind: string) {}

  /**
   * Adds a definition. Throws on duplicate ids so accidental double
   * registration (or two teams picking the same id) is caught immediately.
   */
  register(item: T): T {
    if (this.items.has(item.id)) throw new Error(`Duplicate ${this.kind} id "${item.id}"`);
    this.items.set(item.id, item);
    return item;
  }

  /** Looks up a definition; undefined if missing. */
  get(id: string): T | undefined {
    return this.items.get(id);
  }

  /** Looks up a definition; throws a helpful error if missing. */
  require(id: string): T {
    const item = this.items.get(id);
    if (!item) throw new Error(`Unknown ${this.kind} id "${id}". Registered: ${[...this.items.keys()].join(', ') || '(none)'}`);
    return item;
  }

  /** True when an id is registered. */
  has(id: string): boolean {
    return this.items.has(id);
  }

  /** All definitions in registration order. */
  all(): T[] {
    return [...this.items.values()];
  }

  /** Number of definitions. */
  get size(): number {
    return this.items.size;
  }
}
