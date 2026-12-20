/**
 * Tiny DOM helpers for building the HTML overlay without a framework.
 */

/**
 * Creates an element with optional class names and inner HTML.
 * Only pass trusted, static markup as `html` (never player-provided text).
 */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', html = ''): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (html) element.innerHTML = html;
  return element;
}

/** Shows/hides an element via the `.hidden` utility class. */
export function setVisible(element: HTMLElement, visible: boolean): void {
  element.classList.toggle('hidden', !visible);
}

/** Markup for a coin/star currency pill; the value lives in `[data-value]`. */
export function currencyPill(kind: 'coin' | 'star'): string {
  const glyph = kind === 'coin' ? '●' : '★';
  return `<span class="icon ${kind}">${glyph}</span><span data-value>0</span>`;
}

/** Formats a height in metres for display. */
export function formatMetres(metres: number): string {
  return `${Math.floor(metres)}`;
}
