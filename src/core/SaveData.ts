/**
 * Versioned save file stored in localStorage.
 *
 * `SaveStore` owns the single persistent `SaveData` object. Other modules read
 * `save.data` freely and change it through `save.update(fn)`, which marks the
 * save dirty; the game flushes it every few seconds and whenever the tab is
 * hidden, so progress (coins!) is effectively banked continuously.
 *
 * Versioning: `SAVE_VERSION` is bumped whenever the shape changes in a way
 * old data can't satisfy. Add a function to `MIGRATIONS` that upgrades data
 * from version N to N+1; `migrateSave` chains them. Missing fields are always
 * filled from `createDefaultSave()`, so purely *additive* changes need no
 * migration at all.
 *
 * Teams: if you need to persist something new, prefer adding a typed field
 * here (additive, with a default). For quick experiments use `extensions`,
 * a free-form bag keyed by your module name.
 */
import type { CharacterId, CostumeId, EquippedCostumes } from './types';

/** Current save format version. */
export const SAVE_VERSION = 1;

/** localStorage key. */
export const SAVE_KEY = 'sproing.save';

/** Player-adjustable settings. */
export interface SettingsData {
  /** 0..1 */
  sfxVolume: number;
  /** 0..1 */
  musicVolume: number;
  /** Reduce camera motion/screen effects. */
  reducedMotion: boolean;
  /** Show the dashed jump-path preview while aiming ("Aim path" setting; field name kept for save compatibility). */
  showAimPreview: boolean;
  /** Sound effects on/off (independent of `sfxVolume`, so toggling keeps the level). */
  soundOn: boolean;
  /** Background music on/off (independent of `musicVolume`). */
  musicOn: boolean;
}

/** Progress of one active quest (owned by src/meta). */
export interface QuestProgressData {
  questId: string;
  progress: number;
  /** Target value captured when the quest was assigned. */
  target: number;
  completed: boolean;
  claimed: boolean;
}

/** Lifetime statistics; useful for achievements and quests. */
export interface StatsData {
  runs: number;
  jumps: number;
  perfects: number;
  bestCombo: number;
  coinsEarned: number;
  starsEarned: number;
  rescues: number;
  stagesCleared: number;
  /** Total metres climbed across all runs. */
  metresClimbed: number;
  /** Jumps boosted by a bouncy platform. */
  bounces: number;
  /** Checkpoints (excluding Summits) reached for the first time in a run. */
  checkpoints: number;
  /** Stages cleared with all three stars. */
  threeStarStages: number;
  /** Stages cleared without a Bubble Rescue. */
  noBubbleStages: number;
  /** Full biome cycles completed (clearing the last biome of a loop). */
  loopsCompleted: number;
  /** Times the player cashed out (finished a run). */
  cashOuts: number;
  /** Quests completed (claimed or not). */
  questsCompleted: number;
  /** Most coins earned in a single run. */
  bestRunCoins: number;
  /** Metres climbed per biome id (lifetime). */
  metresByBiome: Record<string, number>;
}

/** The whole persistent save. */
export interface SaveData {
  version: number;
  /** Banked coin balance. */
  coins: number;
  /** Banked star balance. */
  stars: number;
  /** Best height reached in any run (m). */
  bestHeight: number;
  /** Characters the player owns (always includes the starter). */
  ownedCharacters: CharacterId[];
  /** Currently selected character. */
  selectedCharacter: CharacterId;
  /** Costumes the player owns. */
  ownedCostumes: CostumeId[];
  /** Equipped costume per slot. */
  equipped: EquippedCostumes;
  settings: SettingsData;
  stats: StatsData;
  /**
   * Quest board. `drawCount` seeds the quest picker's Rng so the sequence of
   * offered quests is deterministic per save (and never repeats a draw).
   */
  quests: { active: QuestProgressData[]; completedIds: string[]; lastRefresh: number; drawCount: number };
  achievements: { unlockedIds: string[]; progress: Record<string, number> };
  /** Biome ids the player has visited at least once ("postcards"). */
  visitedBiomes: string[];
  /** True once the first-play "pull back to jump" hint has been shown. */
  tutorialSeen: boolean;
  /** Free-form per-module storage. Key by module name, e.g. extensions['shop']. */
  extensions: Record<string, unknown>;
}

/** The starter character id (always owned). */
export const STARTER_CHARACTER: CharacterId = 'mochi';

/** Returns a brand-new save with every field at its default. */
export function createDefaultSave(): SaveData {
  return {
    version: SAVE_VERSION,
    coins: 0,
    stars: 0,
    bestHeight: 0,
    ownedCharacters: [STARTER_CHARACTER],
    selectedCharacter: STARTER_CHARACTER,
    ownedCostumes: [],
    equipped: { head: null, face: null, back: null, skin: null },
    settings: { sfxVolume: 0.8, musicVolume: 0.6, reducedMotion: false, showAimPreview: true, soundOn: true, musicOn: true },
    stats: {
      runs: 0,
      jumps: 0,
      perfects: 0,
      bestCombo: 0,
      coinsEarned: 0,
      starsEarned: 0,
      rescues: 0,
      stagesCleared: 0,
      metresClimbed: 0,
      bounces: 0,
      checkpoints: 0,
      threeStarStages: 0,
      noBubbleStages: 0,
      loopsCompleted: 0,
      cashOuts: 0,
      questsCompleted: 0,
      bestRunCoins: 0,
      metresByBiome: {},
    },
    quests: { active: [], completedIds: [], lastRefresh: 0, drawCount: 0 },
    achievements: { unlockedIds: [], progress: {} },
    visitedBiomes: [],
    tutorialSeen: false,
    extensions: {},
  };
}

/** Upgrades raw data from version `key` to `key + 1`. */
type Migration = (old: Record<string, unknown>) => Record<string, unknown>;

/**
 * Migration chain. Version 0 is the unversioned prototype format
 * `{ coins, best }`, kept as a worked example of how to write a migration.
 */
export const MIGRATIONS: Record<number, Migration> = {
  0: (old) => ({
    version: 1,
    coins: typeof old['coins'] === 'number' ? old['coins'] : 0,
    bestHeight: typeof old['best'] === 'number' ? old['best'] : 0,
  }),
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Recursively fills missing / wrongly-typed fields of `data` from `defaults`.
 * Arrays and primitives in `data` win when their type matches the default.
 * Keys only present in `data` are kept (forward-compatible extras).
 */
function fillDefaults<T>(defaults: T, data: unknown): T {
  if (isPlainObject(defaults)) {
    if (!isPlainObject(data)) return structuredClone(defaults);
    const result: Record<string, unknown> = { ...data };
    for (const [key, defaultValue] of Object.entries(defaults)) {
      result[key] = fillDefaults(defaultValue, data[key]);
    }
    return result as T;
  }
  if (Array.isArray(defaults)) return (Array.isArray(data) ? data : structuredClone(defaults)) as T;
  if (defaults === null) return (data === undefined ? null : data) as T;
  return (typeof data === typeof defaults ? data : defaults) as T;
}

/**
 * Turns any parsed JSON value into a valid, current-version `SaveData`.
 * Unknown/corrupt input yields a default save; never throws.
 */
export function migrateSave(raw: unknown): SaveData {
  if (!isPlainObject(raw)) return createDefaultSave();
  let data: Record<string, unknown> = raw;
  let version = typeof data['version'] === 'number' ? data['version'] : 0;

  if (version > SAVE_VERSION) {
    // Saved by a newer build. Keep what we understand rather than wiping it.
    console.warn(`[SaveData] save version ${version} is newer than ${SAVE_VERSION}; loading compatible fields.`);
  }
  while (version < SAVE_VERSION) {
    const migration = MIGRATIONS[version];
    if (!migration) {
      console.warn(`[SaveData] no migration from version ${version}; resetting save.`);
      return createDefaultSave();
    }
    data = migration(data);
    version += 1;
  }

  const save = fillDefaults(createDefaultSave(), data);
  save.version = SAVE_VERSION;
  // Invariants that defaults alone can't guarantee.
  if (!save.ownedCharacters.includes(STARTER_CHARACTER)) save.ownedCharacters.unshift(STARTER_CHARACTER);
  if (!save.ownedCharacters.includes(save.selectedCharacter)) save.selectedCharacter = STARTER_CHARACTER;
  save.coins = Math.max(0, Math.floor(save.coins));
  save.stars = Math.max(0, Math.floor(save.stars));
  return save;
}

/** Minimal storage interface (satisfied by `window.localStorage`); injectable for tests. */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** In-memory storage, used in tests and when localStorage is unavailable (private mode). */
export class MemoryStorage implements KeyValueStorage {
  private readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
}

/** Owns the loaded save and writes it back when dirty. */
export class SaveStore {
  /** The live save. Read freely; mutate through `update()`. */
  readonly data: SaveData;
  private dirty = false;

  constructor(
    private readonly storage: KeyValueStorage,
    private readonly key: string = SAVE_KEY,
  ) {
    this.data = SaveStore.load(storage, key);
  }

  /** Reads and migrates a save from storage. */
  static load(storage: KeyValueStorage, key: string = SAVE_KEY): SaveData {
    try {
      const text = storage.getItem(key);
      return migrateSave(text ? JSON.parse(text) : null);
    } catch (error) {
      console.warn('[SaveData] could not read save, starting fresh', error);
      return createDefaultSave();
    }
  }

  /** Applies a change and marks the save dirty. */
  update(mutate: (data: SaveData) => void): void {
    mutate(this.data);
    this.dirty = true;
  }

  /** True when there are unsaved changes. */
  get isDirty(): boolean {
    return this.dirty;
  }

  /** Writes to storage if dirty (or always when `force`). */
  flush(force = false): void {
    if (!this.dirty && !force) return;
    try {
      this.storage.setItem(this.key, JSON.stringify(this.data));
      this.dirty = false;
    } catch (error) {
      console.warn('[SaveData] could not write save', error);
    }
  }

  /** Resets to a fresh save (debug / settings "reset progress"). */
  reset(): void {
    const fresh = createDefaultSave();
    for (const key of Object.keys(this.data) as (keyof SaveData)[]) delete this.data[key];
    Object.assign(this.data, fresh);
    this.dirty = true;
    this.flush();
  }
}

/** Returns window.localStorage when usable, otherwise an in-memory fallback. */
export function getBrowserStorage(): KeyValueStorage {
  try {
    const probe = '__sproing_probe__';
    window.localStorage.setItem(probe, '1');
    window.localStorage.removeItem(probe);
    return window.localStorage;
  } catch {
    return new MemoryStorage();
  }
}
