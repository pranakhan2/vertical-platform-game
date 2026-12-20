/**
 * FriendsPanel — monster characters, unlocked with Stars (GDD §9, §10).
 *
 * A preview of the focused friend (wearing your current costumes, since the
 * wardrobe carries over) above a grid of character cards in registry order.
 * Tap an owned friend to play as them; tap a locked one to preview them and
 * get a "Befriend for N stars?" sheet. Characters are cosmetic only.
 */
import type { GameServices } from '../../core/services';
import type { CharacterId, EquippedCostumes } from '../../core/types';
import type { MetaApi, ShopItem } from '../../meta/types';
import { monsterBadge } from '../art';
import { $, esc, priceTag, replayAnimation } from '../dom';
import type { LookPreview } from '../preview/LookPreview';
import type { ConfirmDialog } from './ConfirmDialog';
import { createPanelShell, type PanelShell } from './PanelShell';
import type { Panel } from './Router';

/** A look with every slot empty. */
const NOTHING_WORN: EquippedCostumes = { head: null, face: null, back: null, skin: null };

/** The friends (characters) screen. */
export class FriendsPanel implements Panel {
  readonly element: HTMLElement;
  private readonly shell: PanelShell;
  private readonly previewSlot: HTMLElement;
  private readonly grid: HTMLElement;
  private readonly caption: HTMLElement;
  /** Incremented per render so a stale thumbnail pass stops early. */
  private thumbnailPass = 0;

  constructor(
    private readonly services: GameServices,
    private readonly meta: MetaApi,
    private readonly dialog: ConfirmDialog,
    private readonly preview: LookPreview,
    onBack: () => void,
  ) {
    this.shell = createPanelShell('Friends', '🐾', onBack, meta.wallet, 'friends-panel');
    this.element = this.shell.element;
    this.shell.body.innerHTML = `
      <div class="preview-column"><div class="preview-slot" data-preview></div><div class="preview-caption" data-caption></div></div>
      <div class="shop-column"><p class="muted hint">Every friend climbs the same way — pick the one you love!</p><div class="item-grid friends" data-grid></div></div>`;
    this.previewSlot = $(this.shell.body, '[data-preview]');
    this.grid = $(this.shell.body, '[data-grid]');
    this.caption = $(this.shell.body, '[data-caption]');
    this.grid.addEventListener('click', (e) => {
      const card = (e.target as Element).closest<HTMLElement>('[data-item]');
      if (card) void this.onCard(card.dataset['item']!);
    });
  }

  onOpen(): void {
    this.preview.mount(this.previewSlot);
    this.render();
    this.focus(this.services.save.data.selectedCharacter);
    this.preview.start();
  }

  onClose(): void {
    this.preview.stop();
  }

  update(): void {
    this.shell.wallet.update();
  }

  private focus(characterId: CharacterId): void {
    this.preview.setLook(characterId, this.services.save.data.equipped);
    const item = this.meta.shop.item(characterId);
    if (!item) return;
    const status = item.equipped ? 'climbing with you' : item.owned ? 'ready to play' : 'not friends yet';
    this.caption.innerHTML = `<b>${esc(item.displayName)}</b><span>${esc(item.description || status)}</span>`;
  }

  private render(): void {
    this.grid.innerHTML = this.meta.shop
      .characters()
      .map((item) => this.cardMarkup(item))
      .join('');
    // Swap the CSS badges for 3D portraits of each friend (no costumes, so they're recognisable).
    const pass = ++this.thumbnailPass;
    const jobs = [...this.grid.querySelectorAll<HTMLElement>('[data-item]')].flatMap((card) => {
      const art = card.querySelector<HTMLElement>('.item-art');
      return art ? [{ art, characterId: card.dataset['item']!, equipped: NOTHING_WORN }] : [];
    });
    this.preview.fillThumbnails(jobs, () => pass === this.thumbnailPass && !this.element.classList.contains('hidden'));
  }

  private cardMarkup(item: ShopItem): string {
    const character = this.services.registries.characters.get(item.id);
    if (!character) return '';
    let state: string;
    if (item.equipped) state = '<span class="tag worn">✓ Playing</span>';
    else if (item.owned) state = '<span class="tag owned">Play</span>';
    else state = priceTag('stars', item.price);
    const classes = ['item-card', 'friend-card', item.equipped ? 'equipped' : '', item.owned ? 'owned' : 'locked', !item.owned && !item.affordable ? 'pricey' : ''];
    return `<button class="${classes.join(' ')}" data-item="${esc(item.id)}">
        <div class="item-art friend-art">${monsterBadge(character)}</div>
        <div class="item-name">${esc(item.displayName)}</div>
        <div class="item-state">${state}</div>
      </button>`;
  }

  private async onCard(characterId: CharacterId): Promise<void> {
    const shop = this.meta.shop;
    const item = shop.item(characterId);
    if (!item) return;
    this.focus(characterId);
    if (item.owned) {
      shop.selectCharacter(characterId);
      this.afterChange(characterId);
      return;
    }
    if (!item.affordable) {
      await this.dialog.ask({
        title: `${item.displayName} wants to be friends!`,
        bodyHtml: `<p>You need ${priceTag('stars', item.price - this.meta.wallet.stars)} more.</p><p class="muted">Stars come from Summits, star pickups, quests and badges.</p>`,
        confirmLabel: 'Okay!',
      });
      return;
    }
    const ok = await this.dialog.ask({
      title: `Befriend ${item.displayName}?`,
      bodyHtml: `<p>Costs ${priceTag('stars', item.price)}</p><p class="muted">Your costumes come along too!</p>`,
      confirmLabel: 'Befriend & play',
      cancelLabel: 'Not now',
    });
    if (ok && shop.buy(characterId).ok) {
      shop.selectCharacter(characterId);
      this.afterChange(characterId, true);
    } else {
      this.focus(this.services.save.data.selectedCharacter);
    }
  }

  private afterChange(characterId: CharacterId, purchased = false): void {
    this.render();
    this.focus(characterId);
    const card = this.grid.querySelector<HTMLElement>(`[data-item="${CSS.escape(characterId)}"]`);
    if (card) replayAnimation(card, purchased ? 'celebrate' : 'bump');
    if (purchased) this.preview.cheer();
  }
}
