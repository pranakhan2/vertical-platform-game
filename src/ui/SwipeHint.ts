/**
 * SwipeHint — the one-time animated "swipe up to jump" hint on the first
 * run (GDD §3). Hidden as soon as the player starts aiming, and marked as
 * seen in the save after the first jump.
 */
import type { GameServices } from '../core/services';
import { el, setVisible } from './dom';

/** The first-run swipe hint. */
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
