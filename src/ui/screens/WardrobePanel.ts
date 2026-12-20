/**
 * WardrobePanel — costumes by slot (GDD §10).
 *
 * Layout: a live preview of the monster, slot tabs (Hats / Faces / Backs /
 * Skins) and a grid of item cards. Each card shows its state: worn, owned,
 * or its price (dimmed when unaffordable).
 *
 * Interaction:
 *  - Tap an owned item → wear it (tap again, or "None", to take it off).
 *  - Tap an unowned item → it is tried on in the preview and a confirm sheet
 *    asks "Buy & wear for N coins?" (or kindly says how many coins are
 *    missing). Cancelling restores the real look.
 *
 * The item list is read from the shop (and so from the costume registry)
 * every time the panel opens — nothing is hard-coded here.
 */
import { costumeRarity, type Rarity } from '../../character';
import type { GameServices } from '../../core/services';
import { COSTUME_SLOTS, type CostumeSlot, type EquippedCostumes } from '../../core/types';
import type { MetaApi, ShopItem } from '../../meta/types';
import { costumeArt, SLOT_EMOJI, SLOT_LABEL } from '../art';
import { $, esc, formatNumber, priceTag, replayAnimation } from '../dom';
import type { LookPreview } from '../preview/LookPreview';
import type { ConfirmDialog } from './ConfirmDialog';
import { createPanelShell, type PanelShell } from './PanelShell';
import type { Panel } from './Router';

/** Player-facing rarity names (from the characters team's `costumeRarity`). */
const RARITY_LABEL: Record<Rarity, string> = { common: 'Common', rare: 'Rare', epic: 'Epic', legendary: 'Legendary' };

/** A look with every slot empty. */
const NOTHING_WORN: EquippedCostumes = { head: null, face: null, back: null, skin: null };

/** The wardrobe. */
export class WardrobePanel implements Panel {
  readonly element: HTMLElement;
  private readonly shell: PanelShell;
  private readonly previewSlot: HTMLElement;
  private readonly tabs: HTMLElement;
  private readonly grid: HTMLElement;
  private readonly caption: HTMLElement;
  private slot: CostumeSlot = 'head';
  /** Incremented per render so a stale thumbnail pass stops early. */
  private thumbnailPass = 0;

  constructor(
    private readonly services: GameServices,
    private readonly meta: MetaApi,
    private readonly dialog: ConfirmDialog,
    private readonly preview: LookPreview,
    onBack: () => void,
  ) {
    this.shell = createPanelShell('Wardrobe', '👕', onBack, meta.wallet, 'wardrobe-panel');
    this.element = this.shell.element;
    this.shell.body.innerHTML = `
      <div class="preview-column"><div class="preview-slot" data-preview></div><div class="preview-caption" data-caption></div></div>
      <div class="shop-column">
        <div class="tabs" role="tablist">${COSTUME_SLOTS.map(
          (slot) => `<button class="tab" role="tab" data-slot="${slot}"><span>${SLOT_EMOJI[slot]}</span>${SLOT_LABEL[slot]}</button>`,
        ).join('')}</div>
        <div class="item-grid" data-grid></div>
      </div>`;
    this.previewSlot = $(this.shell.body, '[data-preview]');
    this.tabs = $(this.shell.body, '.tabs');
    this.grid = $(this.shell.body, '[data-grid]');
    this.caption = $(this.shell.body, '[data-caption]');

    this.tabs.addEventListener('click', (e) => {
      const tab = (e.target as Element).closest<HTMLElement>('[data-slot]');
      if (!tab) return;
      this.slot = tab.dataset['slot'] as CostumeSlot;
      this.render();
    });
    this.grid.addEventListener('click', (e) => {
      const card = (e.target as Element).closest<HTMLElement>('[data-item]');
      if (card) void this.onCard(card.dataset['item']!, card);
    });
  }

  onOpen(): void {
    this.preview.mount(this.previewSlot);
    this.render();
    this.showLook();
    this.preview.start();
  }

  onClose(): void {
    this.preview.stop();
  }

  update(): void {
    this.shell.wallet.update();
  }

  /** The saved look, optionally with one slot overridden (try-on). */
  private lookWith(override?: { slot: CostumeSlot; id: string | null }): EquippedCostumes {
    const equipped = { ...this.services.save.data.equipped };
    if (override) equipped[override.slot] = override.id;
    return equipped;
  }

  private showLook(override?: { slot: CostumeSlot; id: string | null }): void {
    const data = this.services.save.data;
    this.preview.setLook(data.selectedCharacter, this.lookWith(override));
    const character = this.services.registries.characters.get(data.selectedCharacter);
    const worn = COSTUME_SLOTS.filter((s) => data.equipped[s]).length;
    this.caption.innerHTML = `<b>${esc(character?.displayName ?? '')}</b><span>${worn === 0 ? 'wearing nothing yet' : `wearing ${worn} item${worn === 1 ? '' : 's'}`}</span>`;
  }

  private render(): void {
    for (const tab of this.tabs.querySelectorAll<HTMLElement>('[data-slot]')) {
      tab.classList.toggle('active', tab.dataset['slot'] === this.slot);
      tab.setAttribute('aria-selected', String(tab.dataset['slot'] === this.slot));
    }
    const items = this.meta.shop.costumes(this.slot);
    const noneWorn = !items.some((i) => i.equipped);
    const none = `<button class="item-card none ${noneWorn ? 'equipped' : ''}" data-item="">
        <div class="item-art" style="--tint:#f1ecfb"><span>🚫</span></div>
        <div class="item-name">None</div>
        <div class="item-state">${noneWorn ? '<span class="tag worn">✓ Wearing</span>' : '<span class="tag">Take off</span>'}</div>
      </button>`;
    this.grid.innerHTML = none + items.map((item) => this.cardMarkup(item)).join('');
    if (items.length === 0) this.grid.insertAdjacentHTML('beforeend', '<p class="muted empty">New items are on their way!</p>');
    this.queueThumbnails();
  }

  /**
   * Swaps the emoji placeholders for 3D thumbnails of your monster wearing
   * just that item (so each card shows exactly what it adds).
   */
  private queueThumbnails(): void {
    const pass = ++this.thumbnailPass;
    const characterId = this.services.save.data.selectedCharacter;
    const jobs = [...this.grid.querySelectorAll<HTMLElement>('[data-item]')].flatMap((card) => {
      const id = card.dataset['item'];
      const art = card.querySelector<HTMLElement>('.item-art');
      if (!id || !art) return [];
      const equipped: EquippedCostumes = { ...NOTHING_WORN, [this.slot]: id };
      return [{ art, characterId, equipped }];
    });
    this.preview.fillThumbnails(jobs, () => pass === this.thumbnailPass && !this.element.classList.contains('hidden'));
  }

  private cardMarkup(item: ShopItem): string {
    let state: string;
    if (item.equipped) state = '<span class="tag worn">✓ Wearing</span>';
    else if (item.owned) state = '<span class="tag owned">Owned</span>';
    else state = priceTag('coins', item.price);
    const definition = this.services.registries.costumes.get(item.id);
    const rarity = definition ? costumeRarity(definition) : 'common';
    const classes = ['item-card', `rarity-${rarity}`, item.equipped ? 'equipped' : '', item.owned ? 'owned' : 'locked', !item.owned && !item.affordable ? 'pricey' : ''];
    // Common items get no badge, so the rarer ones stand out.
    const badge = rarity === 'common' ? '' : `<span class="rarity-badge">${RARITY_LABEL[rarity]}</span>`;
    return `<button class="${classes.join(' ')}" data-item="${esc(item.id)}" title="${esc(item.description)}">
        ${badge}${costumeArt({ id: item.id, displayName: item.displayName, slot: item.slot ?? this.slot })}
        <div class="item-name">${esc(item.displayName)}</div>
        <div class="item-state">${state}</div>
      </button>`;
  }

  private async onCard(itemId: string, card: HTMLElement): Promise<void> {
    const shop = this.meta.shop;
    if (itemId === '') {
      shop.equipCostume(this.slot, null);
      this.afterChange(card);
      return;
    }
    const item = shop.item(itemId);
    if (!item) return;
    if (item.owned) {
      shop.toggleCostume(itemId);
      this.afterChange(card);
      return;
    }
    // Try it on while deciding.
    this.showLook({ slot: this.slot, id: itemId });
    if (!item.affordable) {
      const missing = item.price - this.meta.wallet.coins;
      await this.dialog.ask({
        title: `${item.displayName}`,
        bodyHtml: `<p>Looking good! You need ${priceTag('coins', missing)} more.</p><p class="muted">Climb, land Perfects and finish quests to earn coins.</p>`,
        confirmLabel: 'Okay!',
      });
      this.showLook();
      return;
    }
    const ok = await this.dialog.ask({
      title: `Get the ${item.displayName}?`,
      bodyHtml: `<p>Costs ${priceTag('coins', item.price)}</p><p class="muted">You'll still have ${formatNumber(this.meta.wallet.coins - item.price)} coins.</p>`,
      confirmLabel: 'Buy & wear',
      cancelLabel: 'Not now',
    });
    if (ok && shop.buy(itemId).ok) {
      shop.equipCostume(this.slot, itemId);
      this.afterChange(card, true);
    } else {
      this.showLook();
    }
  }

  /** Re-renders after an equip/purchase and gives a little celebratory bounce. */
  private afterChange(card: HTMLElement, purchased = false): void {
    const id = card.dataset['item'];
    this.render();
    this.showLook();
    const fresh = this.grid.querySelector<HTMLElement>(`[data-item="${CSS.escape(id ?? '')}"]`);
    if (fresh) replayAnimation(fresh, purchased ? 'celebrate' : 'bump');
    if (purchased) this.preview.cheer();
  }
}
