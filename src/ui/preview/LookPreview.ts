/**
 * LookPreview — the Wardrobe/Friends "live monster" box, as a thin adapter
 * over the characters team's `MonsterPreview` (src/character/MonsterPreview.ts:
 * a rotating 3D monster rendered into a given <canvas>).
 *
 * Why an adapter:
 *  - ONE instance (one WebGL context) is shared by every panel: browsers cap
 *    live contexts, so the box is moved into whichever panel is open
 *    (`mount`) rather than each panel owning a renderer.
 *  - If WebGL can't start or the helper throws, it degrades to a CSS-drawn
 *    monster badge with emoji of the worn items, so menus never break.
 *  - It adds drag-to-spin and a cheer on purchase, and caches still
 *    thumbnails (`thumbnail`) made with the same context.
 */
import { MonsterPreview } from '../../character';
import type { GameRegistries } from '../../core/services';
import { COSTUME_SLOTS, type CharacterId, type EquippedCostumes } from '../../core/types';
import { costumeEmoji, monsterBadge } from '../art';
import { $, el, setVisible } from '../dom';

/** Radians of spin per CSS pixel dragged. */
const DRAG_SPIN_PER_PX = 0.012;
/** How long the cheer expression lasts after a purchase (s). */
const CHEER_SECONDS = 1.2;
/**
 * Gentle idle sway instead of a full turntable spin, so the face (the cutest
 * part) stays in view: amplitude (rad) and angular speed (rad/s).
 */
const SWAY_AMPLITUDE = 0.55;
const SWAY_SPEED = 0.9;
/** Thumbnail size for character cards (px; drawn at 2x for crispness). */
const THUMBNAIL_PX = 160;

/** The shared preview box. */
export class LookPreview {
  /** Root element; panels place it with `mount`. */
  readonly element = el('div', 'look-preview', '<canvas class="look-canvas"></canvas><div class="look-fallback hidden"></div><div class="look-shadow"></div>');
  private readonly canvas = $<HTMLCanvasElement>(this.element, 'canvas');
  private readonly fallback = $(this.element, '.look-fallback');
  private helper: MonsterPreview | null = null;
  private look: { characterId: CharacterId; equipped: EquippedCostumes } | null = null;
  private readonly thumbnails = new Map<string, string>();
  private dragX: number | null = null;
  private swayHandle = 0;
  /** Current sway offset (rad) already applied to the turntable. */
  private swayOffset = 0;

  constructor(private readonly registries: Pick<GameRegistries, 'characters' | 'costumes'>) {
    this.element.setAttribute('data-ui-interactive', '');
    try {
      this.helper = new MonsterPreview(this.canvas, { autoRotateSpeed: 0 });
    } catch (error) {
      console.warn('[LookPreview] 3D preview unavailable; using the 2D fallback', error);
      this.useFallback();
    }
    // Drag to spin the monster around.
    this.element.addEventListener('pointerdown', (e) => {
      this.dragX = e.clientX;
      this.element.setPointerCapture?.(e.pointerId);
    });
    this.element.addEventListener('pointermove', (e) => {
      if (this.dragX === null || !this.helper) return;
      this.safely(() => this.helper!.rotateBy((e.clientX - this.dragX!) * DRAG_SPIN_PER_PX));
      this.dragX = e.clientX;
    });
    const endDrag = () => (this.dragX = null);
    this.element.addEventListener('pointerup', endDrag);
    this.element.addEventListener('pointercancel', endDrag);
  }

  /** True while the real 3D preview is in use. */
  get is3d(): boolean {
    return this.helper !== null;
  }

  /** Moves the box into `slot` (replacing the slot's contents). */
  mount(slot: HTMLElement): void {
    if (this.element.parentElement !== slot) slot.replaceChildren(this.element);
  }

  /** Shows a character wearing `equipped`. */
  setLook(characterId: CharacterId, equipped: EquippedCostumes): void {
    this.look = { characterId, equipped: { ...equipped } };
    if (this.helper) this.safely(() => this.helper!.setLook(characterId, { ...equipped }));
    else this.renderFallback();
  }

  /** A happy hop (after buying something). */
  cheer(): void {
    if (this.helper) this.safely(() => this.helper!.showExpression('joy', CHEER_SECONDS));
  }

  /** Starts animating (when a panel opens). */
  start(): void {
    if (!this.helper) return;
    this.safely(() => this.helper!.start());
    if (this.swayHandle) return;
    const begin = performance.now();
    const sway = (now: number) => {
      // Apply only the change in offset, so drags made meanwhile are kept.
      const offset = SWAY_AMPLITUDE * Math.sin(((now - begin) / 1000) * SWAY_SPEED);
      if (this.helper && this.dragX === null) this.safely(() => this.helper!.rotateBy(offset - this.swayOffset));
      this.swayOffset = offset;
      this.swayHandle = requestAnimationFrame(sway);
    };
    this.swayHandle = requestAnimationFrame(sway);
  }

  /** Stops animating (when a panel closes) so it costs nothing while hidden. */
  stop(): void {
    cancelAnimationFrame(this.swayHandle);
    this.swayHandle = 0;
    if (this.helper) this.safely(() => this.helper!.stop());
  }

  /**
   * A cached still image (PNG data URL) of a look, or null without 3D.
   * Rendered with the shared context, so it's cheap after the first time.
   */
  thumbnail(characterId: CharacterId, equipped: EquippedCostumes): string | null {
    if (!this.helper) return null;
    const key = `${characterId}|${COSTUME_SLOTS.map((s) => equipped[s] ?? '').join('|')}`;
    let url = this.thumbnails.get(key) ?? null;
    if (!url) {
      this.safely(() => (url = this.helper!.snapshot(characterId, equipped, THUMBNAIL_PX)));
      if (url) this.thumbnails.set(key, url);
    }
    return url;
  }

  /**
   * Progressively replaces the placeholder art of cards with 3D thumbnails,
   * one per animation frame so opening a tab never stalls. Each job returns
   * the look to render for one card; `isCurrent` lets the caller abandon a
   * pass when the grid is re-rendered.
   */
  fillThumbnails(jobs: Array<{ art: HTMLElement; characterId: CharacterId; equipped: EquippedCostumes }>, isCurrent: () => boolean): void {
    if (!this.helper) return;
    const queue = [...jobs];
    const step = () => {
      if (!isCurrent()) return;
      const job = queue.shift();
      if (!job) return;
      const url = this.thumbnail(job.characterId, job.equipped);
      if (url) {
        job.art.classList.add('has-thumb');
        job.art.innerHTML = `<img src="${url}" alt="" draggable="false">`;
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  /** Frees the WebGL context. */
  dispose(): void {
    this.stop();
    this.helper?.dispose();
    this.helper = null;
  }

  /** Runs a helper call; on error, falls back to 2D for good. */
  private safely(call: () => void): void {
    try {
      call();
    } catch (error) {
      console.warn('[LookPreview] 3D preview error; switching to the 2D fallback', error);
      try {
        this.helper?.dispose();
      } catch {
        // already broken; nothing more to free
      }
      this.helper = null;
      this.useFallback();
    }
  }

  private useFallback(): void {
    setVisible(this.canvas, false);
    setVisible(this.fallback, true);
    this.renderFallback();
  }

  private renderFallback(): void {
    if (!this.look) return;
    const character = this.registries.characters.get(this.look.characterId) ?? this.registries.characters.all()[0];
    if (!character) return;
    const worn = COSTUME_SLOTS.flatMap((slot) => {
      const id = this.look!.equipped[slot];
      const costume = id ? this.registries.costumes.get(id) : undefined;
      return costume ? [`<span class="worn worn-${slot}">${costumeEmoji(costume)}</span>`] : [];
    }).join('');
    this.fallback.innerHTML = `<div class="fallback-figure">${monsterBadge(character, 'lg')}${worn}</div>`;
  }
}
