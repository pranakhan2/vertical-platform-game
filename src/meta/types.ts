/**
 * Meta-game contracts: shop, quests and achievements (GDD §5, §9, §10).
 * Owned by the meta-game team. The minimal implementations in this folder
 * satisfy these interfaces so the rest of the game can rely on them today.
 *
 * Everything here is driven by EventBus events (core/events.ts) and persisted
 * through SaveStore (core/SaveData.ts: `quests`, `achievements`, `stats`,
 * `extensions`). Nothing in core calls into meta directly.
 */
import type { CharacterId, CostumeId, CostumeSlot } from '../core/types';
import type { GameEvents } from '../core/events';
import type { Currency, Wallet } from './Wallet';

/** One purchasable item as the shop presents it. */
export interface ShopItem {
  id: string;
  kind: 'costume' | 'character';
  displayName: string;
  description: string;
  currency: Currency;
  price: number;
  /** Costume slot (costumes only). */
  slot?: CostumeSlot;
  owned: boolean;
  equipped: boolean;
}

/** Why a purchase failed. */
export type PurchaseFailure = 'unknown-item' | 'already-owned' | 'insufficient-funds';

/** Buying and equipping. */
export interface Shop {
  /** All items, in registry order, with ownership/equip flags. */
  list(): ShopItem[];
  /** Buys an item. Emits `purchase` on success. */
  buy(itemId: string): { ok: true } | { ok: false; reason: PurchaseFailure };
  /** Equips an owned costume (or clears a slot with null). Emits `equipChanged`. */
  equipCostume(slot: CostumeSlot, costumeId: CostumeId | null): boolean;
  /** Selects an owned character. Emits `equipChanged`. */
  selectCharacter(characterId: CharacterId): boolean;
  /** Cheapest unowned costume and how many coins are still missing (for "next costume" nudges). */
  nextGoal(): { item: ShopItem; missing: number } | null;
}

/** A quest template (GDD §5: three rotating quests). */
export interface QuestDefinition {
  id: string;
  /** Text with `{target}` placeholder, e.g. "Land {target} Perfects". */
  description: string;
  target: number;
  rewardCoins: number;
  /**
   * Returns how much progress an event adds (0 = none). Receives every event;
   * switch on `type`.
   */
  progress<K extends keyof GameEvents>(type: K, payload: GameEvents[K]): number;
}

/** Achievements are permanent milestones that pay out once. */
export interface AchievementDefinition {
  id: string;
  displayName: string;
  description: string;
  target: number;
  rewardCoins: number;
  rewardStars: number;
  progress<K extends keyof GameEvents>(type: K, payload: GameEvents[K]): number;
}

/** What `installMeta` exposes to other modules (e.g. the UI). */
export interface MetaApi {
  wallet: Wallet;
  shop: Shop;
  quests: { active(): Array<{ definition: QuestDefinition; progress: number; completed: boolean }> };
  achievements: { list(): Array<{ definition: AchievementDefinition; progress: number; unlocked: boolean }> };
}
