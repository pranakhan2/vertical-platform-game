/**
 * Tiny Cape (back slot) — a little hero cape that wraps the back of ANY body
 * (built from the body surface) and billows with movement. Gold clasps at
 * the front corners keep it visible from the side-on camera.
 */
import * as THREE from 'three';
import { clamp, damp } from '../../core/math';
import type { CostumeDefinition } from '../types';

/** Angular half-width of the cape around the back (rad): a bit past the sides. */
const WRAP = 1.72;
/** Top and bottom elevation of the cape. */
const TOP_PHI = 0.55;
const BOTTOM_PHI = -0.9;

/** A tiny hero cape. */
export const tinyCape: CostumeDefinition = {
  id: 'tiny-cape',
  slot: 'back',
  displayName: 'Tiny Cape',
  description: 'For heroic leaps.',
  priceCoins: 300,
  build({ builder: b, anchors, surface }) {
    // Hinge along the shoulders at the back; the cloth is built in body
    // coordinates and offset so it hangs from the hinge.
    const top = surface.point(Math.PI, TOP_PHI);
    const hinge = b.group(anchors.body, 'tiny-cape');
    hinge.position.set(0, top.y, top.z);
    const geometry = surface.bandGeometry({
      phiMin: BOTTOM_PHI,
      phiMax: TOP_PHI,
      thetaMin: Math.PI - WRAP,
      thetaMax: Math.PI + WRAP,
      offset: 0.03,
      segmentsAround: 28,
      segmentsUp: 8,
    });
    const cloth = b.mesh(geometry, b.toon(0xff5a6e, { side: THREE.DoubleSide }), hinge);
    cloth.position.set(0, -top.y, -top.z);
    const gold = b.toon(0xffd84a);
    const clasp = new THREE.SphereGeometry(0.035, 10, 8);
    for (const side of [-1, 1]) {
      const c = b.mesh(clasp, gold, hinge, { cast: false });
      c.position.copy(surface.placement(Math.PI + side * WRAP, TOP_PHI - 0.05, 0.04).position).sub(hinge.position);
    }

    let flutter = 0;
    let time = 0;
    return {
      update(dt, motion) {
        time += dt;
        // Billow backwards when moving fast, ripple a little always.
        const speed = Math.hypot(motion.vx, motion.vy);
        const target = clamp(speed * 0.04, 0, 0.7) + Math.sin(time * 6) * 0.04;
        flutter += (target - flutter) * damp(8, dt);
        // +x rotation swings the hanging cloth away from the back (−z).
        hinge.rotation.x = flutter;
      },
    };
  },
};
