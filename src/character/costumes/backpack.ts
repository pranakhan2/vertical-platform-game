/**
 * Tiny Backpack (back slot) — a satchel on the back with straps that show
 * on the front of the shoulders, so it reads even from the side-on camera.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { decalMaterial } from './shared';
import type { CostumeDefinition } from '../types';

/** Strap position on the front (fraction of the half-width) and its top/bottom (fraction of the half-height). */
const STRAP_X = 0.68;
const STRAP_TOP = 0.95;
const STRAP_BOTTOM = 0.3;

/** An adventurer's backpack. */
export const backpack: CostumeDefinition = {
  id: 'backpack',
  slot: 'back',
  displayName: 'Tiny Backpack',
  description: 'Snacks for the climb. Mostly snacks.',
  priceCoins: 100,
  build({ builder: b, anchors, surface, look }) {
    const canvas = b.toon(0xff9f5a);
    const trim = b.toon(0xffe0b8);
    // On the back anchor, -z points away from the body.
    const pack = b.group(anchors.back, 'backpack');
    pack.position.set(0, 0.0, -0.1);
    b.mesh(new RoundedBoxGeometry(0.46, 0.44, 0.22, 3, 0.08), canvas, pack);
    const pocket = b.mesh(new RoundedBoxGeometry(0.3, 0.18, 0.08, 2, 0.04), trim, pack);
    pocket.position.set(0, -0.08, -0.12);
    const flap = b.mesh(new RoundedBoxGeometry(0.44, 0.14, 0.24, 2, 0.06), b.toon(0xe8823d), pack);
    flap.position.set(0, 0.17, -0.01);
    const handle = b.mesh(new THREE.TorusGeometry(0.06, 0.014, 6, 14, Math.PI), trim, pack);
    handle.position.set(0, 0.22, 0.02);
    // Straps over the front of the shoulders.
    const strap = decalMaterial(b, 0xe8823d, undefined, 4);
    const top = look.bodyRadiusY * STRAP_TOP;
    const bottom = look.bodyRadiusY * STRAP_BOTTOM;
    for (const side of [-1, 1]) {
      const x = side * surface.halfWidthAt(bottom) * STRAP_X;
      const mid = (top + bottom) / 2;
      const { theta, phi } = surface.anglesAt(x, mid);
      b.mesh(surface.patchGeometry({ theta, phi, halfWidth: 0.026, halfHeight: (top - bottom) / 2, offset: 0.009, rings: 3, segments: 12 }), strap, anchors.body, {
        cast: false,
      });
      const buckle = b.mesh(new THREE.TorusGeometry(0.022, 0.008, 6, 12), b.toon(0xffd84a), anchors.body, { cast: false });
      const place = surface.placement(theta, surface.anglesAt(x, bottom + 0.03).phi, 0.012);
      buckle.position.copy(place.position);
      buckle.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), place.normal);
    }
  },
};
