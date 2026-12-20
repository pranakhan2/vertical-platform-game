/**
 * Router — which full-screen UI is showing.
 *
 * The game state decides the base layer (title → Home, paused → Pause menu,
 * playing → just the HUD). Menu panels (Wardrobe, Friends, Quests,
 * Achievements, Settings) are pushed on a small stack above that base, so
 * "back" always returns where you came from (e.g. Pause → Settings → back
 * to Pause). Starting or resuming play clears the stack.
 *
 * Every full-screen layer carries `data-ui-interactive`, so the Input layer
 * never treats taps on menus as jump swipes; gameplay input is additionally
 * disabled by the core outside the `playing` state.
 */
import type { GameServices } from '../../core/services';
import { setVisible } from '../dom';

/** Ids of the menu panels. */
export type PanelId = 'wardrobe' | 'friends' | 'quests' | 'achievements' | 'settings';

/** A full-screen menu panel. */
export interface Panel {
  readonly element: HTMLElement;
  /** Called each time the panel becomes visible (refresh contents). */
  onOpen(): void;
  /** Called when it is hidden (stop previews, etc.). */
  onClose(): void;
  /** Called every frame while visible (optional live updates). */
  update?(): void;
}

/** A base-layer screen driven by the game state (home, pause, summary). */
export interface BaseScreen {
  readonly element: HTMLElement;
  update?(): void;
}

/** Manages the panel stack and base-layer visibility. */
export class Router {
  private readonly panels = new Map<PanelId, Panel>();
  private readonly stack: PanelId[] = [];
  /** Optional overlay (e.g. the run summary) that hides the home screen while shown. */
  private blocker: (() => boolean) | null = null;

  constructor(
    private readonly services: GameServices,
    private readonly home: BaseScreen,
    private readonly pause: BaseScreen,
  ) {
    services.events.on('stateChanged', (e) => {
      // Back to gameplay (or cashing out to the title): close all menus.
      if (e.to === 'playing' || e.to === 'rescue' || (e.to === 'title' && e.from === 'paused')) this.closeAll();
    });
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && this.stack.length > 0 && services.game.state === 'title') this.back();
    });
  }

  /** Registers a panel (hidden until opened). */
  register(id: PanelId, panel: Panel): void {
    this.panels.set(id, panel);
    setVisible(panel.element, false);
  }

  /** Something that, while it returns true, hides the home screen (e.g. the summary card). */
  setHomeBlocker(blocker: () => boolean): void {
    this.blocker = blocker;
  }

  /** Opens a panel on top of the current one. */
  open(id: PanelId): void {
    const top = this.top();
    if (top === id) return;
    if (top) this.hide(top);
    this.stack.push(id);
    const panel = this.panels.get(id);
    if (!panel) return;
    setVisible(panel.element, true);
    panel.onOpen();
  }

  /** Closes the top panel, revealing the one below (or the base screen). */
  back(): void {
    const id = this.stack.pop();
    if (id) this.hide(id);
    const below = this.top();
    if (below) {
      const panel = this.panels.get(below)!;
      setVisible(panel.element, true);
      panel.onOpen();
    }
  }

  /** Closes every panel. */
  closeAll(): void {
    while (this.stack.length > 0) this.hide(this.stack.pop()!);
  }

  /** Id of the visible panel, if any. */
  top(): PanelId | undefined {
    return this.stack[this.stack.length - 1];
  }

  /** Per-frame refresh: base-layer visibility and the visible panel. */
  update(): void {
    const state = this.services.game.state;
    const menuOpen = this.stack.length > 0;
    const blocked = this.blocker?.() ?? false;
    setVisible(this.home.element, state === 'title' && !menuOpen && !blocked);
    setVisible(this.pause.element, state === 'paused' && !menuOpen);
    if (state === 'title' && !menuOpen && !blocked) this.home.update?.();
    if (state === 'paused' && !menuOpen) this.pause.update?.();
    const top = this.top();
    if (top) this.panels.get(top)?.update?.();
  }

  private hide(id: PanelId): void {
    const panel = this.panels.get(id);
    if (!panel) return;
    setVisible(panel.element, false);
    panel.onClose();
  }
}
