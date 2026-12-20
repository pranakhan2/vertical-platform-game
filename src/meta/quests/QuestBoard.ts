/**
 * QuestBoard — three rotating quests (GDD §5), persisted in `save.data.quests`.
 *
 * Lifecycle of a quest:
 *   drawn → progressing (events) → completed (waits on the board, glowing)
 *   → claimed by the player with a tap (reward paid) → replaced by a new draw.
 *
 * Completion does NOT auto-pay: claiming is a deliberate, satisfying moment
 * in the UI. Coins are never at risk while waiting — the quest stays on the
 * board (and in the save) until claimed.
 *
 * Draws use a seeded Rng (seed = QUEST_TUNING.SEED_BASE + a persisted draw
 * counter), so the sequence is deterministic per save and testable, yet each
 * draw differs. A draw never repeats a quest family already on the board,
 * nor one of the last few completed quests.
 *
 * Difficulty scales gently with the number of quests completed ("tier"):
 * scalable targets and their coin rewards grow by SCALE_PER_TIER per tier.
 */
import type { EventBus, Unsubscribe } from '../../core/EventBus';
import type { GameEventName, GameEvents } from '../../core/events';
import { Rng } from '../../core/Rng';
import type { QuestProgressData, SaveStore } from '../../core/SaveData';
import type { BiomeId } from '../../core/types';
import { goalText } from '../goalText';
import { QUEST_TUNING } from '../metaTuning';
import type { ActiveQuest, QuestBoardApi, QuestDefinition, RunContext } from '../types';
import type { Wallet } from '../Wallet';
import { eligibleQuests, findQuest, type QuestBiome } from './QuestPool';

/** Every event a quest might listen to. */
export const QUEST_EVENTS: readonly GameEventName[] = [
  'jump',
  'land',
  'perfect',
  'coinCollected',
  'starCollected',
  'checkpointReached',
  'stageCleared',
  'biomeChanged',
  'heightChanged',
  'rescueStarted',
];

/** Rounds a scaled target to a friendly number (5s and 10s for bigger ones). */
export function friendlyRound(value: number): number {
  if (value >= 100) return Math.round(value / 10) * 10;
  if (value >= 20) return Math.round(value / 5) * 5;
  return Math.max(1, Math.round(value));
}

/** Target of a definition at a tier. */
export function scaledTarget(definition: QuestDefinition, tier: number): number {
  if (!definition.scalable) return definition.target;
  return friendlyRound(definition.target * (1 + QUEST_TUNING.SCALE_PER_TIER * tier));
}

/** Coin reward for a quest with a given (possibly scaled) target: proportional to the target. */
export function rewardForTarget(definition: QuestDefinition, target: number): number {
  return friendlyRound((definition.rewardCoins * target) / definition.target);
}

/** The quest board implementation. */
export class QuestBoard implements QuestBoardApi {
  private readonly subscriptions: Unsubscribe[] = [];
  /** Quest ids that gained progress / completed during the current run (for the summary). */
  readonly progressedThisRun = new Set<string>();
  /** Count of quests completed during the current run. */
  completedThisRun = 0;

  /**
   * @param events Bus to listen on and emit quest events to.
   * @param save Persistent save (`quests`, `stats.questsCompleted`).
   * @param wallet Pays claimed rewards.
   * @param biomes Registered biomes in stage order (read live).
   * @param run Live run context maintained by the StatsTracker.
   */
  constructor(
    private readonly events: EventBus<GameEvents>,
    private readonly save: SaveStore,
    private readonly wallet: Wallet,
    private readonly biomes: () => readonly QuestBiome[],
    private readonly run: RunContext,
  ) {
    this.pruneAndRefill();
    for (const type of QUEST_EVENTS) {
      this.subscriptions.push(events.on(type, (payload) => this.onEvent(type, payload)));
    }
    this.subscriptions.push(
      events.on('runStarted', () => {
        this.progressedThisRun.clear();
        this.completedThisRun = 0;
      }),
    );
  }

  /** Current quest tier (0..MAX_TIER) from lifetime completed quests. */
  get tier(): number {
    return Math.min(QUEST_TUNING.MAX_TIER, Math.floor(this.save.data.stats.questsCompleted / QUEST_TUNING.QUESTS_PER_TIER));
  }

  active(): ActiveQuest[] {
    return this.save.data.quests.active.flatMap((state) => {
      const definition = this.definition(state.questId);
      if (!definition) return [];
      return [
        {
          definition,
          text: goalText(definition.text, state.target),
          progress: state.progress,
          target: state.target,
          completed: state.completed,
          rewardCoins: rewardForTarget(definition, state.target),
          rewardStars: definition.rewardStars,
        },
      ];
    });
  }

  claimableCount(): number {
    return this.save.data.quests.active.filter((q) => q.completed && !q.claimed).length;
  }

  claim(questId: string): { coins: number; stars: number } | null {
    const index = this.save.data.quests.active.findIndex((q) => q.questId === questId);
    const state = this.save.data.quests.active[index];
    const definition = state && this.definition(state.questId);
    if (!state || !definition || !state.completed || state.claimed) return null;
    const reward = { coins: rewardForTarget(definition, state.target), stars: definition.rewardStars };
    this.save.update((d) => {
      d.quests.active.splice(index, 1);
      d.quests.completedIds.push(questId);
      if (d.quests.completedIds.length > QUEST_TUNING.HISTORY_LENGTH) d.quests.completedIds.shift();
    });
    this.wallet.add('coins', reward.coins);
    this.wallet.add('stars', reward.stars);
    // Put the replacement in the same board slot so the cards don't reshuffle.
    const replacement = this.draw();
    if (replacement) this.save.update((d) => d.quests.active.splice(index, 0, replacement));
    this.save.flush();
    this.events.emit('questClaimed', { questId, rewardCoins: reward.coins, rewardStars: reward.stars });
    return reward;
  }

  /** Stops listening. */
  dispose(): void {
    for (const off of this.subscriptions) off();
  }

  /* ---------------------------------------------------------------------- */

  private definition(questId: string): QuestDefinition | undefined {
    return findQuest(questId, this.biomes());
  }

  private visited(): BiomeId[] {
    return this.save.data.visitedBiomes;
  }

  /** Drops quests whose content no longer exists (or old claimed ones) and fills the board. */
  private pruneAndRefill(): void {
    const valid = this.save.data.quests.active.filter((q) => !q.claimed && this.definition(q.questId));
    if (valid.length !== this.save.data.quests.active.length) this.save.update((d) => (d.quests.active = valid));
    while (this.save.data.quests.active.length < QUEST_TUNING.ACTIVE_COUNT) {
      const next = this.draw();
      if (!next) break;
      this.save.update((d) => d.quests.active.push(next));
    }
  }

  /** Picks a new quest (or null if the pool is exhausted). Advances the draw counter. */
  private draw(): QuestProgressData | null {
    const data = this.save.data.quests;
    const activeFamilies = new Set(data.active.flatMap((q) => this.definition(q.questId)?.family ?? []));
    const recent = new Set(data.completedIds.slice(-QUEST_TUNING.RECENT_EXCLUDE));
    const pool = eligibleQuests(this.biomes(), this.visited());
    let candidates = pool.filter((q) => !activeFamilies.has(q.family) && !recent.has(q.id));
    // With a tiny pool, relax the "recently completed" rule rather than leave a hole.
    if (candidates.length === 0) candidates = pool.filter((q) => !activeFamilies.has(q.family));
    if (candidates.length === 0) return null;
    const rng = new Rng(QUEST_TUNING.SEED_BASE + data.drawCount);
    const definition = rng.pick(candidates);
    this.save.update((d) => (d.quests.drawCount += 1));
    return { questId: definition.id, progress: 0, target: scaledTarget(definition, this.tier), completed: false, claimed: false };
  }

  private onEvent<K extends GameEventName>(type: K, payload: GameEvents[K]): void {
    for (const state of this.save.data.quests.active) {
      if (state.completed) continue;
      const definition = this.definition(state.questId);
      if (!definition) continue;
      const value = definition.progress(type, payload, this.run);
      if (!(value > 0)) continue;
      const next = Math.min(state.target, definition.mode === 'max' ? Math.max(state.progress, value) : state.progress + value);
      if (next <= state.progress) continue;
      const text = goalText(definition.text, state.target);
      this.save.update(() => {
        state.progress = next;
        if (next >= state.target) state.completed = true;
      });
      this.progressedThisRun.add(state.questId);
      this.events.emit('questProgressed', { questId: state.questId, text, progress: next, target: state.target });
      if (state.completed) {
        this.completedThisRun += 1;
        this.save.update((d) => (d.stats.questsCompleted += 1));
        this.save.flush();
        this.events.emit('questCompleted', { questId: state.questId, text });
      }
    }
  }
}
