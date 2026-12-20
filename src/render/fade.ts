/**
 * Fading whole object hierarchies in and out.
 *
 * Used for biome cross-fades and blinking/respawning platforms. Each material
 * remembers its authored opacity/transparency the first time it is faded, so
 * fading back to 1 restores the original look exactly.
 */
import * as THREE from 'three';

interface FadeMemory {
  baseOpacity: number;
  baseTransparent: boolean;
  baseDepthWrite: boolean;
}

const MEMORY_KEY = '__fadeMemory';

function remember(material: THREE.Material): FadeMemory {
  const data = material.userData as Record<string, FadeMemory | undefined>;
  let memory = data[MEMORY_KEY];
  if (!memory) {
    memory = { baseOpacity: material.opacity, baseTransparent: material.transparent, baseDepthWrite: material.depthWrite };
    data[MEMORY_KEY] = memory;
  }
  return memory;
}

/**
 * Multiplies every material's authored opacity under `root` by `presence`
 * (0..1) and hides the hierarchy entirely at 0.
 *
 * Note: materials shared between objects fade together, which is what we want
 * for per-biome/per-skin material sets.
 */
export function setGroupOpacity(root: THREE.Object3D, presence: number): void {
  root.visible = presence > 0.001;
  if (!root.visible) return;
  root.traverse((node) => {
    const material = (node as { material?: THREE.Material | THREE.Material[] }).material;
    if (!material) return;
    for (const m of Array.isArray(material) ? material : [material]) {
      const memory = remember(m);
      const fading = presence < 0.999;
      const transparent = memory.baseTransparent || fading;
      if (m.transparent !== transparent) {
        m.transparent = transparent;
        m.needsUpdate = true;
      }
      m.opacity = memory.baseOpacity * presence;
      // While fading, skip depth writes so overlapping parts don't punch holes.
      m.depthWrite = fading ? false : memory.baseDepthWrite;
    }
  });
}
