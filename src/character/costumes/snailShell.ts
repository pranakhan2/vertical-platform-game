/**
 * Snail Shell (back slot) — a big spiral shell carried on the back; it peeks
 * over the head from the front. Slow and steady wins the climb.
 */
import * as THREE from 'three';
import type { CostumeDefinition } from '../types';

/** Shell radius (m) and turns of the spiral line. */
const SHELL_RADIUS = 0.4;
const SPIRAL_TURNS = 2.2;
/** Shell thickness as a fraction of its radius (a flattened ball). */
const SHELL_DEPTH = 0.75;

/** A cosy snail shell. */
export const snailShell: CostumeDefinition = {
  id: 'snail-shell',
  slot: 'back',
  displayName: 'Snail Shell',
  description: 'Home is where you hop.',
  priceCoins: 450,
  build({ builder: b, anchors }) {
    const shell = b.group(anchors.back, 'snail-shell');
    // Raised so it shows over the head; -z (local) is away from the body.
    shell.position.set(0, 0.16, -0.2);
    const body = b.mesh(new THREE.SphereGeometry(SHELL_RADIUS, 28, 20), b.toon(0xf4b77e), shell);
    body.scale.set(1, 1, SHELL_DEPTH);
    // The spiral: an Archimedean spiral line lying on the outer face of the shell.
    const points: THREE.Vector3[] = [];
    const steps = 80;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const radius = SHELL_RADIUS * 0.9 * (1 - t);
      const angle = t * SPIRAL_TURNS * Math.PI * 2;
      const x = Math.cos(angle) * radius;
      const y = Math.sin(angle) * radius;
      // Keep the line on the flattened ellipsoid surface: z = −depth·√(R² − x² − y²).
      const z = -SHELL_DEPTH * Math.sqrt(Math.max(0, SHELL_RADIUS ** 2 - x * x - y * y)) - 0.004;
      points.push(new THREE.Vector3(x, y, z));
    }
    const curve = new THREE.CatmullRomCurve3(points);
    b.mesh(new THREE.TubeGeometry(curve, 160, 0.026, 6), b.toon(0xb8602f), shell, { cast: false });
    // A rim where the shell meets the back.
    const rim = b.mesh(new THREE.TorusGeometry(SHELL_RADIUS * 0.96, 0.03, 8, 36), b.toon(0xe59a5e), shell);
    rim.position.z = 0.03;
  },
};
