/**
 * HomeScreen — the title / hub (GDD §5): logo, best height, wallet, a big
 * Play button, a "next unlock: X coins to go" nudge, and the menu buttons
 * (Wardrobe, Friends, Quests, Badges, Settings). The live 3D world and the
 * idle monster stay visible behind it.
 *
 * Only the buttons are interactive; the screen itself is
 * `data-ui-interactive` so a stray drag here never queues a jump.
 */
import type { GameServices } from '../../core/services';
import type { MetaApi } from '../../meta/types';
import { $, el, esc, formatMetres, formatNumber, priceTag, setVisible } from '../dom';
import type { BaseScreen, PanelId } from './Router';
import { WalletPills } from './PanelShell';

/** Menu buttons: panel, emoji, label. */
const MENU: ReadonlyArray<[PanelId, string, string]> = [
  ['wardrobe', '👕', 'Wardrobe'],
  ['friends', '🐾', 'Friends'],
  ['quests', '📜', 'Quests'],
  ['achievements', '🏆', 'Badges'],
  ['settings', '⚙️', 'Settings'],
];

/** Keys that start a run from the home screen (keyboard players). */
const PLAY_KEYS = new Set(['Enter', 'Space']);

/** The title / hub screen. */
export class HomeScreen implements BaseScreen {
  readonly element = el('div', 'screen home-screen');
  private readonly wallet: WalletPills;
  private readonly best: HTMLElement;
  private readonly nudge: HTMLElement;
  private readonly questBadge: HTMLElement;
  private readonly badgeCount: HTMLElement;
  private lastNudge = '';

  constructor(
    private readonly services: GameServices,
    private readonly meta: MetaApi,
    openPanel: (id: PanelId) => void,
  ) {
    this.element.setAttribute('data-ui-interactive', '');
    const letters = 'Sproing!'
      .split('')
      .map((c, i) => `<span style="animation-delay:${i * 0.08}s">${c}</span>`)
      .join('');
    const menu = MENU.map(
      ([id, icon, label]) =>
        `<button class="menu-button" data-open="${id}"><span class="menu-icon">${icon}</span><span class="menu-label">${label}</span>${
          id === 'quests' ? '<span class="dot-badge hidden" data-quest-badge></span>' : ''
        }</button>`,
    ).join('');
    this.element.innerHTML = `
      <div class="home-top">
        <div class="pill best-pill"><span class="icon height">▲</span><span>best <b data-best>0</b> m</span></div>
        <div data-wallet></div>
      </div>
      <div class="home-logo">
        <div class="logo">${letters}</div>
        <div class="tagline">Pull back to jump · climb forever</div>
      </div>
      <div class="home-bottom">
        <button class="goal-nudge hidden" data-nudge data-open="wardrobe"></button>
        <button class="button play-button" data-play>▶ Play</button>
        <nav class="home-menu">${menu}</nav>
        <div class="home-foot muted" data-badges></div>
      </div>`;
    this.wallet = new WalletPills(meta.wallet);
    $(this.element, '[data-wallet]').replaceWith(this.wallet.element);
    this.best = $(this.element, '[data-best]');
    this.nudge = $(this.element, '[data-nudge]');
    this.questBadge = $(this.element, '[data-quest-badge]');
    this.badgeCount = $(this.element, '[data-badges]');

    $(this.element, '[data-play]').addEventListener('click', () => services.game.startRun());
    for (const button of this.element.querySelectorAll<HTMLElement>('[data-open]')) {
      button.addEventListener('click', () => openPanel(button.dataset['open'] as PanelId));
    }
    window.addEventListener('keydown', (e) => {
      const onButton = (e.target as Element | null)?.closest?.('button');
      if (PLAY_KEYS.has(e.code) && !onButton && !this.element.classList.contains('hidden')) services.game.startRun();
    });
  }

  update(): void {
    this.wallet.update();
    this.best.textContent = formatMetres(this.services.save.data.bestHeight);

    const claimable = this.meta.quests.claimableCount();
    setVisible(this.questBadge, claimable > 0);
    this.questBadge.textContent = String(claimable);

    const totals = this.meta.achievements.totals();
    this.badgeCount.textContent = `🏅 ${totals.unlocked} / ${totals.total} badges`;

    const goal = this.meta.shop.nextGoal();
    let html = '';
    if (goal) {
      const name = esc(goal.item.displayName);
      const unit = goal.item.currency === 'coins' ? 'coins' : 'stars';
      // Characters live in Friends; costumes in the Wardrobe.
      this.nudge.dataset['open'] = goal.item.kind === 'character' ? 'friends' : 'wardrobe';
      const fraction = goal.item.price > 0 ? 1 - goal.missing / goal.item.price : 1;
      html =
        goal.missing > 0
          ? `<span>Next unlock: <b>${name}</b></span><span class="nudge-row"><span class="mini-bar"><i style="width:${Math.round(fraction * 100)}%"></i></span>${priceTag(goal.item.currency, goal.missing)} to go</span>`
          : `<span>✨ You can get the <b>${name}</b>!</span><span class="nudge-row">${formatNumber(goal.item.price)} ${unit} · tap to shop</span>`;
      this.nudge.classList.toggle('ready', goal.missing === 0);
    }
    if (html !== this.lastNudge) {
      this.lastNudge = html;
      this.nudge.innerHTML = html;
      setVisible(this.nudge, html !== '');
    }
  }
}
