/**
 * SettingsPanel — sound, music and aim-preview toggles, plus "reset
 * progress" behind a confirmation. Every change is written to the save,
 * flushed, and announced with `settingsChanged` (audio and the game react).
 *
 * Reset reloads the page afterwards: every module then starts cleanly from
 * the fresh save instead of each one having to handle a reset in place.
 */
import type { GameServices } from '../../core/services';
import type { SettingsData } from '../../core/SaveData';
import type { Wallet } from '../../meta/Wallet';
import { $, esc } from '../dom';
import type { ConfirmDialog } from './ConfirmDialog';
import { createPanelShell, type PanelShell } from './PanelShell';
import type { Panel } from './Router';

/** The boolean settings shown as switches: key, emoji, label, hint. */
const TOGGLES: ReadonlyArray<[keyof SettingsData & ('soundOn' | 'musicOn' | 'showAimPreview'), string, string, string]> = [
  ['soundOn', '🔊', 'Sound effects', 'Boings, chimes and coin jingles'],
  ['musicOn', '🎵', 'Music', 'Gentle tunes that change with each place'],
  ['showAimPreview', '🎯', 'Aim dots', 'Show the jump arc and pull band while you aim'],
];

/** The settings screen. */
export class SettingsPanel implements Panel {
  readonly element: HTMLElement;
  private readonly shell: PanelShell;

  constructor(
    private readonly services: GameServices,
    wallet: Wallet,
    private readonly dialog: ConfirmDialog,
    onBack: () => void,
  ) {
    this.shell = createPanelShell('Settings', '⚙️', onBack, wallet, 'settings-panel');
    this.element = this.shell.element;
    const rows = TOGGLES.map(
      ([key, icon, label, hint]) => `
        <label class="setting-row">
          <span class="setting-icon">${icon}</span>
          <span class="setting-text"><b>${esc(label)}</b><small>${esc(hint)}</small></span>
          <input type="checkbox" class="switch" data-setting="${key}" />
        </label>`,
    ).join('');
    this.shell.body.innerHTML = `
      <div class="settings-list">${rows}</div>
      <div class="danger-zone">
        <button class="button secondary danger-outline" data-reset>Reset all progress…</button>
        <p class="muted">Coins are saved as you collect them. Progress is stored on this device only.</p>
      </div>`;
    for (const input of this.shell.body.querySelectorAll<HTMLInputElement>('[data-setting]')) {
      input.addEventListener('change', () => this.set(input.dataset['setting'] as (typeof TOGGLES)[number][0], input.checked));
    }
    $(this.shell.body, '[data-reset]').addEventListener('click', () => void this.reset());
  }

  onOpen(): void {
    const settings = this.services.save.data.settings;
    for (const input of this.shell.body.querySelectorAll<HTMLInputElement>('[data-setting]')) {
      input.checked = settings[input.dataset['setting'] as (typeof TOGGLES)[number][0]];
    }
  }

  onClose(): void {}

  update(): void {
    this.shell.wallet.update();
  }

  private set(key: (typeof TOGGLES)[number][0], value: boolean): void {
    this.services.save.update((d) => (d.settings[key] = value));
    this.services.save.flush();
    this.services.events.emit('settingsChanged', {});
  }

  private async reset(): Promise<void> {
    const ok = await this.dialog.ask({
      title: 'Reset all progress?',
      bodyHtml: '<p>Coins, stars, costumes, friends, quests and badges will all be cleared.</p><p class="muted">This cannot be undone.</p>',
      confirmLabel: 'Reset everything',
      cancelLabel: 'Keep my stuff',
      danger: true,
    });
    if (!ok) return;
    this.services.save.reset();
    window.location.reload();
  }
}
