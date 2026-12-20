/**
 * Rainbow skin (skin slot) — a soft pastel rainbow running from feet to head.
 * Shows the advanced skin path: it swaps the body mesh's material for one
 * that uses per-vertex colours (`ctx.bodyMesh`).
 */
import * as THREE from 'three';
import { recolour } from './shared';
import type { CostumeDefinition } from '../types';

/** Pastel lightness / saturation of the gradient (HSL). */
const SATURATION = 0.75;
const LIGHTNESS = 0.76;
/** Hue span (0..1) from bottom to top: red → violet. */
const HUE_SPAN = 0.8;

/** A pastel rainbow. */
export const rainbowSkin: CostumeDefinition = {
  id: 'rainbow-skin',
  slot: 'skin',
  displayName: 'Rainbow',
  description: 'Every colour at once. Why choose?',
  priceCoins: 900,
  build({ builder: b, materials, bodyMesh, look }) {
    recolour(materials, { ear: 0xc5a8ff, foot: 0xff9ab8, belly: 0xffffff, cheek: 0xff8fb1 });
    materials.body.color.setHSL(0.3, SATURATION, LIGHTNESS); // arms: a mid-rainbow green
    // Colour each body vertex by its height. The body geometry belongs to this rig, so editing it is safe.
    const geometry = bodyMesh.geometry;
    const position = geometry.attributes['position'] as THREE.BufferAttribute;
    const colours = new Float32Array(position.count * 3);
    const colour = new THREE.Color();
    for (let i = 0; i < position.count; i++) {
      // 0 at the bottom, 1 at the top.
      const t = THREE.MathUtils.clamp((position.getY(i) / look.bodyRadiusY + 1) / 2, 0, 1);
      colour.setHSL((1 - t) * 0 + t * HUE_SPAN, SATURATION, LIGHTNESS, THREE.SRGBColorSpace);
      colours.set([colour.r, colour.g, colour.b], i * 3);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    const rainbow = b.toon(0xffffff, look.bodyOpacity < 1 ? { transparent: true, opacity: look.bodyOpacity } : {});
    rainbow.vertexColors = true;
    bodyMesh.material = rainbow;
  },
};
