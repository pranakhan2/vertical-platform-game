/**
 * MonsterPreview — a tiny, self-contained 3D preview of a monster look for
 * menus (the Wardrobe / shop). It owns ONE WebGL context bound to the canvas
 * you give it, plus its own little scene, camera and lights; the game's
 * renderer is untouched.
 *
 * Usage (create once, reuse; the same instance can also make thumbnails):
 *
 *   const preview = new MonsterPreview(canvasElement);          // canvas sized by CSS
 *   preview.setLook('mochi', { head: 'party-hat', face: null, back: null, skin: null });
 *   preview.start();                       // auto-rotating, animated (requestAnimationFrame)
 *   preview.rotateBy(dragDx * 0.01);       // optional: drag to spin
 *   preview.showExpression('joy', 0.8);    // optional: react to a tap / purchase
 *   preview.stop();                        // e.g. when the Wardrobe closes (keeps the context)
 *   const png = preview.snapshot('pip', equipped, 128);   // data-URL thumbnail, same context
 *   preview.dispose();                     // frees the avatar, scene and the WebGL context
 *
 * Why one instance: browsers cap live WebGL contexts (~8–16) and each costs
 * memory on phones. Use one live preview, and `snapshot()` for grids of item
 * thumbnails instead of a canvas per item.
 *
 * Call `resize()` if the canvas's CSS size changes (it is also checked every
 * frame while running). Unknown character/costume ids fall back gracefully
 * (same rules as `createMonster`).
 */
import * as THREE from 'three';
import type { EquippedCostumes } from '../core/types';
import { createMonster, registerBuiltInCharacters } from './index';
import type { MonsterAvatar, MonsterExpression, MonsterMotionState } from './types';

/** Options for `MonsterPreview`. */
export interface MonsterPreviewOptions {
  /** Auto-rotation speed (rad/s). 0 disables. Default 0.6. */
  autoRotateSpeed?: number;
  /** Clear colour (0xRRGGBB) or null for a transparent background. Default null. */
  background?: number | null;
  /** Max device pixel ratio used for rendering. Default 2. */
  maxPixelRatio?: number;
  /** Show a soft round shadow under the feet. Default true. */
  groundShadow?: boolean;
}

/** Vertical field of view (degrees). Narrow = less perspective distortion, more "product shot". */
const FOV = 28;
/** Framing scale on the bounding sphere (the sphere of a bounding box is generous already, so slightly under 1 still fits). */
const FRAME_MARGIN = 0.95;
/** Seconds between the idle "happy bounce" flourishes. */
const FLOURISH_INTERVAL = 4.5;
/** Largest frame step (s) — avoids a jump after the tab was hidden. */
const MAX_DT = 1 / 20;
/** Resting yaw (rad) shown first: a slight three-quarter view reads better than straight on. */
const START_YAW = 0.35;

/** The standing-still motion state fed to the avatar every frame. */
const IDLE_MOTION: MonsterMotionState = {
  vx: 0,
  vy: 0,
  grounded: true,
  aiming: false,
  aimAngle: 0,
  aimPower: 0,
  bubble: 0,
};

/** A rotating 3D monster in a canvas. See the file header for usage. */
export class MonsterPreview {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 50);
  private readonly turntable = new THREE.Group();
  private readonly shadow: THREE.Mesh;
  private readonly options: Required<MonsterPreviewOptions>;
  private avatar: MonsterAvatar | null = null;
  private frameHandle = 0;
  private lastTime = 0;
  private flourishTimer = FLOURISH_INTERVAL;
  private width = 0;
  private height = 0;
  /** Where the camera looks (centre of the monster incl. costumes). */
  private readonly focus = new THREE.Vector3(0, 0.5, 0);
  private focusRadius = 1;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    options: MonsterPreviewOptions = {},
  ) {
    registerBuiltInCharacters();
    this.options = {
      autoRotateSpeed: options.autoRotateSpeed ?? 0.6,
      background: options.background ?? null,
      maxPixelRatio: options.maxPixelRatio ?? 2,
      groundShadow: options.groundShadow ?? true,
    };
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: this.options.background === null });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.setClearColor(this.options.background ?? 0x000000, this.options.background === null ? 0 : 1);

    // Same light balance as the game (soft sky fill + a warm key light) so colours match.
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xf3e6ff, 1.3));
    const key = new THREE.DirectionalLight(0xffffff, 2.4);
    key.position.set(2, 4, 5);
    this.scene.add(key);
    this.scene.add(this.turntable);
    this.turntable.rotation.y = START_YAW;

    // A soft contact shadow: a faint disc under the feet is cheap and needs no shadow map.
    const shadowGeometry = new THREE.CircleGeometry(0.55, 32);
    shadowGeometry.rotateX(-Math.PI / 2);
    this.shadow = new THREE.Mesh(
      shadowGeometry,
      new THREE.MeshBasicMaterial({ color: 0x3a2a5a, transparent: true, opacity: 0.18, depthWrite: false }),
    );
    this.shadow.position.y = 0.002;
    this.shadow.visible = this.options.groundShadow;
    this.scene.add(this.shadow);
    this.resize();
  }

  /** True while the animation loop is running. */
  get running(): boolean {
    return this.frameHandle !== 0;
  }

  /** Shows a character wearing the given costumes (rebuilds the avatar; the old one is disposed). */
  setLook(characterId: string, equipped: EquippedCostumes): void {
    this.replaceAvatar(createMonster(characterId, equipped));
    this.render();
  }

  /** Starts the animation loop (auto-rotation, blinking, idle motion). Idempotent. */
  start(): void {
    if (this.frameHandle !== 0) return;
    this.lastTime = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(MAX_DT, (now - this.lastTime) / 1000);
      this.lastTime = now;
      this.tick(dt);
      this.frameHandle = requestAnimationFrame(loop);
    };
    this.frameHandle = requestAnimationFrame(loop);
  }

  /** Stops the loop (the last frame stays on the canvas). Idempotent. */
  stop(): void {
    if (this.frameHandle !== 0) cancelAnimationFrame(this.frameHandle);
    this.frameHandle = 0;
  }

  /** Spins the monster by `radians` (e.g. from a drag). */
  rotateBy(radians: number): void {
    this.turntable.rotation.y += radians;
    if (!this.running) this.render();
  }

  /** Plays an expression on the current monster (e.g. 'joy' after a purchase). */
  showExpression(expression: MonsterExpression, seconds: number): void {
    this.avatar?.showExpression(expression, seconds);
    if (expression === 'joy' || expression === 'cheer') this.avatar?.onJump(0.4);
  }

  /** Re-reads the canvas's CSS size. Cheap; called automatically every running frame. */
  resize(): void {
    const width = Math.max(1, Math.round(this.canvas.clientWidth || this.canvas.width));
    const height = Math.max(1, Math.round(this.canvas.clientHeight || this.canvas.height));
    if (width === this.width && height === this.height) return;
    this.width = width;
    this.height = height;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.options.maxPixelRatio));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.frame();
  }

  /**
   * Renders a still image of any look and returns it as a PNG data URL,
   * using this preview's WebGL context (no extra contexts). The current look
   * and canvas contents are restored before returning, within the same task,
   * so nothing flickers on screen.
   */
  snapshot(characterId: string, equipped: EquippedCostumes, sizePx = 128): string {
    const previousAvatar = this.avatar;
    const previousYaw = this.turntable.rotation.y;
    const previousRatio = this.renderer.getPixelRatio();
    // Take the live avatar off the turntable while the subject is photographed.
    previousAvatar?.root.removeFromParent();
    this.avatar = null;
    const subject = createMonster(characterId, equipped);
    this.mount(subject);
    this.turntable.rotation.y = START_YAW;
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(sizePx, sizePx, false);
    this.camera.aspect = 1;
    this.frame();
    this.renderer.render(this.scene, this.camera);
    const url = this.canvas.toDataURL('image/png');
    // Restore.
    subject.root.removeFromParent();
    subject.dispose();
    this.avatar = previousAvatar;
    if (previousAvatar) this.turntable.add(previousAvatar.root);
    this.turntable.rotation.y = previousYaw;
    this.renderer.setPixelRatio(previousRatio);
    this.renderer.setSize(this.width, this.height, false);
    this.camera.aspect = this.width / this.height;
    this.measure();
    this.frame();
    this.render();
    return url;
  }

  /** Stops the loop and frees the avatar, scene resources and the WebGL context. */
  dispose(): void {
    this.stop();
    this.replaceAvatar(null);
    this.shadow.geometry.dispose();
    (this.shadow.material as THREE.Material).dispose();
    this.renderer.dispose();
    // Release the context right away instead of waiting for GC (contexts are a scarce resource).
    this.renderer.forceContextLoss();
  }

  /* ---------------------------------------------------------------------- */

  private replaceAvatar(next: MonsterAvatar | null): void {
    if (this.avatar) {
      this.avatar.root.removeFromParent();
      this.avatar.dispose();
    }
    this.avatar = null;
    if (next) {
      this.mount(next);
      this.avatar = next;
      this.flourishTimer = FLOURISH_INTERVAL;
    }
  }

  /** Adds an avatar to the turntable, settles its pose and frames the camera on it. */
  private mount(avatar: MonsterAvatar): void {
    this.turntable.add(avatar.root);
    // A few frames of animation so springs settle into a natural idle pose before framing.
    for (let i = 0; i < 10; i++) avatar.update(1 / 30, IDLE_MOTION);
    this.measure(avatar);
    this.frame();
  }

  /** Measures the avatar's bounding sphere (including tall hats, balloons, wings...). */
  private measure(avatar: MonsterAvatar | null = this.avatar): void {
    if (!avatar) return;
    // Only VISIBLE parts count (the hidden rescue bubble and spare mouths must not inflate the frame).
    const box = new THREE.Box3();
    const part = new THREE.Box3();
    avatar.root.updateWorldMatrix(true, true);
    avatar.root.traverseVisible((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      part.copy(mesh.geometry.boundingBox!).applyMatrix4(mesh.matrixWorld);
      box.union(part);
    });
    if (box.isEmpty()) return;
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    // Keep the feet near the bottom: frame from the ground up even if a hat makes the box tall.
    this.focus.set(0, Math.max(sphere.center.y, 0.45), 0);
    this.focusRadius = Math.max(0.6, sphere.radius);
  }

  /**
   * Places the camera so the bounding sphere fits the narrower of the
   * vertical / horizontal field of view: distance = r / sin(fov/2).
   */
  private frame(): void {
    const verticalHalf = THREE.MathUtils.degToRad(FOV / 2);
    const horizontalHalf = Math.atan(Math.tan(verticalHalf) * this.camera.aspect);
    const half = Math.min(verticalHalf, horizontalHalf);
    const distance = (this.focusRadius * FRAME_MARGIN) / Math.sin(half);
    // Slightly above, looking a touch down: the cute "looking up at you" angle.
    this.camera.position.set(0, this.focus.y + distance * 0.12, distance);
    this.camera.lookAt(this.focus);
    this.camera.updateProjectionMatrix();
  }

  private tick(dt: number): void {
    this.resize();
    this.turntable.rotation.y += this.options.autoRotateSpeed * dt;
    if (this.avatar) {
      this.flourishTimer -= dt;
      if (this.flourishTimer <= 0) {
        this.flourishTimer = FLOURISH_INTERVAL;
        this.avatar.showExpression('happy', 0.9);
        this.avatar.onJump(0.25);
      }
      this.avatar.update(dt, IDLE_MOTION);
    }
    this.render();
  }

  private render(): void {
    this.renderer.render(this.scene, this.camera);
  }
}
