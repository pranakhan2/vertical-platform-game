/**
 * SwipeHint — the one-time animated "pull back & let go" slingshot hint on
 * the first run (GDD §3): a finger presses and pulls back down-left while a
 * dashed jump path (styled like the in-game aim path) grows up-right — the
 * opposite way — then lets go and an arrow flies along the path. Like the
 * real game, nothing is drawn where the finger pressed. Hidden as soon as the player starts aiming, and marked as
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
    '<div class="path"><svg class="dashes" viewBox="0 0 12 95" aria-hidden="true">' +
      '<line class="ink" x1="6" y1="89" x2="6" y2="6"/><line class="core" x1="6" y1="89" x2="6" y2="6"/></svg></div>' +
      '<div class="finger"></div><div class="launch"></div>' +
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
