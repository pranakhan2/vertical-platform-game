/**
 * ConfirmDialog — a small modal card with up to two buttons, used for
 * "Buy Sun Hat for 120 coins?", "You need 40 more coins" and "Reset save?".
 *
 * It sits at the bottom of the screen as a sheet on phones (thumb reach, and
 * it leaves the wardrobe preview visible so you can see what you're buying)
 * and centred on wide screens. Tapping the dimmed backdrop cancels.
 */
import { $, el, setVisible } from '../dom';

/** What the dialog shows. */
export interface ConfirmOptions {
  title: string;
  /** Trusted markup (escape dynamic text). */
  bodyHtml?: string;
  confirmLabel: string;
  /** Omit for a single-button notice. */
  cancelLabel?: string;
  /** Styles the confirm button as destructive. */
  danger?: boolean;
}

/** One reusable dialog instance. */
export class ConfirmDialog {
  readonly element = el('div', 'screen dialog-backdrop hidden');
  private resolve: ((ok: boolean) => void) | null = null;

  constructor() {
    this.element.setAttribute('data-ui-interactive', '');
    this.element.innerHTML = `
      <div class="card dialog" role="dialog" aria-modal="true">
        <h3 data-title></h3>
        <div class="dialog-body" data-body></div>
        <div class="row">
          <button class="button secondary" data-cancel></button>
          <button class="button" data-confirm></button>
        </div>
      </div>`;
    $(this.element, '[data-cancel]').addEventListener('click', () => this.finish(false));
    $(this.element, '[data-confirm]').addEventListener('click', () => this.finish(true));
    this.element.addEventListener('click', (e) => {
      if (e.target === this.element) this.finish(false);
    });
    window.addEventListener('keydown', (e) => {
      if (this.resolve && e.code === 'Escape') this.finish(false);
    });
  }

  /** True while showing. */
  get open(): boolean {
    return this.resolve !== null;
  }

  /** Shows the dialog; resolves true on confirm, false on cancel. */
  ask(options: ConfirmOptions): Promise<boolean> {
    this.finish(false); // only one question at a time
    $(this.element, '[data-title]').textContent = options.title;
    $(this.element, '[data-body]').innerHTML = options.bodyHtml ?? '';
    const cancel = $(this.element, '[data-cancel]');
    const confirm = $(this.element, '[data-confirm]');
    cancel.textContent = options.cancelLabel ?? '';
    setVisible(cancel, options.cancelLabel !== undefined);
    confirm.textContent = options.confirmLabel;
    confirm.classList.toggle('danger', options.danger === true);
    setVisible(this.element, true);
    confirm.focus({ preventScroll: true });
    return new Promise((resolve) => (this.resolve = resolve));
  }

  private finish(ok: boolean): void {
    const resolve = this.resolve;
    if (!resolve) return;
    this.resolve = null;
    setVisible(this.element, false);
    resolve(ok);
  }
}
