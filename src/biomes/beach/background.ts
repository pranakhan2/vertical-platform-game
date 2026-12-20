/**
 * Sandy Beach background for one stage.
 *
 * Layers, far to near (real 3D depth gives the parallax for free: the
 * camera moves up and distant layers slide by more slowly):
 *   z ≈ -150  sun with a soft glow
 *   z ≈ -140  sea horizon with islands and a sailboat (just below the stage
 *             start, so it sinks out of view as you climb into the sky)
 *   z ≈ -95…-25  three layers of drifting puffy clouds spread over the stage
 *   z ≈ -20   seagulls gliding across
 *   z ≈ -9    sandy cliff stacks with palm trees left & right of the play
 *             column (mostly visible on wide screens)
 *
 * All layout is relative to `ctx.stageStartY`, deterministic via `ctx.rng`.
 */
import * as THREE from 'three';
import { ModelBuilder } from '../../render/ModelBuilder';
import { glowMaterial } from '../../render/materials';
import { puffCloud } from '../../render/geometry';
import type { Rng } from '../../core/Rng';
import type { BiomeBackground, BiomeContext, BiomeViewState } from '../types';
import { BEACH_COLOURS } from './palette';

/** A cloud and its drift parameters. */
interface DriftingCloud {
  object: THREE.Object3D;
  speed: number;
  /** Half-width (m) of the band it wraps within. */
  range: number;
  baseX: number;
}

/** A seagull and its flight parameters. */
interface Gull {
  object: THREE.Group;
  wings: THREE.Object3D[];
  speed: number;
  baseX: number;
  baseY: number;
  phase: number;
}

const HORIZON_Z = -140;
/** Horizon sits this far below the stage start (m); see file header. */
const HORIZON_DROP = 14;
const CLIFF_Z = -9;
/** Vertical spacing (m) of cliff stacks along the column sides. */
const CLIFF_SPACING = 7;

export function createBeachBackground(ctx: BiomeContext): BiomeBackground {
  const b = new ModelBuilder('beach-background');
  const rng = ctx.rng;
  const horizonY = ctx.stageStartY - HORIZON_DROP;

  buildSun(b, ctx);
  const boat = buildSeaAndIslands(b, rng, horizonY);
  const clouds = buildClouds(b, ctx);
  const gulls = buildGulls(b, ctx);
  buildCliffs(b, ctx);
  // Everything not flagged keepSeparate (clouds, gulls, boat) is static: merge it.
  b.mergeStatic();

  return {
    root: b.root,
    update(view: BiomeViewState) {
      const t = view.time;
      for (const cloud of clouds) {
        // Drift and wrap inside [-range, range].
        const span = cloud.range * 2;
        const x = ((((cloud.baseX + t * cloud.speed + cloud.range) % span) + span) % span) - cloud.range;
        cloud.object.position.x = x;
      }
      for (const gull of gulls) {
        const span = 90;
        gull.object.position.x = ((((gull.baseX + t * gull.speed + span / 2) % span) + span) % span) - span / 2;
        gull.object.position.y = gull.baseY + Math.sin(t * 0.8 + gull.phase) * 0.6;
        const flap = Math.sin(t * 7 + gull.phase) * 0.5;
        gull.wings[0]!.rotation.z = 0.25 + flap;
        gull.wings[1]!.rotation.z = -0.25 - flap;
      }
      boat.position.x = -20 + Math.sin(t * 0.05) * 18;
      boat.rotation.z = Math.sin(t * 1.2) * 0.04;
    },
    dispose: () => b.dispose(),
  };
}

/** Big friendly sun with a halo. */
function buildSun(b: ModelBuilder, ctx: BiomeContext): void {
  const sun = b.mesh(new THREE.CircleGeometry(9, 40), b.unlit(BEACH_COLOURS.sun, { fog: false }), b.root, { cast: false, receive: false });
  sun.position.set(26, ctx.stageStartY + 18, -150);
  const halo = new THREE.Sprite(b.own(glowMaterial(0xfff0b0, 0.55)));
  halo.scale.setScalar(55);
  halo.position.copy(sun.position).add(new THREE.Vector3(0, 0, 1));
  b.root.add(halo);
}

/** Sea plane with horizon gradient, sparkle streaks, islands and a sailboat. Returns the boat. */
function buildSeaAndIslands(b: ModelBuilder, rng: Rng, horizonY: number): THREE.Object3D {
  // A tall plane whose top edge is the horizon; vertex colours fade from light (far) to deep.
  const seaHeight = 90;
  const geometry = new THREE.PlaneGeometry(700, seaHeight, 1, 6);
  geometry.translate(0, -seaHeight / 2, 0);
  const positions = geometry.attributes['position'] as THREE.BufferAttribute;
  const far = new THREE.Color(BEACH_COLOURS.seaFar);
  const near = new THREE.Color(BEACH_COLOURS.seaNear);
  const colours: number[] = [];
  for (let i = 0; i < positions.count; i++) {
    const t = Math.min(1, -positions.getY(i) / 30);
    const c = far.clone().lerp(near, t);
    colours.push(c.r, c.g, c.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  const sea = b.mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }), b.root, { cast: false, receive: false });
  sea.position.set(0, horizonY, HORIZON_Z);

  // Sparkle streaks on the water.
  const streak = b.unlit(0xffffff, { fog: false, transparent: true, opacity: 0.7 });
  const streakGeometry = new THREE.PlaneGeometry(1, 0.25);
  for (let i = 0; i < 26; i++) {
    const mesh = b.mesh(streakGeometry, streak, b.root, { cast: false, receive: false });
    mesh.scale.x = rng.range(2, 7);
    mesh.position.set(rng.range(-110, 110), horizonY - rng.range(1, 24), HORIZON_Z + 0.5);
  }

  // Distant islands: soft humps with tiny palm silhouettes.
  const islandMaterial = b.unlit(0x9fd4b0, { fog: false });
  const islandSand = b.unlit(0xf8e2b4, { fog: false });
  for (const [x, size] of [
    [-70, 9],
    [-48, 5],
    [55, 12],
  ] as const) {
    const hump = b.mesh(new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), islandMaterial, b.root, { cast: false, receive: false });
    hump.scale.set(size, size * 0.45, 1);
    hump.position.set(x, horizonY - 0.2, HORIZON_Z + 1);
    const beachStrip = b.mesh(new THREE.PlaneGeometry(size * 2.3, 0.6), islandSand, b.root, { cast: false, receive: false });
    beachStrip.position.set(x, horizonY - 0.1, HORIZON_Z + 1.2);
    const palm = buildPalm(b, 0x6fb98a, 0x8fbf9a, size * 0.12);
    palm.position.set(x + size * 0.2, horizonY + size * 0.4, HORIZON_Z + 1.4);
  }

  // A little sailboat.
  const boat = b.group(b.root, 'boat');
  boat.userData['keepSeparate'] = true;
  const hull = b.mesh(new THREE.CylinderGeometry(1.6, 1.1, 0.7, 16, 1, false, 0, Math.PI), b.unlit(0xff8f8f, { fog: false }), boat, { cast: false, receive: false });
  hull.rotation.z = Math.PI;
  hull.rotation.y = Math.PI / 2;
  hull.scale.set(1, 1, 2);
  const sailShape = new THREE.Shape();
  sailShape.moveTo(0, 0);
  sailShape.lineTo(0, 3.4);
  sailShape.lineTo(2.2, 0.2);
  sailShape.closePath();
  const sail = b.mesh(new THREE.ShapeGeometry(sailShape), b.unlit(0xffffff, { fog: false }), boat, { cast: false, receive: false });
  sail.position.set(-0.3, 0.5, 0.1);
  boat.position.set(-20, horizonY - 1.4, HORIZON_Z + 2);
  return boat;
}

/** Three depth layers of clouds spread across the stage height. */
function buildClouds(b: ModelBuilder, ctx: BiomeContext): DriftingCloud[] {
  const rng = ctx.rng;
  const clouds: DriftingCloud[] = [];
  const layers = [
    { z: -95, count: 16, size: [5, 8], speed: 0.25, range: 90, tint: 0xfdfdff },
    { z: -55, count: 16, size: [3, 5], speed: 0.45, range: 55, tint: 0xffffff },
    { z: -26, count: 12, size: [1.6, 2.8], speed: 0.7, range: 32, tint: 0xffffff },
  ] as const;
  const bottom = ctx.stageStartY - 20;
  const height = ctx.stageLength + 40;
  for (const layer of layers) {
    const material = b.toon(layer.tint, { emissive: 0xffffff, emissiveIntensity: 0.25 });
    for (let i = 0; i < layer.count; i++) {
      const cloud = puffCloud(rng.next.bind(rng), material, rng.range(layer.size[0], layer.size[1]), rng.int(3, 6));
      cloud.traverse((node) => {
        if ((node as THREE.Mesh).isMesh) b.own((node as THREE.Mesh).geometry);
      });
      // Even vertical spread with jitter so no stretch of sky is empty.
      cloud.position.set(0, bottom + ((i + rng.range(0.1, 0.9)) / layer.count) * height, layer.z + rng.range(-4, 4));
      b.root.add(cloud);
      // Each cloud drifts on its own: merge its puffs into one mesh, keep it separate from the rest.
      b.mergeStatic(cloud);
      cloud.userData['keepSeparate'] = true;
      clouds.push({ object: cloud, speed: layer.speed * rng.range(0.7, 1.3), range: layer.range, baseX: rng.range(-layer.range, layer.range) });
    }
  }
  return clouds;
}

/** A handful of seagulls: two tilted wing planks each. */
function buildGulls(b: ModelBuilder, ctx: BiomeContext): Gull[] {
  const rng = ctx.rng;
  const material = b.unlit(0xffffff);
  const wingGeometry = new THREE.CapsuleGeometry(0.09, 0.9, 3, 6);
  wingGeometry.rotateZ(Math.PI / 2);
  wingGeometry.translate(0.5, 0, 0);
  const gulls: Gull[] = [];
  for (let i = 0; i < 7; i++) {
    const gull = b.group(b.root, 'gull');
    gull.userData['keepSeparate'] = true;
    const wings: THREE.Object3D[] = [];
    for (const side of [1, -1]) {
      const pivot = b.group(gull);
      const wing = b.mesh(wingGeometry, material, pivot, { cast: false, receive: false });
      wing.scale.x = side;
      wings.push(pivot);
    }
    gull.scale.setScalar(rng.range(0.7, 1.1));
    gull.position.z = -20 - rng.range(0, 8);
    gulls.push({
      object: gull,
      wings,
      speed: rng.range(1.2, 2.4) * rng.sign(),
      baseX: rng.range(-45, 45),
      baseY: ctx.stageStartY + rng.range(5, ctx.stageLength),
      phase: rng.range(0, 6),
    });
  }
  return gulls;
}

/** Sandy rock stacks with palms flanking the play column. */
function buildCliffs(b: ModelBuilder, ctx: BiomeContext): void {
  const rng = ctx.rng;
  const rock = b.toon(BEACH_COLOURS.rock);
  const rockShade = b.toon(BEACH_COLOURS.rockShade);
  const grass = b.toon(BEACH_COLOURS.palmLeaf);
  const sphere = new THREE.SphereGeometry(1, 12, 9);
  b.own(sphere);
  const columnEdge = ctx.columnWidth / 2;
  for (let y = ctx.stageStartY - 10; y < ctx.stageStartY + ctx.stageLength + 10; y += CLIFF_SPACING) {
    for (const side of [-1, 1]) {
      const stack = b.group(b.root, 'cliff');
      const x = side * (columnEdge + rng.range(4.5, 8));
      stack.position.set(x, y + rng.range(-2, 2), CLIFF_Z + rng.range(-2, 1.5));
      // Two or three blobby boulders stacked up.
      const parts = rng.int(2, 3);
      let height = 0;
      for (let i = 0; i < parts; i++) {
        const radius = rng.range(1.4, 2.4) * (1 - i * 0.18);
        const boulder = b.mesh(sphere, i % 2 === 0 ? rock : rockShade, stack, { cast: false, receive: true });
        boulder.scale.set(radius * 1.3, radius * 0.8, radius);
        boulder.position.set(rng.range(-0.6, 0.6), height + radius * 0.6, 0);
        height += radius * 1.1;
      }
      const tuft = b.mesh(sphere, grass, stack, { cast: false, receive: true });
      tuft.scale.set(1.5, 0.35, 1.1);
      tuft.position.set(0, height + 0.1, 0);
      if (rng.chance(0.55)) {
        const palm = buildPalm(b, BEACH_COLOURS.palmTrunk, BEACH_COLOURS.palmLeaf, rng.range(0.8, 1.1));
        stack.add(palm);
        palm.position.set(rng.range(-0.5, 0.5), height, 0);
        palm.rotation.z = -side * rng.range(0.1, 0.3);
      }
      // One mesh per stack (not one for the whole stage) so off-screen stacks are frustum-culled.
      b.mergeStatic(stack);
      stack.userData['keepSeparate'] = true;
    }
  }
}

/** A cartoon palm: segmented curved trunk and drooping leaves. Returns its group. */
function buildPalm(b: ModelBuilder, trunkColour: number, leafColour: number, scale: number): THREE.Group {
  const palm = b.group(b.root, 'palm');
  palm.scale.setScalar(scale);
  const trunkMaterial = b.toon(trunkColour);
  const leafMaterial = b.toon(leafColour, { side: THREE.DoubleSide });
  const segment = b.own(new THREE.CylinderGeometry(0.22, 0.28, 0.75, 8));
  let x = 0;
  for (let i = 0; i < 6; i++) {
    const piece = b.mesh(segment, trunkMaterial, palm, { cast: false, receive: false });
    x += i * 0.04;
    piece.position.set(x, 0.35 + i * 0.68, 0);
    piece.rotation.z = -0.06 * i;
  }
  const crown = new THREE.Vector3(x + 0.1, 4.3, 0);
  const leafGeometry = b.own(new THREE.SphereGeometry(1, 8, 5));
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    const leaf = b.mesh(leafGeometry, leafMaterial, palm, { cast: false, receive: false });
    leaf.scale.set(1.5, 0.12, 0.42);
    leaf.position.copy(crown).add(new THREE.Vector3(Math.cos(angle) * 1.1, -0.25, Math.sin(angle) * 1.1));
    leaf.rotation.set(0, -angle, -0.45);
  }
  const coconut = b.mesh(leafGeometry, b.toon(0x8a5a3a), palm, { cast: false, receive: false });
  coconut.scale.setScalar(0.22);
  coconut.position.copy(crown).add(new THREE.Vector3(0.15, -0.3, 0.2));
  return palm;
}
