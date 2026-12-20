/**
 * UI module entry point (HUD, menus, notifications). Owned by the UI team.
 *
 * `installUi` builds the HTML overlay inside `services.uiRoot` and refreshes
 * it every animation frame. Layering (bottom → top):
 *   HUD · notifications · pull-back hint · home · pause · panels · summary ·
 *   confirm dialog · fx layer (confetti, flying coins).
 * All gameplay feedback is event-driven; the Router decides which screen is up.
 */
import './styles.css';
import './menus.css';
import type { GameServices } from '../core/services';
import type { MetaApi } from '../meta/types';
import { Hud } from './Hud';
import { LookPreview } from './preview/LookPreview';
import { Notifications } from './Notifications';
import { el } from './dom';
import { AchievementsPanel } from './screens/AchievementsPanel';
import { ConfirmDialog } from './screens/ConfirmDialog';
import { FriendsPanel } from './screens/FriendsPanel';
import { HomeScreen } from './screens/HomeScreen';
import { PauseMenu } from './screens/PauseMenu';
import { QuestsPanel } from './screens/QuestsPanel';
import { Router, type PanelId } from './screens/Router';
import { RunSummary } from './screens/RunSummary';
import { SettingsPanel } from './screens/SettingsPanel';
import { WardrobePanel } from './screens/WardrobePanel';
import { SwipeHint } from './SwipeHint';

/** Builds the overlay and starts its refresh loop. */
export function installUi(services: GameServices, meta: MetaApi): void {
  const fxLayer = el('div', 'fx-layer');
  const dialog = new ConfirmDialog();
  // One 3D preview (one WebGL context) shared by the Wardrobe and Friends panels.
  const preview = new LookPreview(services.registries);
  // The router is created after the screens it shows; screens open panels through this indirection.
  let router: Router | null = null;
  const open = (id: PanelId) => router?.open(id);
  const back = () => router?.back();

  const hud = new Hud(services, meta);
  const notifications = new Notifications(services);
  const hint = new SwipeHint(services);
  const home = new HomeScreen(services, meta, open);
  const pause = new PauseMenu(services, meta, open);
  const summary = new RunSummary(services, meta, fxLayer);
  router = new Router(services, home, pause);
  router.setHomeBlocker(() => summary.visible);

  const panels = {
    wardrobe: new WardrobePanel(services, meta, dialog, preview, back),
    friends: new FriendsPanel(services, meta, dialog, preview, back),
    quests: new QuestsPanel(meta, fxLayer, back),
    achievements: new AchievementsPanel(meta, back),
    settings: new SettingsPanel(services, meta.wallet, dialog, back),
  } satisfies Record<PanelId, unknown>;
  for (const [id, panel] of Object.entries(panels)) router.register(id as PanelId, panel);

  services.uiRoot.append(
    hud.element,
    notifications.element,
    hint.element,
    home.element,
    pause.element,
    ...Object.values(panels).map((p) => p.element),
    summary.element,
    dialog.element,
    fxLayer,
  );

  const refresh = () => {
    hud.update();
    router!.update();
    requestAnimationFrame(refresh);
  };
  requestAnimationFrame(refresh);
}
