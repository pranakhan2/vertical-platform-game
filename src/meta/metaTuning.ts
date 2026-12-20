/**
 * Meta-game tuning: every number that shapes the progression loop (quest
 * board size, reward scaling, achievement payouts) lives here, with units,
 * so the economy can be balanced in one place.
 *
 * Gameplay rewards (coin pickups, Summit bonus) live in src/config/tuning.ts
 * (`REWARDS`); these constants only cover what src/meta pays out on top.
 *
 * Balancing intent (GDD §5, §9): a new player should finish a first quest
 * within a run or two and afford a first hat within ~5 minutes; nothing here
 * is grindy or time-gated.
 */

export const QUEST_TUNING = {
  /** Number of quests on the board at once (GDD §5: three rotating quests). */
  ACTIVE_COUNT: 3,
  /**
   * How many of the most recently completed quest ids are excluded from the
   * next draw, so the board feels fresh instead of offering the same quest
   * straight back.
   */
  RECENT_EXCLUDE: 4,
  /** How many completed quest ids the save remembers (bounded history). */
  HISTORY_LENGTH: 20,
  /**
   * Quests get gently harder (and pay more) as the player completes more of
   * them: every QUESTS_PER_TIER completed quests raise the tier by one...
   */
  QUESTS_PER_TIER: 6,
  /** ...up to this tier... */
  MAX_TIER: 4,
  /** ...and each tier multiplies targets and rewards by (1 + this). */
  SCALE_PER_TIER: 0.25,
  /** Base seed of the quest picker; the draw counter is added per draw. */
  SEED_BASE: 0x5eed_0b0a,
} as const;

/**
 * Achievement payouts by tier index (0 = bronze, 1 = silver, 2 = gold).
 * Coins, plus Stars for the bigger milestones (GDD §9: "big achievements").
 */
export const ACHIEVEMENT_TIER_REWARDS: ReadonlyArray<{ coins: number; stars: number }> = [
  { coins: 25, stars: 0 },
  { coins: 100, stars: 1 },
  { coins: 300, stars: 3 },
];

/** Display names for achievement tiers, matching ACHIEVEMENT_TIER_REWARDS. */
export const ACHIEVEMENT_TIER_NAMES: readonly string[] = ['Bronze', 'Silver', 'Gold'];
