/**
 * PullIndicator — the little elastic "slingshot band" drawn while the player
 * pulls back to aim (GDD §3).
 *
 * The jump goes OPPOSITE to the drag, which is unusual enough that players
 * need to see what their finger is doing: a soft ring marks where the pull
 * started, a row of dots stretches like an elastic band to a knob under the
 * finger, and the band thins as it gets taut (more power). When releasing
 * would not jump (inside the dead zone, or dragged upward = cancel) the band
 * fades out so it is obvious nothing will happen.
 *
 * It is a screen-space SVG overlay laid over the canvas (beneath the UI
 * root), with no pointer events. Game owns it and toggles it together with
 * the 3D trajectory preview, so it obeys the same "Aim dots" setting.
 */
import { SWIPE } from '../config/tuning';
import type { PullGeometry } from '../core/Input';

const SVG_NS = 'http://www.w3.org/2000/svg';
/** Fill of the band and knob: the same soft white as the hint and preview dots. */
const COLOUR = 'rgba(255, 255, 255, 0.95)';
/** Soft purple drop shadow matching the UI's ink colour, so it reads on bright skies. */
const SHADOW = 'drop-shadow(0 1px 3px rgba(74, 58, 107, 0.45))';

export class PullIndicator {
  /** The overlay element (append to the game container). */
  readonly element: SVGSVGElement;
  private readonly anchor: SVGCircleElement;
  private readonly knob: SVGCircleElement;
  private readonly dots: SVGCircleElement[] = [];

  constructor() {
    this.element = document.createElementNS(SVG_NS, 'svg');
    this.element.setAttribute('aria-hidden', 'true');
    Object.assign(this.element.style, {
      position: 'absolute',
      inset: '0',
      width: '100%',
      height: '100%',
      pointerEvents: 'none',
      overflow: 'visible',
      filter: SHADOW,
      display: 'none',
    });

    // Anchor: a hollow ring where the finger first touched.
    this.anchor = this.circle(SWIPE.PULL_ANCHOR_RADIUS);
    this.anchor.setAttribute('fill', 'rgba(255, 255, 255, 0.25)');
    this.anchor.setAttribute('stroke', COLOUR);
    this.anchor.setAttribute('stroke-width', '3');

    for (let i = 0; i < SWIPE.PULL_DOTS; i++) {
      const dot = this.circle(SWIPE.PULL_DOT_RADIUS_SLACK);
      dot.setAttribute('fill', COLOUR);
      this.dots.push(dot);
    }

    // Knob: a solid bead under the finger (the "arrow nock").
    this.knob = this.circle(SWIPE.PULL_KNOB_RADIUS);
    this.knob.setAttribute('fill', COLOUR);
  }

  /**
   * Shows the band for the current pull.
   * @param pull Screen-space start and finger positions (CSS px).
   * @param power Current aim power 0..1 (the band thins as it stretches).
   * @param valid Whether releasing now would launch a jump.
   */
  show(pull: PullGeometry, power: number, valid: boolean): void {
    this.element.style.display = '';
    this.element.style.opacity = String(valid ? SWIPE.PULL_OPACITY_VALID : SWIPE.PULL_OPACITY_INVALID);

    this.place(this.anchor, pull.startX, pull.startY);
    this.place(this.knob, pull.x, pull.y);

    const radius = SWIPE.PULL_DOT_RADIUS_SLACK + (SWIPE.PULL_DOT_RADIUS_TAUT - SWIPE.PULL_DOT_RADIUS_SLACK) * power;
    const count = this.dots.length;
    for (let i = 0; i < count; i++) {
      // Evenly spaced strictly between anchor (t = 0) and knob (t = 1), so the
      // gaps widen as the pull lengthens, like a stretching elastic band.
      const t = (i + 1) / (count + 1);
      const dot = this.dots[i]!;
      this.place(dot, pull.startX + (pull.x - pull.startX) * t, pull.startY + (pull.y - pull.startY) * t);
      dot.setAttribute('r', radius.toFixed(2));
    }
  }

  /** Hides the band. */
  hide(): void {
    this.element.style.display = 'none';
  }

  /** Removes the overlay from the page. */
  dispose(): void {
    this.element.remove();
  }

  private circle(radius: number): SVGCircleElement {
    const c = document.createElementNS(SVG_NS, 'circle');
    c.setAttribute('r', String(radius));
    this.element.appendChild(c);
    return c;
  }

  private place(c: SVGCircleElement, x: number, y: number): void {
    c.setAttribute('cx', x.toFixed(1));
    c.setAttribute('cy', y.toFixed(1));
  }
}
