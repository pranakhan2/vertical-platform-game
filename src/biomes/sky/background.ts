/**
 * Sky background for one stage: high above the clouds.
 *
 * Layers, far to near:
 *   z ≈ -170  stars and a moon; they fade IN as you climb the stage
 *             ("high-altitude": the sky darkens into space)       (trails the camera)
 *   z ≈ -140  a sea of clouds just below the stage start, sinking out of view
 *   z ≈ -110…-25  three layers of drifting puffy clouds
 *   z ≈ -85   two big soft rainbows
 *   z ≈ -70…-30  striped hot-air balloons, bobbing and drifting
 *   z ≈ -45   distant birds flapping across (one instanced mesh)
 *   z ≈ -24   kites swaying on their strings, ribbon tails fluttering
 *
 * Layout is relative to the stage and deterministic via `ctx.rng`.
 */
import * as THREE from 'three';
import type { Rng } from '../../core/Rng';
import { smoothstep } from '../../core/math';
import { puffCloud, starGeometry } from '../../render/geometry';
import { fastMergeStatic } from '../common/fastMerge';
import { ModelBuilder } from '../../render/ModelBuilder';
import { buildCloudLayers } from '../common/backgroundParts';
import { followCamera, updateDrifters, wrapAround, type Drifter } from '../common/motion';
import { angularStripes, vertexColoured } from '../common/paint';
import { NO_SHADOW } from '../common/skinParts';
import type { BiomeBackground, BiomeContext, BiomeViewState } from '../types';
import { SKY_COLOURS as C } from './palette';

/** How strongly the star layer trails the camera. */
const FAR_FOLLOW = 0.85;
/** Fraction of the stage (0..1) over which the stars fade in. */
const STARS_FADE: readonly [number, number] = [0.35, 0.9];
/** Birds in the instanced flock mesh. */
const BIRD_COUNT = 9;
/** Half width (m) of the band birds fly across before wrapping. */
const BIRD_RANGE = 60;

/** A balloon (drifts and bobs). */
interface Balloon extends Drifter {
  baseY: number;
  phase: number;
}

/** A kite swaying on its string. */
interface Kite {
  pivot: THREE.Object3D;
  tail: THREE.Object3D[];
  phase: number;
}

/** One bird's flight parameters. */
interface Bird {
  baseX: number;
  y: number;
  z: number;
  speed: number;
  phase: number;
}

/** Builds the background for one Sky stage. */
export function createSkyBackground(ctx: BiomeContext): BiomeBackground {
  const b = new ModelBuilder('sky-background');
  const rng = ctx.rng;

  const far = b.group(b.root, 'far');
  far.userData['keepSeparate'] = true;
  const starMaterial = buildStars(b, far, rng);
  fastMergeStatic(b, far);

  buildCloudSea(b, ctx, rng);
  const clouds = buildCloudLayers(b, ctx, [
    { z: -110, count: 14, size: [5, 9], speed: 0.2, halfRange: 95, colour: 0xfff0f8, glow: 0.3 },
    // Nearer clouds are tinted and see-through so they never look like (white, solid) cloud platforms.
    { z: -60, count: 12, size: [3, 5.5], speed: 0.35, halfRange: 60, colour: 0xd8d0ff, glow: 0.12, opacity: 0.6 },
    { z: -32, count: 6, size: [1.6, 2.8], speed: 0.6, halfRange: 34, colour: 0xd0c8ff, glow: 0.1, opacity: 0.45 },
  ]);
  buildRainbows(b, ctx, rng);
  const balloons = buildBalloons(b, ctx, rng);
  const kites = buildKites(b, ctx, rng);
  const birds = buildBirds(b, ctx, rng);
  fastMergeStatic(b, b.root);

  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  return {
    root: b.root,
    update(view: BiomeViewState) {
      const t = view.time;
      followCamera(far, ctx.stageStartY, view.cameraY, FAR_FOLLOW);
      // Stars appear as you get higher in the stage (times presence for the cross-fade).
      const progress = (view.cameraY - ctx.stageStartY) / ctx.stageLength;
      const starAlpha = smoothstep(STARS_FADE[0], STARS_FADE[1], progress);
      starMaterial.opacity = starAlpha * (0.8 + Math.sin(t * 2.3) * 0.15) * view.presence;
      far.visible = starAlpha > 0.01 && view.presence > 0.001;
      updateDrifters(clouds, t);
      for (const balloon of balloons) {
        balloon.object.position.x = wrapAround(balloon.baseX + t * balloon.speed, balloon.halfRange);
        balloon.object.position.y = balloon.baseY + Math.sin(t * 0.5 + balloon.phase) * 0.8;
      }
      for (const kite of kites) {
        kite.pivot.rotation.z = Math.sin(t * 0.9 + kite.phase) * 0.18;
        kite.tail.forEach((bow, i) => (bow.rotation.z = Math.sin(t * 3 + kite.phase + i * 0.8) * 0.5));
      }
      birds.params.forEach((bird, i) => {
        const flap = Math.sin(t * 6 + bird.phase);
        position.set(wrapAround(bird.baseX + t * bird.speed, BIRD_RANGE), bird.y + Math.sin(t * 0.7 + bird.phase) * 0.5, bird.z);
        // Flapping = squashing the "V" vertically; flip x so each bird faces its direction.
        scale.set(Math.sign(bird.speed), 0.55 + flap * 0.45, 1);
        birds.mesh.setMatrixAt(i, matrix.compose(position, quaternion, scale));
      });
      birds.mesh.instanceMatrix.needsUpdate = true;
    },
    dispose: () => b.dispose(),
  };
}

/** Stars and a moon high in the sky. Returns the stars' (merged) material. */
function buildStars(b: ModelBuilder, parent: THREE.Object3D, rng: Rng): THREE.Material {
  const group = b.group(parent, 'stars');
  const material = b.unlit(0xfffbe0, { fog: false, transparent: true, opacity: 0 });
  const big = b.own(starGeometry(0.7, 0.3, 0.05, 5));
  const small = b.own(starGeometry(0.4, 0.14, 0.05, 4));
  for (let i = 0; i < 70; i++) {
    const star = b.mesh(i % 5 === 0 ? big : small, material, group, NO_SHADOW);
    star.position.set(rng.range(-150, 150), rng.range(-20, 90), -170);
    star.scale.setScalar(rng.range(0.6, 1.5));
    star.rotation.z = rng.range(0, 1);
  }
  // A soft full moon (same material, so it fades in with the stars).
  const moon = b.mesh(new THREE.CircleGeometry(5, 32), material, group, NO_SHADOW);
  moon.position.set(-35, 55, -172);
  fastMergeStatic(b, group);
  group.userData['keepSeparate'] = true;
  // mergeStatic replaced the meshes with one merged mesh using a cloned material.
  return (group.children[0] as THREE.Mesh).material as THREE.Material;
}

/** A sea of clouds just below the stage start, sinking out of view as you climb. */
function buildCloudSea(b: ModelBuilder, ctx: BiomeContext, rng: Rng): void {
  const sea = b.group(b.root, 'cloud-sea');
  const y = ctx.stageStartY - 12;
  const material = b.toon(0xffffff, { emissive: 0xfff0f8, emissiveIntensity: 0.4 });
  const shade = b.toon(C.cloudShade, { emissive: C.cloudShade, emissiveIntensity: 0.3 });
  for (let x = -160; x < 160; x += rng.range(9, 14)) {
    const cloud = puffCloud(rng.next.bind(rng), material, rng.range(6, 10), rng.int(4, 6));
    cloud.traverse((node) => {
      if ((node as THREE.Mesh).isMesh) b.own((node as THREE.Mesh).geometry);
    });
    cloud.position.set(x, y + rng.range(-1.5, 1.5), -140 + rng.range(-6, 6));
    sea.add(cloud);
  }
  // A flat floor of shade under the puffs so there are no holes.
  const floor = b.mesh(new THREE.PlaneGeometry(400, 40), shade, sea, NO_SHADOW);
  floor.position.set(0, y - 20, -145);
  fastMergeStatic(b, sea);
  sea.userData['keepSeparate'] = true;
}

/** Two soft rainbows: concentric half-tori, translucent, with cloud puffs at the feet. */
function buildRainbows(b: ModelBuilder, ctx: BiomeContext, rng: Rng): void {
  const puff = b.toon(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.35 });
  for (const fraction of [0.25, 0.72]) {
    const rainbow = b.group(b.root, 'rainbow');
    const radius = rng.range(18, 24);
    const band = 1.1;
    C.rainbow.forEach((colour, i) => {
      const arc = b.mesh(new THREE.TorusGeometry(radius - i * band, band / 2, 6, 48, Math.PI), b.unlit(colour, { transparent: true, opacity: 0.55 }), rainbow, NO_SHADOW);
      arc.scale.z = 0.2;
    });
    for (const side of [-1, 1]) {
      const feet = puffCloud(rng.next.bind(rng), puff, 3.2, 4);
      feet.traverse((node) => {
        if ((node as THREE.Mesh).isMesh) b.own((node as THREE.Mesh).geometry);
      });
      feet.position.set(side * (radius - band * 2.5), -1, 1);
      rainbow.add(feet);
    }
    rainbow.position.set(rng.range(-25, 25), ctx.stageStartY + ctx.stageLength * fraction, -85);
    fastMergeStatic(b, rainbow);
    rainbow.userData['keepSeparate'] = true;
  }
}

/** Striped hot-air balloons with baskets, drifting and bobbing. */
function buildBalloons(b: ModelBuilder, ctx: BiomeContext, rng: Rng): Balloon[] {
  const balloons: Balloon[] = [];
  const palettes = [
    [C.balloonA, C.balloonB],
    [C.balloonC, C.balloonB],
    [C.balloonD, 0xfff09a],
    [0xffb38a, C.balloonB],
    [0xc8b0ff, 0xfff4fa],
  ];
  const count = 6;
  for (let i = 0; i < count; i++) {
    const group = b.group(b.root, 'balloon');
    const stripes = palettes[i % palettes.length]!;
    const envelope = b.mesh(angularStripes(new THREE.SphereGeometry(1.6, 24, 16), stripes, 12), vertexColoured(b.toon(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.12 })), group, NO_SHADOW);
    envelope.scale.y = 1.15;
    envelope.position.y = 2.4;
    // Tapered skirt under the envelope.
    const skirt = b.mesh(new THREE.CylinderGeometry(0.75, 0.35, 0.8, 16), b.toon(stripes[0]!), group, NO_SHADOW);
    skirt.position.y = 0.55;
    const basket = b.mesh(new THREE.CylinderGeometry(0.42, 0.35, 0.55, 12), b.toon(C.basket), group, NO_SHADOW);
    basket.position.y = -0.6;
    const rim = b.mesh(new THREE.TorusGeometry(0.42, 0.06, 6, 16), b.toon(0xb8844c), group, NO_SHADOW);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = -0.33;
    for (const side of [-1, 1]) {
      const rope = b.mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.9, 4), b.toon(0x9a7a6a), group, NO_SHADOW);
      rope.position.set(side * 0.38, 0.0, 0);
      rope.rotation.z = side * 0.25;
    }
    fastMergeStatic(b, group);
    group.userData['keepSeparate'] = true;
    const z = rng.range(-70, -30);
    group.scale.setScalar(rng.range(0.9, 1.4));
    group.position.z = z;
    const baseY = ctx.stageStartY + ((i + rng.range(0.15, 0.85)) / count) * ctx.stageLength;
    balloons.push({ object: group, speed: rng.range(0.2, 0.45) * rng.sign(), halfRange: 40, baseX: rng.range(-40, 40), baseY, phase: rng.range(0, 6) });
  }
  return balloons;
}

/** Diamond kites with crossed spars and a ribbon tail of bows, swaying on long strings. */
function buildKites(b: ModelBuilder, ctx: BiomeContext, rng: Rng): Kite[] {
  const kites: Kite[] = [];
  const colours = [C.kiteA, C.kiteB, C.kiteC];
  const count = 4;
  for (let i = 0; i < count; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    // The pivot is at the bottom end of the string (off screen), so the kite sways like a pendulum upside down.
    const pivot = b.group(b.root, 'kite');
    pivot.userData['keepSeparate'] = true;
    pivot.position.set(side * rng.range(9, 15), ctx.stageStartY + ((i + rng.range(0.2, 0.8)) / count) * ctx.stageLength - 10, -24);
    const colour = colours[i % colours.length]!;
    const body = b.group(pivot, 'kite-body');
    body.position.set(-side * 2, 10, 0);
    body.rotation.z = side * 0.25;
    // Diamond: a 4-sided flat cone, longer at the bottom.
    const diamond = b.mesh(new THREE.ConeGeometry(1.2, 1, 4), b.toon(colour, { emissive: colour, emissiveIntensity: 0.25 }), body, NO_SHADOW);
    diamond.scale.set(1, 2.6, 0.12);
    diamond.rotation.y = Math.PI / 4;
    const accent = b.mesh(new THREE.ConeGeometry(0.55, 1, 4), b.toon(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.25 }), body, NO_SHADOW);
    accent.scale.set(1, 1.2, 0.14);
    accent.rotation.y = Math.PI / 4;
    accent.position.set(0, 0.3, 0.06);
    // String from the kite down to the pivot.
    const string = b.mesh(new THREE.CylinderGeometry(0.025, 0.025, 10.3, 4), b.unlit(0xffffff), pivot, NO_SHADOW);
    string.position.set(-side, 5, 0);
    string.rotation.z = side * Math.atan2(2, 10);
    fastMergeStatic(b, body);
    // Tail: a chain of bows, each its own pivot so it can flutter.
    const tail: THREE.Object3D[] = [];
    let parent: THREE.Object3D = body;
    let y = -1.4;
    for (let k = 0; k < 4; k++) {
      const link = b.group(parent, 'tail');
      link.position.y = y;
      link.userData['keepSeparate'] = true;
      const bow = b.mesh(new THREE.ConeGeometry(0.22, 0.4, 3), b.toon(colours[(i + k + 1) % colours.length]!), link, NO_SHADOW);
      bow.rotation.z = Math.PI / 2;
      bow.scale.z = 0.3;
      const bow2 = b.mesh(new THREE.ConeGeometry(0.22, 0.4, 3), b.toon(colours[(i + k + 1) % colours.length]!), link, NO_SHADOW);
      bow2.rotation.z = -Math.PI / 2;
      bow2.scale.z = 0.3;
      const ribbon = b.mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.7, 4), b.unlit(0xffffff), link, NO_SHADOW);
      ribbon.position.y = 0.35;
      tail.push(link);
      parent = link;
      y = -0.75;
    }
    for (const link of tail) fastMergeStatic(b, link);
    kites.push({ pivot, tail, phase: rng.range(0, 6) });
  }
  return kites;
}

/** Distant birds: little "V" shapes in one instanced mesh, flapping via vertical squash. */
function buildBirds(b: ModelBuilder, ctx: BiomeContext, rng: Rng): { mesh: THREE.InstancedMesh; params: Bird[] } {
  // A "V": two capsules angled up from the centre, merged into one geometry by hand.
  const wing = new THREE.CapsuleGeometry(0.08, 0.7, 2, 6);
  wing.rotateZ(Math.PI / 2);
  const left = wing.clone().translate(-0.38, 0, 0).rotateZ(-0.45);
  const right = wing.clone().translate(0.38, 0, 0).rotateZ(0.45);
  wing.dispose();
  const positions = [...(left.toNonIndexed().attributes['position']!.array as Float32Array), ...(right.toNonIndexed().attributes['position']!.array as Float32Array)];
  left.dispose();
  right.dispose();
  const geometry = b.own(new THREE.BufferGeometry());
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const mesh = b.own(new THREE.InstancedMesh(geometry, b.unlit(C.bird), BIRD_COUNT));
  mesh.frustumCulled = false;
  mesh.userData['keepSeparate'] = true;
  b.root.add(mesh);
  const params: Bird[] = [];
  for (let i = 0; i < BIRD_COUNT; i++) {
    params.push({
      baseX: rng.range(-BIRD_RANGE, BIRD_RANGE),
      y: ctx.stageStartY + rng.range(5, ctx.stageLength),
      z: rng.range(-50, -38),
      speed: rng.range(1, 2) * (i % 3 === 0 ? -1 : 1),
      phase: rng.range(0, 6),
    });
  }
  return { mesh, params };
}
