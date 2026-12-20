/**
 * Reusable decoration for platform skins: the gameplay "tells" every biome
 * needs (travel chevrons, cracks, warning drips, checkpoint glow) and a cute
 * face for props that deserve personality (mushrooms, clouds, cones...).
 *
 * All parts follow the platform convention: top surface at local y = 0,
 * centred on x = 0, front face towards +z. Materials are created through the
 * builder so each platform instance owns (and fades) its own.
 */
import * as THREE from 'three';
import type { ModelBuilder } from '../../render/ModelBuilder';
import { roundedSlab } from '../../render/geometry';

/** Shadow flags for small decorative bits: they don't need to cast shadows. */
export const NO_CAST = { cast: false } as const;
/** Shadow flags for background props: neither cast nor receive (cheaper). */
export const NO_SHADOW = { cast: false, receive: false } as const;

/**
 * Moving-platform tell: two glowing arrowheads on the front face pointing
 * outwards, the same language as the default skin so players learn it once.
 */
export function addChevrons(b: ModelBuilder, width: number, y: number, z: number, colour = 0xffffff): void {
  const material = b.toon(colour, { emissive: colour, emissiveIntensity: 0.35 });
  const geometry = new THREE.ConeGeometry(0.11, 0.24, 3);
  for (const side of [-1, 1]) {
    const cone = b.mesh(side < 0 ? geometry : geometry.clone(), material, b.root, NO_CAST);
    cone.rotation.z = -side * (Math.PI / 2);
    cone.position.set(side * (width / 2 - 0.3), y, z);
  }
}

/** Crumbling tell: zig-zag cracks on the front face. `rand` gives [0,1). */
export function addCracks(b: ModelBuilder, width: number, y: number, z: number, colour: number, rand: () => number): void {
  const material = b.toon(colour);
  const count = Math.max(2, Math.round(width * 1.1));
  const geometry = new THREE.BoxGeometry(0.05, 0.26, 0.03);
  for (let i = 0; i < count; i++) {
    // Each crack is two short segments at opposing angles: a little lightning zig-zag.
    const x = (i / (count - 1) - 0.5) * (width - 0.7) + (rand() - 0.5) * 0.2;
    const lean = 0.4 + rand() * 0.3;
    for (const [dy, angle] of [
      [0.08, lean],
      [-0.1, -lean],
    ] as const) {
      const crack = b.mesh(geometry.clone(), material, b.root, NO_CAST);
      crack.position.set(x + angle * 0.08, y + dy, z);
      crack.rotation.z = angle;
    }
  }
  geometry.dispose();
}

/** Falling tell: rounded drops hanging under the platform ("won't hold for long"). */
export function addDrips(b: ModelBuilder, width: number, bottomY: number, colour: number, options: { emissive?: boolean; z?: number } = {}): void {
  const material = b.toon(colour, options.emissive ? { emissive: colour, emissiveIntensity: 0.25 } : {});
  const geometry = new THREE.SphereGeometry(0.11, 10, 8);
  const count = Math.max(2, Math.floor(width / 0.75));
  for (let i = 0; i < count; i++) {
    const drip = b.mesh(i === 0 ? geometry : geometry.clone(), material, b.root, NO_CAST);
    // Alternate lengths so the row looks organic rather than stamped.
    const stretch = i % 2 === 0 ? 1.7 : 1.25;
    drip.scale.set(0.9, stretch, 0.9);
    drip.position.set((i / (count - 1) - 0.5) * (width - 0.6), bottomY - 0.06 * stretch, options.z ?? 0.25);
  }
}

/** Checkpoint tell: a warm glowing strip on the front face. */
export function addGlowStrip(b: ModelBuilder, width: number, y: number, z: number, colour = 0xfff6b8): THREE.Mesh {
  const glow = b.toon(colour, { emissive: 0xffe680, emissiveIntensity: 0.9 });
  const strip = b.mesh(roundedSlab(width, 0.09, 0.06, 0.03), glow, b.root, NO_CAST);
  strip.position.set(0, y, z);
  return strip;
}

/** Options for `addCuteFace`. */
export interface FaceOptions {
  /** Centre of the face (local to `parent`). */
  x: number;
  y: number;
  z: number;
  /** Overall size multiplier (1 ≈ a face 0.4 m wide). */
  scale?: number;
  /** Closed, happy "u u" eyes (sleepy/content) instead of round dots. */
  sleepy?: boolean;
  eyeColour?: number;
  blushColour?: number;
  /** Draw a little smile. Default true. */
  smile?: boolean;
}

/**
 * A tiny kawaii face: two eyes (dots with a sparkle, or closed arcs), pink
 * blush ovals and a small smile. Built flat-ish facing +z. Returns the face
 * group so callers can animate it (or flag it keepSeparate).
 */
export function addCuteFace(b: ModelBuilder, parent: THREE.Object3D, options: FaceOptions): THREE.Group {
  const s = options.scale ?? 1;
  const face = b.group(parent, 'face');
  face.position.set(options.x, options.y, options.z);
  face.scale.setScalar(s);
  const eye = b.toon(options.eyeColour ?? 0x4a3550);
  for (const side of [-1, 1]) {
    if (options.sleepy) {
      // Half a torus reads as a closed, smiling eye.
      const arc = b.mesh(new THREE.TorusGeometry(0.06, 0.018, 6, 12, Math.PI), eye, face, NO_CAST);
      arc.rotation.z = Math.PI;
      arc.position.set(side * 0.13, 0.04, 0);
    } else {
      const dot = b.mesh(new THREE.SphereGeometry(0.05, 10, 8), eye, face, NO_CAST);
      dot.scale.set(1, 1.25, 0.6);
      dot.position.set(side * 0.13, 0.03, 0);
      const sparkle = b.mesh(new THREE.SphereGeometry(0.017, 6, 4), b.toon(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.6 }), face, NO_CAST);
      sparkle.position.set(side * 0.13 + 0.018, 0.06, 0.03);
    }
    const blush = b.mesh(new THREE.CircleGeometry(0.05, 12), b.toon(options.blushColour ?? 0xff9fb8, { transparent: true, opacity: 0.75 }), face, NO_CAST);
    blush.scale.set(1.3, 0.75, 1);
    blush.position.set(side * 0.22, -0.04, 0.005);
  }
  if (options.smile ?? true) {
    const smile = b.mesh(new THREE.TorusGeometry(0.045, 0.014, 6, 10, Math.PI), eye, face, NO_CAST);
    smile.rotation.z = Math.PI;
    smile.position.set(0, -0.04, 0);
  }
  return face;
}
