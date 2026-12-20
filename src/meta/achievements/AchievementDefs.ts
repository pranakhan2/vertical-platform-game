/**
 * Achievement definitions: tiered milestone badges (GDD §5 long-term goals).
 *
 * Descriptions use `{target}` and `{s}` (plural) placeholders; see goalText.ts.
 *
 * Each badge measures one number from the save (lifetime stats or ownership)
 * and has three tiers (bronze/silver/gold). Because the metric is derived
 * from the save rather than counted separately, badges can never drift out
 * of sync with the stats, and adding a badge for existing players "just
 * works" (it unlocks retroactively on the next check).
 *
 * Targets that depend on content size ("own every costume") are functions of
 * the live registry counts, so they stay reachable as content is added.
 */
import type { SaveData } from '../../core/SaveData';
import type { AchievementDefinition, ContentCounts } from '../types';

/** Number of costumes owned. */
const ownedCostumes = (save: SaveData) => save.ownedCostumes.length;
/** Number of characters owned (including the starter). */
const ownedCharacters = (save: SaveData) => save.ownedCharacters.length;

/** Three tiers from fixed targets. */
function tiers(bronze: number, silver: number, gold: number): AchievementDefinition['tiers'] {
  return [{ target: bronze }, { target: silver }, { target: gold }];
}

/**
 * Tiers whose last target is "all of them": earlier tiers are clamped to the
 * total so a small registry never produces an unreachable bronze.
 */
function tiersUpToAll(bronze: number, silver: number, total: (c: ContentCounts) => number): AchievementDefinition['tiers'] {
  return [
    { target: (c) => Math.max(1, Math.min(bronze, total(c))) },
    { target: (c) => Math.max(1, Math.min(silver, total(c))) },
    { target: (c) => Math.max(1, total(c)) },
  ];
}

/** All badges, in gallery order. */
export const ACHIEVEMENTS: readonly AchievementDefinition[] = [
  {
    id: 'climber',
    displayName: 'Climber',
    description: 'Climb {target} m in total',
    icon: '🧗',
    tiers: tiers(500, 3000, 12000),
    metric: (s) => s.stats.metresClimbed,
  },
  {
    id: 'high-flyer',
    displayName: 'High Flyer',
    description: 'Reach {target} m in one climb',
    icon: '🎈',
    tiers: tiers(100, 360, 1000),
    metric: (s) => s.bestHeight,
  },
  {
    id: 'bullseye',
    displayName: 'Bullseye',
    description: 'Land {target} Perfects',
    icon: '🎯',
    tiers: tiers(25, 200, 1000),
    metric: (s) => s.stats.perfects,
  },
  {
    id: 'combo-star',
    displayName: 'Combo Star',
    description: 'Land {target} Perfects in a row',
    icon: '🔥',
    tiers: tiers(5, 10, 20),
    metric: (s) => s.stats.bestCombo,
  },
  {
    id: 'summiteer',
    displayName: 'Summiteer',
    description: 'Reach {target} Summit{s}',
    icon: '⛰️',
    tiers: tiers(1, 10, 50),
    metric: (s) => s.stats.stagesCleared,
  },
  {
    id: 'perfectionist',
    displayName: 'Perfectionist',
    description: 'Earn 3 stars on {target} Summit{s}',
    icon: '🌟',
    tiers: tiers(1, 10, 30),
    metric: (s) => s.stats.threeStarStages,
  },
  {
    id: 'bubble-free',
    displayName: 'Steady Paws',
    description: 'Clear {target} stage{s} without a bubble',
    icon: '🍀',
    tiers: tiers(1, 10, 40),
    metric: (s) => s.stats.noBubbleStages,
  },
  {
    id: 'coin-collector',
    displayName: 'Coin Collector',
    description: 'Earn {target} coins',
    icon: '🪙',
    tiers: tiers(250, 2500, 15000),
    metric: (s) => s.stats.coinsEarned,
  },
  {
    id: 'big-haul',
    displayName: 'Big Haul',
    description: 'Earn {target} coins in one climb',
    icon: '💰',
    tiers: tiers(100, 400, 1200),
    metric: (s) => s.stats.bestRunCoins,
  },
  {
    id: 'star-gazer',
    displayName: 'Star Gazer',
    description: 'Earn {target} stars',
    icon: '⭐',
    tiers: tiers(10, 60, 250),
    metric: (s) => s.stats.starsEarned,
  },
  {
    id: 'explorer',
    displayName: 'Explorer',
    description: 'Visit {target} biome{s}',
    icon: '🧭',
    tiers: tiersUpToAll(2, 3, (c) => c.biomes),
    metric: (s) => s.visitedBiomes.length,
  },
  {
    id: 'globetrotter',
    displayName: 'Globetrotter',
    description: 'Complete {target} full loop{s} of every biome',
    icon: '🌍',
    tiers: tiers(1, 3, 10),
    metric: (s) => s.stats.loopsCompleted,
  },
  {
    id: 'fashionista',
    displayName: 'Fashionista',
    description: 'Own {target} costume{s}',
    icon: '🎀',
    tiers: tiersUpToAll(1, 8, (c) => c.costumes),
    metric: ownedCostumes,
  },
  {
    id: 'best-friends',
    displayName: 'Best Friends',
    description: 'Befriend {target} monster{s}',
    icon: '🐾',
    tiers: tiersUpToAll(2, 4, (c) => c.characters),
    metric: ownedCharacters,
  },
  {
    id: 'quester',
    displayName: 'Quest Champ',
    description: 'Complete {target} quest{s}',
    icon: '📜',
    tiers: tiers(3, 20, 75),
    metric: (s) => s.stats.questsCompleted,
  },
  {
    id: 'bouncy',
    displayName: 'Boing Boing',
    description: 'Bounce on {target} trampolines',
    icon: '🤸',
    tiers: tiers(10, 75, 300),
    metric: (s) => s.stats.bounces,
  },
  {
    id: 'hopper',
    displayName: 'Hopper',
    description: 'Make {target} jumps',
    icon: '🐸',
    tiers: tiers(100, 1000, 6000),
    metric: (s) => s.stats.jumps,
  },
  {
    id: 'flag-friend',
    displayName: 'Flag Friend',
    description: 'Reach {target} checkpoints',
    icon: '🚩',
    tiers: tiers(10, 60, 250),
    metric: (s) => s.stats.checkpoints,
  },
  {
    id: 'bubble-buddy',
    displayName: 'Bubble Buddy',
    description: 'Get scooped up by {target} bubble{s}',
    icon: '🫧',
    tiers: tiers(1, 15, 60),
    metric: (s) => s.stats.rescues,
  },
  {
    id: 'regular',
    displayName: 'Regular',
    description: 'Finish {target} climb{s}',
    icon: '🏕️',
    tiers: tiers(3, 20, 80),
    metric: (s) => s.stats.cashOuts,
  },
];
