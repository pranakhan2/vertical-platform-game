/**
 * Shared building blocks for menu panels: the panel frame (header with a back
 * button, title and live wallet, plus a scrollable body) and the wallet pills.
 *
 * Panels are full-screen layers (`data-ui-interactive`) so taps never leak to
 * the gameplay swipe handler. The frame is a centred card capped in width, so
 * the same markup works from a 360 px phone up to a 1920 px desktop.
 */
import type { Wallet } from '../../meta/Wallet';
import { $, currencyPill, el, esc, formatNumber, replayAnimation } from '../dom';

/** Live coin + star pills that bump when the balance changes. */
export class WalletPills {
  readonly element = el('div', 'wallet-pills', `<div class="pill" data-coins>${currencyPill('coin')}</div><div class="pill" data-stars>${currencyPill('star')}</div>`);
  private readonly coins = $(this.element, '[data-coins] [data-value]');
  private readonly stars = $(this.element, '[data-stars] [data-value]');
  private shownCoins = -1;
  private shownStars = -1;

  constructor(private readonly wallet: Wallet) {}

  /** Coin pill element (target for "coins fly to wallet" effects). */
  get coinPill(): HTMLElement {
    return $(this.element, '[data-coins]');
  }

  /** Refreshes numbers (cheap: writes only on change). */
  update(): void {
    if (this.wallet.coins !== this.shownCoins) {
      if (this.shownCoins >= 0) replayAnimation($(this.element, '[data-coins]'), 'bump');
      this.shownCoins = this.wallet.coins;
      this.coins.textContent = formatNumber(this.shownCoins);
    }
    if (this.wallet.stars !== this.shownStars) {
      if (this.shownStars >= 0) replayAnimation($(this.element, '[data-stars]'), 'bump');
      this.shownStars = this.wallet.stars;
      this.stars.textContent = formatNumber(this.shownStars);
    }
  }
}

/** The frame of a menu panel. */
export interface PanelShell {
  /** Root element (append to the UI root). */
  element: HTMLElement;
  /** Scrollable content area. */
  body: HTMLElement;
  wallet: WalletPills;
}

/**
 * Builds a panel frame.
 * @param title Heading text.
 * @param icon Emoji shown before the title.
 * @param onBack Called by the back button.
 * @param wallet Wallet for the live balance in the header.
 * @param className Extra class for panel-specific layout.
 */
export function createPanelShell(title: string, icon: string, onBack: () => void, wallet: Wallet, className = ''): PanelShell {
  const element = el('div', `screen panel ${className}`);
  element.setAttribute('data-ui-interactive', '');
  element.innerHTML = `
    <div class="panel-card">
      <header class="panel-header">
        <button class="button secondary round back" data-back aria-label="Back">‹</button>
        <h2><span class="panel-icon">${icon}</span>${esc(title)}</h2>
        <div data-wallet></div>
      </header>
      <div class="panel-body" data-body></div>
    </div>`;
  const walletPills = new WalletPills(wallet);
  $(element, '[data-wallet]').replaceWith(walletPills.element);
  $(element, '[data-back]').addEventListener('click', onBack);
  return { element, body: $(element, '[data-body]'), wallet: walletPills };
}
