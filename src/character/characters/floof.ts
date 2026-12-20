/**
 * Floof — a fluffy cloud of a monster: pale fur tufts all over (except the
 * face), droopy lavender ears and a pastel tuft on top.
 */
import * as THREE from 'three';
import { Rng } from '../../core/Rng';
import type { CharacterDefinition } from '../types';

/** Fixed seed so every Floof has the same hairdo. */
const TUFT_SEED = 7_1077;
/** Number of fur tufts scattered over the body. */
const TUFT_COUNT = 46;

/** The fluffy monster. */
export const floof: CharacterDefinition = {
  id: 'floof',
  displayName: 'Floof',
  description: 'Mostly fluff. Bounces twice on every landing.',
  priceStars: 20,
  look: {
    bodyColor: 0xffe6f1,
    bellyColor: 0xffffff,
    cheekColor: 0xff9cc0,
    eyeColor: 0x3a2a4a,
    footColor: 0xc9b1ff,
    bodyRadiusX: 0.47,
    bodyRadiusY: 0.42,
    bodyRadiusZ: 0.43,
    ears: 'floppy',
    earColor: 0xc9b1ff,
    belly: false,
    tail: true,
  },
  decorate({ builder: b, anchors, surface, materials }) {
    const rng = new Rng(TUFT_SEED);
    const fur = b.group(anchors.body, 'fur');
    const puff = new THREE.IcosahedronGeometry(1, 1);
    let placed = 0;
    while (placed < TUFT_COUNT) {
      const theta = rng.range(-Math.PI, Math.PI);
      const phi = rng.range(-0.9, 1.35);
      // Keep the face clear: skip the front window around the eyes and mouth.
      if (Math.abs(theta) < 0.95 && phi > -0.55 && phi < 0.62) continue;
      const size = rng.range(0.06, 0.095);
      const { position } = surface.placement(theta, phi, size * 0.25);
      const tuft = b.mesh(puff, materials.body, fur);
      tuft.position.copy(position);
      tuft.scale.setScalar(size);
      tuft.rotation.set(rng.range(0, 3), rng.range(0, 3), 0);
      placed++;
    }
    // A pastel cowlick on top.
    const cowlick = b.toon(0xffc6e0);
    for (const [x, y, s] of [
      [0, 0.04, 0.075],
      [-0.06, 0.0, 0.055],
      [0.065, 0.01, 0.05],
    ] as const) {
      const tuft = b.mesh(puff, cowlick, anchors.head);
      tuft.position.set(x, y, 0.04);
      tuft.scale.setScalar(s);
    }
    // All those tufts never move relative to each other: one draw call.
    b.mergeStatic(fur);
  },
};
