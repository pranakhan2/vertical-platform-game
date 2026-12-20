/**
 * Transient feedback: floating "+N"/"Perfect!" text at world positions,
 * small toasts (checkpoint, new best, rescue) and the big Stage Clear banner.
 * Everything is driven by gameplay events.
 */
import type { GameServices } from '../core/services';
import { biomeForStage } from '../biomes/registry';
import { el } from './dom';

/** Max floating texts alive at once (keeps the DOM small during coin streaks). */
const MAX_FLOATERS = 16;

export class Notifications {
  readonly element = el('div', 'notifications');
  private readonly floaters = el('div', 'floaters');
  private readonly toasts = el('div', 'toast-stack');

  constructor(private readonly services: GameServices) {
    this.element.append(this.floaters, this.toasts);
    const { events } = services;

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
    events.on('rescueStarted', () => this.toast('🫧 Bubble rescue!'));
    events.on('stageEntered', (e) => {
      if (e.stageIndex > 0) this.toast(`Stage ${e.stageIndex + 1} · ${biomeForStage(e.stageIndex).displayName}`);
    });
    events.on('stageCleared', (e) => this.stageBanner(e.stars, e.bonusCoins, e.breakdown));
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

  /** Shows a short toast under the stage chip. */
  toast(text: string): void {
    const node = el('div', 'toast');
    node.textContent = text;
    node.addEventListener('animationend', () => node.remove());
    this.toasts.append(node);
  }

  private stageBanner(stars: number, bonusCoins: number, breakdown: { allStars: boolean; noBubble: boolean }): void {
    const starMarkup = [0, 1, 2].map((i) => `<span class="${i < stars ? 'on' : 'off'}">★</span>`).join('');
    const notes = [breakdown.allStars ? 'all stars' : null, breakdown.noBubble ? 'no bubbles' : null].filter(Boolean).join(' · ');
    const banner = el('div', 'banner', `<h2>Summit!</h2><div class="stars">${starMarkup}</div><p>+${bonusCoins} coins${notes ? ` · ${notes}` : ''}</p>`);
    banner.addEventListener('animationend', () => banner.remove());
    this.element.append(banner);
  }
}
