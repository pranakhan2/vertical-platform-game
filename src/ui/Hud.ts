/**
 * In-run HUD (GDD §11): height + best, combo ring, coin/star counters, pause
 * button, quest progress pips, and the stage chip (stage · biome with a
 * Summit progress bar tinted in the biome's accent colour).
 *
 * Refreshed every frame from `game.hud()` and the meta API; DOM writes only
 * happen when a value actually changes.
 */
import { WORLD } from '../config/tuning';
import type { GameServices } from '../core/services';
import type { MetaApi } from '../meta/types';
import { $, currencyPill, el, formatMetres, formatNumber, replayAnimation, setVisible } from './dom';

/** Ring circumference factor for the quest pip conic gradient (degrees per unit). */
const FULL_TURN_DEG = 360;

/** The in-run heads-up display. */
export class Hud {
  readonly element = el('div', 'hud');
  private readonly heightValue: HTMLElement;
  private readonly bestValue: HTMLElement;
  private readonly stageLabel: HTMLElement;
  private readonly stageChip: HTMLElement;
  private readonly stageBar: HTMLElement;
  private readonly combo: HTMLElement;
  private readonly comboRing: HTMLElement;
  private readonly comboMult: HTMLElement;
  private readonly comboText: HTMLElement;
  private readonly coins: HTMLElement;
  private readonly stars: HTMLElement;
  private readonly pips: HTMLElement;
  private readonly last = new Map<HTMLElement, string>();
  private lastPipKey = '';
  private lastCoins = -1;
  private lastStars = -1;

  constructor(
    private readonly services: GameServices,
    private readonly meta: MetaApi,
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
          <div class="quest-pips" data-pips aria-label="Quest progress"></div>
        </div>
      </div>
      <div class="stage-chip"><div data-stage>Stage 1</div><div class="stage-progress"><div data-stage-bar></div></div></div>
    `;
    this.heightValue = $(this.element, '[data-height]');
    this.bestValue = $(this.element, '[data-best]');
    this.stageChip = $(this.element, '.stage-chip');
    this.stageLabel = $(this.element, '[data-stage]');
    this.stageBar = $(this.element, '[data-stage-bar]');
    this.combo = $(this.element, '.combo');
    this.comboRing = $(this.element, '.combo-ring');
    this.comboMult = $(this.element, '[data-combo-mult]');
    this.comboText = $(this.element, '[data-combo-text]');
    this.coins = $(this.element, '[data-coins] [data-value]');
    this.stars = $(this.element, '[data-stars] [data-value]');
    this.pips = $(this.element, '[data-pips]');
    $(this.element, '[data-pause]').addEventListener('click', () => services.game.pause());

    services.events.on('perfect', () => replayAnimation(this.combo, 'bump'));
    services.events.on('questCompleted', () => {
      this.lastPipKey = '';
      replayAnimation(this.pips, 'bump');
    });
    services.events.on('biomeChanged', (e) => {
      const accent = services.registries.biomes.get(e.to)?.palette.uiAccent;
      if (accent) this.stageChip.style.setProperty('--accent', accent);
    });
  }

  /** Writes text only when it changed (avoids layout work every frame). */
  private write(element: HTMLElement, text: string): void {
    if (this.last.get(element) === text) return;
    this.last.set(element, text);
    element.textContent = text;
  }

  /** Per-frame refresh. */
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
    this.write(this.comboMult, `x${hud.multiplier}`);
    this.comboRing.style.setProperty('--p', hud.comboTimeFraction.toFixed(3));

    const coins = this.meta.wallet.coins;
    const stars = this.meta.wallet.stars;
    if (coins !== this.lastCoins) {
      if (this.lastCoins >= 0 && coins > this.lastCoins) replayAnimation($(this.element, '[data-coins]'), 'bump');
      this.lastCoins = coins;
      this.write(this.coins, formatNumber(coins));
    }
    if (stars !== this.lastStars) {
      if (this.lastStars >= 0 && stars > this.lastStars) replayAnimation($(this.element, '[data-stars]'), 'bump');
      this.lastStars = stars;
      this.write(this.stars, formatNumber(stars));
    }
    this.updatePips();
  }

  /** Three little rings filling with each quest's progress (✓ when ready to claim). */
  private updatePips(): void {
    const quests = this.meta.quests.active();
    const key = quests.map((q) => `${q.definition.id}:${q.progress}:${q.completed}`).join('|');
    if (key === this.lastPipKey) return;
    this.lastPipKey = key;
    this.pips.innerHTML = quests
      .map((q) => {
        const deg = Math.round((q.target > 0 ? q.progress / q.target : 0) * FULL_TURN_DEG);
        return `<div class="quest-pip ${q.completed ? 'done' : ''}" style="--deg:${deg}deg" title="${q.text.replace(/"/g, '&quot;')}"><span>${q.completed ? '✓' : q.definition.icon}</span></div>`;
      })
      .join('');
  }
}
