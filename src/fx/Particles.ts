/**
 * Pooled particle system for "juice" (GDD §11): landing dust, Perfect
 * sparkles, coin glints, bubble pops, checkpoint confetti, crumbs, plus the
 * biome's ambient particles.
 *
 * One `THREE.Points` draw call renders everything. Particles live in fixed
 * typed arrays (no per-particle allocations), so bursts are free of GC churn.
 * Each particle is a soft round sprite drawn by a tiny custom shader.
 */
import * as THREE from 'three';
import type { AmbientParticleConfig } from '../biomes/types';

/** Maximum simultaneous burst particles. */
const CAPACITY = 600;
/** Maximum ambient particles. */
const AMBIENT_CAPACITY = 100;

/** A named burst recipe. */
export interface BurstPreset {
  count: number;
  colours: readonly number[];
  /** Initial speed range (m/s). */
  speed: readonly [number, number];
  /** Emission direction: 'up' (upper half), 'ring' (sideways along the ground), 'all'. */
  direction: 'up' | 'ring' | 'all';
  /** Size range (m). */
  size: readonly [number, number];
  /** Lifetime range (s). */
  life: readonly [number, number];
  /** Gravity (m/s², positive pulls down). */
  gravity: number;
  /** Velocity damping per second (0 = none). */
  drag: number;
}

/** Built-in burst recipes. */
export const BURSTS = {
  land: { count: 10, colours: [0xffffff, 0xfff3dc], speed: [1.2, 2.6], direction: 'ring', size: [0.12, 0.22], life: [0.3, 0.55], gravity: 2, drag: 3 },
  perfect: { count: 26, colours: [0xffe066, 0xfff7c2, 0xff9ec4, 0xffffff], speed: [2.5, 5.5], direction: 'up', size: [0.1, 0.2], life: [0.5, 0.9], gravity: 6, drag: 1.5 },
  coin: { count: 9, colours: [0xffe066, 0xfff7c2], speed: [1.5, 3], direction: 'all', size: [0.08, 0.15], life: [0.25, 0.45], gravity: 0, drag: 4 },
  star: { count: 30, colours: [0xfff07a, 0xffffff, 0xffc93c], speed: [2, 5], direction: 'all', size: [0.12, 0.24], life: [0.5, 0.9], gravity: 1, drag: 2 },
  bubblePop: { count: 22, colours: [0xd6f3ff, 0xffffff, 0xbfe9ff], speed: [2, 4.5], direction: 'all', size: [0.1, 0.2], life: [0.35, 0.6], gravity: 0, drag: 3 },
  confetti: { count: 40, colours: [0xff7eb6, 0xffe066, 0x7fe3d6, 0xb59cff, 0xffffff], speed: [3, 7], direction: 'up', size: [0.1, 0.18], life: [0.8, 1.4], gravity: 7, drag: 1.2 },
  crumbs: { count: 14, colours: [0xe8c39e, 0xd2a77a, 0xf6dcc0], speed: [1, 3], direction: 'all', size: [0.1, 0.2], life: [0.5, 0.9], gravity: 12, drag: 0.5 },
  jumpPuff: { count: 6, colours: [0xffffff], speed: [0.6, 1.6], direction: 'ring', size: [0.1, 0.18], life: [0.25, 0.4], gravity: 0, drag: 4 },
} as const satisfies Record<string, BurstPreset>;

export type BurstName = keyof typeof BURSTS;

const vertexShader = /* glsl */ `
  attribute float size;
  attribute float alpha;
  attribute vec3 tint;
  varying float vAlpha;
  varying vec3 vTint;
  uniform float uScale;
  void main() {
    vAlpha = alpha;
    vTint = tint;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    // Perspective size attenuation: world size → pixels.
    gl_PointSize = size * uScale / -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;

const fragmentShader = /* glsl */ `
  varying float vAlpha;
  varying vec3 vTint;
  void main() {
    // Soft round sprite: bright core, smooth edge.
    float d = length(gl_PointCoord - 0.5) * 2.0;
    float a = smoothstep(1.0, 0.55, d) * vAlpha;
    if (a < 0.01) discard;
    gl_FragColor = vec4(vTint, a);
    #include <colorspace_fragment>
  }
`;

export class Particles {
  readonly object: THREE.Points;
  private readonly total = CAPACITY + AMBIENT_CAPACITY;
  private readonly position = new Float32Array(this.total * 3);
  private readonly velocity = new Float32Array(this.total * 3);
  private readonly tint = new Float32Array(this.total * 3);
  private readonly size = new Float32Array(this.total);
  private readonly baseSize = new Float32Array(this.total);
  private readonly alpha = new Float32Array(this.total);
  private readonly life = new Float32Array(this.total);
  private readonly maxLife = new Float32Array(this.total);
  private readonly gravity = new Float32Array(this.total);
  private readonly drag = new Float32Array(this.total);
  private next = 0;
  private ambient: AmbientParticleConfig | null = null;
  private ambientTime = 0;
  private readonly material: THREE.ShaderMaterial;
  private readonly geometry = new THREE.BufferGeometry();
  private readonly colour = new THREE.Color();

  constructor() {
    const g = this.geometry;
    g.setAttribute('position', new THREE.BufferAttribute(this.position, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('tint', new THREE.BufferAttribute(this.tint, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: { uScale: { value: 800 } },
      transparent: true,
      depthWrite: false,
    });
    this.object = new THREE.Points(g, this.material);
    this.object.frustumCulled = false; // particles span the whole view; skip bounds maths
    this.object.renderOrder = 20;
  }

  /**
   * Pixel scale for size attenuation: viewport height / (2·tan(fov/2)).
   * Call on resize.
   */
  setViewport(heightPx: number, fovDegrees: number): void {
    this.material.uniforms['uScale']!.value = heightPx / (2 * Math.tan((fovDegrees * Math.PI) / 360));
  }

  /** Emits a burst at a world position. */
  burst(name: BurstName, x: number, y: number, z = 0.4, scale = 1): void {
    const preset: BurstPreset = BURSTS[name];
    const count = Math.round(preset.count * scale);
    for (let n = 0; n < count; n++) {
      const i = this.next;
      this.next = (this.next + 1) % CAPACITY;
      const speed = preset.speed[0] + Math.random() * (preset.speed[1] - preset.speed[0]);
      let angle: number;
      if (preset.direction === 'up') angle = Math.PI * (0.1 + Math.random() * 0.8);
      else if (preset.direction === 'ring') angle = Math.random() < 0.5 ? Math.random() * 0.5 : Math.PI - Math.random() * 0.5;
      else angle = Math.random() * Math.PI * 2;
      this.position.set([x, y, z + (Math.random() - 0.5) * 0.4], i * 3);
      this.velocity.set([Math.cos(angle) * speed, Math.sin(angle) * speed, (Math.random() - 0.5) * speed * 0.5], i * 3);
      this.colour.setHex(preset.colours[Math.floor(Math.random() * preset.colours.length)]!);
      this.tint.set([this.colour.r, this.colour.g, this.colour.b], i * 3);
      this.baseSize[i] = preset.size[0] + Math.random() * (preset.size[1] - preset.size[0]);
      this.maxLife[i] = this.life[i] = preset.life[0] + Math.random() * (preset.life[1] - preset.life[0]);
      this.gravity[i] = preset.gravity;
      this.drag[i] = preset.drag;
    }
  }

  /** Sets (or clears) the biome's ambient particles. */
  setAmbient(config: AmbientParticleConfig | null): void {
    this.ambient = config;
    for (let i = CAPACITY; i < this.total; i++) this.life[i] = 0;
  }

  /**
   * Advances all particles. Ambient particles are kept within the view box
   * around the camera so they look infinite.
   */
  update(dt: number, cameraX: number, cameraY: number, viewWidth: number, viewHeight: number): void {
    for (let i = 0; i < CAPACITY; i++) {
      if (this.life[i]! <= 0) {
        this.alpha[i] = 0;
        continue;
      }
      this.life[i]! -= dt;
      const p = i * 3;
      const dragFactor = Math.max(0, 1 - this.drag[i]! * dt);
      this.velocity[p]! *= dragFactor;
      this.velocity[p + 1] = this.velocity[p + 1]! * dragFactor - this.gravity[i]! * dt;
      this.velocity[p + 2]! *= dragFactor;
      this.position[p]! += this.velocity[p]! * dt;
      this.position[p + 1]! += this.velocity[p + 1]! * dt;
      this.position[p + 2]! += this.velocity[p + 2]! * dt;
      const t = Math.max(0, this.life[i]! / this.maxLife[i]!);
      this.alpha[i] = Math.min(1, t * 2.5);
      // Pop in, then shrink out.
      this.size[i] = this.baseSize[i]! * (t > 0.85 ? (1 - t) / 0.15 : 0.4 + 0.6 * t);
    }
    this.updateAmbient(dt, cameraX, cameraY, viewWidth, viewHeight);
    for (const name of ['position', 'tint', 'size', 'alpha']) {
      (this.geometry.attributes[name] as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  private updateAmbient(dt: number, cameraX: number, cameraY: number, viewWidth: number, viewHeight: number): void {
    const config = this.ambient;
    this.ambientTime += dt;
    const count = config ? Math.min(AMBIENT_CAPACITY, config.count) : 0;
    const halfW = viewWidth / 2 + 1;
    const halfH = viewHeight / 2 + 1;
    for (let k = 0; k < AMBIENT_CAPACITY; k++) {
      const i = CAPACITY + k;
      if (!config || k >= count) {
        this.alpha[i] = 0;
        continue;
      }
      const p = i * 3;
      const outside =
        this.life[i]! <= 0 ||
        Math.abs(this.position[p]! - cameraX) > halfW ||
        Math.abs(this.position[p + 1]! - cameraY) > halfH;
      if (outside) {
        // (Re)spawn anywhere in view the first time, otherwise at the edge it drifts in from.
        const fresh = this.life[i]! <= 0;
        this.life[i] = 1;
        const edgeY = config.verticalSpeed >= 0 ? cameraY - halfH : cameraY + halfH;
        this.position.set(
          [cameraX + (Math.random() * 2 - 1) * halfW, fresh ? cameraY + (Math.random() * 2 - 1) * halfH : edgeY, -2 - Math.random() * 6],
          p,
        );
        this.colour.setHex(config.color);
        this.tint.set([this.colour.r, this.colour.g, this.colour.b], p);
        this.baseSize[i] = config.size * (0.6 + Math.random() * 0.8);
        this.velocity[p] = Math.random() * Math.PI * 2; // reused as sway phase
      }
      this.position[p + 1]! += config.verticalSpeed * dt;
      this.position[p]! += Math.cos(this.ambientTime * 0.8 + this.velocity[p]!) * config.sway * dt;
      this.size[i] = this.baseSize[i]!;
      this.alpha[i] = config.opacity * (0.6 + 0.4 * Math.sin(this.ambientTime * 2 + this.velocity[p]!));
    }
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.object.removeFromParent();
  }
}
