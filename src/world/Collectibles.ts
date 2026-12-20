/**
 * Coin and Star pickups (GDD §5).
 *
 * `CollectibleVisuals` owns the shared geometry/materials (created once, used
 * by every pickup). `CollectibleEntity` is one live pickup: it spins, bobs,
 * optionally rides along with its platform, and plays a short "pop" when
 * collected before it is removed.
 */
import * as THREE from 'three';
import { glowMaterial, toonMaterial } from '../render/materials';
import { starGeometry } from '../render/geometry';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CollectibleSpec } from './LevelGenerator';
import type { PlatformEntity } from './PlatformEntity';

/** Spin speed (rad/s) of coins and stars. */
const SPIN_SPEED = 2.6;
/** Bob amplitude (m) and speed (rad/s). */
const BOB_AMPLITUDE = 0.07;
const BOB_SPEED = 3;
/** Duration (s) of the collect pop animation. */
const POP_DURATION = 0.28;

/** Adds a uniform vertex colour attribute to a geometry (for single-material multi-colour meshes). */
function withColour(geometry: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const colour = new THREE.Color(hex);
  const count = geometry.attributes['position']!.count;
  const data = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) data.set([colour.r, colour.g, colour.b], i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(data, 3));
  return geometry;
}

/** Shared resources for all pickups. */
export class CollectibleVisuals {
  /**
   * Coin = gold face disc + pale raised rim, merged into one vertex-coloured
   * geometry so each coin is a single draw call.
   */
  readonly coinGeometry = mergeGeometries([
    withColour(new THREE.CylinderGeometry(0.25, 0.25, 0.07, 24).rotateX(Math.PI / 2).toNonIndexed(), 0xffc928),
    withColour(new THREE.TorusGeometry(0.25, 0.045, 8, 24).toNonIndexed(), 0xfff0a0),
  ])!;
  readonly coinMaterial = toonMaterial(0xffffff, { emissive: 0xffb000, emissiveIntensity: 0.35 });
  readonly starGeometry = starGeometry(0.38, 0.17, 0.12);
  readonly starMaterial = toonMaterial(0xfff07a, { emissive: 0xffc93c, emissiveIntensity: 0.6 });
  readonly starGlow = glowMaterial(0xfff2a8, 0.85);

  constructor() {
    // The coin's colours live in its vertex colours (see coinGeometry).
    this.coinMaterial.vertexColors = true;
  }

  /** Builds the mesh hierarchy for one pickup. */
  build(kind: CollectibleSpec['kind']): THREE.Object3D {
    const group = new THREE.Group();
    if (kind === 'coin') {
      // No shadow / glow sprite for coins: there are many on screen, so keep them to one draw call.
      group.add(new THREE.Mesh(this.coinGeometry, this.coinMaterial));
    } else {
      const star = new THREE.Mesh(this.starGeometry, this.starMaterial);
      star.castShadow = true;
      group.add(star);
      const glow = new THREE.Sprite(this.starGlow);
      glow.scale.setScalar(2.0);
      group.add(glow);
    }
    return group;
  }

  dispose(): void {
    this.coinGeometry.dispose();
    this.coinMaterial.dispose();
    this.starGeometry.dispose();
    this.starMaterial.dispose();
    this.starGlow.dispose();
  }
}

/** One pickup in the world. */
export class CollectibleEntity {
  readonly object: THREE.Object3D;
  collected = false;
  /** True once the pop animation finished and it can be removed. */
  finished = false;
  private time: number;
  private popTime = 0;

  constructor(
    readonly spec: CollectibleSpec,
    visuals: CollectibleVisuals,
    parent: THREE.Object3D,
    private host: PlatformEntity | null,
  ) {
    this.object = visuals.build(spec.kind);
    // Desynchronise neighbours' bobbing.
    this.time = spec.id * 0.7;
    parent.add(this.object);
    this.update(0);
  }

  /** Current world position of the pickup's centre. */
  get x(): number {
    return this.host ? this.host.x + this.spec.x : this.spec.x;
  }
  get y(): number {
    return this.host ? this.host.y + this.spec.y : this.spec.y;
  }

  /** Re-attaches to (or detaches from) the platform entity it rides on. */
  setHost(host: PlatformEntity | null): void {
    this.host = host;
  }

  /** Starts the pop animation. */
  collect(): void {
    this.collected = true;
    this.popTime = 0;
  }

  update(dt: number): void {
    this.time += dt;
    const spin = this.spec.kind === 'coin' ? SPIN_SPEED : SPIN_SPEED * 0.5;
    this.object.rotation.y = this.time * spin;
    const bob = Math.sin(this.time * BOB_SPEED) * BOB_AMPLITUDE;
    this.object.position.set(this.x, this.y + bob, 0);
    if (this.collected) {
      this.popTime += dt;
      const t = Math.min(1, this.popTime / POP_DURATION);
      // Grow and rise a little, then vanish.
      this.object.scale.setScalar(1 + t * 0.8);
      this.object.position.y += t * 0.6;
      this.object.visible = t < 1;
      if (t >= 1) this.finished = true;
    }
  }

  dispose(): void {
    // Geometry/materials are shared (CollectibleVisuals); just detach.
    this.object.removeFromParent();
  }
}
