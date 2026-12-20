/**
 * Meta-game module entry point (economy, shop, quests, achievements, stats).
 * Owned by the meta-game team. `installMeta` is called once by main.ts with
 * the shared services; everything else happens through events.
 *
 * Construction order matters: the EventBus delivers in subscription order,
 * so the Wallet and StatsTracker subscribe first (balances and stats are
 * current), then the QuestBoard, then the AchievementTracker (which reads
 * the stats the others just wrote).
 */
import type { GameServices } from '../core/services';
import { AchievementTracker } from './achievements/AchievementTracker';
import { QuestBoard } from './quests/QuestBoard';
import { SimpleShop } from './Shop';
import { StatsTracker } from './StatsTracker';
import type { MetaApi, RunSummaryData } from './types';
import { Wallet } from './Wallet';

/** Creates the wallet, shop, stats, quest board and achievements. Returns the API the UI uses. */
export function installMeta(services: GameServices): MetaApi {
  const { events, save, registries } = services;
  const wallet = new Wallet(save, events);
  const shop = new SimpleShop(registries, save, wallet, events);
  const stats = new StatsTracker(events, save, () => registries.biomes.size);
  const quests = new QuestBoard(events, save, wallet, () => registries.biomes.all(), stats.run);
  const achievements = new AchievementTracker(events, save, wallet, () => ({
    costumes: registries.costumes.size,
    characters: registries.characters.size,
    biomes: registries.biomes.size,
  }));
  // Retroactively unlock badges already earned (e.g. a save from before a badge existed).
  achievements.check();
  save.flush();

  const runSummary = (): RunSummaryData => ({
    ...stats.run,
    questsProgressed: quests.progressedThisRun.size,
    questsCompleted: quests.completedThisRun,
    achievementsUnlocked: [...achievements.unlockedThisRun],
  });
  return { wallet, shop, quests, achievements, runSummary };
}

export type * from './types';
export { Wallet, type Currency } from './Wallet';
