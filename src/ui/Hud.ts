/**
 * In-run HUD (GDD §11): height + best, stage chip with Summit progress,
 * combo ring, coin/star counters, pause button. Refreshed every frame from
 * `game.hud()` (cheap reads, DOM writes only when values change).
 */
import { WORLD } from '../config/tuning';
import type { GameServices } from '../core/services';
import type { Wallet } from '../meta/Wallet';
import { currencyPill, el, formatMetres, setVisible } from './dom';

export class Hud {
  readonly element = el('div', 'hud');
  private readonly heightValue: HTMLElement;
  private readonly bestValue: HTMLElement;
  private readonly stageLabel: HTMLElement;
  private readonly stageBar: HTMLElement;
  private readonly combo: HTMLElement;
  private readonly comboRing: HTMLElement;
  private readonly comboText: HTMLElement;
  private readonly coins: HTMLElement;
  private readonly stars: HTMLElement;
  private readonly last = new Map<HTMLElement, string>();

  constructor(
    private readonly services: GameServices,
    private readonly wallet: Wallet,
  ) {
    this.element.innerHTML = `
      <div class="hud-top">
        <div class="hud-left">
          <div class="height-card">
            <div class="height-value"><span data-height>0</span><small> m</small></div>
            <div class="height-best">best <span data-best>0</span> m</div>
          </div>
          <div class="combo inactive"><div class="combo-ring"><span data-combo-mult>x1</span></div><span data-combo-text>combo</span></div>
        </div>
        <div class="hud-right">
          <div class="hud-right-row">
            <div class="pill" data-coins>${currencyPill('coin')}</div>
            <button class="button secondary round" data-ui-interactive data-pause aria-label="Pause">❚❚</button>
          </div>
          <div class="pill" data-stars>${currencyPill('star')}</div>
        </div>
      </div>
      <div class="stage-chip"><div data-stage>Stage 1</div><div class="stage-progress"><div data-stage-bar></div></div></div>
    `;
    const q = (selector: string) => this.element.querySelector<HTMLElement>(selector)!;
    this.heightValue = q('[data-height]');
    this.bestValue = q('[data-best]');
    this.stageLabel = q('[data-stage]');
    this.stageBar = q('[data-stage-bar]');
    this.combo = q('.combo');
    this.comboRing = q('.combo-ring');
    this.comboText = q('[data-combo-text]');
    this.coins = q('[data-coins] [data-value]');
    this.stars = q('[data-stars] [data-value]');
    q('[data-pause]').addEventListener('click', () => services.game.pause());

    services.events.on('perfect', () => {
      this.combo.classList.remove('bump');
      void this.combo.offsetWidth; // restart the CSS animation
      this.combo.classList.add('bump');
    });
  }

  /** Writes text only when it changed (avoids layout work every frame). */
  private write(element: HTMLElement, text: string): void {
    if (this.last.get(element) === text) return;
    this.last.set(element, text);
    element.textContent = text;
  }

  update(): void {
    const game = this.services.game;
    const visible = game.state === 'playing' || game.state === 'rescue';
    setVisible(this.element, visible);
    if (!visible) return;
    const hud = game.hud();
    this.write(this.heightValue, formatMetres(hud.height));
    this.write(this.bestValue, formatMetres(Math.max(hud.allTimeBest, hud.runBest)));
    this.write(this.stageLabel, `Stage ${hud.stageIndex + 1} · ${hud.biomeName}`);
    const progress = 1 - hud.toSummit / WORLD.STAGE_LENGTH;
    this.stageBar.style.width = `${Math.round(Math.max(0, Math.min(1, progress)) * 100)}%`;
    this.combo.classList.toggle('inactive', hud.combo === 0);
    this.write(this.comboText, `${hud.combo} perfect${hud.combo === 1 ? '' : 's'}`);
    this.write(this.comboRing.querySelector('span')!, `x${hud.multiplier}`);
    this.comboRing.style.setProperty('--p', hud.comboTimeFraction.toFixed(3));
    this.write(this.coins, String(this.wallet.coins));
    this.write(this.stars, String(this.wallet.stars));
  }
}
