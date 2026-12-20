/**
 * Beanie (head slot) — a knitted cap that hugs the top of ANY body shape
 * (built from the body surface), with a ribbed rim and a bouncy pompom.
 */
import * as THREE from 'three';
import { jiggleAnimator } from '../springs';
import type { CostumeDefinition } from '../types';

/** How far down the head the beanie reaches (fraction of the body half-height above the centre). */
const COVER_FROM = 0.5;

/** A cosy knitted hat. */
export const beanie: CostumeDefinition = {
  id: 'beanie',
  slot: 'head',
  displayName: 'Cosy Beanie',
  description: 'Warm ears for windy summits.',
  priceCoins: 90,
  build({ builder: b, anchors, surface, look }) {
    const { phi } = surface.anglesAt(0, look.bodyRadiusY * COVER_FROM);
    const knit = b.toon(0x6fb8ff);
    b.mesh(surface.bandGeometry({ phiMin: phi, phiMax: Math.PI / 2, offset: 0.028, segmentsAround: 40, segmentsUp: 8 }), knit, anchors.body);
    // Ribbed rim: a thicker band around the edge.
    const rib = b.toon(0xfff3e0);
    b.mesh(surface.bandGeometry({ phiMin: phi - 0.06, phiMax: phi + 0.12, offset: 0.045, segmentsAround: 40, segmentsUp: 3 }), rib, anchors.body);
    // Knit lines: a few thin vertical ridges.
    const ridge = b.toon(0x5aa3ee);
    for (let i = 0; i < 8; i++) {
      const theta = (i / 8) * Math.PI * 2;
      b.mesh(
        surface.bandGeometry({ phiMin: phi + 0.14, phiMax: 1.45, thetaMin: theta - 0.02, thetaMax: theta + 0.02, offset: 0.031, segmentsAround: 1, segmentsUp: 6 }),
        ridge,
        anchors.body,
        { cast: false },
      );
    }
    const pomPivot = b.group(anchors.head, 'pompom');
    pomPivot.position.y = 0.03;
    const pompom = b.mesh(new THREE.IcosahedronGeometry(0.085, 1), rib, pomPivot);
    pompom.position.y = 0.06;
    return jiggleAnimator(pomPivot, 0, { stiffness: 90, damping: 4, gain: 0.06, limit: 0.6 });
  },
};
