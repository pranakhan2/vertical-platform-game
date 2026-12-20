/**
 * Balloon (back slot) — a heart balloon on a string tied to the back. It
 * floats above one shoulder, trails behind when moving sideways and bobs on
 * a soft spring.
 */
import * as THREE from 'three';
import { heartGeometry } from '../../render/geometry';
import { Spring } from '../springs';
import type { CostumeDefinition } from '../types';

/** String length (m). */
const STRING_LENGTH = 0.72;
/** Rest tilt (rad) of the string away from vertical (toward +x). */
const REST_TILT = -0.32;
/** Drag: tilt per m/s of horizontal speed (balloons trail behind). */
const DRAG_PER_SPEED = 0.05;

/** A floaty heart balloon. */
export const balloon: CostumeDefinition = {
  id: 'balloon',
  slot: 'back',
  displayName: 'Heart Balloon',
  description: 'Not strong enough to lift you. Yet.',
  priceCoins: 200,
  build({ builder: b, anchors, surface, look }) {
    // Tied at the upper back. Uses the body anchor (no mirroring) so +x stays screen-right.
    const tether = b.group(anchors.body, 'balloon');
    const tieY = look.bodyRadiusY * 0.35;
    tether.position.set(0.1, tieY, -surface.frontZ(0.1, tieY) - 0.01);
    tether.rotation.z = REST_TILT;
    const string = b.mesh(new THREE.CylinderGeometry(0.004, 0.004, STRING_LENGTH, 4), b.toon(0xffffff), tether, { cast: false });
    string.position.y = STRING_LENGTH / 2;
    const rubber = b.toon(0xff5f8f, { emissive: 0xff5f8f, emissiveIntensity: 0.12 });
    const heart = b.mesh(heartGeometry(0.42, 0.14), rubber, tether);
    heart.position.y = STRING_LENGTH + 0.16;
    const knot = b.mesh(new THREE.ConeGeometry(0.025, 0.04, 8), rubber, tether);
    knot.position.y = STRING_LENGTH - 0.07;
    const shine = b.mesh(new THREE.SphereGeometry(0.03, 8, 6), b.toon(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.6 }), tether, {
      cast: false,
    });
    shine.scale.set(1, 1.6, 0.5);
    shine.position.set(-0.08, STRING_LENGTH + 0.22, 0.1);

    // Soft, slow springs: a balloon is all air resistance and buoyancy.
    const sway = new Spring(18, 2.6);
    const bob = new Spring(30, 3);
    let lastVy = 0;
    let time = 0;
    return {
      update(dt, motion) {
        time += dt;
        const drag = Math.max(-0.6, Math.min(0.6, motion.vx * DRAG_PER_SPEED));
        tether.rotation.z = REST_TILT + drag + sway.step(Math.sin(time * 1.3) * 0.06, dt);
        // Vertical speed changes stretch the string-and-balloon a touch (it lags, then catches up).
        bob.velocity -= (motion.vy - lastVy) * 0.02;
        lastVy = motion.vy;
        heart.position.y = STRING_LENGTH + 0.16 + bob.step(0, dt) * 0.4;
        heart.rotation.z = Math.sin(time * 1.1) * 0.12;
      },
    };
  },
};
