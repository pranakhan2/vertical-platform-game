/**
 * Soft markers at the left/right edges of the play column.
 *
 * On wide screens the biome background fills the sides, so players need a
 * hint of where the screen wrap happens. Two glowing, gently shimmering
 * strips sit just outside the column edges, and the area beyond is veiled
 * very lightly. On portrait phones the edges coincide with the screen edges,
 * so the strips are simply off-screen.
 */
import * as THREE from 'three';
import { WORLD } from '../config/tuning';

/** Width (m) of the bright strip and of the veil beyond it. */
const STRIP_WIDTH = 0.9;
const VEIL_WIDTH = 60;

/** A horizontal alpha gradient texture: opaque at u=0, transparent at u=1. */
function fadeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 1;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createLinearGradient(0, 0, 64, 0);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 1);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class ColumnFrame {
  readonly object = new THREE.Group();
  private readonly texture = fadeTexture();
  private readonly stripMaterial: THREE.MeshBasicMaterial;
  private readonly veilMaterial: THREE.MeshBasicMaterial;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private time = 0;

  constructor() {
    this.object.name = 'column-frame';
    this.stripMaterial = new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, opacity: 0.4, depthWrite: false, fog: false });
    this.veilMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, depthWrite: false, fog: false });
    const half = WORLD.COLUMN_WIDTH / 2;
    for (const side of [-1, 1]) {
      const stripGeometry = new THREE.PlaneGeometry(STRIP_WIDTH, 200);
      // Flip UVs on the left so the bright side always faces the column.
      if (side < 0) {
        const uv = stripGeometry.attributes['uv'] as THREE.BufferAttribute;
        for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
      }
      const strip = new THREE.Mesh(stripGeometry, this.stripMaterial);
      strip.position.set(side * (half + STRIP_WIDTH / 2), 0, 1.2);
      const veilGeometry = new THREE.PlaneGeometry(VEIL_WIDTH, 200);
      const veil = new THREE.Mesh(veilGeometry, this.veilMaterial);
      veil.position.set(side * (half + VEIL_WIDTH / 2), 0, 1.1);
      strip.renderOrder = veil.renderOrder = 25;
      this.geometries.push(stripGeometry, veilGeometry);
      this.object.add(veil, strip);
    }
  }

  /** Follows the camera vertically and shimmers. */
  update(dt: number, cameraY: number): void {
    this.time += dt;
    this.object.position.y = cameraY;
    this.stripMaterial.opacity = 0.32 + 0.08 * Math.sin(this.time * 2);
  }

  dispose(): void {
    this.texture.dispose();
    this.stripMaterial.dispose();
    this.veilMaterial.dispose();
    for (const g of this.geometries) g.dispose();
    this.object.removeFromParent();
  }
}
