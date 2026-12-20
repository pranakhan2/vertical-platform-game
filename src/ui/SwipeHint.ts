/**
 * SwipeHint — the one-time animated "pull back & let go" slingshot hint on
 * the first run (GDD §3): a finger presses, pulls back down-left with an
 * elastic band behind it, lets go, and an arrow flies up-right — the
 * opposite way. Hidden as soon as the player starts aiming, and marked as
 * seen in the save after the first jump. (The class keeps its historical
 * name; the animation lives in styles.css under "pull-back hint".)
 */
import type { GameServices } from '../core/services';
import { el, setVisible } from './dom';

/** The first-run slingshot hint. */
export class SwipeHint {
  readonly element = el(
    'div',
    'swipe-hint hidden',
    '<div class="anchor"></div><div class="trail"></div><div class="finger"></div><div class="launch"></div>' +
      '<div class="label">Pull back &amp; let go!</div>',
  );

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
