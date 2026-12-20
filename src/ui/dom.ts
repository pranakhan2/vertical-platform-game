/**
 * Tiny DOM helpers for building the HTML overlay without a framework.
 *
 * Markup is built with template strings for readability. Any text that comes
 * from content definitions (item names, descriptions) goes through `esc()`
 * so a stray "<" in a name can never break the layout.
 */

/**
 * Creates an element with optional class names and inner HTML.
 * Only pass trusted markup as `html` (escape dynamic text with `esc`).
 */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', html = ''): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (html) element.innerHTML = html;
  return element;
}

/** Escapes text for safe use inside HTML markup. */
export function esc(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** Shows/hides an element via the `.hidden` utility class. */
export function setVisible(element: HTMLElement, visible: boolean): void {
  element.classList.toggle('hidden', !visible);
}

/** Queries a required child element (throws early if the markup is wrong). */
export function $<T extends HTMLElement = HTMLElement>(root: ParentNode, selector: string): T {
  const found = root.querySelector<T>(selector);
  if (!found) throw new Error(`UI: missing element ${selector}`);
  return found;
}

/** Glyph markup for a currency icon. */
export function currencyIcon(kind: 'coin' | 'star'): string {
  return kind === 'coin' ? '<span class="icon coin">●</span>' : '<span class="icon star">★</span>';
}

/** Markup for a coin/star currency pill; the value lives in `[data-value]`. */
export function currencyPill(kind: 'coin' | 'star'): string {
  return `${currencyIcon(kind)}<span data-value>0</span>`;
}

/** Inline price markup, e.g. "● 120". */
export function priceTag(currency: 'coins' | 'stars', amount: number): string {
  return `<span class="price">${currencyIcon(currency === 'coins' ? 'coin' : 'star')}<b>${formatNumber(amount)}</b></span>`;
}

/** Formats a height in metres for display. */
export function formatMetres(metres: number): string {
  return `${Math.floor(metres)}`;
}

/** Formats a count with thin thousands separators (1 234). */
export function formatNumber(value: number): string {
  return Math.floor(value).toLocaleString('en-US').replace(/,/g, '\u2009');
}

/** Restarts a CSS animation class on an element (e.g. a "bump" when a value changes). */
export function replayAnimation(element: HTMLElement, className: string): void {
  element.classList.remove(className);
  void element.offsetWidth; // force reflow so the animation restarts
  element.classList.add(className);
}

/** Markup of a progress bar filled to `fraction` (0..1). */
export function progressBar(fraction: number, extraClass = ''): string {
  const pct = Math.round(Math.max(0, Math.min(1, fraction)) * 100);
  return `<div class="bar ${extraClass}"><div style="width:${pct}%"></div></div>`;
}
