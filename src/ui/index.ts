/**
 * UI module entry point (HUD, menus, notifications). Owned by the UI team.
 *
 * `installUi` builds the HTML overlay inside `services.uiRoot` and refreshes
 * it every animation frame. All gameplay feedback is event-driven.
 */
import './styles.css';
import type { GameServices } from '../core/services';
import type { MetaApi } from '../meta/types';
import { Hud } from './Hud';
import { Notifications } from './Notifications';
import { PauseMenu, RunSummary, SwipeHint, TitleScreen } from './Screens';

/** Builds the overlay and starts its refresh loop. */
export function installUi(services: GameServices, meta: MetaApi): void {
  const hud = new Hud(services, meta.wallet);
  const notifications = new Notifications(services);
  const hint = new SwipeHint(services);
  const title = new TitleScreen(services, meta);
  const pause = new PauseMenu(services);
  const summary = new RunSummary(services);
  services.uiRoot.append(hud.element, notifications.element, hint.element, title.element, pause.element, summary.element);

  const refresh = () => {
    hud.update();
    title.update();
    pause.update();
    requestAnimationFrame(refresh);
  };
  requestAnimationFrame(refresh);
}
