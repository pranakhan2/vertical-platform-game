/**
 * QuestsPanel — the three active quests (GDD §5).
 *
 * Each card shows the goal, a progress bar and the reward. A completed quest
 * glows and shows a big "Claim!" button; tapping it pays out with confetti
 * and coins flying into the wallet, and a fresh quest slides into the same
 * slot. There are no timers: quests only change when you finish them.
 */
import type { MetaApi, ActiveQuest } from '../../meta/types';
import { $, currencyIcon, esc, formatNumber, progressBar } from '../dom';
import { centreOf, confetti, flyCurrency } from '../uiFx';
import { createPanelShell, type PanelShell } from './PanelShell';
import type { Panel } from './Router';

/** Delay before re-rendering after a claim, so the pop animation is seen (ms). */
const CLAIM_ANIMATION_MS = 380;

/** Markup of a quest's reward ("● 40  ★ 1"). */
export function rewardMarkup(quest: Pick<ActiveQuest, 'rewardCoins' | 'rewardStars'>): string {
  const stars = quest.rewardStars > 0 ? `<span class="reward">${currencyIcon('star')}<b>${quest.rewardStars}</b></span>` : '';
  return `<span class="reward">${currencyIcon('coin')}<b>${formatNumber(quest.rewardCoins)}</b></span>${stars}`;
}

/** The quest board screen. */
export class QuestsPanel implements Panel {
  readonly element: HTMLElement;
  private readonly shell: PanelShell;
  private readonly list: HTMLElement;
  /** Fingerprint of the last render, so live progress doesn't rebuild the DOM every frame. */
  private lastKey = '';

  constructor(
    private readonly meta: MetaApi,
    private readonly fxLayer: HTMLElement,
    onBack: () => void,
  ) {
    this.shell = createPanelShell('Quests', '📜', onBack, meta.wallet, 'quests-panel');
    this.element = this.shell.element;
    this.shell.body.innerHTML = `<div class="quest-list" data-list></div><p class="muted hint">Finish a quest to get a new one — no timers, no rush.</p>`;
    this.list = $(this.shell.body, '[data-list]');
    this.list.addEventListener('click', (e) => {
      const button = (e.target as Element).closest<HTMLElement>('[data-claim]');
      if (button) this.claim(button.dataset['claim']!, button);
    });
  }

  onOpen(): void {
    this.lastKey = '';
    this.render();
  }

  onClose(): void {}

  update(): void {
    this.shell.wallet.update();
    this.render();
  }

  private render(): void {
    const quests = this.meta.quests.active();
    const key = quests.map((q) => `${q.definition.id}:${q.progress}:${q.completed}`).join('|');
    if (key === this.lastKey) return;
    this.lastKey = key;
    this.list.innerHTML = quests.map((q) => questCardMarkup(q)).join('') || '<p class="muted">No quests right now.</p>';
  }

  private claim(questId: string, button: HTMLElement): void {
    const card = button.closest<HTMLElement>('.quest-card');
    const slot = card ? [...this.list.children].indexOf(card) : 0;
    const from = centreOf(button);
    const reward = this.meta.quests.claim(questId);
    if (!reward) return;
    confetti(this.fxLayer, from);
    flyCurrency(this.fxLayer, from, centreOf(this.shell.wallet.coinPill), 'coin', reward.coins);
    if (reward.stars > 0) flyCurrency(this.fxLayer, from, centreOf(this.shell.wallet.element.lastElementChild!), 'star', reward.stars * 10);
    card?.classList.add('claimed');
    window.setTimeout(() => {
      this.lastKey = '';
      this.render();
      // The replacement quest sits in the same slot: give it an entrance.
      this.list.children[Math.max(0, slot)]?.classList.add('fresh');
    }, CLAIM_ANIMATION_MS);
  }
}

/** Markup of one quest card (shared with the pause menu's compact list). */
export function questCardMarkup(q: ActiveQuest, compact = false): string {
  const fraction = q.target > 0 ? q.progress / q.target : 0;
  const action = q.completed
    ? `<button class="button claim-button" data-claim="${esc(q.definition.id)}">Claim!</button>`
    : `<div class="quest-reward">${rewardMarkup(q)}</div>`;
  return `<div class="quest-card ${q.completed ? 'complete' : ''} ${compact ? 'compact' : ''}">
      <div class="quest-icon">${q.definition.icon}</div>
      <div class="quest-main">
        <div class="quest-text">${esc(q.text)}</div>
        <div class="quest-progress">${progressBar(fraction, q.completed ? 'done' : '')}<span>${formatNumber(q.progress)} / ${formatNumber(q.target)}</span></div>
      </div>
      ${compact ? '' : action}
    </div>`;
}
