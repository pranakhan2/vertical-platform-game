/**
 * PauseMenu — Resume / Settings / Cash out, with this run's numbers and the
 * quest board's progress at a glance.
 *
 * Cashing out is framed as banking and resting, never as losing: coins are
 * banked continuously (GDD §7), and the summary that follows celebrates.
 */
import type { GameServices } from '../../core/services';
import type { MetaApi } from '../../meta/types';
import { $, currencyIcon, el, formatMetres, formatNumber } from '../dom';
import { questCardMarkup } from './QuestsPanel';
import type { BaseScreen, PanelId } from './Router';

/** The pause overlay. */
export class PauseMenu implements BaseScreen {
  readonly element = el('div', 'screen modal pause-menu');
  private readonly runInfo: HTMLElement;
  private readonly quests: HTMLElement;
  private lastKey = '';

  constructor(
    private readonly services: GameServices,
    private readonly meta: MetaApi,
    openPanel: (id: PanelId) => void,
  ) {
    this.element.setAttribute('data-ui-interactive', '');
    this.element.innerHTML = `
      <div class="card pause-card">
        <h2>Paused</h2>
        <div class="run-pills" data-run></div>
        <div class="pause-quests" data-quests></div>
        <button class="button big" data-resume>▶ Resume</button>
        <div class="row">
          <button class="button secondary" data-settings>⚙️ Settings</button>
          <button class="button secondary" data-cashout>🏕️ Cash out</button>
        </div>
        <p class="muted">Coins are banked as you collect them — cashing out is always safe.</p>
      </div>`;
    this.runInfo = $(this.element, '[data-run]');
    this.quests = $(this.element, '[data-quests]');
    $(this.element, '[data-resume]').addEventListener('click', () => services.game.resume());
    $(this.element, '[data-settings]').addEventListener('click', () => openPanel('settings'));
    $(this.element, '[data-cashout]').addEventListener('click', () => services.game.cashOut());
  }

  update(): void {
    const hud = this.services.game.hud();
    const quests = this.meta.quests.active();
    const key = `${Math.floor(hud.runBest)}|${hud.coinsThisRun}|${hud.starsThisRun}|${quests.map((q) => q.progress).join(',')}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    this.runInfo.innerHTML = `
      <div class="pill"><span class="icon height">▲</span><b>${formatMetres(hud.runBest)}</b>m</div>
      <div class="pill">${currencyIcon('coin')}<b>+${formatNumber(hud.coinsThisRun)}</b></div>
      <div class="pill">${currencyIcon('star')}<b>+${formatNumber(hud.starsThisRun)}</b></div>`;
    this.quests.innerHTML = quests.map((q) => questCardMarkup(q, true)).join('');
  }
}
