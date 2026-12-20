/**
 * Jetpack (back slot) — twin rocket tanks with flames that roar while
 * rising and idle as a pilot light otherwise. Purely decorative (same
 * physics for everyone, GDD §10).
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { CostumeDefinition } from '../types';

/** Tank offset from the centre line (m): wide enough to peek out beside the body. */
const TANK_X = 0.4;
/** Flame length (m) at idle and at full thrust; thrust ramps with upward speed (m/s). */
const FLAME_IDLE = 0.06;
const FLAME_MAX = 0.32;
const FULL_THRUST_SPEED = 10;

/** A shiny toy jetpack. */
export const jetpack: CostumeDefinition = {
  id: 'jetpack',
  slot: 'back',
  displayName: 'Jetpack',
  description: 'Vroom! (Does not vroom.)',
  priceCoins: 1000,
  build({ builder: b, anchors }) {
    const pack = b.group(anchors.back, 'jetpack');
    pack.position.set(0, 0.1, -0.12);
    const metal = b.toon(0xd6e2f0);
    const red = b.toon(0xff5a5a);
    const dark = b.toon(0x56607a);
    b.mesh(new RoundedBoxGeometry(0.6, 0.3, 0.12, 2, 0.05), dark, pack);
    const tankGeometry = new THREE.CapsuleGeometry(0.085, 0.24, 4, 14);
    const noseGeometry = new THREE.ConeGeometry(0.086, 0.12, 14);
    const nozzleGeometry = new THREE.CylinderGeometry(0.05, 0.075, 0.07, 12);
    const flameGeometry = new THREE.ConeGeometry(0.06, 1, 10);
    // Unit-height flame: flip the cone so the tip points down, then hang it from its base so scale.y = length.
    flameGeometry.rotateX(Math.PI);
    flameGeometry.translate(0, -0.5, 0);
    const outer = b.toon(0xffa53d, { emissive: 0xff7a1a, emissiveIntensity: 0.9, transparent: true, opacity: 0.9 });
    const inner = b.toon(0xfff1a0, { emissive: 0xffe06a, emissiveIntensity: 1 });
    const flames: THREE.Object3D[] = [];
    for (const side of [-1, 1]) {
      const tank = b.group(pack, 'tank');
      tank.position.set(side * TANK_X, 0, -0.05);
      b.mesh(tankGeometry, metal, tank);
      const nose = b.mesh(noseGeometry, red, tank);
      nose.position.y = 0.22;
      const band = b.mesh(new THREE.TorusGeometry(0.087, 0.012, 6, 18), red, tank);
      band.rotation.x = Math.PI / 2;
      band.position.y = 0.02;
      const nozzle = b.mesh(nozzleGeometry, dark, tank);
      nozzle.position.y = -0.2;
      const flame = b.group(tank, 'flame');
      flame.position.y = -0.235;
      b.mesh(flameGeometry, outer, flame, { cast: false, receive: false });
      const f2 = b.mesh(flameGeometry, inner, flame, { cast: false, receive: false });
      f2.scale.set(0.55, 0.6, 0.55);
      flames.push(flame);
    }
    let time = 0;
    let thrust = 0;
    return {
      update(dt, motion) {
        time += dt;
        const target = !motion.grounded && motion.vy > 0 ? Math.min(1, motion.vy / FULL_THRUST_SPEED) : motion.bubble > 0 ? 0.4 : 0;
        thrust += (target - thrust) * Math.min(1, dt * 12);
        flames.forEach((flame, i) => {
          // Flicker: two incommensurate sines so the flames never look looped.
          const flicker = 1 + Math.sin(time * 37 + i * 2) * 0.12 + Math.sin(time * 23 + i) * 0.08;
          const length = (FLAME_IDLE + (FLAME_MAX - FLAME_IDLE) * thrust) * flicker;
          flame.scale.set(1, length, 1);
        });
      },
    };
  },
};
