/**
 * Transient feedback, all event-driven:
 *  - floating "+N" / "Perfect!" text at world positions,
 *  - small toasts (checkpoint, new best, rescue, new stage),
 *  - quest progress toasts (at each quarter of a quest, and on completion),
 *  - the badge-unlocked card,
 *  - the big Summit banner with 1–3 stars popping in one by one.
 *
 * Toasts queue in a stack under the HUD and remove themselves when their
 * CSS animation ends; the stack is capped so a burst of events can't flood
 * the screen.
 */
import type { GameServices } from '../core/services';
import { ACHIEVEMENT_TIER_NAMES } from '../meta/metaTuning';
import { currencyIcon, el, esc, progressBar } from './dom';

/** Max floating texts alive at once (keeps the DOM small during coin streaks). */
const MAX_FLOATERS = 16;
/** Max toasts visible at once; older ones are dropped. */
const MAX_TOASTS = 3;
/** Length of the Summit banner animation (ms) — keep in sync with `.banner` in styles.css. */
const BANNER_MS = 3000;
/** Quest progress is announced at these fractions of the target. */
const QUEST_TOAST_STEPS = 4;

/** Toast flavours (CSS modifiers). */
type ToastKind = 'plain' | 'quest' | 'achievement';

/** Floating texts, toasts and banners. */
export class Notifications {
  readonly element = el('div', 'notifications');
  private readonly floaters = el('div', 'floaters');
  private readonly toasts = el('div', 'toast-stack');
  /** Toasts waiting for the next frame (or for the banner to finish). */
  private readonly pending: Array<{ html: string; kind: ToastKind }> = [];
  /** performance.now() time when the current Summit banner finishes (0 = none). */
  private bannerUntil = 0;
  /** Last announced quarter per quest id, so progress toasts don't spam. */
  private readonly questSteps = new Map<string, number>();

  constructor(private readonly services: GameServices) {
    this.element.append(this.floaters, this.toasts);
    const { events, registries } = services;

    events.on('coinCollected', (e) => {
      if (e.source === 'summit') return; // shown on the banner instead
      this.floatAt(e.x, e.y, `+${e.amount}`, 'coin');
    });
    events.on('perfect', (e) => this.floatAt(e.x, e.y + 1.6, e.multiplier > 1 ? `Perfect! x${e.multiplier}` : 'Perfect!', 'perfect'));
    events.on('starCollected', (e) => this.floatAt(e.x, e.y + 0.5, '★', 'coin'));
    events.on('checkpointReached', (e) => {
      if (!e.isSummit) this.toast('🚩 Checkpoint!');
    });
    events.on('newBest', () => this.toast('🎉 New best height!'));
    events.on('rescueStarted', () => this.toast('🫧 Bubble rescue! Your coins are safe'));
    events.on('stageEntered', (e) => {
      const name = registries.biomes.get(e.biomeId)?.displayName ?? '';
      if (e.stageIndex > 0) this.toast(`🗺️ Stage ${e.stageIndex + 1} · ${esc(name)}`);
    });
    events.on('stageCleared', (e) => this.stageBanner(e.stars, e.bonusCoins, e.breakdown));

    events.on('questProgressed', (e) => {
      const step = Math.floor((e.progress / e.target) * QUEST_TOAST_STEPS);
      const previous = this.questSteps.get(e.questId) ?? 0;
      this.questSteps.set(e.questId, step);
      if (step <= previous || e.progress >= e.target) return; // completion has its own toast
      this.toast(`<span class="toast-title">${esc(e.text)}</span><span class="toast-row">${progressBar(e.progress / e.target)}<b>${e.progress}/${e.target}</b></span>`, 'quest');
    });
    events.on('questCompleted', (e) => {
      this.questSteps.delete(e.questId);
      this.toast(`<span class="toast-title">✅ Quest complete!</span><span class="toast-sub">${esc(e.text)} · claim it in Quests</span>`, 'quest');
    });
    events.on('achievementUnlocked', (e) => {
      const tier = ACHIEVEMENT_TIER_NAMES[e.tier] ?? '';
      const reward = `${currencyIcon('coin')}<b>${e.rewardCoins}</b>${e.rewardStars > 0 ? ` ${currencyIcon('star')}<b>${e.rewardStars}</b>` : ''}`;
      this.toast(
        `<span class="toast-medal tier-${e.tier}">🏅</span><span class="toast-col"><span class="toast-title">Badge unlocked!</span><span class="toast-sub"><b>${esc(e.displayName)}</b> · ${tier}</span></span><span class="toast-reward">+${reward}</span>`,
        'achievement',
      );
    });
  }

  /** Shows text rising from a world position. */
  floatAt(x: number, y: number, text: string, kind: 'coin' | 'perfect' | 'plain' = 'plain'): void {
    const point = this.services.game.projectToScreen(x, y, 0.5);
    if (!point.visible) return;
    while (this.floaters.childElementCount >= MAX_FLOATERS) this.floaters.firstElementChild?.remove();
    const node = el('div', `float-text ${kind}`);
    node.textContent = text;
    node.style.left = `${point.x}px`;
    node.style.top = `${point.y}px`;
    node.addEventListener('animationend', () => node.remove());
    this.floaters.append(node);
  }

  /**
   * Shows a toast under the HUD. `html` must be trusted/escaped markup.
   *
   * Toasts are shown on the next frame rather than immediately: a Summit
   * fires quest progress and badge unlocks in the same tick as the banner,
   * and waiting one frame lets every toast see that a banner is up. While the
   * banner shows, toasts wait until it's gone instead of piling up over it.
   */
  toast(html: string, kind: ToastKind = 'plain'): void {
    this.pending.push({ html, kind });
    if (this.pending.length === 1) requestAnimationFrame(() => this.flushToasts());
  }

  private flushToasts(): void {
    const wait = this.bannerUntil - performance.now();
    if (wait > 0) {
      window.setTimeout(() => this.flushToasts(), wait);
      return;
    }
    for (const { html, kind } of this.pending.splice(0)) {
      while (this.toasts.childElementCount >= MAX_TOASTS) this.toasts.firstElementChild?.remove();
      const node = el('div', `toast ${kind}`, html);
      node.addEventListener('animationend', (e) => {
        if (e.target === node) node.remove();
      });
      this.toasts.append(node);
    }
  }

  private stageBanner(stars: number, bonusCoins: number, breakdown: { allStars: boolean; noBubble: boolean }): void {
    const starMarkup = [0, 1, 2].map((i) => `<span class="${i < stars ? 'on' : 'off'}" style="animation-delay:${0.25 + i * 0.18}s">★</span>`).join('');
    const notes = [breakdown.allStars ? '⭐ all stars' : null, breakdown.noBubble ? '🍀 no bubbles' : null].filter(Boolean).join(' · ');
    const banner = el(
      'div',
      'banner',
      `<div class="banner-kicker">Stage clear</div><h2>Summit!</h2><div class="stars">${starMarkup}</div><p>${currencyIcon('coin')} +${bonusCoins} coins</p>${notes ? `<p class="banner-notes">${notes}</p>` : ''}`,
    );
    this.bannerUntil = performance.now() + BANNER_MS;
    // Toasts already showing step aside so the banner reads cleanly.
    this.toasts.classList.add('yield');
    window.setTimeout(() => this.toasts.classList.remove('yield'), BANNER_MS);
    banner.addEventListener('animationend', (e) => {
      if (e.target === banner) banner.remove();
    });
    this.element.append(banner);
  }
}
