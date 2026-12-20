/**
 * Little celebratory DOM effects for the menus: a confetti pop and coins
 * flying into the wallet. Pure CSS animations on short-lived elements that
 * remove themselves; positions are in viewport pixels.
 *
 * Randomness here is cosmetic, so Math.random is fine.
 */
import { el } from './dom';

/** Confetti colours (the UI palette). */
const CONFETTI_COLOURS = ['#ff7eb6', '#ffc93c', '#6fd8c8', '#b59cff', '#7cc7ff'];
/** Pieces per confetti pop. */
const CONFETTI_PIECES = 22;
/** Coins per "fly to wallet" (visual only, not the amount). */
const MAX_FLYING_COINS = 8;
/** Stagger between flying coins (ms). */
const COIN_STAGGER_MS = 55;

/** Respects the OS "reduce motion" setting. */
function reducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

/** Centre of an element in viewport pixels. */
export function centreOf(element: Element): { x: number; y: number } {
  const r = element.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

/** Pops a burst of confetti at a point inside `layer` (a fixed, full-screen element). */
export function confetti(layer: HTMLElement, at: { x: number; y: number }): void {
  if (reducedMotion()) return;
  for (let i = 0; i < CONFETTI_PIECES; i++) {
    const piece = el('i', 'confetti');
    const angle = Math.random() * Math.PI * 2;
    const distance = 60 + Math.random() * 90;
    piece.style.left = `${at.x}px`;
    piece.style.top = `${at.y}px`;
    piece.style.background = CONFETTI_COLOURS[i % CONFETTI_COLOURS.length]!;
    piece.style.setProperty('--dx', `${Math.cos(angle) * distance}px`);
    // Bias upward, then gravity in the keyframes pulls pieces down.
    piece.style.setProperty('--dy', `${Math.sin(angle) * distance - 50}px`);
    piece.style.setProperty('--rot', `${Math.random() * 720 - 360}deg`);
    piece.addEventListener('animationend', () => piece.remove());
    layer.append(piece);
  }
}

/** Sends a few coin (or star) glyphs flying from one point to another. */
export function flyCurrency(layer: HTMLElement, from: { x: number; y: number }, to: { x: number; y: number }, kind: 'coin' | 'star', amount: number): void {
  if (reducedMotion() || amount <= 0) return;
  const count = Math.min(MAX_FLYING_COINS, Math.max(1, Math.ceil(amount / 10)));
  for (let i = 0; i < count; i++) {
    const coin = el('span', `flying icon ${kind}`, kind === 'coin' ? '●' : '★');
    coin.style.left = `${from.x + (Math.random() - 0.5) * 40}px`;
    coin.style.top = `${from.y + (Math.random() - 0.5) * 20}px`;
    coin.style.setProperty('--tx', `${to.x - from.x}px`);
    coin.style.setProperty('--ty', `${to.y - from.y}px`);
    coin.style.animationDelay = `${i * COIN_STAGGER_MS}ms`;
    coin.addEventListener('animationend', () => coin.remove());
    layer.append(coin);
  }
}
