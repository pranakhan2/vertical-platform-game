/**
 * The catalogue of game events.
 *
 * This interface is THE contract between gameplay (core/world/player) and the
 * reactive modules (meta-game, UI, audio). Gameplay emits; everything else
 * listens. Adding a new event is safe; changing or removing a payload field is
 * a breaking change for other teams — coordinate first.
 *
 * Conventions:
 *  - Names are past tense or nouns describing what happened ("coinCollected").
 *  - World positions (x, y, z) are included where a UI/FX might want to show
 *    something at that spot; use `GameControls.projectToScreen` to map them.
 *  - Payloads are plain data (no class instances) so they are easy to log/test.
 */
import type {
  BiomeId,
  CharacterId,
  CostumeId,
  EquippedCostumes,
  GameStateName,
  LandingQuality,
  PlatformTypeId,
} from './types';

/** Why a Bubble Rescue happened. */
export type RescueCause = 'riser' | 'fell' | 'debug';

/** Where coins came from (lets quests/achievements and UI differentiate). */
export type CoinSource = 'pickup' | 'perfect' | 'summit' | 'quest' | 'achievement' | 'other';

/** The full event map: event name → payload type. */
export interface GameEvents {
  /** The state machine changed state. */
  stateChanged: { from: GameStateName; to: GameStateName };

  /** A new run began (after the title screen). */
  runStarted: { seed: number; characterId: CharacterId };

  /** The player started aiming (finger down / Space down) while standing. */
  aimStarted: { x: number; y: number };
  /** Aim was cancelled (pulled upward, i.e. a launch that would point down, or released inside the dead zone). */
  aimCancelled: Record<string, never>;

  /** The monster launched into a jump. */
  jump: {
    x: number;
    y: number;
    /** Launch angle in degrees from vertical (+ = right). */
    angle: number;
    /** Power 0..1 as pulled. */
    power: number;
    /** Platform type jumped from, null for coyote-time jumps in the air. */
    fromPlatformType: PlatformTypeId | null;
    /** True when the jump was boosted by a bouncy platform. */
    bounced: boolean;
  };

  /** The monster touched down on a platform. */
  land: {
    quality: LandingQuality;
    platformType: PlatformTypeId;
    platformId: number;
    x: number;
    y: number;
    /** Downward speed at impact (m/s), useful for squash/sound intensity. */
    impactSpeed: number;
    /** False when landing again on the platform just jumped from. */
    isNewPlatform: boolean;
  };

  /** A Perfect landing (fires right after the matching `land`). */
  perfect: { combo: number; multiplier: number; x: number; y: number };

  /** The combo count or multiplier changed (including resets to 0). */
  comboChanged: { combo: number; multiplier: number; reason: 'perfect' | 'miss' | 'timeout' | 'rescue' | 'reset' };

  /** Coins were earned. `amount` already includes the combo multiplier. */
  coinCollected: { amount: number; source: CoinSource; x: number; y: number; z: number };

  /** A Star pickup was collected. */
  starCollected: { stageIndex: number; x: number; y: number; z: number };

  /** A platform broke/fell (crumbling, falling). */
  platformBroke: { platformId: number; platformType: PlatformTypeId; x: number; y: number };

  /** The player landed on a checkpoint for the first time this run. */
  checkpointReached: { checkpointId: number; y: number; isSummit: boolean; stageIndex: number };

  /** The player reached the Summit of a stage. */
  stageCleared: {
    stageIndex: number;
    biomeId: BiomeId;
    /** Stars earned for the stage, 0..3 (reached / all stage stars / never bubbled). */
    stars: number;
    breakdown: { reached: boolean; allStars: boolean; noBubble: boolean };
    bonusCoins: number;
  };

  /** The player entered a new stage. */
  stageEntered: { stageIndex: number; biomeId: BiomeId; loopIndex: number };

  /** The dominant biome changed (also fires at run start with `from: null`). */
  biomeChanged: { from: BiomeId | null; to: BiomeId; stageIndex: number; loopIndex: number };

  /** A Bubble Rescue began. */
  rescueStarted: { cause: RescueCause; fromY: number; toY: number };
  /** A Bubble Rescue finished; the player is back on the checkpoint. */
  rescued: { cause: RescueCause; fromY: number; toY: number };

  /** Current run height changed by at least one whole metre. */
  heightChanged: { height: number; best: number };
  /** The run just beat the saved best height (fires once per run, when first exceeded). */
  newBest: { height: number; previousBest: number };

  /** Gameplay paused / resumed. */
  paused: Record<string, never>;
  resumed: Record<string, never>;

  /** The player ended the run from the pause menu. */
  cashedOut: { height: number; coinsThisRun: number; starsThisRun: number; stagesCleared: number };

  /** Wallet balance changed (emitted by the meta Wallet). */
  walletChanged: { coins: number; stars: number; deltaCoins: number; deltaStars: number };

  /** An item was bought (emitted by the meta Shop). */
  purchase: { itemId: string; kind: 'costume' | 'character'; currency: 'coins' | 'stars'; price: number };

  /**
   * The selected character or equipped costumes changed (emitted by the Shop /
   * Wardrobe after updating the save). The game rebuilds the monster on this.
   */
  equipChanged: { characterId: CharacterId; equipped: EquippedCostumes };

  /** A costume was previewed without equipping (wardrobe hover), optional. */
  costumePreviewed: { costumeId: CostumeId | null };

  /** Settings were changed and saved. */
  settingsChanged: Record<string, never>;

  /* --- Meta-game progression (emitted by src/meta, consumed by UI/audio) --- */

  /** An active quest gained progress. `text` is the player-facing description. */
  questProgressed: { questId: string; text: string; progress: number; target: number };
  /** An active quest reached its target and is waiting to be claimed. */
  questCompleted: { questId: string; text: string };
  /** A completed quest was claimed (reward paid) and replaced by a new one. */
  questClaimed: { questId: string; rewardCoins: number; rewardStars: number };
  /** An achievement tier was unlocked (reward already paid). `tier` is 0-based. */
  achievementUnlocked: {
    achievementId: string;
    displayName: string;
    tier: number;
    tierCount: number;
    rewardCoins: number;
    rewardStars: number;
  };
}

/** Union of all event names. */
export type GameEventName = keyof GameEvents;
