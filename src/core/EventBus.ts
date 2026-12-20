/**
 * A tiny, strongly-typed publish/subscribe bus.
 *
 * Systems never call each other's internals for side effects like sound, UI
 * toasts or quest progress. Instead gameplay emits events (see `events.ts`)
 * and the meta-game, UI and audio subscribe. This is the main seam that lets
 * those modules be developed independently.
 *
 * Usage:
 *   const off = bus.on('coinCollected', (e) => console.log(e.amount));
 *   bus.emit('coinCollected', { ... });
 *   off(); // unsubscribe
 */

/** A function that removes the listener it was returned for. */
export type Unsubscribe = () => void;

/** Listener signature for event `K` of event map `M`. */
export type Listener<M, K extends keyof M> = (payload: M[K]) => void;

/** Typed event bus. `M` maps event names to payload types. */
export class EventBus<M extends object> {
  private readonly listeners = new Map<keyof M, Set<(payload: never) => void>>();

  /** Subscribes to an event. Returns a function that unsubscribes. */
  on<K extends keyof M>(type: K, listener: Listener<M, K>): Unsubscribe {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(listener as (payload: never) => void);
    return () => this.off(type, listener);
  }

  /** Subscribes for a single emission only. */
  once<K extends keyof M>(type: K, listener: Listener<M, K>): Unsubscribe {
    const off = this.on(type, (payload) => {
      off();
      listener(payload);
    });
    return off;
  }

  /** Removes a listener added with `on`. */
  off<K extends keyof M>(type: K, listener: Listener<M, K>): void {
    this.listeners.get(type)?.delete(listener as (payload: never) => void);
  }

  /**
   * Delivers an event to all current listeners, synchronously, in
   * subscription order. A throwing listener is logged and does not stop the
   * others (one buggy UI widget must not break gameplay).
   */
  emit<K extends keyof M>(type: K, payload: M[K]): void {
    const set = this.listeners.get(type);
    if (!set) return;
    // Copy so listeners may unsubscribe while we iterate.
    for (const listener of [...set]) {
      try {
        (listener as Listener<M, K>)(payload);
      } catch (error) {
        console.error(`[EventBus] listener for "${String(type)}" threw`, error);
      }
    }
  }

  /** Removes every listener (used when tearing the game down). */
  clear(): void {
    this.listeners.clear();
  }
}
