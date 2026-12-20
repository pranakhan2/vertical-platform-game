/**
 * Golden skin (skin slot) — the legendary finish: warm glowing gold with
 * glints that flash across the body.
 */
import * as THREE from 'three';
import { Rng } from '../../core/Rng';
import { alignToNormal } from '../BodySurface';
import { sparkleGeometry, twinkle } from './shared';
import type { CostumeDefinition } from '../types';

/** Fixed seed for glint placement. */
const GLINT_SEED = 24;
/** Number of glints. */
const GLINTS = 10;

/** Solid(ish) gold. */
export const goldenSkin: CostumeDefinition = {
  id: 'golden-skin',
  slot: 'skin',
  displayName: 'Golden',
  description: 'For legends of the tower. Shiny!',
  priceCoins: 1500,
  build({ builder: b, anchors, materials, surface }) {
    // A dim emissive keeps gold "warm" even in the cel-shaded shadow band.
    const tones: Array<[THREE.MeshToonMaterial, number, number]> = [
      [materials.body, 0xffbf1f, 0x7a4a00],
      [materials.ear, 0xf5b82a, 0x5a3800],
      [materials.belly, 0xfff0b0, 0x6a5a20],
      [materials.foot, 0xe0a020, 0x4a2e00],
    ];
    for (const [material, colour, glow] of tones) {
      material.color.setHex(colour);
      material.emissive.setHex(glow);
      material.emissiveIntensity = 0.35;
    }
    // A soft specular sheen on the upper-left, where the key light hits: sells "metal" on a toon shader.
    const sheen = b.toon(0xfff6d0, { transparent: true, opacity: 0.7, emissive: 0xffffff, emissiveIntensity: 0.4 });
    sheen.polygonOffset = true;
    sheen.polygonOffsetFactor = -3;
    b.mesh(surface.patchGeometry({ theta: -0.75, phi: 0.75, halfWidth: 0.09, halfHeight: 0.04, rotation: 0.7, offset: 0.005 }), sheen, anchors.body, {
      cast: false,
    });
    const rng = new Rng(GLINT_SEED);
    const sparkle = sparkleGeometry(1);
    const white = b.toon(0xffffff, { emissive: 0xffffff, emissiveIntensity: 1 });
    const glints: Array<{ mesh: THREE.Mesh; phase: number }> = [];
    for (let i = 0; i < GLINTS; i++) {
      // Mostly on the upper sides, where a highlight would catch the light.
      const theta = rng.range(-2.2, 2.2);
      const phi = rng.range(-0.4, 1.2);
      if (Math.abs(theta) < 0.7 && phi < 0.7) continue;
      const { position, normal } = surface.placement(theta, phi, 0.008);
      const mesh = b.mesh(sparkle, white, anchors.body, { cast: false });
      mesh.position.copy(position);
      alignToNormal(mesh, normal);
      glints.push({ mesh, phase: rng.range(0, Math.PI * 2) });
    }
    let time = 0;
    return {
      update(dt) {
        time += dt;
        for (const glint of glints) {
          glint.mesh.scale.setScalar(0.012 + 0.06 * twinkle(time, glint.phase, 1.7));
          glint.mesh.rotation.z = time * 1.5 + glint.phase;
        }
      },
    };
  },
};
