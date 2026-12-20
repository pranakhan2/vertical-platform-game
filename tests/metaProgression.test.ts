/**
 * Meta-game progression tests: shop rules, lifetime stats, the rotating
 * quest board and tiered achievements, plus persistence of all of it.
 */
import { describe, expect, it } from 'vitest';
import type { GameEvents } from '../src/core/events';
import { createDefaultSave, MemoryStorage, migrateSave, SAVE_KEY, SaveStore } from '../src/core/SaveData';
import { ACHIEVEMENTS } from '../src/meta/achievements/AchievementDefs';
import { tierKey } from '../src/meta/achievements/AchievementTracker';
import { ACHIEVEMENT_TIER_REWARDS, QUEST_TUNING } from '../src/meta/metaTuning';
import { friendlyRound, scaledTarget } from '../src/meta/quests/QuestBoard';
import { eligibleQuests, findQuest, GENERAL_QUESTS } from '../src/meta/quests/QuestPool';
import { emitPerfect, emitStageCleared, metaSetup } from './metaHelpers';

describe('Shop', () => {
  it('lists items live from the registries with ownership/afford flags', () => {
    const { meta, registries } = metaSetup();
    expect(meta.shop.costumes('head').map((i) => i.id)).toEqual(['hat', 'crown']);
    expect(meta.shop.characters().find((c) => c.id === 'mochi')).toMatchObject({ owned: true, equipped: true });
    // Content added later shows up without any change in the shop.
    registries.costumes.register({ id: 'bow', slot: 'head', displayName: 'Bow', description: '', priceCoins: 60, build: () => undefined });
    expect(meta.shop.costumes('head').map((i) => i.id)).toContain('bow');
  });

  it('buys with the right currency, refuses duplicates and insufficient funds', () => {
    const { meta, events } = metaSetup();
    const purchases: GameEvents['purchase'][] = [];
    events.on('purchase', (e) => purchases.push(e));
    expect(meta.shop.buy('hat')).toEqual({ ok: false, reason: 'insufficient-funds' });
    expect(meta.shop.buy('nope')).toEqual({ ok: false, reason: 'unknown-item' });
    meta.wallet.add('coins', 70);
    expect(meta.shop.item('hat')!.affordable).toBe(true);
    expect(meta.shop.buy('hat')).toEqual({ ok: true });
    expect(meta.shop.buy('hat')).toEqual({ ok: false, reason: 'already-owned' });
    // 70 - 50, plus the Fashionista bronze reward unlocked by the first costume.
    expect(meta.wallet.coins).toBe(20 + ACHIEVEMENT_TIER_REWARDS[0]!.coins);
    // Characters cost stars, never coins.
    meta.wallet.add('coins', 1000);
    expect(meta.shop.buy('pip')).toEqual({ ok: false, reason: 'insufficient-funds' });
    meta.wallet.add('stars', 10);
    expect(meta.shop.buy('pip')).toEqual({ ok: true });
    expect(purchases.map((p) => [p.itemId, p.currency])).toEqual([
      ['hat', 'coins'],
      ['pip', 'stars'],
    ]);
  });

  it('equips per slot, toggles off, and rejects unowned or wrong-slot items', () => {
    const { meta, save, events } = metaSetup();
    const looks: GameEvents['equipChanged'][] = [];
    events.on('equipChanged', (e) => looks.push(e));
    expect(meta.shop.equipCostume('head', 'hat')).toBe(false); // not owned
    meta.wallet.add('coins', 500);
    meta.shop.buy('hat');
    meta.shop.buy('crown');
    meta.shop.buy('shades');
    expect(meta.shop.equipCostume('face', 'hat')).toBe(false); // wrong slot
    expect(meta.shop.toggleCostume('hat')).toBe(true);
    expect(meta.shop.toggleCostume('shades')).toBe(true);
    // Equipping another head item replaces the hat (one item per slot).
    expect(meta.shop.toggleCostume('crown')).toBe(true);
    expect(save.data.equipped).toMatchObject({ head: 'crown', face: 'shades' });
    expect(meta.shop.toggleCostume('crown')).toBe(false);
    expect(save.data.equipped.head).toBeNull();
    expect(looks.at(-1)!.equipped.head).toBeNull();
    expect(looks.at(-1)!.equipped.face).toBe('shades');
  });

  it('selects only owned characters', () => {
    const { meta, save } = metaSetup();
    expect(meta.shop.selectCharacter('pip')).toBe(false);
    meta.wallet.add('stars', 10);
    meta.shop.buy('pip');
    expect(meta.shop.selectCharacter('pip')).toBe(true);
    expect(save.data.selectedCharacter).toBe('pip');
    expect(meta.shop.selectCharacter('ghost')).toBe(false);
  });

  it('nudges toward the cheapest unowned costume, then characters', () => {
    const { meta } = metaSetup();
    meta.wallet.add('coins', 20);
    expect(meta.shop.nextGoal()).toMatchObject({ item: { id: 'hat' }, missing: 30 });
    meta.wallet.add('coins', 2000);
    for (const id of ['hat', 'crown', 'shades', 'cape']) meta.shop.buy(id);
    expect(meta.shop.nextGoal()).toMatchObject({ item: { id: 'pip', currency: 'stars' } });
  });
});

describe('StatsTracker', () => {
  it('tracks lifetime stats from events, counting only new metres per run', () => {
    const { events, save } = metaSetup();
    events.emit('runStarted', { seed: 1, characterId: 'mochi' });
    events.emit('biomeChanged', { from: null, to: 'beach', stageIndex: 0, loopIndex: 0 });
    events.emit('heightChanged', { height: 10, best: 10 });
    events.emit('heightChanged', { height: 4, best: 10 }); // fell back down: not climbing
    events.emit('heightChanged', { height: 12, best: 12 });
    events.emit('jump', { x: 0, y: 0, angle: 0, power: 1, fromPlatformType: 'bouncy', bounced: true });
    emitPerfect(events, 3);
    events.emit('rescueStarted', { cause: 'fell', fromY: 0, toY: 0 });
    events.emit('checkpointReached', { checkpointId: 1, y: 40, isSummit: false, stageIndex: 0 });
    emitStageCleared(events, 1, 3); // stage index 1 = last of 2 biomes → a loop
    events.emit('coinCollected', { amount: 7, source: 'pickup', x: 0, y: 0, z: 0 });
    events.emit('cashedOut', { height: 12, coinsThisRun: 7, starsThisRun: 0, stagesCleared: 1 });
    const s = save.data.stats;
    expect(s).toMatchObject({ runs: 1, metresClimbed: 12, jumps: 1, bounces: 1, perfects: 1, bestCombo: 3, rescues: 1 });
    expect(s).toMatchObject({ checkpoints: 1, stagesCleared: 1, threeStarStages: 1, noBubbleStages: 1, loopsCompleted: 1, cashOuts: 1 });
    expect(s.bestRunCoins).toBe(7);
    expect(s.metresByBiome['beach']).toBe(12);
    expect(save.data.visitedBiomes).toEqual(['beach']);
  });
});

describe('QuestBoard', () => {
  it('always shows three distinct-family quests', () => {
    const { meta } = metaSetup();
    const active = meta.quests.active();
    expect(active).toHaveLength(QUEST_TUNING.ACTIVE_COUNT);
    expect(new Set(active.map((q) => q.definition.family)).size).toBe(active.length);
  });

  it('has a pool of at least 15 quests including per-biome ones', () => {
    const biomes = [
      { id: 'beach', displayName: 'Beach' },
      { id: 'forest', displayName: 'Forest' },
    ];
    expect(GENERAL_QUESTS.length).toBeGreaterThanOrEqual(15);
    const pool = eligibleQuests(biomes, ['beach']);
    expect(pool.some((q) => q.id === 'climb-in:beach')).toBe(true);
    expect(pool.some((q) => q.id === 'climb-in:forest')).toBe(false); // not visited yet
    expect(pool.some((q) => q.id === 'visit:forest')).toBe(true); // ...but you can go there
    expect(findQuest('perfects-in:forest', biomes)?.text).toContain('Forest');
  });

  it('progresses from events, completes, and pays only when claimed', () => {
    const { meta, save, events } = metaSetup();
    // Force a known quest into the first slot.
    save.update((d) => (d.quests.active[0] = { questId: 'perfects', progress: 0, target: 3, completed: false, claimed: false }));
    const seen: string[] = [];
    events.on('questProgressed', (e) => seen.push(`${e.progress}/${e.target}`));
    events.on('questCompleted', () => seen.push('done'));
    for (let i = 1; i <= 4; i++) emitPerfect(events, i);
    expect(seen.filter((s) => s !== 'done' && s.endsWith('/3'))).toEqual(['1/3', '2/3', '3/3']);
    expect(seen).toContain('done');
    expect(meta.quests.claimableCount()).toBe(1);
    const before = meta.wallet.coins;
    const reward = meta.quests.claim('perfects');
    expect(reward).not.toBeNull();
    expect(meta.wallet.coins).toBe(before + reward!.coins);
    // Replaced in the same slot by a different quest; can't double-claim.
    expect(meta.quests.active()).toHaveLength(3);
    expect(save.data.quests.active[0]!.questId).not.toBe('perfects');
    expect(meta.quests.claim('perfects')).toBeNull();
    expect(save.data.stats.questsCompleted).toBe(1);
  });

  it('max-mode quests keep the best value instead of summing', () => {
    const { save, events } = metaSetup();
    save.update((d) => (d.quests.active[0] = { questId: 'perfect-streak', progress: 0, target: 5, completed: false, claimed: false }));
    emitPerfect(events, 1);
    emitPerfect(events, 2);
    emitPerfect(events, 1);
    expect(save.data.quests.active[0]!.progress).toBe(2);
  });

  it('biome quests only count in their biome', () => {
    const { save, events } = metaSetup();
    save.update((d) => (d.quests.active[0] = { questId: 'climb-in:forest', progress: 0, target: 20, completed: false, claimed: false }));
    events.emit('runStarted', { seed: 1, characterId: 'mochi' });
    events.emit('biomeChanged', { from: null, to: 'beach', stageIndex: 0, loopIndex: 0 });
    events.emit('heightChanged', { height: 10, best: 10 });
    events.emit('biomeChanged', { from: 'beach', to: 'forest', stageIndex: 1, loopIndex: 0 });
    events.emit('heightChanged', { height: 16, best: 16 });
    expect(save.data.quests.active[0]!.progress).toBe(6);
  });

  it('drops unknown saved quests and refills; draws are deterministic per save', () => {
    const storage = new MemoryStorage();
    storage.setItem(SAVE_KEY, JSON.stringify({ version: 1, quests: { active: [{ questId: 'removed-quest', progress: 1, target: 2, completed: false, claimed: false }], completedIds: [], lastRefresh: 0 } }));
    const a = metaSetup(storage);
    const ids = a.save.data.quests.active.map((q) => q.questId);
    expect(ids).not.toContain('removed-quest');
    expect(ids).toHaveLength(3);
    const b = metaSetup();
    expect(b.save.data.quests.active.map((q) => q.questId)).toEqual(ids);
  });

  it('scales targets gently with the quest tier', () => {
    const perfects = GENERAL_QUESTS.find((q) => q.id === 'perfects')!;
    const multiplier = GENERAL_QUESTS.find((q) => q.id === 'multiplier')!;
    expect(scaledTarget(perfects, 0)).toBe(perfects.target);
    expect(scaledTarget(perfects, 2)).toBeGreaterThan(perfects.target);
    expect(scaledTarget(multiplier, 4)).toBe(multiplier.target);
    expect(friendlyRound(123)).toBe(120);
    expect(friendlyRound(22)).toBe(20);
  });

  it('persists progress across a reload', () => {
    const first = metaSetup();
    first.save.update((d) => (d.quests.active[0] = { questId: 'jumps', progress: 0, target: 10, completed: false, claimed: false }));
    first.events.emit('jump', { x: 0, y: 0, angle: 0, power: 0.5, fromPlatformType: 'solid', bounced: false });
    first.save.flush();
    const second = metaSetup(first.storage);
    expect(second.save.data.quests.active[0]).toMatchObject({ questId: 'jumps', progress: 1 });
  });
});

describe('Achievements', () => {
  it('defines at least 20 tiered badges', () => {
    expect(ACHIEVEMENTS.length).toBeGreaterThanOrEqual(20);
    for (const a of ACHIEVEMENTS) expect(a.tiers.length).toBeGreaterThanOrEqual(3);
  });

  it('unlocks tiers in order, pays rewards once, and emits events', () => {
    const { events, save, meta } = metaSetup();
    const unlocked: string[] = [];
    events.on('achievementUnlocked', (e) => unlocked.push(`${e.achievementId}:${e.tier}`));
    events.emit('runStarted', { seed: 1, characterId: 'mochi' });
    emitStageCleared(events, 0, 1);
    expect(unlocked).toContain('summiteer:0');
    expect(save.data.achievements.unlockedIds).toContain(tierKey('summiteer', 0));
    const coins = meta.wallet.coins;
    expect(coins).toBeGreaterThan(0);
    // Re-checking doesn't pay again.
    emitStageCleared(events, 1, 1);
    expect(unlocked.filter((u) => u === 'summiteer:0')).toHaveLength(1);
    const status = meta.achievements.list().find((a) => a.definition.id === 'summiteer')!;
    expect(status).toMatchObject({ unlockedTiers: 1, value: 2, nextTarget: 10 });
    expect(meta.runSummary().achievementsUnlocked).toContain('Summiteer · Bronze');
  });

  it('ownership badges adapt to registry size and unlock on purchase', () => {
    const { meta } = metaSetup();
    meta.wallet.add('coins', 5000);
    for (const id of ['hat', 'crown', 'shades', 'cape']) meta.shop.buy(id);
    // Only 4 costumes exist, so silver (8) is clamped to 4 and gold = all = 4.
    const fashion = meta.achievements.list().find((a) => a.definition.id === 'fashionista')!;
    expect(fashion.unlockedTiers).toBe(3);
    expect(fashion.nextReward).toBeNull();
  });

  it('unlocks retroactively for an existing save', () => {
    const storage = new MemoryStorage();
    const old = createDefaultSave();
    old.stats.perfects = 30;
    storage.setItem(SAVE_KEY, JSON.stringify(old));
    const { save } = metaSetup(storage);
    expect(save.data.achievements.unlockedIds).toContain(tierKey('bullseye', 0));
  });
});

describe('Save compatibility', () => {
  it('fills the new stats/settings/quest fields for a v1 save written before them', () => {
    const save = migrateSave({ version: 1, coins: 3, stats: { runs: 2 }, settings: { sfxVolume: 0.5 }, quests: { active: [], completedIds: [], lastRefresh: 0 } });
    expect(save.stats).toMatchObject({ runs: 2, bounces: 0, loopsCompleted: 0, metresByBiome: {} });
    expect(save.settings).toMatchObject({ sfxVolume: 0.5, soundOn: true, musicOn: true });
    expect(save.quests.drawCount).toBe(0);
  });

  it('round-trips through storage', () => {
    const storage = new MemoryStorage();
    const store = new SaveStore(storage);
    store.update((d) => {
      d.stats.metresByBiome['sky'] = 42;
      d.settings.musicOn = false;
    });
    store.flush();
    const again = new SaveStore(storage);
    expect(again.data.stats.metresByBiome['sky']).toBe(42);
    expect(again.data.settings.musicOn).toBe(false);
  });
});
