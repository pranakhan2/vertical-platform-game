/**
 * Headphones (head slot) — a band over the top and chunky cups on the sides
 * of the head, sized from the actual body width. The cups bob to an
 * imaginary beat.
 */
import * as THREE from 'three';
import type { CostumeDefinition } from '../types';

/** Height of the cup centres above the body centre, as a fraction of the half-height. */
const CUP_HEIGHT = 0.2;
/** Beat speed (rad/s) and bob size (m). */
const BEAT_SPEED = 8;
const BEAT_BOB = 0.008;

/** Pastel headphones. */
export const headphones: CostumeDefinition = {
  id: 'headphones',
  slot: 'head',
  displayName: 'Beat Phones',
  description: 'Climbing playlist: 100% bangers.',
  priceCoins: 260,
  build({ builder: b, anchors, surface, look }) {
    const cupY = look.bodyRadiusY * CUP_HEIGHT;
    const radius = surface.halfWidthAt(cupY) + 0.03;
    const group = b.group(anchors.body, 'headphones');
    // Band: a half torus from cup to cup, stretched vertically to clear the top of the head.
    const shell = b.toon(0xa58bff);
    const band = b.mesh(new THREE.TorusGeometry(radius, 0.024, 8, 36, Math.PI), shell, group);
    band.position.y = cupY;
    band.scale.y = (look.bodyRadiusY + 0.05 - cupY) / radius;
    const padMaterial = b.toon(0xffe1f0);
    const cupGeometry = new THREE.CylinderGeometry(0.09, 0.09, 0.07, 20);
    cupGeometry.rotateZ(Math.PI / 2);
    const padGeometry = new THREE.TorusGeometry(0.07, 0.022, 8, 20);
    padGeometry.rotateY(Math.PI / 2);
    const cups: THREE.Group[] = [];
    for (const side of [-1, 1]) {
      const cup = b.group(group, 'cup');
      cup.position.set(side * (radius + 0.01), cupY, 0);
      b.mesh(cupGeometry, shell, cup);
      const pad = b.mesh(padGeometry, padMaterial, cup);
      pad.position.x = -side * 0.04;
      const dot = b.mesh(new THREE.CircleGeometry(0.045, 16), b.toon(0xffd84a), cup, { cast: false });
      dot.rotation.y = side * Math.PI / 2;
      dot.position.x = side * 0.036;
      cups.push(cup);
    }
    let time = 0;
    return {
      update(dt) {
        time += dt;
        const bob = Math.abs(Math.sin(time * BEAT_SPEED)) * BEAT_BOB;
        for (const cup of cups) cup.position.y = cupY + bob;
      },
    };
  },
};
