/**
 * Meta-game contracts: shop, quests, achievements and stats (GDD §5, §9, §10).
 * Owned by the meta-game team.
 *
 * Everything here is driven by EventBus events (core/events.ts) and persisted
 * through SaveStore (core/SaveData.ts: `quests`, `achievements`, `stats`).
 * Nothing in core calls into meta directly; the UI reads meta through the
 * `MetaApi` returned by `installMeta`.
 */
import type { BiomeId, CharacterId, CostumeId, CostumeSlot } from '../core/types';
import type { GameEvents } from '../core/events';
import type { SaveData } from '../core/SaveData';
import type { Currency, Wallet } from './Wallet';

/* -------------------------------------------------------------------------- */
/* Shop                                                                       */
/* -------------------------------------------------------------------------- */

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
  /** Costume: worn in its slot. Character: currently selected. */
  equipped: boolean;
  /** True when the player could buy it right now (unowned and affordable). */
  affordable: boolean;
}

/** Why a purchase failed. */
export type PurchaseFailure = 'unknown-item' | 'already-owned' | 'insufficient-funds';

/** Result of `Shop.buy`. */
export type PurchaseResult = { ok: true } | { ok: false; reason: PurchaseFailure };

/** Buying, equipping and selecting (GDD §10). */
export interface Shop {
  /** All items (costumes then characters), in registry order, with ownership/equip flags. */
  list(): ShopItem[];
  /** Costumes, optionally only those for one slot. */
  costumes(slot?: CostumeSlot): ShopItem[];
  /** All characters. */
  characters(): ShopItem[];
  /** One item by id. */
  item(itemId: string): ShopItem | undefined;
  /** Buys an item (does not equip it). Emits `purchase` on success. */
  buy(itemId: string): PurchaseResult;
  /** Equips an owned costume (or clears a slot with null). Emits `equipChanged`. */
  equipCostume(slot: CostumeSlot, costumeId: CostumeId | null): boolean;
  /** Equips an owned costume, or takes it off if it's already worn. Returns the new worn state. */
  toggleCostume(costumeId: CostumeId): boolean;
  /** Selects an owned character. Emits `equipChanged`. */
  selectCharacter(characterId: CharacterId): boolean;
  /**
   * The cheapest unowned costume (or, once every costume is owned, the
   * cheapest unowned character) and how much currency is still missing —
   * powers the "next unlock: X coins to go" nudge.
   */
  nextGoal(): { item: ShopItem; missing: number } | null;
}

/* -------------------------------------------------------------------------- */
/* Run context (shared by quests and achievements)                            */
/* -------------------------------------------------------------------------- */

/**
 * Live facts about the current run, maintained by the StatsTracker before
 * quests/achievements see an event (it subscribes first).
 */
export interface RunContext {
  /** Biome the player is currently in (null before the first run). */
  biomeId: BiomeId | null;
  /** Highest whole metre reached this run. */
  maxHeight: number;
  /** New metres gained by the latest `heightChanged` (only meaningful while handling that event). */
  climbed: number;
  /** New metres gained since the last Bubble Rescue (or run start). */
  climbedSinceRescue: number;
  perfects: number;
  coins: number;
  stars: number;
  stagesCleared: number;
  bestCombo: number;
}

/* -------------------------------------------------------------------------- */
/* Quests                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * How progress accumulates: `sum` adds each event's value; `max` keeps the
 * best single value (e.g. "reach 120 m in one run", "5 Perfects in a row").
 */
export type QuestMode = 'sum' | 'max';

/** A concrete quest (templates are expanded per biome in QuestPool.ts). */
export interface QuestDefinition {
  /** Unique id, e.g. 'perfects' or 'climb-in:forest'. */
  id: string;
  /**
   * Template family: at most one quest per family is on the board at a time
   * (so the board never shows two "climb in <biome>" quests).
   */
  family: string;
  /** Player-facing text with `{target}` / `{s}` placeholders (see goalText.ts), e.g. "Land {target} Perfect{s}". */
  text: string;
  /** Short emoji shown on the quest card / HUD pip. */
  icon: string;
  /** Base target at tier 0. */
  target: number;
  /** Base coin reward at tier 0 (scaled with the target). */
  rewardCoins: number;
  /** Bonus stars (not scaled). */
  rewardStars: number;
  mode: QuestMode;
  /** When false the target never scales with tier (e.g. a combo multiplier capped at x5). */
  scalable: boolean;
  /**
   * Progress value an event contributes (0 = none). In `max` mode this is
   * the candidate value. Receives every tracked event; switch on `type`.
   */
  progress<K extends keyof GameEvents>(type: K, payload: GameEvents[K], ctx: RunContext): number;
}

/** A quest on the board, as the UI shows it. */
export interface ActiveQuest {
  definition: QuestDefinition;
  /** Description with the target filled in. */
  text: string;
  progress: number;
  target: number;
  completed: boolean;
  rewardCoins: number;
  rewardStars: number;
}

/** The quest board (three rotating quests). */
export interface QuestBoardApi {
  /** Active quests in board order. */
  active(): ActiveQuest[];
  /** Number of completed-but-unclaimed quests (for the menu badge). */
  claimableCount(): number;
  /** Claims a completed quest: pays the reward and replaces it. Returns the reward, or null. */
  claim(questId: string): { coins: number; stars: number } | null;
}

/* -------------------------------------------------------------------------- */
/* Achievements                                                               */
/* -------------------------------------------------------------------------- */

/** Content sizes, so "own every costume"-style targets adapt to the registries. */
export interface ContentCounts {
  costumes: number;
  characters: number;
  biomes: number;
}

/** One tier of a milestone badge. */
export interface AchievementTier {
  /** Fixed target, or one computed from the current content sizes. */
  target: number | ((counts: ContentCounts) => number);
}

/** A tiered, permanent milestone (bronze → silver → gold), derived from the save. */
export interface AchievementDefinition {
  id: string;
  displayName: string;
  /** Text with a `{target}` placeholder, e.g. "Climb {target} m in total". */
  description: string;
  icon: string;
  tiers: AchievementTier[];
  /** The measured value (from lifetime stats / ownership in the save). */
  metric(save: SaveData): number;
}

/** An achievement as the gallery shows it. */
export interface AchievementStatus {
  definition: AchievementDefinition;
  /** Number of tiers unlocked (0..tiers.length). */
  unlockedTiers: number;
  /** Current metric value. */
  value: number;
  /** Target of the next tier (or of the last tier when complete). */
  nextTarget: number;
  /** Description with the next target filled in. */
  text: string;
  /** Reward of the next tier (null when complete). */
  nextReward: { coins: number; stars: number } | null;
}

/** The achievement gallery. */
export interface AchievementsApi {
  list(): AchievementStatus[];
  /** Total tiers unlocked / total tiers. */
  totals(): { unlocked: number; total: number };
}

/* -------------------------------------------------------------------------- */
/* Facade                                                                     */
/* -------------------------------------------------------------------------- */

/** Per-run totals for the cash-out summary. */
export interface RunSummaryData extends RunContext {
  /** Quests that gained progress this run (ids). */
  questsProgressed: number;
  /** Quests completed this run. */
  questsCompleted: number;
  /** Badges unlocked this run as "Name · Tier" labels (highest tier per badge). */
  achievementsUnlocked: string[];
}

/** What `installMeta` exposes to other modules (e.g. the UI). */
export interface MetaApi {
  wallet: Wallet;
  shop: Shop;
  quests: QuestBoardApi;
  achievements: AchievementsApi;
  /** Totals of the current (or just-finished) run. */
  runSummary(): RunSummaryData;
}
