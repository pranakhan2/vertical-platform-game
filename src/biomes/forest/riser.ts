/**
 * The Forest riser: sticky golden honey sap (GDD §6).
 *
 * Thick, glossy amber honey that heaves in slow, round swells, with lazy
 * honey bubbles, floating little honeycomb chunks, and a round bumblebee
 * buzzing in loops just above the surface. Sweet, not scary.
 */
import * as THREE from 'three';
import { ModelBuilder } from '../../render/ModelBuilder';
import { wrapAround } from '../common/motion';
import { buildLiquidBody } from '../common/riserParts';
import { addCuteFace, NO_SHADOW } from '../common/skinParts';
import type { BiomeContext, BiomeViewState, RiserVisual } from '../types';
import { FOREST_COLOURS as C } from './palette';

/** z of the front wall: in front of platforms so the honey visibly covers them. */
const FRONT_Z = 2.5;
/** Floating honeycomb chunks. */
const COMB_COUNT = 4;
/** Half width (m) of the band the combs drift across before wrapping. */
const COMB_RANGE = 16;
/** Bubbles that swell and pop on the surface. */
const BUBBLE_COUNT = 6;
/** Seconds for one bubble cycle. */
const BUBBLE_LIFE = 3.2;

/**
 * Crest offset at world x and time t: honey is even thicker than cement, so
 * very long, slow, round swells with a gentle secondary wobble.
 */
function honeyWave(x: number, t: number): number {
  return Math.sin(x * 0.3 + t * 0.45) * 0.16 + Math.sin(x * 0.75 - t * 0.6) * 0.06;
}

/** Builds the honey riser visual. */
export function createHoneySap(ctx: BiomeContext): RiserVisual {
  const b = new ModelBuilder('honey-sap');
  const root = b.root;
  const rng = ctx.rng;
  const animateBody = buildLiquidBody(b, root, {
    top: C.honey,
    deep: C.honeyDeep,
    crest: C.honeyCrest,
    highlight: C.honeyGloss,
    surface: C.honey,
    frontZ: FRONT_Z,
    opacity: 0.94,
    wave: honeyWave,
    folds: [0.9, 2.0],
  });

  // Honeycomb chunks: hexagonal prisms with a darker cell on the face.
  const comb = b.toon(0xffd970, { emissive: 0xffc040, emissiveIntensity: 0.2 });
  const cell = b.toon(0xe8a030);
  const combs: { group: THREE.Group; baseX: number; speed: number; phase: number }[] = [];
  for (let i = 0; i < COMB_COUNT; i++) {
    const group = b.group(root, 'comb');
    group.userData['keepSeparate'] = true;
    for (let k = 0; k < 3; k++) {
      // Three hexagons in a little cluster (offsets follow the hex grid: 60° apart).
      const angle = (k * Math.PI) / 3;
      const hex = b.mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.14, 6), comb, group, NO_SHADOW);
      hex.rotation.x = Math.PI / 2;
      hex.position.set(Math.cos(angle) * 0.38 * (k > 0 ? 1 : 0), Math.sin(angle) * 0.38 * (k > 0 ? 1 : 0), 0);
      const hole = b.mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.02, 6), cell, group, NO_SHADOW);
      hole.rotation.x = Math.PI / 2;
      hole.position.copy(hex.position).setZ(0.075);
    }
    b.mergeStatic(group);
    group.scale.setScalar(rng.range(0.7, 1));
    combs.push({ group, baseX: rng.range(-COMB_RANGE, COMB_RANGE), speed: rng.range(0.15, 0.3) * rng.sign(), phase: rng.range(0, 6) });
  }

  const bubbleMaterial = b.toon(C.honeyCrest, { emissive: C.honey, emissiveIntensity: 0.3 });
  const bubbleGeometry = new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  const bubbles: { mesh: THREE.Mesh; x: number; offset: number }[] = [];
  for (let i = 0; i < BUBBLE_COUNT; i++) {
    const mesh = b.mesh(bubbleGeometry, bubbleMaterial, root, NO_SHADOW);
    bubbles.push({ mesh, x: rng.range(-14, 14), offset: rng.range(0, BUBBLE_LIFE) });
  }

  const bee = buildBee(b, root);

  return {
    root,
    update(surfaceY: number, view: BiomeViewState) {
      root.position.set(view.cameraX, surfaceY, 0);
      const t = view.time;
      animateBody(view.cameraX, t);
      for (const c of combs) {
        const x = wrapAround(c.baseX + t * c.speed, COMB_RANGE);
        c.group.position.set(x, honeyWave(x + view.cameraX, t) - 0.12, FRONT_Z + 0.2);
        c.group.rotation.z = Math.sin(t * 0.7 + c.phase) * 0.25;
      }
      for (const bubble of bubbles) {
        const age = ((t + bubble.offset) % BUBBLE_LIFE) / BUBBLE_LIFE;
        const size = age < 0.92 ? Math.sqrt(age / 0.92) * 0.22 : 0;
        bubble.mesh.scale.set(size, size * 0.9, size);
        bubble.mesh.visible = size > 0.01;
        bubble.mesh.position.set(bubble.x, honeyWave(bubble.x + view.cameraX, t) - 0.04, FRONT_Z + 0.15);
      }
      // The bee loops in a lazy figure-eight (Lissajous 1:2) just above the honey.
      bee.group.position.set(Math.sin(t * 0.5) * 5 - 1, 1.1 + Math.sin(t * 1.0) * 0.4 + honeyWave(view.cameraX, t), FRONT_Z + 0.6);
      bee.group.rotation.y = Math.cos(t * 0.5) > 0 ? 0 : Math.PI;
      const flap = Math.sin(t * 40) * 0.5;
      bee.wings[0]!.rotation.x = flap;
      bee.wings[1]!.rotation.x = -flap;
    },
    dispose: () => b.dispose(),
  };
}

/** A round bumblebee: striped body, flapping wings, sleepy happy face. */
function buildBee(b: ModelBuilder, parent: THREE.Object3D): { group: THREE.Group; wings: THREE.Object3D[] } {
  const group = b.group(parent, 'bee');
  group.userData['keepSeparate'] = true;
  const body = b.group(group, 'bee-body');
  const yellow = b.toon(C.bee);
  const stripe = b.toon(C.beeStripe);
  const torso = b.mesh(new THREE.SphereGeometry(0.28, 16, 12), yellow, body, NO_SHADOW);
  torso.scale.set(1.25, 1, 1);
  for (const x of [-0.08, -0.24]) {
    const band = b.mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.08, 16), stripe, body, NO_SHADOW);
    band.rotation.z = Math.PI / 2;
    band.scale.set(1 - Math.abs(x) * 0.8, 1, 1 - Math.abs(x) * 0.8);
    band.position.x = x;
  }
  const stinger = b.mesh(new THREE.ConeGeometry(0.05, 0.12, 6), stripe, body, NO_SHADOW);
  stinger.rotation.z = Math.PI / 2;
  stinger.position.x = -0.38;
  for (const side of [-1, 1]) {
    const antenna = b.mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.18, 4), stripe, body, NO_SHADOW);
    antenna.position.set(0.22, 0.3, side * 0.08);
    antenna.rotation.z = -0.4;
  }
  addCuteFace(b, body, { x: 0.3, y: 0.02, z: 0.05, scale: 0.55 }).rotation.y = Math.PI / 2 - 0.5;
  b.mergeStatic(body);
  const wingMaterial = b.toon(0xffffff, { transparent: true, opacity: 0.75, emissive: 0xffffff, emissiveIntensity: 0.3 });
  const wings: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    const pivot = b.group(group, 'wing');
    pivot.position.set(0.02, 0.24, side * 0.08);
    const wing = b.mesh(new THREE.SphereGeometry(0.16, 10, 6), wingMaterial, pivot, NO_SHADOW);
    wing.scale.set(0.8, 0.25, 1.3);
    wing.position.set(0, 0.04, side * 0.16);
    wings.push(pivot);
  }
  return { group, wings };
}
