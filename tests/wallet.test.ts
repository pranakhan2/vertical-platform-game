/**
 * Wallet and shop tests: event-driven banking, spending, purchases.
 */
import { describe, expect, it } from 'vitest';
import { EventBus } from '../src/core/EventBus';
import type { GameEvents } from '../src/core/events';
import { MemoryStorage, SAVE_KEY, SaveStore } from '../src/core/SaveData';
import { Wallet } from '../src/meta/Wallet';
import { SimpleShop } from '../src/meta/Shop';
import { Registry } from '../src/core/Registry';
import type { CharacterDefinition, CostumeDefinition } from '../src/character/types';

function setup() {
  const storage = new MemoryStorage();
  const save = new SaveStore(storage);
  const events = new EventBus<GameEvents>();
  const wallet = new Wallet(save, events);
  return { storage, save, events, wallet };
}

describe('Wallet', () => {
  it('banks coins, stars and stage stars from gameplay events', () => {
    const { events, wallet, save } = setup();
    const changes: GameEvents['walletChanged'][] = [];
    events.on('walletChanged', (e) => changes.push(e));
    events.emit('coinCollected', { amount: 3, source: 'pickup', x: 0, y: 0, z: 0 });
    events.emit('starCollected', { stageIndex: 0, x: 0, y: 0, z: 0 });
    events.emit('stageCleared', {
      stageIndex: 0,
      biomeId: 'beach',
      stars: 2,
      breakdown: { reached: true, allStars: false, noBubble: true },
      bonusCoins: 35,
    });
    expect(wallet.coins).toBe(3);
    expect(wallet.stars).toBe(3);
    expect(save.data.stats.coinsEarned).toBe(3);
    expect(changes.at(-1)).toMatchObject({ coins: 3, stars: 3, deltaStars: 2 });
  });

  it('persists continuously (survives a reload after flush)', () => {
    const { storage, save, events } = setup();
    events.emit('coinCollected', { amount: 5, source: 'pickup', x: 0, y: 0, z: 0 });
    save.flush();
    expect(JSON.parse(storage.getItem(SAVE_KEY)!).coins).toBe(5);
  });

  it('refuses to overspend and ignores bad amounts', () => {
    const { wallet } = setup();
    wallet.add('coins', 10);
    wallet.add('coins', -4);
    wallet.add('coins', Number.NaN);
    expect(wallet.spend('coins', 11)).toBe(false);
    expect(wallet.spend('coins', 4)).toBe(true);
    expect(wallet.coins).toBe(6);
  });
});

describe('SimpleShop', () => {
  const hat: CostumeDefinition = { id: 'hat', slot: 'head', displayName: 'Hat', description: '', priceCoins: 50, build: () => undefined };
  const mochi = { id: 'mochi', displayName: 'Mochi', description: '', priceStars: 0, look: {} } as unknown as CharacterDefinition;
  const pip = { id: 'pip', displayName: 'Pip', description: '', priceStars: 10, look: {} } as unknown as CharacterDefinition;

  function shopSetup() {
    const base = setup();
    const costumes = new Registry<CostumeDefinition>('costume');
    costumes.register(hat);
    const characters = new Registry<CharacterDefinition>('character');
    characters.register(mochi);
    characters.register(pip);
    const shop = new SimpleShop({ costumes, characters }, base.save, base.wallet, base.events);
    return { ...base, shop };
  }

  it('buys and equips a costume, emitting purchase and equipChanged', () => {
    const { shop, wallet, events, save } = shopSetup();
    const seen: string[] = [];
    events.on('purchase', () => seen.push('purchase'));
    events.on('equipChanged', () => seen.push('equip'));
    expect(shop.buy('hat')).toEqual({ ok: false, reason: 'insufficient-funds' });
    wallet.add('coins', 60);
    expect(shop.buy('hat')).toEqual({ ok: true });
    expect(shop.buy('hat')).toEqual({ ok: false, reason: 'already-owned' });
    expect(shop.equipCostume('head', 'hat')).toBe(true);
    expect(save.data.equipped.head).toBe('hat');
    expect(wallet.coins).toBe(10);
    expect(seen).toEqual(['purchase', 'equip']);
  });

  it('reports the next affordable goal', () => {
    const { shop, wallet } = shopSetup();
    wallet.add('coins', 20);
    expect(shop.nextGoal()).toMatchObject({ item: { id: 'hat' }, missing: 30 });
  });

  it('unlocks characters with stars only', () => {
    const { shop, wallet } = shopSetup();
    wallet.add('coins', 1000);
    expect(shop.buy('pip')).toEqual({ ok: false, reason: 'insufficient-funds' });
    wallet.add('stars', 10);
    expect(shop.buy('pip')).toEqual({ ok: true });
    expect(shop.selectCharacter('pip')).toBe(true);
  });
});
