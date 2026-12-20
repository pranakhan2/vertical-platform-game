/**
 * Minimal Shop implementation over the character/costume registries.
 * Prices come from the definitions; ownership/equipment live in the save.
 */
import type { EventBus } from '../core/EventBus';
import type { GameEvents } from '../core/events';
import type { SaveStore } from '../core/SaveData';
import type { GameRegistries } from '../core/services';
import type { CharacterId, CostumeId, CostumeSlot } from '../core/types';
import type { PurchaseFailure, Shop, ShopItem } from './types';
import type { Wallet } from './Wallet';

export class SimpleShop implements Shop {
  constructor(
    private readonly registries: Pick<GameRegistries, 'characters' | 'costumes'>,
    private readonly save: SaveStore,
    private readonly wallet: Wallet,
    private readonly events: EventBus<GameEvents>,
  ) {}

  list(): ShopItem[] {
    const data = this.save.data;
    const costumes: ShopItem[] = this.registries.costumes.all().map((c) => ({
      id: c.id,
      kind: 'costume',
      displayName: c.displayName,
      description: c.description,
      currency: 'coins',
      price: c.priceCoins,
      slot: c.slot,
      owned: data.ownedCostumes.includes(c.id),
      equipped: data.equipped[c.slot] === c.id,
    }));
    const characters: ShopItem[] = this.registries.characters.all().map((c) => ({
      id: c.id,
      kind: 'character',
      displayName: c.displayName,
      description: c.description,
      currency: 'stars',
      price: c.priceStars,
      owned: data.ownedCharacters.includes(c.id),
      equipped: data.selectedCharacter === c.id,
    }));
    return [...costumes, ...characters];
  }

  buy(itemId: string): { ok: true } | { ok: false; reason: PurchaseFailure } {
    const item = this.list().find((i) => i.id === itemId);
    if (!item) return { ok: false, reason: 'unknown-item' };
    if (item.owned) return { ok: false, reason: 'already-owned' };
    if (!this.wallet.spend(item.currency, item.price)) return { ok: false, reason: 'insufficient-funds' };
    this.save.update((d) => {
      if (item.kind === 'costume') d.ownedCostumes.push(item.id);
      else d.ownedCharacters.push(item.id);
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
    this.save.update((d) => (d.equipped[slot] = costumeId));
    this.emitEquip();
    return true;
  }

  selectCharacter(characterId: CharacterId): boolean {
    if (!this.save.data.ownedCharacters.includes(characterId) || !this.registries.characters.has(characterId)) return false;
    this.save.update((d) => (d.selectedCharacter = characterId));
    this.emitEquip();
    return true;
  }

  nextGoal(): { item: ShopItem; missing: number } | null {
    const candidates = this.list()
      .filter((i) => i.kind === 'costume' && !i.owned)
      .sort((a, b) => a.price - b.price);
    const item = candidates[0];
    return item ? { item, missing: Math.max(0, item.price - this.wallet.coins) } : null;
  }

  private emitEquip(): void {
    this.save.flush();
    const data = this.save.data;
    this.events.emit('equipChanged', { characterId: data.selectedCharacter, equipped: { ...data.equipped } });
  }
}
