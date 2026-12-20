/**
 * AchievementsPanel — the badge gallery (GDD §5 long-term goals).
 *
 * One card per badge: a medal coloured by the highest tier earned (grey
 * when locked, then bronze/silver/gold), tier pips, the next goal with a
 * progress bar, and the next reward. A completed badge shows "Complete!".
 */
import type { AchievementStatus, MetaApi } from '../../meta/types';
import { ACHIEVEMENT_TIER_NAMES } from '../../meta/metaTuning';
import { $, currencyIcon, esc, formatNumber, progressBar } from '../dom';
import { createPanelShell, type PanelShell } from './PanelShell';
import type { Panel } from './Router';

/** CSS class of a medal by number of tiers unlocked. */
const MEDAL_CLASS = ['locked', 'bronze', 'silver', 'gold'] as const;

/** The badge gallery. */
export class AchievementsPanel implements Panel {
  readonly element: HTMLElement;
  private readonly shell: PanelShell;
  private readonly grid: HTMLElement;
  private readonly summary: HTMLElement;

  constructor(
    private readonly meta: MetaApi,
    onBack: () => void,
  ) {
    this.shell = createPanelShell('Badges', '🏆', onBack, meta.wallet, 'achievements-panel');
    this.element = this.shell.element;
    this.shell.body.innerHTML = `<div class="badge-summary" data-summary></div><div class="badge-grid" data-grid></div>`;
    this.grid = $(this.shell.body, '[data-grid]');
    this.summary = $(this.shell.body, '[data-summary]');
  }

  onOpen(): void {
    const totals = this.meta.achievements.totals();
    this.summary.innerHTML = `<span><b>${totals.unlocked}</b> of ${totals.total} badge tiers earned</span>${progressBar(totals.unlocked / Math.max(1, totals.total))}`;
    // Earned badges first (most progress on top), then the rest in definition order.
    const list = [...this.meta.achievements.list()].sort((a, b) => b.unlockedTiers - a.unlockedTiers);
    this.grid.innerHTML = list.map((status) => badgeMarkup(status)).join('');
  }

  onClose(): void {}

  update(): void {
    this.shell.wallet.update();
  }
}

/** Markup of one badge card. */
function badgeMarkup(status: AchievementStatus): string {
  const { definition, unlockedTiers, value, nextTarget, nextReward } = status;
  const tiers = definition.tiers.length;
  const complete = unlockedTiers >= tiers;
  const medal = MEDAL_CLASS[Math.min(unlockedTiers, MEDAL_CLASS.length - 1)];
  const pips = Array.from({ length: tiers }, (_, i) => `<i class="${i < unlockedTiers ? MEDAL_CLASS[i + 1] : ''}"></i>`).join('');
  const tierName = unlockedTiers > 0 ? ACHIEVEMENT_TIER_NAMES[unlockedTiers - 1] ?? '' : 'Locked';
  const footer = complete
    ? '<div class="badge-done">🎉 Complete!</div>'
    : `<div class="badge-progress">${progressBar(value / Math.max(1, nextTarget))}<span>${formatNumber(Math.min(value, nextTarget))} / ${formatNumber(nextTarget)}</span>
         <span class="badge-reward">${currencyIcon('coin')}<b>${nextReward!.coins}</b>${nextReward!.stars > 0 ? `${currencyIcon('star')}<b>${nextReward!.stars}</b>` : ''}</span></div>`;
  return `<div class="badge-card ${medal} ${complete ? 'complete' : ''}">
      <div class="medal ${medal}"><span>${definition.icon}</span></div>
      <div class="badge-main">
        <div class="badge-title"><b>${esc(definition.displayName)}</b><span class="tier-name">${tierName}</span></div>
        <div class="badge-desc">${esc(status.text)}</div>
        <div class="tier-pips">${pips}</div>
        ${footer}
      </div>
    </div>`;
}
