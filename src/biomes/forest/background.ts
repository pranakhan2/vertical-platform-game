/**
 * Forest background for one stage: climbing among giant trees.
 *
 * Layers, far to near:
 *   z ≈ -160  pale sun and a misty, rolling line of round treetops (trails the camera)
 *   z ≈ -110 / -70  giant trunks spanning the whole stage, with bark grooves,
 *             leafy clumps, shelf fungi and the odd round tree-house window
 *   z ≈ -60…-30  a few drifting clouds peeking between the canopies
 *   z ≈ -22   soft slanted sunbeams (additive, very faint)
 *   z ≈ -14…-5  leaves drifting and twirling down (one instanced mesh)
 *   z ≈ -9    branch stubs with leaf clusters, mushrooms and flowers flanking
 *             the column
 *
 * Each trunk (with its branches, leaves and fungi) is merged into one mesh,
 * so a trunk costs one draw call and off-screen trunks are culled.
 * Layout is relative to the stage and deterministic via `ctx.rng`.
 */
import * as THREE from 'three';
import type { Rng } from '../../core/Rng';
import { fastMergeStatic } from '../common/fastMerge';
import { ModelBuilder } from '../../render/ModelBuilder';
import { buildCloudLayers, buildFlankers, buildGlowDisc, liftedToon } from '../common/backgroundParts';
import { followCamera, updateDrifters, wrapAround } from '../common/motion';
import { NO_SHADOW } from '../common/skinParts';
import type { BiomeBackground, BiomeContext, BiomeViewState } from '../types';
import { FOREST_COLOURS as C } from './palette';

/** How strongly the far layer (sun, treeline) trails the camera. */
const FAR_FOLLOW = 0.8;
/** Margin (m) the trunks extend below the stage start and above its end. */
const TRUNK_MARGIN = 30;
/** Drifting leaves in the instanced leaf mesh. */
const LEAF_COUNT = 16;
/** Vertical size (m) of the box (around the camera) the falling leaves wrap within. */
const LEAF_BOX_HEIGHT = 26;

/** One falling leaf's parameters. */
interface FallingLeaf {
  x: number;
  y: number;
  z: number;
  speed: number;
  phase: number;
  scale: number;
}

/** Builds the background for one Forest stage. */
export function createForestBackground(ctx: BiomeContext): BiomeBackground {
  const b = new ModelBuilder('forest-background');
  const rng = ctx.rng;

  const far = b.group(b.root, 'far');
  far.userData['keepSeparate'] = true;
  buildGlowDisc(b, far, new THREE.Vector3(18, 34, -165), 7, C.sun, 0xfff4b0, 6, 0.35);
  buildTreeline(b, far, rng);
  fastMergeStatic(b, far);

  buildTrunks(b, ctx, rng, { z: -110, colour: C.barkFar, leaf: C.leafFar, radius: [3, 4.5], spacing: [16, 24], fogLift: 0.2 });
  buildTrunks(b, ctx, rng, { z: -70, colour: 0xc8a48e, leaf: 0xa6dca0, radius: [2.4, 3.4], spacing: [18, 26], fogLift: 0.12 });
  const clouds = buildCloudLayers(b, ctx, [{ z: -60, count: 8, size: [3, 5], speed: 0.25, halfRange: 60, colour: 0xffffff, glow: 0.35 }]);
  const beams = buildSunbeams(b, ctx, rng);
  buildFlankers(b, ctx, { spacing: 8, offset: [2.6, 4.2], z: [-10, -8], build: buildBranchStub });
  const leaves = buildFallingLeaves(b, rng);
  fastMergeStatic(b, b.root);

  const matrix = new THREE.Matrix4();
  const rotation = new THREE.Euler();
  const quaternion = new THREE.Quaternion();
  const position = new THREE.Vector3();
  const scale = new THREE.Vector3();
  return {
    root: b.root,
    update(view: BiomeViewState) {
      const t = view.time;
      followCamera(far, ctx.stageStartY, view.cameraY, FAR_FOLLOW);
      updateDrifters(clouds, t);
      // Beams "breathe" very slowly (presence keeps the cross-fade correct).
      beams.opacity = (0.11 + Math.sin(t * 0.4) * 0.04) * view.presence;
      leaves.params.forEach((leaf, i) => {
        // Fall, sway and twirl; wrap within a box that follows the camera so leaves never run out.
        const y = view.cameraY + wrapAround(leaf.y - t * leaf.speed - view.cameraY, LEAF_BOX_HEIGHT / 2);
        position.set(leaf.x + Math.sin(t * 0.9 + leaf.phase) * 1.2, y, leaf.z);
        rotation.set(Math.sin(t * 1.3 + leaf.phase) * 0.8, t * 0.7 + leaf.phase, Math.sin(t * 1.1 + leaf.phase) * 0.9);
        quaternion.setFromEuler(rotation);
        scale.setScalar(leaf.scale);
        leaves.mesh.setMatrixAt(i, matrix.compose(position, quaternion, scale));
      });
      leaves.mesh.instanceMatrix.needsUpdate = true;
    },
    dispose: () => b.dispose(),
  };
}

/** A misty rolling line of round treetops on the horizon (two rows). */
function buildTreeline(b: ModelBuilder, parent: THREE.Object3D, rng: Rng): void {
  const sphere = b.own(new THREE.SphereGeometry(1, 10, 6));
  for (const [colour, z, size] of [
    [0xb8e4c8, -158, 9],
    [0xa2d8b4, -150, 7],
  ] as const) {
    const material = b.unlit(colour);
    for (let x = -170; x < 170; x += rng.range(5, 9)) {
      const r = size * rng.range(0.7, 1.3);
      const crown = b.mesh(sphere, material, parent, NO_SHADOW);
      crown.scale.set(r, r * rng.range(1.1, 1.5), 1);
      crown.position.set(x, -30 + rng.range(-3, 5), z);
    }
    // A solid band below the crowns so there are no gaps.
    const band = b.mesh(new THREE.PlaneGeometry(400, 60), material, parent, NO_SHADOW);
    band.position.set(0, -60, z);
  }
}

/** Options for one trunk layer. */
interface TrunkLayer {
  z: number;
  colour: number;
  leaf: number;
  radius: readonly [number, number];
  spacing: readonly [number, number];
  /** White emissive lift (0..1) so distant bark doesn't go muddy in shadow. */
  fogLift: number;
}

/**
 * Giant trunks across the whole stage height, with bark grooves, leafy
 * clumps on stubby branches, shelf fungi and the occasional round window.
 */
function buildTrunks(b: ModelBuilder, ctx: BiomeContext, rng: Rng, layer: TrunkLayer): void {
  // One shared lift per layer: bark, grooves, leaves and fungi all merge into one draw call.
  const bark = liftedToon(b, layer.colour, layer.fogLift);
  const groove = liftedToon(b, 0x9a7a6a, layer.fogLift);
  const leaf = liftedToon(b, layer.leaf, layer.fogLift);
  const fungus = liftedToon(b, 0xffd6a0, layer.fogLift);
  // Pale warm yellow with the layer's lift: reads as a lit window and still merges with the bark.
  const windowLight = liftedToon(b, 0xfff2a0, layer.fogLift);
  const bottom = ctx.stageStartY - TRUNK_MARGIN;
  const height = ctx.stageLength + TRUNK_MARGIN * 2;
  const trunkGeometry = b.own(new THREE.CylinderGeometry(1, 1.06, height, 14, 1, true));
  const grooveGeometry = b.own(new THREE.BoxGeometry(0.35, height, 0.3));
  // Low tessellation: these are soft, distant, fogged blobs (and there are hundreds).
  const sphere = b.own(new THREE.SphereGeometry(1, 8, 6));
  const trunks: { x: number; r: number }[] = [];
  for (let x = -70 + rng.range(0, 8); x < 70; x += rng.range(layer.spacing[0], layer.spacing[1])) trunks.push({ x, r: rng.range(layer.radius[0], layer.radius[1]) });
  for (const trunk of trunks) {
    // One merged chunk per trunk: a trunk is a single draw call, culled when off screen.
    const band = b.group(b.root, 'trunk');
    const body = b.mesh(trunkGeometry, bark, band, NO_SHADOW);
    body.scale.set(trunk.r, 1, trunk.r);
    body.position.set(trunk.x, bottom + height / 2, layer.z);
    // Three vertical grooves on the visible face.
    for (const a of [-0.5, 0.1, 0.6]) {
      const g = b.mesh(grooveGeometry, groove, band, NO_SHADOW);
      g.position.set(trunk.x + Math.sin(a) * trunk.r, bottom + height / 2, layer.z + Math.cos(a) * trunk.r);
      g.rotation.y = a;
    }
    // Leafy clump on a stubby branch, alternating sides, about every 15 m.
    for (let y = bottom + rng.range(3, 12); y < bottom + height; y += rng.range(12, 18)) {
      const side = rng.sign();
      const branchLength = rng.range(3, 6);
      const branch = b.mesh(sphere, bark, band, NO_SHADOW);
      branch.scale.set(branchLength, 0.45, 0.45);
      branch.position.set(trunk.x + side * (trunk.r + branchLength * 0.6), y, layer.z + 1);
      branch.rotation.z = side * 0.35;
      const clumpX = trunk.x + side * (trunk.r + branchLength * 1.4);
      for (let k = 0; k < 3; k++) {
        const puff = b.mesh(sphere, leaf, band, NO_SHADOW);
        puff.scale.setScalar(rng.range(1.6, 2.6));
        puff.position.set(clumpX + rng.range(-2, 2), y + 1 + rng.range(-0.5, 1.6), layer.z + 1 + rng.range(-1, 1));
      }
    }
    for (let i = 0; i < 3; i++) {
      const shelf = b.mesh(sphere, fungus, band, NO_SHADOW);
      shelf.scale.set(1.2, 0.3, 0.8);
      shelf.position.set(trunk.x + rng.range(-0.5, 0.5) * trunk.r, bottom + rng.range(2, height - 2), layer.z + trunk.r);
    }
    if (rng.chance(0.6)) {
      // A round tree-house window with a warm light: someone lives here!
      const frame = b.mesh(new THREE.TorusGeometry(0.75, 0.18, 8, 18), groove, band, NO_SHADOW);
      const glow = b.mesh(new THREE.CircleGeometry(0.75, 18), windowLight, band, NO_SHADOW);
      const y = ctx.stageStartY + rng.range(10, ctx.stageLength - 10);
      frame.position.set(trunk.x, y, layer.z + trunk.r + 0.05);
      glow.position.set(trunk.x, y, layer.z + trunk.r + 0.02);
    }
    fastMergeStatic(b, band);
    band.userData['keepSeparate'] = true;
  }
}

/** A few faint, slanted additive sunbeams. Returns their shared material for the "breathing". */
function buildSunbeams(b: ModelBuilder, ctx: BiomeContext, rng: Rng): THREE.MeshBasicMaterial {
  const material = b.own(
    new THREE.MeshBasicMaterial({ color: 0xfff6c8, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
  );
  // Vertical alpha gradient (bright at the top, fading down) via RGBA vertex colours.
  const geometry = b.own(new THREE.PlaneGeometry(4, 60, 1, 2));
  const positions = geometry.attributes['position'] as THREE.BufferAttribute;
  const colours: number[] = [];
  for (let i = 0; i < positions.count; i++) {
    const alpha = THREE.MathUtils.clamp(positions.getY(i) / 30 + 0.5, 0, 1);
    colours.push(1, 1, 1, alpha);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 4));
  material.vertexColors = true;
  for (let y = ctx.stageStartY + 10; y < ctx.stageStartY + ctx.stageLength; y += rng.range(22, 34)) {
    const beam = b.mesh(geometry, material, b.root, NO_SHADOW);
    beam.position.set(rng.range(-14, 14), y, -22);
    beam.rotation.z = -0.35;
    beam.scale.x = rng.range(0.8, 1.8);
    beam.renderOrder = -1;
    // Additive + RGBA colours can't be batched; keep each beam (few of them) as is.
    beam.userData['keepSeparate'] = true;
  }
  return material;
}

/** A branch stub poking in from the side with leaf clusters and a little treasure. */
function buildBranchStub(b: ModelBuilder, group: THREE.Group, side: -1 | 1, rng: Rng): void {
  const bark = b.toon(C.bark);
  const leafColours = [C.leaf, C.leafLight, C.leafDark];
  const sphere = b.own(new THREE.SphereGeometry(1, 10, 7));
  const length = rng.range(3, 4.5);
  const branch = b.mesh(sphere, bark, group, NO_SHADOW);
  branch.scale.set(length, 0.35, 0.4);
  branch.position.set(side * length * 0.4, 0, 0);
  branch.rotation.z = -side * rng.range(0.05, 0.25);
  // Leaf cluster at the outer end (towards the screen edge).
  for (let i = 0; i < 6; i++) {
    const puff = b.mesh(sphere, b.toon(rng.pick(leafColours)), group, NO_SHADOW);
    puff.scale.setScalar(rng.range(0.7, 1.2));
    puff.position.set(side * (length * 0.9 + rng.range(-0.8, 1.4)), rng.range(-0.2, 1.4), rng.range(-0.6, 0.6));
  }
  const roll = rng.next();
  const x = side * length * rng.range(0.15, 0.45);
  if (roll < 0.4) {
    // A trio of tiny mushrooms.
    for (let i = 0; i < 3; i++) {
      const s = 0.6 + i * 0.25;
      const stem = b.mesh(new THREE.CylinderGeometry(0.08 * s, 0.1 * s, 0.35 * s, 8), b.toon(C.mushroomStem), group, NO_SHADOW);
      stem.position.set(x + i * 0.35, 0.3 + 0.17 * s, 0.2);
      const cap = b.mesh(new THREE.SphereGeometry(0.22 * s, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), b.toon(i === 1 ? C.mushroomCap : 0xffb0c0), group, NO_SHADOW);
      cap.position.set(x + i * 0.35, 0.3 + 0.34 * s, 0.2);
    }
  } else if (roll < 0.7) {
    // A bird house hanging under the branch.
    const house = b.mesh(new THREE.BoxGeometry(0.8, 0.8, 0.7), b.toon(rng.pick([0xa8d8ff, 0xffc0d8, 0xfff0a0])), group, NO_SHADOW);
    house.position.set(x, -1.2, 0.2);
    const roof = b.mesh(new THREE.ConeGeometry(0.7, 0.5, 4), b.toon(0xe88a8a), group, NO_SHADOW);
    roof.rotation.y = Math.PI / 4;
    roof.position.set(x, -0.55, 0.2);
    const hole = b.mesh(new THREE.CircleGeometry(0.14, 12), b.toon(0x5a4050), group, NO_SHADOW);
    hole.position.set(x, -1.15, 0.56);
    const string = b.mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.5, 4), b.toon(C.rope), group, NO_SHADOW);
    string.position.set(x, -0.2, 0.2);
  } else {
    // Flowers along the branch.
    for (let i = 0; i < 3; i++) {
      const flower = b.mesh(new THREE.SphereGeometry(0.14, 8, 6), b.toon(rng.pick([C.flower, 0xfff3a0, 0xffffff])), group, NO_SHADOW);
      flower.position.set(x + i * 0.5 * side, 0.35, 0.2);
    }
  }
  // A dangling vine.
  if (rng.chance(0.5)) {
    const vine = b.mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.5, 5), b.toon(C.vine), group, NO_SHADOW);
    vine.position.set(side * length * 0.7, -1.2, 0.3);
  }
}

/** Leaves drifting down near the camera: one instanced mesh, coloured per leaf. */
function buildFallingLeaves(b: ModelBuilder, rng: Rng): { mesh: THREE.InstancedMesh; params: FallingLeaf[] } {
  // A leaf is a flattened, pointed lens: a sphere squashed and stretched.
  const geometry = b.own(new THREE.SphereGeometry(1, 10, 6));
  geometry.scale(0.32, 0.05, 0.18);
  const material = b.toon(0xffffff, { side: THREE.DoubleSide });
  const mesh = b.own(new THREE.InstancedMesh(geometry, material, LEAF_COUNT));
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  // Instances move around the camera; the default bounds (one leaf at the origin) would cull them.
  mesh.frustumCulled = false;
  mesh.userData['keepSeparate'] = true;
  const colour = new THREE.Color();
  const params: FallingLeaf[] = [];
  for (let i = 0; i < LEAF_COUNT; i++) {
    colour.setHex(rng.pick([C.leaf, C.leafLight, C.autumn, C.leafLight, 0xffd27a]));
    mesh.setColorAt(i, colour);
    params.push({ x: rng.range(-12, 12), y: rng.range(0, LEAF_BOX_HEIGHT), z: rng.range(-14, -5), speed: rng.range(0.5, 1.1), phase: rng.range(0, 6), scale: rng.range(0.8, 1.3) });
  }
  b.root.add(mesh);
  return { mesh, params };
}
