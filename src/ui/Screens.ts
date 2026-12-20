/**
 * Full-screen UI states: title screen ("tap to play"), pause menu (resume /
 * cash out) and the cash-out summary card. Plus the one-time swipe hint.
 */
import type { GameServices } from '../core/services';
import type { MetaApi } from '../meta/types';
import { currencyPill, el, formatMetres, setVisible } from './dom';

/** Title screen: logo, stats, a nudge toward the next costume, tap anywhere to play. */
export class TitleScreen {
  readonly element = el('div', 'screen title-screen ui-interactive');
  private readonly best: HTMLElement;
  private readonly coins: HTMLElement;
  private readonly stars: HTMLElement;
  private readonly nudge: HTMLElement;

  constructor(
    private readonly services: GameServices,
    private readonly meta: MetaApi,
  ) {
    this.element.setAttribute('data-ui-interactive', '');
    const letters = 'Sproing!'
      .split('')
      .map((c, i) => `<span style="animation-delay:${i * 0.08}s">${c}</span>`)
      .join('');
    this.element.innerHTML = `
      <div>
        <div class="logo">${letters}</div>
        <div class="tagline">Swipe to jump · climb forever</div>
      </div>
      <div class="title-bottom">
        <div class="goal-nudge" data-nudge></div>
        <div class="title-stats">
          <div class="pill"><span class="icon star" style="background:#b59cff;color:#fff">▲</span><span data-best>0 m</span></div>
          <div class="pill" data-coins>${currencyPill('coin')}</div>
          <div class="pill" data-stars>${currencyPill('star')}</div>
        </div>
        <div class="tap-to-play">Tap to play</div>
      </div>
    `;
    this.best = this.element.querySelector('[data-best]')!;
    this.coins = this.element.querySelector('[data-coins] [data-value]')!;
    this.stars = this.element.querySelector('[data-stars] [data-value]')!;
    this.nudge = this.element.querySelector('[data-nudge]')!;
    this.element.addEventListener('click', () => services.game.startRun());
  }

  update(): void {
    const visible = this.services.game.state === 'title';
    setVisible(this.element, visible);
    if (!visible) return;
    this.best.textContent = `${formatMetres(this.services.save.data.bestHeight)} m`;
    this.coins.textContent = String(this.meta.wallet.coins);
    this.stars.textContent = String(this.meta.wallet.stars);
    const goal = this.meta.shop.nextGoal();
    const text = goal ? (goal.missing > 0 ? `Next: ${goal.item.displayName} · ${goal.missing} coins to go` : `You can afford the ${goal.item.displayName}!`) : '';
    this.nudge.textContent = text;
    setVisible(this.nudge, text !== '');
  }
}

/** Pause menu with Resume / Cash out and a couple of settings. */
export class PauseMenu {
  readonly element = el('div', 'screen modal');
  private readonly runInfo: HTMLElement;
  private readonly previewToggle: HTMLInputElement;

  constructor(private readonly services: GameServices) {
    this.element.innerHTML = `
      <div class="card">
        <h2>Paused</h2>
        <p class="muted" data-run-info></p>
        <div class="row">
          <button class="button" data-resume>Resume</button>
          <button class="button secondary" data-cashout>Cash out</button>
        </div>
        <label class="toggle" data-ui-interactive><input type="checkbox" data-preview> Show aim dots</label>
        <p class="muted">Coins are banked as you collect them — cashing out is always safe.</p>
      </div>
    `;
    this.runInfo = this.element.querySelector('[data-run-info]')!;
    this.previewToggle = this.element.querySelector('[data-preview]')!;
    this.element.querySelector('[data-resume]')!.addEventListener('click', () => services.game.resume());
    this.element.querySelector('[data-cashout]')!.addEventListener('click', () => services.game.cashOut());
    this.previewToggle.addEventListener('change', () => {
      services.save.update((d) => (d.settings.showAimPreview = this.previewToggle.checked));
      services.save.flush();
      services.events.emit('settingsChanged', {});
    });
  }

  update(): void {
    const visible = this.services.game.state === 'paused';
    setVisible(this.element, visible);
    if (!visible) return;
    const hud = this.services.game.hud();
    this.runInfo.textContent = `This run: ${formatMetres(hud.runBest)} m · ${hud.coinsThisRun} coins · ${hud.starsThisRun} stars`;
    this.previewToggle.checked = this.services.save.data.settings.showAimPreview;
  }
}

/** Summary card shown over the title after cashing out. */
export class RunSummary {
  readonly element = el('div', 'screen modal hidden');

  constructor(services: GameServices) {
    services.events.on('cashedOut', (e) => {
      this.element.innerHTML = `
        <div class="card">
          <h2>Nice climb!</h2>
          <div class="row">
            <div class="pill"><span class="icon star" style="background:#b59cff;color:#fff">▲</span>${e.height} m</div>
            <div class="pill"><span class="icon coin">●</span>+${e.coinsThisRun}</div>
            <div class="pill"><span class="icon star">★</span>+${e.starsThisRun}</div>
          </div>
          <p class="muted">${e.stagesCleared} summit${e.stagesCleared === 1 ? '' : 's'} reached</p>
          <button class="button" data-close>Yay!</button>
        </div>`;
      this.element.querySelector('[data-close]')!.addEventListener('click', (event) => {
        event.stopPropagation();
        setVisible(this.element, false);
      });
      setVisible(this.element, true);
    });
  }
}

/** One-time animated "swipe to jump" hint on the first run. */
export class SwipeHint {
  readonly element = el('div', 'swipe-hint hidden', '<div class="trail"></div><div class="finger"></div><div class="label">Swipe up to jump!</div>');

  constructor(services: GameServices) {
    const { events, save } = services;
    events.on('runStarted', () => setVisible(this.element, !save.data.tutorialSeen));
    events.on('aimStarted', () => setVisible(this.element, false));
    events.on('jump', () => {
      setVisible(this.element, false);
      if (!save.data.tutorialSeen) save.update((d) => (d.tutorialSeen = true));
    });
    events.on('stateChanged', (e) => {
      if (e.to !== 'playing') setVisible(this.element, false);
    });
  }
}
