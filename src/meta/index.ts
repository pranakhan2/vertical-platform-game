/**
 * Meta-game module entry point (economy, shop, quests, achievements).
 * Owned by the meta-game team. `installMeta` is called once by main.ts with
 * the shared services; everything else happens through events.
 */
import type { GameServices } from '../core/services';
import { trackAchievements, trackQuests, trackStats } from './progressTrackers';
import { SimpleShop } from './Shop';
import type { MetaApi } from './types';
import { Wallet } from './Wallet';

/** Creates the wallet, shop and trackers. Returns the API other modules (UI) may use. */
export function installMeta(services: GameServices): MetaApi {
  const { events, save, registries } = services;
  const wallet = new Wallet(save, events);
  const shop = new SimpleShop(registries, save, wallet, events);
  trackStats(events, save);
  const achievements = trackAchievements(events, save, wallet);
  const quests = trackQuests(events, save, wallet);
  return { wallet, shop, quests, achievements };
}

export type * from './types';
export { Wallet, type Currency } from './Wallet';
