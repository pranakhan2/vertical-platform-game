/**
 * The Construction Site riser: wet cement being poured (GDD §6).
 *
 * A thick, glossy grey liquid whose surface heaves in slow, blobby waves,
 * with round bubbles that swell and pop on the surface, and a tiny rubber
 * duck in a hard hat bobbing along on it (non-scary, and a little silly).
 */
import * as THREE from 'three';
import { ModelBuilder } from '../../render/ModelBuilder';
import { wrapAround } from '../common/motion';
import { buildLiquidBody } from '../common/riserParts';
import { addCuteFace, NO_SHADOW } from '../common/skinParts';
import type { BiomeContext, BiomeViewState, RiserVisual } from '../types';
import { CONSTRUCTION_COLOURS as C } from './palette';

/** z of the front wall: in front of platforms so the cement visibly covers them. */
const FRONT_Z = 2.5;
/** Bubbles on the surface (one shared material, one mesh each). */
const BUBBLE_COUNT = 9;
/** Seconds for one bubble to swell and pop. */
const BUBBLE_LIFE = 2.6;
/** Half width (m) of the band the duck paddles across before wrapping. */
const DUCK_RANGE = 3.5;

/**
 * Crest offset at world x and time t. Long, slow, lumpy waves: cement is
 * thick, so it heaves rather than ripples. A sharpened sine (|sin|^1.5)
 * gives rounded "blobs" with softer troughs between them.
 */
function cementWave(x: number, t: number): number {
  const blob = Math.abs(Math.sin(x * 0.42 + t * 0.55)) ** 1.5;
  return blob * 0.22 + Math.sin(x * 0.13 - t * 0.3) * 0.12;
}

/** Builds the cement riser visual. */
export function createCement(ctx: BiomeContext): RiserVisual {
  const b = new ModelBuilder('cement');
  const root = b.root;
  const animateBody = buildLiquidBody(b, root, {
    top: C.cementTop,
    deep: C.cementDeep,
    crest: C.cementCrest,
    highlight: C.cementGloss,
    surface: C.cementTop,
    frontZ: FRONT_Z,
    opacity: 0.97,
    wave: cementWave,
    folds: [0.8, 1.7, 2.9],
  });

  // Bubbles: half-spheres that swell on the crest then vanish.
  const bubbleMaterial = b.toon(0xd6d9e2, { emissive: 0xffffff, emissiveIntensity: 0.15 });
  const bubbleGeometry = new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  const bubbles: { mesh: THREE.Mesh; x: number; offset: number }[] = [];
  for (let i = 0; i < BUBBLE_COUNT; i++) {
    const mesh = b.mesh(bubbleGeometry, bubbleMaterial, root, NO_SHADOW);
    mesh.renderOrder = 7;
    bubbles.push({ mesh, x: ctx.rng.range(-16, 16), offset: ctx.rng.range(0, BUBBLE_LIFE) });
  }

  const duck = buildHardHatDuck(b, root);

  return {
    root,
    update(surfaceY: number, view: BiomeViewState) {
      root.position.set(view.cameraX, surfaceY, 0);
      const t = view.time;
      animateBody(view.cameraX, t);
      for (const bubble of bubbles) {
        const age = ((t + bubble.offset) % BUBBLE_LIFE) / BUBBLE_LIFE;
        // Swell slowly (sqrt), then pop in the last 10 % of the cycle.
        const size = age < 0.9 ? Math.sqrt(age / 0.9) * 0.28 : 0;
        bubble.mesh.scale.set(size, size * 0.8, size);
        bubble.mesh.visible = size > 0.01;
        bubble.mesh.position.set(bubble.x, cementWave(bubble.x + view.cameraX, t) - 0.05, FRONT_Z + 0.2);
      }
      const duckX = wrapAround(t * 0.35, DUCK_RANGE);
      duck.position.set(duckX, cementWave(duckX + view.cameraX, t) - 0.05, FRONT_Z + 0.35);
      duck.rotation.z = Math.sin(t * 1.4) * 0.12;
    },
    dispose: () => b.dispose(),
  };
}

/** A little yellow rubber duck wearing an orange hard hat, merged into one model. */
function buildHardHatDuck(b: ModelBuilder, parent: THREE.Object3D): THREE.Group {
  const duck = b.group(parent, 'duck');
  duck.userData['keepSeparate'] = true;
  const yellow = b.toon(C.duck);
  const body = b.mesh(new THREE.SphereGeometry(0.32, 16, 12), yellow, duck, NO_SHADOW);
  body.scale.set(1.25, 0.8, 0.9);
  const head = b.mesh(new THREE.SphereGeometry(0.2, 16, 12), yellow, duck, NO_SHADOW);
  head.position.set(0.22, 0.33, 0);
  const beak = b.mesh(new THREE.SphereGeometry(0.08, 10, 8), b.toon(C.beak), duck, NO_SHADOW);
  beak.scale.set(1.4, 0.6, 1);
  beak.position.set(0.42, 0.3, 0);
  const tail = b.mesh(new THREE.ConeGeometry(0.1, 0.2, 8), yellow, duck, NO_SHADOW);
  tail.rotation.z = Math.PI / 2 + 0.6;
  tail.position.set(-0.4, 0.12, 0);
  const hat = b.mesh(new THREE.SphereGeometry(0.17, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), b.toon(C.cone), duck, NO_SHADOW);
  hat.position.set(0.22, 0.45, 0);
  const brim = b.mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.03, 16), b.toon(C.cone), duck, NO_SHADOW);
  brim.position.set(0.24, 0.46, 0);
  addCuteFace(b, duck, { x: 0.27, y: 0.33, z: 0.19, scale: 0.6, smile: false });
  b.mergeStatic(duck);
  return duck;
}
