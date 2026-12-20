/**
 * AchievementTracker — unlocks tiered badges when their metric (derived from
 * the save) reaches the next tier, pays the reward and emits
 * `achievementUnlocked`.
 *
 * Unlocked tiers are stored in `save.data.achievements.unlockedIds` as
 * "<achievementId>#<tierIndex>". Tiers unlock in order: a gold tier is only
 * considered once silver is unlocked.
 *
 * When to check: after every gameplay event that can move a stat (this
 * tracker subscribes after the StatsTracker, so stats are already updated),
 * plus wallet/purchase/quest events. Paying a reward changes `coinsEarned`
 * (which may unlock "Coin Collector"), so a check repeats until nothing new
 * unlocks; a re-entrancy guard folds nested checks (from `walletChanged`
 * fired while paying) into that loop.
 */
import type { EventBus, Unsubscribe } from '../../core/EventBus';
import type { GameEventName, GameEvents } from '../../core/events';
import type { SaveStore } from '../../core/SaveData';
import { goalText } from '../goalText';
import { ACHIEVEMENT_TIER_NAMES, ACHIEVEMENT_TIER_REWARDS } from '../metaTuning';
import type { AchievementDefinition, AchievementsApi, AchievementStatus, ContentCounts } from '../types';
import type { Wallet } from '../Wallet';
import { ACHIEVEMENTS } from './AchievementDefs';

/** Events after which achievements are re-checked. */
export const ACHIEVEMENT_CHECK_EVENTS: readonly GameEventName[] = [
  'runStarted',
  'jump',
  'perfect',
  'heightChanged',
  'checkpointReached',
  'stageCleared',
  'biomeChanged',
  'rescueStarted',
  'cashedOut',
  'walletChanged',
  'purchase',
  'questCompleted',
  'questClaimed',
];

/** Safety cap on unlock passes per check (each pass can unlock at most one tier per badge). */
const MAX_PASSES = 8;

/** Save key of one unlocked tier. */
export function tierKey(achievementId: string, tier: number): string {
  return `${achievementId}#${tier}`;
}

/** Resolves a tier target against the content counts. */
export function resolveTarget(definition: AchievementDefinition, tier: number, counts: ContentCounts): number {
  const t = definition.tiers[Math.min(tier, definition.tiers.length - 1)]!.target;
  return typeof t === 'function' ? t(counts) : t;
}

/** Reward for a tier index. */
export function tierReward(tier: number): { coins: number; stars: number } {
  return ACHIEVEMENT_TIER_REWARDS[Math.min(tier, ACHIEVEMENT_TIER_REWARDS.length - 1)]!;
}

/** The achievement tracker. */
export class AchievementTracker implements AchievementsApi {
  private readonly subscriptions: Unsubscribe[] = [];
  private checking = false;
  private recheck = false;
  /** "Badge · Tier" labels unlocked during the current run, one per badge (for the summary). */
  readonly unlockedThisRun: string[] = [];

  /**
   * @param events Bus to listen on / emit `achievementUnlocked`.
   * @param save Persistent save.
   * @param wallet Pays rewards.
   * @param counts Live content sizes.
   * @param definitions Badge list (injectable for tests).
   */
  constructor(
    private readonly events: EventBus<GameEvents>,
    private readonly save: SaveStore,
    private readonly wallet: Wallet,
    private readonly counts: () => ContentCounts,
    private readonly definitions: readonly AchievementDefinition[] = ACHIEVEMENTS,
  ) {
    for (const type of ACHIEVEMENT_CHECK_EVENTS) this.subscriptions.push(events.on(type, () => this.check()));
    this.subscriptions.push(events.on('runStarted', () => (this.unlockedThisRun.length = 0)));
  }

  /** Number of consecutive tiers unlocked for a badge. */
  unlockedTiers(definition: AchievementDefinition): number {
    const ids = this.save.data.achievements.unlockedIds;
    let n = 0;
    while (n < definition.tiers.length && ids.includes(tierKey(definition.id, n))) n++;
    return n;
  }

  /** Unlocks every tier whose target is met. Safe to call any time. */
  check(): void {
    if (this.checking) {
      this.recheck = true;
      return;
    }
    this.checking = true;
    try {
      let passes = 0;
      do {
        this.recheck = false;
        let unlockedAny = false;
        for (const definition of this.definitions) unlockedAny = this.tryUnlockNext(definition) || unlockedAny;
        if (unlockedAny) this.recheck = true;
      } while (this.recheck && ++passes < MAX_PASSES);
    } finally {
      this.checking = false;
    }
  }

  list(): AchievementStatus[] {
    const counts = this.counts();
    return this.definitions.map((definition) => {
      const unlockedTiers = this.unlockedTiers(definition);
      const complete = unlockedTiers >= definition.tiers.length;
      const nextTarget = resolveTarget(definition, unlockedTiers, counts);
      return {
        definition,
        unlockedTiers,
        value: definition.metric(this.save.data),
        nextTarget,
        text: goalText(definition.description, nextTarget),
        nextReward: complete ? null : tierReward(unlockedTiers),
      };
    });
  }

  totals(): { unlocked: number; total: number } {
    let unlocked = 0;
    let total = 0;
    for (const definition of this.definitions) {
      unlocked += this.unlockedTiers(definition);
      total += definition.tiers.length;
    }
    return { unlocked, total };
  }

  /** Stops listening. */
  dispose(): void {
    for (const off of this.subscriptions) off();
  }

  /** Unlocks the next tier of one badge if reached. Returns true when something unlocked. */
  private tryUnlockNext(definition: AchievementDefinition): boolean {
    const tier = this.unlockedTiers(definition);
    if (tier >= definition.tiers.length) return false;
    if (definition.metric(this.save.data) < resolveTarget(definition, tier, this.counts())) return false;
    const reward = tierReward(tier);
    this.save.update((d) => {
      d.achievements.unlockedIds.push(tierKey(definition.id, tier));
      d.achievements.progress[definition.id] = tier + 1;
    });
    // One entry per badge for the summary, showing the highest tier reached this run.
    const label = `${definition.displayName} · ${ACHIEVEMENT_TIER_NAMES[tier] ?? ''}`;
    const previous = this.unlockedThisRun.findIndex((l) => l.startsWith(`${definition.displayName} · `));
    if (previous >= 0) this.unlockedThisRun.splice(previous, 1);
    this.unlockedThisRun.push(label);
    this.wallet.add('coins', reward.coins);
    this.wallet.add('stars', reward.stars);
    this.save.flush();
    this.events.emit('achievementUnlocked', {
      achievementId: definition.id,
      displayName: definition.displayName,
      tier,
      tierCount: definition.tiers.length,
      rewardCoins: reward.coins,
      rewardStars: reward.stars,
    });
    return true;
  }
}
