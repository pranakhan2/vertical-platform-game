/**
 * RunSummary — the celebratory card after cashing out (never "Game Over").
 *
 * Shows the climb's height (with a "New best!" ribbon), coins, stars,
 * Summits, Perfects and best combo, the quests that moved forward, and any
 * badges earned. It sits over the home screen until dismissed.
 */
import type { GameServices } from '../../core/services';
import type { MetaApi } from '../../meta/types';
import { $, el, esc, formatNumber, setVisible } from '../dom';
import { confetti } from '../uiFx';
import { questCardMarkup } from './QuestsPanel';

/** Cheerful headlines, picked by how high the climb went (m thresholds, ascending). */
const HEADLINES: ReadonlyArray<[number, string]> = [
  [0, 'Nice hop!'],
  [40, 'Nice climb!'],
  [120, 'What a climb!'],
  [360, 'Sky high!'],
  [1000, 'Legendary climb!'],
];

/** Headline for a height. */
function headlineFor(height: number): string {
  let text = HEADLINES[0]![1];
  for (const [min, line] of HEADLINES) if (height >= min) text = line;
  return text;
}

/** The cash-out summary card. */
export class RunSummary {
  readonly element = el('div', 'screen modal summary hidden');
  private newBest = false;

  constructor(
    services: GameServices,
    private readonly meta: MetaApi,
    private readonly fxLayer: HTMLElement,
  ) {
    this.element.setAttribute('data-ui-interactive', '');
    services.events.on('runStarted', () => (this.newBest = false));
    services.events.on('newBest', () => (this.newBest = true));
    services.events.on('cashedOut', (e) => this.show(e.height, e.coinsThisRun, e.starsThisRun, e.stagesCleared));
  }

  /** True while the card is showing. */
  get visible(): boolean {
    return !this.element.classList.contains('hidden');
  }

  private show(height: number, coins: number, stars: number, summits: number): void {
    const run = this.meta.runSummary();
    const tile = (icon: string, value: string, label: string) =>
      `<div class="stat-tile"><span class="stat-icon">${icon}</span><b>${value}</b><small>${label}</small></div>`;
    const quests = this.meta.quests.active();
    const badges = run.achievementsUnlocked.map((name) => `<span class="chip">🏅 ${esc(name)}</span>`).join('');
    const questNote =
      run.questsCompleted > 0
        ? `<p class="summary-note">🎉 ${run.questsCompleted} quest${run.questsCompleted === 1 ? '' : 's'} complete — claim your reward in Quests!</p>`
        : run.questsProgressed > 0
          ? `<p class="summary-note">📜 ${run.questsProgressed} quest${run.questsProgressed === 1 ? '' : 's'} moved forward</p>`
          : '';
    this.element.innerHTML = `
      <div class="card summary-card">
        ${this.newBest ? '<div class="ribbon">New best!</div>' : ''}
        <div class="summary-col">
        <h2>${headlineFor(height)}</h2>
        <div class="height-hero"><b>${formatNumber(height)}</b><span>m</span></div>
        <div class="stat-tiles">
          ${tile('<span class="icon coin">●</span>', `+${formatNumber(coins)}`, 'coins')}
          ${tile('<span class="icon star">★</span>', `+${formatNumber(stars)}`, 'stars')}
          ${tile('⛰️', String(summits), summits === 1 ? 'summit' : 'summits')}
          ${tile('🎯', String(run.perfects), run.perfects === 1 ? 'perfect' : 'perfects')}
          ${tile('🔥', `${run.bestCombo}`, 'best streak')}
        </div>
        </div>
        <div class="summary-col">
        ${questNote}
        <div class="summary-quests">${quests.map((q) => questCardMarkup(q, true)).join('')}</div>
        ${badges ? `<div class="chips">${badges}</div>` : ''}
        <button class="button big" data-close>Yay!</button>
        </div>
      </div>`;
    $(this.element, '[data-close]').addEventListener('click', (event) => {
      event.stopPropagation();
      setVisible(this.element, false);
    });
    setVisible(this.element, true);
    const card = $(this.element, '.summary-card');
    requestAnimationFrame(() => {
      const r = card.getBoundingClientRect();
      confetti(this.fxLayer, { x: r.left + r.width / 2, y: r.top + 40 });
    });
  }
}
