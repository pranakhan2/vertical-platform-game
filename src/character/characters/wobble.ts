/**
 * Wobble — a translucent jelly cube with a little heart floating inside.
 * Shows off the `cube` body shape and `bodyOpacity`.
 */
import * as THREE from 'three';
import { heartGeometry } from '../../render/geometry';
import type { CharacterDefinition } from '../types';

/** Heart bob amplitude (m) and speed (rad/s). */
const HEART_BOB = 0.025;
const HEART_SPEED = 2.2;

/** The jelly cube monster. */
export const wobble: CharacterDefinition = {
  id: 'wobble',
  displayName: 'Wobble',
  description: 'A jelly cube with a big heart. Literally. You can see it.',
  priceStars: 40,
  look: {
    bodyColor: 0x8fd0ff,
    bellyColor: 0xd8f0ff,
    cheekColor: 0xff8fb8,
    eyeColor: 0x1f3355,
    footColor: 0x62b2ee,
    bodyRadiusX: 0.44,
    bodyRadiusY: 0.4,
    bodyRadiusZ: 0.4,
    bodyShape: 'cube',
    bodyOpacity: 0.7,
    belly: false,
    eyeScale: 1.05,
  },
  decorate({ builder: b, anchors, surface }) {
    // The heart lives inside the jelly, slightly behind the face.
    const heart = b.mesh(heartGeometry(0.24, 0.06), b.toon(0xff6f9c, { emissive: 0xff6f9c, emissiveIntensity: 0.25 }), anchors.body, {
      cast: false,
    });
    heart.position.set(0, -0.19, 0.02);
    // A glossy highlight on the upper-left of the cube.
    const gloss = b.toon(0xffffff, { transparent: true, opacity: 0.55, emissive: 0xffffff, emissiveIntensity: 0.5 });
    const { theta, phi } = surface.anglesAt(-0.22, 0.2);
    b.mesh(surface.patchGeometry({ theta, phi, halfWidth: 0.07, halfHeight: 0.035, rotation: 0.6, offset: 0.006 }), gloss, anchors.body, {
      cast: false,
    });
    const dot = new THREE.SphereGeometry(0.018, 8, 6);
    const shine = b.mesh(dot, gloss, anchors.body, { cast: false });
    shine.position.copy(surface.placement(theta + 0.22, phi - 0.12, 0.006).position);
    let time = 0;
    return {
      update(dt, motion) {
        time += dt;
        // Bob, and lag a little behind the body's squash for a jelly feel.
        heart.position.y = -0.19 + Math.sin(time * HEART_SPEED) * HEART_BOB - motion.squash * 0.15;
        heart.rotation.y = Math.sin(time * HEART_SPEED * 0.5) * 0.4;
        const beat = 1 + Math.max(0, Math.sin(time * 6)) ** 8 * 0.12;
        heart.scale.setScalar(beat);
      },
    };
  },
};
