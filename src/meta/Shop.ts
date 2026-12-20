/**
 * Shop — buying costumes (coins) and characters (stars), equipping costumes
 * per slot and selecting the active character (GDD §9, §10).
 *
 * The item catalogue is read live from the character/costume registries
 * every call, so content added by the characters team shows up without any
 * change here. Prices and names come from the definitions; ownership and
 * equipment live in the save, which is flushed right after every change
 * (a purchase is the one thing a player must never lose).
 *
 * Emits `purchase` after a successful buy and `equipChanged` after any change
 * to the look (the game rebuilds the monster on it).
 */
import type { EventBus } from '../core/EventBus';
import type { GameEvents } from '../core/events';
import type { SaveStore } from '../core/SaveData';
import type { GameRegistries } from '../core/services';
import type { CharacterId, CostumeId, CostumeSlot } from '../core/types';
import type { PurchaseResult, Shop, ShopItem } from './types';
import type { Wallet } from './Wallet';

/** The shop implementation used by the game. */
export class SimpleShop implements Shop {
  /**
   * @param registries Content registries (read on every call; never cached).
   * @param save Persistent save (ownership + equipment).
   * @param wallet Balances to spend from.
   * @param events Bus for `purchase` / `equipChanged`.
   */
  constructor(
    private readonly registries: Pick<GameRegistries, 'characters' | 'costumes'>,
    private readonly save: SaveStore,
    private readonly wallet: Wallet,
    private readonly events: EventBus<GameEvents>,
  ) {}

  costumes(slot?: CostumeSlot): ShopItem[] {
    const data = this.save.data;
    return this.registries.costumes
      .all()
      .filter((c) => slot === undefined || c.slot === slot)
      .map((c) => {
        const owned = data.ownedCostumes.includes(c.id);
        return {
          id: c.id,
          kind: 'costume' as const,
          displayName: c.displayName,
          description: c.description,
          currency: 'coins' as const,
          price: c.priceCoins,
          slot: c.slot,
          owned,
          equipped: data.equipped[c.slot] === c.id,
          affordable: !owned && this.wallet.canAfford('coins', c.priceCoins),
        };
      });
  }

  characters(): ShopItem[] {
    const data = this.save.data;
    return this.registries.characters.all().map((c) => {
      // Free characters (the starter) count as owned even if the save predates them.
      const owned = c.priceStars <= 0 || data.ownedCharacters.includes(c.id);
      return {
        id: c.id,
        kind: 'character' as const,
        displayName: c.displayName,
        description: c.description,
        currency: 'stars' as const,
        price: c.priceStars,
        owned,
        equipped: data.selectedCharacter === c.id,
        affordable: !owned && this.wallet.canAfford('stars', c.priceStars),
      };
    });
  }

  list(): ShopItem[] {
    return [...this.costumes(), ...this.characters()];
  }

  item(itemId: string): ShopItem | undefined {
    return this.list().find((i) => i.id === itemId);
  }

  buy(itemId: string): PurchaseResult {
    const item = this.item(itemId);
    if (!item) return { ok: false, reason: 'unknown-item' };
    if (item.owned) return { ok: false, reason: 'already-owned' };
    if (!this.wallet.spend(item.currency, item.price)) return { ok: false, reason: 'insufficient-funds' };
    this.save.update((d) => {
      const owned = item.kind === 'costume' ? d.ownedCostumes : d.ownedCharacters;
      if (!owned.includes(item.id)) owned.push(item.id);
    });
    this.save.flush();
    this.events.emit('purchase', { itemId: item.id, kind: item.kind, currency: item.currency, price: item.price });
    return { ok: true };
  }

  equipCostume(slot: CostumeSlot, costumeId: CostumeId | null): boolean {
    if (costumeId !== null) {
      const costume = this.registries.costumes.get(costumeId);
      if (!costume || costume.slot !== slot || !this.save.data.ownedCostumes.includes(costumeId)) return false;
    }
    if (this.save.data.equipped[slot] === costumeId) return true; // nothing to rebuild
    this.save.update((d) => (d.equipped[slot] = costumeId));
    this.emitEquip();
    return true;
  }

  toggleCostume(costumeId: CostumeId): boolean {
    const costume = this.registries.costumes.get(costumeId);
    if (!costume) return false;
    const worn = this.save.data.equipped[costume.slot] === costumeId;
    if (worn) {
      this.equipCostume(costume.slot, null);
      return false;
    }
    return this.equipCostume(costume.slot, costumeId);
  }

  selectCharacter(characterId: CharacterId): boolean {
    const character = this.registries.characters.get(characterId);
    if (!character) return false;
    const owned = character.priceStars <= 0 || this.save.data.ownedCharacters.includes(characterId);
    if (!owned) return false;
    if (this.save.data.selectedCharacter === characterId) return true;
    this.save.update((d) => {
      if (!d.ownedCharacters.includes(characterId)) d.ownedCharacters.push(characterId);
      d.selectedCharacter = characterId;
    });
    this.emitEquip();
    return true;
  }

  nextGoal(): { item: ShopItem; missing: number } | null {
    const cheapest = (items: ShopItem[]) => items.filter((i) => !i.owned).sort((a, b) => a.price - b.price)[0];
    const item = cheapest(this.costumes()) ?? cheapest(this.characters());
    return item ? { item, missing: Math.max(0, item.price - this.wallet.balance(item.currency)) } : null;
  }

  private emitEquip(): void {
    this.save.flush();
    const data = this.save.data;
    this.events.emit('equipChanged', { characterId: data.selectedCharacter, equipped: { ...data.equipped } });
  }
}
