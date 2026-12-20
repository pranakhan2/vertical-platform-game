/**
 * The service bundle handed to every pluggable module (meta, UI, audio).
 *
 * Each of those modules exposes an `install(services)` function (see
 * src/meta/index.ts, src/ui/index.ts, src/audio/index.ts) called once by
 * main.ts. They talk to the game ONLY through this object:
 *   - react to gameplay through `events`,
 *   - read/persist progress through `save`,
 *   - drive the run through `game` (start, pause, resume, cash out...),
 *   - look up content through `registries`.
 */
import type { EventBus } from './EventBus';
import type { GameEvents } from './events';
import type { Input } from './Input';
import type { Registry } from './Registry';
import type { SaveStore } from './SaveData';
import type { BiomeId, GameStateName } from './types';
import type { BiomeDefinition } from '../biomes/types';
import type { CharacterDefinition, CostumeDefinition } from '../character/types';
import type { PlatformTypeDefinition } from '../world/platforms/types';

/** Live numbers for the HUD (cheap to read every frame). */
export interface HudSnapshot {
  state: GameStateName;
  /** Current height of the monster's feet (m, ≥ 0). */
  height: number;
  /** Best height this run (m). */
  runBest: number;
  /** Saved all-time best (m). */
  allTimeBest: number;
  stageIndex: number;
  loopIndex: number;
  biomeId: BiomeId;
  biomeName: string;
  /** Height (m) still to climb to this stage's Summit. */
  toSummit: number;
  combo: number;
  multiplier: number;
  /** 0..1 combo time remaining (for a draining ring). */
  comboTimeFraction: number;
  coinsThisRun: number;
  starsThisRun: number;
  /** Distance (m) from the feet down to the riser surface. */
  riserGap: number;
}

/** Commands and queries for driving the game. */
export interface GameControls {
  readonly state: GameStateName;
  /** Starts a new run (from the title screen). Optional fixed seed for testing. */
  startRun(seed?: number): void;
  pause(): void;
  resume(): void;
  /** Ends the run (banking is continuous, so nothing is lost) and returns to the title. */
  cashOut(): void;
  /** Returns to the title screen without emitting cashedOut (e.g. after the summary card). */
  goToTitle(): void;
  /** Live HUD numbers. */
  hud(): HudSnapshot;
  /** Projects a world position to CSS pixels in the game container. */
  projectToScreen(x: number, y: number, z?: number): { x: number; y: number; visible: boolean };
}

/** Content registries. */
export interface GameRegistries {
  biomes: Registry<BiomeDefinition>;
  characters: Registry<CharacterDefinition>;
  costumes: Registry<CostumeDefinition>;
  platformTypes: Registry<PlatformTypeDefinition>;
}

/** Everything a pluggable module receives. */
export interface GameServices {
  events: EventBus<GameEvents>;
  save: SaveStore;
  input: Input;
  game: GameControls;
  registries: GameRegistries;
  /** Full-screen overlay element for HTML UI (pointer-events pass through by default). */
  uiRoot: HTMLElement;
}
