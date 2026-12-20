/**
 * Shared material helpers for the soft, toon-ish look (GDD §11).
 *
 * Every team (biomes, characters, FX) should build materials through these
 * helpers so the whole game shares one consistent shading style:
 *  - `toonMaterial`  : soft 4-step cel shading that still receives shadows.
 *  - `glowMaterial`  : unlit additive material for halos/sparkles.
 *  - `unlitMaterial` : flat colour, ignores lights (far backgrounds, UI-ish 3D).
 *
 * The gradient texture is created once and shared.
 */
import * as THREE from 'three';

let sharedGradient: THREE.DataTexture | null = null;

/**
 * The cel-shading ramp. Four soft bands rather than two hard ones keeps the
 * look "pastel plush toy" instead of "comic book".
 */
export function toonGradientTexture(): THREE.DataTexture {
  if (sharedGradient) return sharedGradient;
  // Brightness per band (0..255): shadow, mid-shadow, lit, highlight.
  const bands = [150, 195, 232, 255];
  const data = new Uint8Array(bands.length * 4);
  bands.forEach((value, i) => data.set([value, value, value, 255], i * 4));
  sharedGradient = new THREE.DataTexture(data, bands.length, 1, THREE.RGBAFormat);
  // Nearest filtering is what makes the bands discrete.
  sharedGradient.minFilter = THREE.NearestFilter;
  sharedGradient.magFilter = THREE.NearestFilter;
  sharedGradient.generateMipmaps = false;
  sharedGradient.needsUpdate = true;
  return sharedGradient;
}

/** Options for `toonMaterial`. */
export interface ToonOptions {
  /** Self-illumination colour (e.g. glowing checkpoint). */
  emissive?: THREE.ColorRepresentation;
  emissiveIntensity?: number;
  transparent?: boolean;
  opacity?: number;
  side?: THREE.Side;
  /** Disable fog for very distant or UI-like objects. */
  fog?: boolean;
}

/** Soft cel-shaded material. */
export function toonMaterial(color: THREE.ColorRepresentation, options: ToonOptions = {}): THREE.MeshToonMaterial {
  return new THREE.MeshToonMaterial({
    color,
    gradientMap: toonGradientTexture(),
    emissive: options.emissive ?? 0x000000,
    emissiveIntensity: options.emissiveIntensity ?? 1,
    transparent: options.transparent ?? false,
    opacity: options.opacity ?? 1,
    side: options.side ?? THREE.FrontSide,
    fog: options.fog ?? true,
  });
}

/** Flat, unlit colour. Good for silhouettes far in the background. */
export function unlitMaterial(
  color: THREE.ColorRepresentation,
  options: { transparent?: boolean; opacity?: number; fog?: boolean; side?: THREE.Side } = {},
): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color,
    transparent: options.transparent ?? false,
    opacity: options.opacity ?? 1,
    fog: options.fog ?? true,
    side: options.side ?? THREE.FrontSide,
  });
}

/** Additive glow sprite material using the shared soft radial texture. */
export function glowMaterial(color: THREE.ColorRepresentation, opacity = 0.8): THREE.SpriteMaterial {
  return new THREE.SpriteMaterial({
    map: radialGlowTexture(),
    color,
    opacity,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
}

let sharedGlow: THREE.CanvasTexture | null = null;

/** A soft white radial gradient (generated on a canvas, no image assets). */
export function radialGlowTexture(): THREE.CanvasTexture {
  if (sharedGlow) return sharedGlow;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  sharedGlow = new THREE.CanvasTexture(canvas);
  sharedGlow.colorSpace = THREE.SRGBColorSpace;
  return sharedGlow;
}

/**
 * Disposes all geometries and materials under an object. Shared textures from
 * this module are intentionally NOT disposed (they're reused game-wide).
 * Pass `keep` to protect geometries/materials that are shared and cached.
 */
export function disposeObject(root: THREE.Object3D, keep?: Set<unknown>): void {
  root.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (mesh.geometry && !keep?.has(mesh.geometry)) mesh.geometry.dispose();
    const material = (mesh as { material?: THREE.Material | THREE.Material[] }).material;
    if (!material) return;
    for (const m of Array.isArray(material) ? material : [material]) {
      if (!keep?.has(m)) m.dispose();
    }
  });
}

/** Enables shadow casting/receiving on every mesh under `root`. */
export function setShadows(root: THREE.Object3D, cast: boolean, receive: boolean): void {
  root.traverse((node) => {
    if ((node as THREE.Mesh).isMesh) {
      node.castShadow = cast;
      node.receiveShadow = receive;
    }
  });
}
