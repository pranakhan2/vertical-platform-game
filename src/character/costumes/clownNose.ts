/**
 * Clown Nose (face slot) — a shiny red ball nose that boings on landings.
 */
import * as THREE from 'three';
import { faceSurfaceZ } from './shared';
import { Spring } from '../springs';
import type { CostumeDefinition } from '../types';

/** Nose radius (m). */
const NOSE_RADIUS = 0.056;

/** A squeaky red nose. */
export const clownNose: CostumeDefinition = {
  id: 'clown-nose',
  slot: 'face',
  displayName: 'Clown Nose',
  description: 'Honk honk. Very serious climbing gear.',
  priceCoins: 220,
  build(ctx) {
    const { builder: b, anchors, face } = ctx;
    // Halfway between the eyes and the mouth.
    const y = face.mouth.y * 0.5;
    const nose = b.group(anchors.face, 'clown-nose');
    nose.position.set(0, y, faceSurfaceZ(ctx, 0, y) + NOSE_RADIUS * 0.55);
    b.mesh(new THREE.SphereGeometry(NOSE_RADIUS, 18, 14), b.toon(0xff3b4a), nose, { cast: false });
    const shine = b.mesh(new THREE.SphereGeometry(0.013, 8, 6), b.toon(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.6 }), nose, {
      cast: false,
    });
    shine.position.set(-0.017, 0.02, NOSE_RADIUS * 0.82);
    // Boing: the nose's scale follows the body's squash velocity on a wobbly spring.
    const boing = new Spring(260, 9);
    return {
      update(dt, motion) {
        boing.velocity += -(motion.squashVelocity ?? 0) * dt * 6;
        const s = 1 + Math.max(-0.3, Math.min(0.3, boing.step(0, dt)));
        nose.scale.set(1 / Math.sqrt(s), s, 1 / Math.sqrt(s));
      },
    };
  },
};
