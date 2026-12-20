/**
 * Minimal, event-driven trackers for lifetime stats, achievements and quests.
 *
 * These are deliberately small "stub but real" implementations: they persist
 * progress in the save and pay rewards through the Wallet, so the contracts
 * are exercised end to end. The meta-game team will expand the content and
 * add the UI (toasts, quest board, badge gallery).
 */
import type { EventBus, Unsubscribe } from '../core/EventBus';
import type { GameEvents } from '../core/events';
import type { SaveStore } from '../core/SaveData';
import type { AchievementDefinition, MetaApi, QuestDefinition } from './types';
import type { Wallet } from './Wallet';

/** Events the trackers listen to (each forwarded to every definition's `progress`). */
const TRACKED_EVENTS = ['jump', 'perfect', 'land', 'stageCleared', 'rescued', 'heightChanged', 'starCollected', 'comboChanged'] as const;

/** Sample achievements (content to be expanded by the meta team). */
export const ACHIEVEMENTS: AchievementDefinition[] = [
  {
    id: 'first-perfect',
    displayName: 'Bullseye!',
    description: 'Land your first Perfect.',
    target: 1,
    rewardCoins: 10,
    rewardStars: 0,
    progress: (type) => (type === 'perfect' ? 1 : 0),
  },
  {
    id: 'summit-1',
    displayName: 'On Top of the World',
    description: 'Reach your first Summit.',
    target: 1,
    rewardCoins: 50,
    rewardStars: 1,
    progress: (type) => (type === 'stageCleared' ? 1 : 0),
  },
];

/** Sample quests (the full rotating quest board is the meta team's job). */
export const QUESTS: QuestDefinition[] = [
  {
    id: 'perfects-20',
    description: 'Land {target} Perfects',
    target: 20,
    rewardCoins: 40,
    progress: (type) => (type === 'perfect' ? 1 : 0),
  },
  {
    id: 'bounce-10',
    description: 'Jump off {target} trampolines',
    target: 10,
    rewardCoins: 30,
    progress: (type, payload) => (type === 'jump' && (payload as GameEvents['jump']).bounced ? 1 : 0),
  },
];

/** Keeps lifetime stats in the save up to date. */
export function trackStats(events: EventBus<GameEvents>, save: SaveStore): Unsubscribe[] {
  return [
    events.on('runStarted', () => save.update((d) => (d.stats.runs += 1))),
    events.on('jump', () => save.update((d) => (d.stats.jumps += 1))),
    events.on('perfect', (e) =>
      save.update((d) => {
        d.stats.perfects += 1;
        d.stats.bestCombo = Math.max(d.stats.bestCombo, e.combo);
      }),
    ),
    events.on('rescued', () => save.update((d) => (d.stats.rescues += 1))),
    events.on('stageCleared', () => save.update((d) => (d.stats.stagesCleared += 1))),
    events.on('biomeChanged', (e) =>
      save.update((d) => {
        if (!d.visitedBiomes.includes(e.to)) d.visitedBiomes.push(e.to);
      }),
    ),
  ];
}

/** Achievement progress + payout. */
export function trackAchievements(events: EventBus<GameEvents>, save: SaveStore, wallet: Wallet): MetaApi['achievements'] {
  for (const type of TRACKED_EVENTS) {
    events.on(type, (payload) => {
      for (const definition of ACHIEVEMENTS) {
        if (save.data.achievements.unlockedIds.includes(definition.id)) continue;
        const delta = definition.progress(type, payload as never);
        if (delta <= 0) continue;
        const progress = (save.data.achievements.progress[definition.id] ?? 0) + delta;
        save.update((d) => (d.achievements.progress[definition.id] = progress));
        if (progress >= definition.target) {
          save.update((d) => d.achievements.unlockedIds.push(definition.id));
          wallet.add('coins', definition.rewardCoins);
          wallet.add('stars', definition.rewardStars);
        }
      }
    });
  }
  return {
    list: () =>
      ACHIEVEMENTS.map((definition) => ({
        definition,
        progress: save.data.achievements.progress[definition.id] ?? 0,
        unlocked: save.data.achievements.unlockedIds.includes(definition.id),
      })),
  };
}

/** Quest progress + payout (no rotation yet: the sample quests are always active). */
export function trackQuests(events: EventBus<GameEvents>, save: SaveStore, wallet: Wallet): MetaApi['quests'] {
  const ensureActive = () => {
    for (const quest of QUESTS) {
      if (save.data.quests.active.some((q) => q.questId === quest.id) || save.data.quests.completedIds.includes(quest.id)) continue;
      save.update((d) => d.quests.active.push({ questId: quest.id, progress: 0, target: quest.target, completed: false, claimed: false }));
    }
  };
  ensureActive();
  for (const type of TRACKED_EVENTS) {
    events.on(type, (payload) => {
      for (const state of save.data.quests.active) {
        const definition = QUESTS.find((q) => q.id === state.questId);
        if (!definition || state.completed) continue;
        const delta = definition.progress(type, payload as never);
        if (delta <= 0) continue;
        save.update(() => {
          state.progress = Math.min(state.target, state.progress + delta);
          if (state.progress >= state.target) {
            state.completed = true;
            state.claimed = true;
          }
        });
        if (state.completed) wallet.add('coins', definition.rewardCoins);
      }
    });
  }
  return {
    active: () =>
      save.data.quests.active.flatMap((state) => {
        const definition = QUESTS.find((q) => q.id === state.questId);
        return definition ? [{ definition, progress: state.progress, completed: state.completed }] : [];
      }),
  };
}
