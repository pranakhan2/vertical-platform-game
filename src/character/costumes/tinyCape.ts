/**
 * Tiny Cape (back slot) — a little hero cape that flutters with movement.
 * Demonstrates a costume with its own animation (`CostumeAnimator`).
 */
import * as THREE from 'three';
import { clamp, damp } from '../../core/math';
import type { CostumeDefinition } from '../types';

export const tinyCape: CostumeDefinition = {
  id: 'tiny-cape',
  slot: 'back',
  displayName: 'Tiny Cape',
  description: 'For heroic leaps.',
  priceCoins: 300,
  build({ builder: b, anchors }) {
    // Hinge at the shoulders; the back anchor's +z points into the body.
    const hinge = b.group(anchors.back, 'tiny-cape');
    hinge.position.set(0, 0.2, 0.02);
    // A curved strip: part of an open cylinder wrapped around the back.
    const geometry = new THREE.CylinderGeometry(0.4, 0.5, 0.62, 20, 4, true, -1.0, 2.0);
    geometry.translate(0, -0.31, 0);
    const cloth = b.mesh(geometry, b.toon(0xff5a6e, { side: THREE.DoubleSide }), hinge);
    // Place the curve so it hugs the back: cylinder centre in front of the hinge.
    cloth.position.z = 0.36;
    cloth.rotation.y = Math.PI;
    const clasp = b.mesh(new THREE.SphereGeometry(0.045, 10, 8), b.toon(0xffd84a), anchors.face);
    clasp.position.set(0, -0.2, -0.02);

    let flutter = 0;
    let time = 0;
    return {
      update(dt, motion) {
        time += dt;
        // Billow backwards when rising/falling fast, ripple a little always.
        const speed = Math.hypot(motion.vx, motion.vy);
        const target = clamp(speed * 0.05, 0, 0.9) + Math.sin(time * 6) * 0.05;
        flutter += (target - flutter) * damp(8, dt);
        hinge.rotation.x = -flutter;
      },
    };
  },
};
