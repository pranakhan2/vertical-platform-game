/**
 * Save data loading, defaults and migration tests.
 */
import { describe, expect, it } from 'vitest';
import { createDefaultSave, MemoryStorage, migrateSave, SAVE_KEY, SAVE_VERSION, SaveStore, STARTER_CHARACTER } from '../src/core/SaveData';

describe('migrateSave', () => {
  it('returns defaults for missing or garbage input', () => {
    expect(migrateSave(null)).toEqual(createDefaultSave());
    expect(migrateSave('nope')).toEqual(createDefaultSave());
    expect(migrateSave([1, 2])).toEqual(createDefaultSave());
  });

  it('migrates the unversioned v0 prototype format', () => {
    const save = migrateSave({ coins: 42, best: 130 });
    expect(save.version).toBe(SAVE_VERSION);
    expect(save.coins).toBe(42);
    expect(save.bestHeight).toBe(130);
    expect(save.equipped.head).toBeNull();
  });

  it('fills fields added after the save was written (additive changes)', () => {
    const partial = { version: 1, coins: 5, settings: { sfxVolume: 0.1 } };
    const save = migrateSave(partial);
    expect(save.coins).toBe(5);
    expect(save.settings.sfxVolume).toBe(0.1);
    expect(save.settings.musicVolume).toBe(createDefaultSave().settings.musicVolume);
    expect(save.stats.jumps).toBe(0);
  });

  it('replaces wrongly typed fields with defaults', () => {
    const save = migrateSave({ version: 1, coins: 'lots', ownedCostumes: 'hat' });
    expect(save.coins).toBe(0);
    expect(save.ownedCostumes).toEqual([]);
  });

  it('keeps unknown extra keys (forward compatible) and enforces invariants', () => {
    const save = migrateSave({ version: 1, futureThing: 3, ownedCharacters: [], selectedCharacter: 'ghost' });
    expect((save as unknown as Record<string, unknown>)['futureThing']).toBe(3);
    expect(save.ownedCharacters).toContain(STARTER_CHARACTER);
    expect(save.selectedCharacter).toBe(STARTER_CHARACTER);
  });
});

describe('SaveStore', () => {
  it('round-trips through storage and only writes when dirty', () => {
    const storage = new MemoryStorage();
    const store = new SaveStore(storage);
    store.flush();
    expect(storage.getItem(SAVE_KEY)).toBeNull();
    store.update((d) => (d.coins = 77));
    store.flush();
    const again = new SaveStore(storage);
    expect(again.data.coins).toBe(77);
  });

  it('survives corrupt JSON', () => {
    const storage = new MemoryStorage();
    storage.setItem(SAVE_KEY, '{not json');
    expect(new SaveStore(storage).data).toEqual(createDefaultSave());
  });
});
