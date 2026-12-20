/**
 * The City riser: soft evening fog with little traffic-light bubbles (GDD §6).
 *
 * A billowy lavender-pink fog bank (one instanced mesh of bobbing puffs over
 * a translucent fill) from which round bubbles glowing red, amber and green
 * float up, wobble, and pop a little above the surface — like traffic lights
 * blurred by the mist. Cozy, not scary.
 */
import * as THREE from 'three';
import { ModelBuilder } from '../../render/ModelBuilder';
import { glowMaterial } from '../../render/materials';
import { buildPuffBank } from '../common/riserParts';
import { NO_SHADOW } from '../common/skinParts';
import type { BiomeContext, BiomeViewState, RiserVisual } from '../types';
import { CITY_COLOURS as C } from './palette';

/** z of the fog's front row: in front of platforms so it visibly swallows them. */
const FRONT_Z = 2.4;
/** Number of traffic-light bubbles alive at once. */
const BUBBLE_COUNT = 10;
/** Seconds a bubble takes to float from inside the fog to its pop height. */
const BUBBLE_LIFE = 4.5;
/** Height (m) above the surface where bubbles pop. */
const BUBBLE_RISE = 2.6;

/** One floating light bubble. */
interface Bubble {
  group: THREE.Group;
  x: number;
  offset: number;
  sway: number;
}

/** Builds the fog riser visual. */
export function createEveningFog(ctx: BiomeContext): RiserVisual {
  const b = new ModelBuilder('evening-fog');
  const root = b.root;
  const rng = ctx.rng;
  const animateBank = buildPuffBank(b, root, {
    colours: [C.fogA, C.fogB, 0xf0e4fa],
    fill: C.fogFill,
    fillOpacity: 0.92,
    opacity: 0.93,
    radius: [1.0, 1.7],
    rows: 3,
    spacing: 1.9,
    frontZ: FRONT_Z,
    glow: 0.35,
    bob: 0.12,
    bobSpeed: 0.8,
    rand: rng.next.bind(rng),
  });

  // Traffic-light bubbles: a glossy translucent shell, a glowing core and a soft halo.
  const lights = [C.lightRed, C.lightAmber, C.lightGreen];
  const shellGeometry = b.own(new THREE.SphereGeometry(0.22, 14, 10));
  const coreGeometry = b.own(new THREE.SphereGeometry(0.11, 10, 8));
  const shell = b.toon(0xffffff, { transparent: true, opacity: 0.35, emissive: 0xffffff, emissiveIntensity: 0.3 });
  const bubbles: Bubble[] = [];
  for (let i = 0; i < BUBBLE_COUNT; i++) {
    const colour = lights[i % lights.length]!;
    const group = b.group(root, 'bubble');
    const core = b.mesh(coreGeometry, b.toon(colour, { emissive: colour, emissiveIntensity: 1 }), group, NO_SHADOW);
    core.renderOrder = 7;
    const glass = b.mesh(shellGeometry, shell, group, NO_SHADOW);
    glass.renderOrder = 8;
    const halo = new THREE.Sprite(b.own(glowMaterial(colour, 0.55)));
    halo.scale.setScalar(1.1);
    halo.renderOrder = 8;
    group.add(halo);
    bubbles.push({ group, x: rng.range(-12, 12), offset: rng.range(0, BUBBLE_LIFE), sway: rng.range(0.15, 0.35) });
  }

  return {
    root,
    update(surfaceY: number, view: BiomeViewState) {
      root.position.set(view.cameraX, surfaceY, 0);
      const t = view.time;
      animateBank(t);
      for (const bubble of bubbles) {
        const age = ((t + bubble.offset) % BUBBLE_LIFE) / BUBBLE_LIFE;
        // Rise with ease-out (fast out of the fog, lazy at the top), then pop.
        const rise = 1 - (1 - age) ** 2;
        bubble.group.position.set(bubble.x + Math.sin(t * 1.3 + bubble.offset * 3) * bubble.sway, -0.6 + rise * BUBBLE_RISE, FRONT_Z + 0.4);
        // Grow in, shrink out over the last 12 % (the "pop").
        const scale = age < 0.1 ? age / 0.1 : age > 0.88 ? Math.max(0, (1 - age) / 0.12) : 1;
        bubble.group.scale.setScalar(scale);
        bubble.group.visible = scale > 0.02;
      }
    },
    dispose: () => b.dispose(),
  };
}
