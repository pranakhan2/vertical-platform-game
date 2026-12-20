/**
 * Wallet — the player's coin and star balances, banked continuously into the
 * save (GDD §7, §9: quitting is always safe).
 *
 * The Wallet credits itself purely from gameplay events:
 *   coinCollected  → +amount coins (already multiplied by the combo)
 *   starCollected  → +1 star
 *   stageCleared   → +stars (the stage rating, 0..3)
 * and emits `walletChanged` after every change so UI can animate counters.
 */
import type { EventBus, Unsubscribe } from '../core/EventBus';
import type { GameEvents } from '../core/events';
import type { SaveStore } from '../core/SaveData';

/** The two currencies (GDD §9). */
export type Currency = 'coins' | 'stars';

/** Coin and star balances, persisted in the save and credited from gameplay events. */
export class Wallet {
  private readonly subscriptions: Unsubscribe[] = [];

  constructor(
    private readonly save: SaveStore,
    private readonly events: EventBus<GameEvents>,
  ) {
    this.subscriptions.push(
      events.on('coinCollected', (e) => this.add('coins', e.amount)),
      events.on('starCollected', () => this.add('stars', 1)),
      events.on('stageCleared', (e) => this.add('stars', e.stars)),
    );
  }

  /** Banked coin balance. */
  get coins(): number {
    return this.save.data.coins;
  }

  /** Banked star balance. */
  get stars(): number {
    return this.save.data.stars;
  }

  /** Balance of a currency. */
  balance(currency: Currency): number {
    return currency === 'coins' ? this.coins : this.stars;
  }

  /** True if the balance covers `amount`. */
  canAfford(currency: Currency, amount: number): boolean {
    return this.balance(currency) >= amount;
  }

  /** Adds (positive) currency. Ignores non-positive or non-finite amounts. */
  add(currency: Currency, amount: number): void {
    if (!Number.isFinite(amount) || amount <= 0) return;
    const whole = Math.floor(amount);
    this.save.update((d) => {
      d[currency] += whole;
      if (currency === 'coins') d.stats.coinsEarned += whole;
      else d.stats.starsEarned += whole;
    });
    this.emitChange(currency, whole);
  }

  /** Spends currency. Returns false (and changes nothing) if the balance is too low. */
  spend(currency: Currency, amount: number): boolean {
    if (!Number.isFinite(amount) || amount < 0 || !this.canAfford(currency, amount)) return false;
    this.save.update((d) => (d[currency] -= amount));
    this.emitChange(currency, -amount);
    return true;
  }

  private emitChange(currency: Currency, delta: number): void {
    this.events.emit('walletChanged', {
      coins: this.coins,
      stars: this.stars,
      deltaCoins: currency === 'coins' ? delta : 0,
      deltaStars: currency === 'stars' ? delta : 0,
    });
  }

  /** Stops listening to events. */
  dispose(): void {
    for (const off of this.subscriptions) off();
  }
}
