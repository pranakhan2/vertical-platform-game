/**
 * The quest pool: every quest the board can offer (GDD §5 mid-term goals).
 *
 * Quests are plain data plus a `progress(type, payload, ctx)` function that
 * maps EventBus events to progress, so adding a quest is a single entry in
 * one of the two lists below:
 *  - GENERAL_QUESTS work anywhere.
 *  - BIOME_QUEST_TEMPLATES are expanded once per registered biome (ids like
 *    'climb-in:forest'), so new biomes from the biomes team automatically get
 *    their own quests.
 *
 * Which quests are *eligible* to be drawn (e.g. biome quests only for biomes
 * the player has already seen, plus a "reach the next biome" quest) is
 * decided by `eligibleQuests`; `findQuest` resolves any saved id.
 *
 * Targets are base values for a fresh player; the board scales them gently
 * with the player's quest tier (see QUEST_TUNING).
 */
import type { GameEvents } from '../../core/events';
import type { BiomeId } from '../../core/types';
import type { QuestDefinition, RunContext } from '../types';

/** Minimal biome info the pool needs (id + name for the quest text). */
export interface QuestBiome {
  id: BiomeId;
  displayName: string;
}

/** Progress function shape, with the event type narrowed by the switch inside. */
type Progress = QuestDefinition['progress'];

/** Helper to read a typed payload inside a progress function. */
function payloadOf<K extends keyof GameEvents>(_type: K, payload: unknown): GameEvents[K] {
  return payload as GameEvents[K];
}

/** Builds a definition with defaults for the optional-ish fields. */
function quest(
  def: Omit<QuestDefinition, 'family' | 'rewardStars' | 'mode' | 'scalable'> &
    Partial<Pick<QuestDefinition, 'family' | 'rewardStars' | 'mode' | 'scalable'>>,
): QuestDefinition {
  return { family: def.id, rewardStars: 0, mode: 'sum', scalable: true, ...def };
}

/** Counts one per event of `eventType` (optionally filtered). */
function countEvents<E extends keyof GameEvents>(eventType: E, filter?: (payload: GameEvents[E], ctx: RunContext) => boolean): Progress {
  return (type, payload, ctx) => {
    if ((type as keyof GameEvents) !== eventType) return 0;
    const typed = payloadOf<E>(eventType, payload);
    return !filter || filter(typed, ctx) ? 1 : 0;
  };
}

/** Quests that work in any biome. */
export const GENERAL_QUESTS: readonly QuestDefinition[] = [
  quest({
    id: 'perfects',
    text: 'Land {target} Perfects',
    icon: '🎯',
    target: 15,
    rewardCoins: 40,
    progress: countEvents('perfect'),
  }),
  quest({
    id: 'perfect-streak',
    text: 'Land {target} Perfects in a row',
    icon: '🔥',
    target: 4,
    rewardCoins: 50,
    mode: 'max',
    progress: (type, payload) => (type === 'perfect' ? payloadOf('perfect', payload).combo : 0),
  }),
  quest({
    id: 'multiplier',
    text: 'Reach a x{target} combo',
    icon: '✨',
    target: 3,
    rewardCoins: 60,
    mode: 'max',
    // The multiplier is capped at x5 by the combo rules, so never scale it.
    scalable: false,
    progress: (type, payload) => (type === 'perfect' ? payloadOf('perfect', payload).multiplier : 0),
  }),
  quest({
    id: 'coins',
    text: 'Collect {target} coins',
    icon: '🪙',
    target: 80,
    rewardCoins: 40,
    progress: (type, payload) => {
      if (type !== 'coinCollected') return 0;
      const e = payloadOf('coinCollected', payload);
      // Only coins earned by playing (pickups, Perfects, Summits), not rewards.
      return e.source === 'pickup' || e.source === 'perfect' || e.source === 'summit' ? e.amount : 0;
    },
  }),
  quest({
    id: 'climb-total',
    text: 'Climb {target} m in total',
    icon: '🧗',
    target: 200,
    rewardCoins: 50,
    progress: (type, _payload, ctx) => (type === 'heightChanged' ? ctx.climbed : 0),
  }),
  quest({
    id: 'height-run',
    text: 'Reach {target} m in one climb',
    icon: '📏',
    target: 80,
    rewardCoins: 50,
    mode: 'max',
    progress: (type, _payload, ctx) => (type === 'heightChanged' ? ctx.maxHeight : 0),
  }),
  quest({
    id: 'summits',
    text: 'Reach {target} Summit{s}',
    icon: '⛰️',
    target: 2,
    rewardCoins: 60,
    rewardStars: 1,
    progress: countEvents('stageCleared'),
  }),
  quest({
    id: 'no-bubble-stage',
    text: 'Clear {target} stage{s} without a bubble',
    icon: '🫧',
    target: 1,
    rewardCoins: 70,
    rewardStars: 1,
    scalable: false,
    progress: countEvents('stageCleared', (e) => e.breakdown.noBubble),
  }),
  quest({
    id: 'three-stars',
    text: 'Earn 3 stars on {target} Summit{s}',
    icon: '🌟',
    target: 1,
    rewardCoins: 80,
    rewardStars: 1,
    scalable: false,
    progress: countEvents('stageCleared', (e) => e.stars >= 3),
  }),
  quest({
    id: 'bubble-free-climb',
    text: 'Climb {target} m without a bubble',
    icon: '🍀',
    target: 50,
    rewardCoins: 60,
    mode: 'max',
    progress: (type, _payload, ctx) => (type === 'heightChanged' ? ctx.climbedSinceRescue : 0),
  }),
  quest({
    id: 'bounces',
    text: 'Bounce on {target} trampolines',
    icon: '🤸',
    target: 6,
    rewardCoins: 40,
    progress: countEvents('jump', (e) => e.bounced),
  }),
  quest({
    id: 'jumps',
    text: 'Make {target} jumps',
    icon: '🐾',
    target: 50,
    rewardCoins: 30,
    progress: countEvents('jump'),
  }),
  quest({
    id: 'checkpoints',
    text: 'Reach {target} checkpoints',
    icon: '🚩',
    target: 5,
    rewardCoins: 40,
    progress: countEvents('checkpointReached', (e) => !e.isSummit),
  }),
  quest({
    id: 'star-pickups',
    text: 'Collect {target} star{s}',
    icon: '⭐',
    target: 3,
    rewardCoins: 50,
    progress: countEvents('starCollected'),
  }),
  quest({
    id: 'crumbly-hops',
    text: 'Hop off {target} crumbly platforms',
    icon: '🍪',
    target: 6,
    rewardCoins: 40,
    progress: countEvents('jump', (e) => e.fromPlatformType === 'crumbling'),
  }),
  quest({
    id: 'moving-hops',
    text: 'Jump from {target} moving platforms',
    icon: '↔️',
    target: 8,
    rewardCoins: 40,
    progress: countEvents('jump', (e) => e.fromPlatformType === 'moving'),
  }),
  quest({
    id: 'good-landings',
    text: 'Land {target} times without a wobble',
    icon: '👣',
    target: 30,
    rewardCoins: 35,
    // "Good" or better: anything but an edge landing.
    progress: countEvents('land', (e) => e.isNewPlatform && e.quality !== 'edge'),
  }),
];

/** A quest template instantiated once per biome. */
interface BiomeQuestTemplate {
  family: string;
  icon: string;
  /** Text with `{target}` and `{biome}` placeholders. */
  text: string;
  target: number;
  rewardCoins: number;
  rewardStars?: number;
  progress: (biome: BiomeId) => Progress;
}

/** Per-biome quests ("Climb 100 m in the Forest"). */
export const BIOME_QUEST_TEMPLATES: readonly BiomeQuestTemplate[] = [
  {
    family: 'climb-in',
    icon: '🗺️',
    text: 'Climb {target} m in {biome}',
    target: 80,
    rewardCoins: 50,
    progress: (biome) => (type, _payload, ctx) => (type === 'heightChanged' && ctx.biomeId === biome ? ctx.climbed : 0),
  },
  {
    family: 'perfects-in',
    icon: '💮',
    text: 'Land {target} Perfects in {biome}',
    target: 8,
    rewardCoins: 45,
    progress: (biome) => (type, _payload, ctx) => (type === 'perfect' && ctx.biomeId === biome ? 1 : 0),
  },
  {
    family: 'coins-in',
    icon: '💰',
    text: 'Collect {target} coins in {biome}',
    target: 40,
    rewardCoins: 40,
    progress: (biome) => (type, payload, ctx) => {
      if (type !== 'coinCollected' || ctx.biomeId !== biome) return 0;
      const e = payloadOf('coinCollected', payload);
      return e.source === 'pickup' ? e.amount : 0;
    },
  },
  {
    family: 'summit-in',
    icon: '🏔️',
    text: 'Reach the Summit of {biome}',
    target: 1,
    rewardCoins: 60,
    rewardStars: 1,
    progress: (biome) => (type, payload) => (type === 'stageCleared' && payloadOf('stageCleared', payload).biomeId === biome ? 1 : 0),
  },
];

/** The "go somewhere new" quest, offered for the first unvisited biome only. */
const VISIT_FAMILY = 'visit';

/** Builds the concrete quests of every template for one biome. */
function biomeQuests(biome: QuestBiome): QuestDefinition[] {
  const name = biome.displayName;
  const list = BIOME_QUEST_TEMPLATES.map((t) =>
    quest({
      id: `${t.family}:${biome.id}`,
      family: t.family,
      text: t.text.replace('{biome}', name),
      icon: t.icon,
      target: t.target,
      rewardCoins: t.rewardCoins,
      rewardStars: t.rewardStars ?? 0,
      // Single-event goals ("reach the summit") stay at one.
      scalable: t.target > 1,
      progress: t.progress(biome.id),
    }),
  );
  list.push(
    quest({
      id: `${VISIT_FAMILY}:${biome.id}`,
      family: VISIT_FAMILY,
      text: `Climb all the way to ${name}`,
      icon: '🧭',
      target: 1,
      rewardCoins: 80,
      rewardStars: 1,
      scalable: false,
      progress: (type, payload) => (type === 'biomeChanged' && payloadOf('biomeChanged', payload).to === biome.id ? 1 : 0),
    }),
  );
  return list;
}

/** Resolves any quest id (general or biome-specific) against the current biomes. */
export function findQuest(questId: string, biomes: readonly QuestBiome[]): QuestDefinition | undefined {
  const general = GENERAL_QUESTS.find((q) => q.id === questId);
  if (general) return general;
  const biomeId = questId.split(':')[1];
  const biome = biomes.find((b) => b.id === biomeId);
  return biome ? biomeQuests(biome).find((q) => q.id === questId) : undefined;
}

/**
 * Quests that may be drawn right now: every general quest, the biome quests
 * of biomes already visited (a new player is never asked to farm the Sky),
 * and a "climb to <next biome>" quest for the first biome not yet visited.
 * Biomes are given in stage order.
 */
export function eligibleQuests(biomes: readonly QuestBiome[], visited: readonly BiomeId[]): QuestDefinition[] {
  const list: QuestDefinition[] = [...GENERAL_QUESTS];
  for (const biome of biomes) {
    if (visited.includes(biome.id)) list.push(...biomeQuests(biome).filter((q) => q.family !== VISIT_FAMILY));
  }
  const next = biomes.find((b) => !visited.includes(b.id));
  if (next && visited.length > 0) list.push(...biomeQuests(next).filter((q) => q.family === VISIT_FAMILY));
  return list;
}
