/**
 * Propeller Cap (head slot) — a four-colour beanie with a propeller that
 * spins lazily on the ground and whirs in the air.
 */
import * as THREE from 'three';
import type { CostumeDefinition } from '../types';

/** Propeller speed (rad/s) when standing and per m/s of airspeed. */
const SPIN_IDLE = 3;
const SPIN_PER_SPEED = 3.5;
/** Cap wedge colours (repeating around the dome). */
const WEDGES = [0xff6b6b, 0xffd84a, 0x5cc8ff, 0x7be08a];

/** A classic propeller beanie. */
export const propellerCap: CostumeDefinition = {
  id: 'propeller-cap',
  slot: 'head',
  displayName: 'Propeller Cap',
  description: 'Does not actually help. Feels like it does.',
  priceCoins: 550,
  build({ builder: b, anchors }) {
    const cap = b.group(anchors.head, 'propeller-cap');
    cap.position.y = -0.05;
    const wedge = (Math.PI * 2) / WEDGES.length;
    WEDGES.forEach((colour, i) => {
      const part = b.mesh(new THREE.SphereGeometry(0.21, 10, 8, i * wedge, wedge, 0, Math.PI / 2), b.toon(colour), cap);
      part.scale.y = 0.62;
    });
    // Visor sticking out the front.
    const visor = b.mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.02, 20, 1, false, -Math.PI / 2, Math.PI), b.toon(0xff6b6b), cap);
    visor.scale.set(0.9, 1, 0.65);
    visor.position.set(0, 0.01, 0.1);
    const stem = b.mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.08, 6), b.toon(0x8a8fa3), cap);
    stem.position.y = 0.16;
    const rotor = b.group(cap, 'rotor');
    rotor.position.y = 0.2;
    const blade = new THREE.SphereGeometry(1, 10, 6);
    for (const side of [-1, 1]) {
      const bladeMesh = b.mesh(blade, b.toon(side > 0 ? 0xffd84a : 0x5cc8ff), rotor);
      bladeMesh.scale.set(0.12, 0.012, 0.035);
      bladeMesh.position.x = side * 0.12;
      bladeMesh.rotation.x = side * 0.25;
    }
    b.mesh(new THREE.SphereGeometry(0.022, 8, 6), b.toon(0xff6b6b), rotor);
    return {
      update(dt, motion) {
        const airspeed = motion.grounded ? 0 : Math.hypot(motion.vx, motion.vy);
        rotor.rotation.y += dt * (SPIN_IDLE + airspeed * SPIN_PER_SPEED + (motion.bubble > 0 ? 10 : 0));
      },
    };
  },
};
