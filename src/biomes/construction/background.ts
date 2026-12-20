/**
 * Construction Site background for one stage.
 *
 * Layers, far to near:
 *   z ≈ -160  sun with a soft glow                         (trails the camera)
 *   z ≈ -150  pale city skyline silhouettes                 (trails the camera)
 *   z ≈ -105  tower cranes with slowly swinging hooks + loads
 *   z ≈ -95…-35  drifting clouds
 *   z ≈ -75 / -55  two half-built skyscrapers: concrete floors, coral columns,
 *             steel-blue columns, glass and minty safety nets on some floors
 *   z ≈ -10   scaffold towers with planks, cones and buckets flanking the column
 *
 * Static parts are merged in chunks (one tower chunk = several floors) so the
 * renderer can cull what's off screen. Layout is relative to the stage and
 * deterministic via `ctx.rng`.
 */
import * as THREE from 'three';
import type { Rng } from '../../core/Rng';
import { roundedSlab } from '../../render/geometry';
import { fastMergeStatic } from '../common/fastMerge';
import { ModelBuilder } from '../../render/ModelBuilder';
import { buildCloudLayers, buildFlankers, buildGlowDisc, liftedToon } from '../common/backgroundParts';
import { followCamera, updateDrifters } from '../common/motion';
import { NO_SHADOW } from '../common/skinParts';
import type { BiomeBackground, BiomeContext, BiomeViewState } from '../types';
import { CONSTRUCTION_COLOURS as C } from './palette';
import { addCone } from './platformSkins';

/** Height (m) of one storey of the half-built towers. */
const STOREY = 4.2;
/** Storeys merged into one mesh chunk (≈ 25 m: about one screen at that depth). */
const STOREYS_PER_CHUNK = 6;
/** How strongly the far layers (sun, skyline) trail the camera (see common/motion.ts). */
const FAR_FOLLOW = 0.82;
/** Shared haze lift (white emissive) for every crane part, so a crane is ~2 draw calls. */
const CRANE_LIFT = 0.2;

/** A crane hook swinging like a slow pendulum. */
interface SwingingHook {
  pivot: THREE.Object3D;
  /** Swing amplitude (rad) and angular speed (rad/s). */
  amplitude: number;
  speed: number;
  phase: number;
}

/** Builds the background for one Construction Site stage. */
export function createConstructionBackground(ctx: BiomeContext): BiomeBackground {
  const b = new ModelBuilder('construction-background');
  const rng = ctx.rng;

  const far = b.group(b.root, 'far');
  far.userData['keepSeparate'] = true;
  buildGlowDisc(b, far, new THREE.Vector3(-30, 22, -160), 8, C.sun, 0xfff0c0, 6, 0.55);
  buildSkyline(b, far, rng);
  fastMergeStatic(b, far);

  const hooks = buildCranes(b, ctx);
  const clouds = buildCloudLayers(b, ctx, [
    // Unfogged: the dusty apricot fog would otherwise turn the clouds beige.
    { z: -95, count: 12, size: [5, 8], speed: 0.22, halfRange: 90, colour: 0xfffaf4, glow: 0.3, fog: false },
    { z: -50, count: 10, size: [2.6, 4.2], speed: 0.4, halfRange: 55, colour: 0xffffff, glow: 0.3, fog: false },
  ]);
  // Two towers framing the column: their inner halves show even on narrow portrait screens.
  buildTower(b, ctx, rng, -15, -75, 22, 0.45);
  buildTower(b, ctx, rng, 15, -55, 14, 0.6);
  const scaffoldKit = createScaffoldKit(b);
  buildFlankers(b, ctx, { spacing: 9, offset: [3.5, 6.5], z: [-11, -8], build: (builder, group, side, r) => buildScaffold(builder, scaffoldKit, group, side, r) });
  fastMergeStatic(b, b.root);

  return {
    root: b.root,
    update(view: BiomeViewState) {
      followCamera(far, ctx.stageStartY, view.cameraY, FAR_FOLLOW);
      updateDrifters(clouds, view.time);
      for (const hook of hooks) hook.pivot.rotation.z = Math.sin(view.time * hook.speed + hook.phase) * hook.amplitude;
    },
    dispose: () => b.dispose(),
  };
}

/** Rounded lavender skyline blocks, two tones, laid out around local y = 0 of the far layer. */
function buildSkyline(b: ModelBuilder, parent: THREE.Object3D, rng: Rng): void {
  const back = b.unlit(C.skylineFar);
  const front = b.unlit(C.skylineNear);
  const block = b.own(new THREE.BoxGeometry(1, 1, 1));
  for (const [material, z, minH, maxH] of [
    [back, -152, 14, 34],
    [front, -148, 8, 24],
  ] as const) {
    for (let x = -150; x < 150; x += rng.range(7, 13)) {
      const width = rng.range(6, 11);
      const height = rng.range(minH, maxH);
      const building = b.mesh(block, material, parent, NO_SHADOW);
      building.scale.set(width, height, 1);
      // The base sits well below the screen, so only rooftops show above the haze.
      building.position.set(x, -30 + height / 2, z);
      if (rng.chance(0.35)) {
        // A rooftop antenna or a little dome adds charm to the silhouette.
        const top = b.mesh(block, material, parent, NO_SHADOW);
        top.scale.set(0.4, rng.range(3, 6), 1);
        top.position.set(x + rng.range(-1, 1), -30 + height + top.scale.y / 2, z);
      }
    }
  }
}

/**
 * A half-built skyscraper: concrete floor slabs and coral columns all the way
 * up the stage, glass on most floors, minty safety nets on some, and a few
 * bare-girder storeys with nothing in them yet.
 */
function buildTower(b: ModelBuilder, ctx: BiomeContext, rng: Rng, x: number, z: number, width: number, fogLift: number): void {
  // Shared lift values so concrete + girders merge into one draw call, glass + nets into another.
  const slab = liftedToon(b, C.concrete, fogLift * 0.3);
  // Steel-blue columns (not coral): coral is reserved for the girder PLATFORMS so they stand out.
  const column = liftedToon(b, C.steel, fogLift * 0.3);
  const glass = liftedToon(b, C.glass, 0.3, { transparent: true, opacity: 0.7 });
  const net = liftedToon(b, C.net, 0.3, { transparent: true, opacity: 0.7 });
  const lamp = b.toon(0xfff2b0, { emissive: 0xffe680, emissiveIntensity: 1 });
  const slabGeometry = b.own(roundedSlab(width, 0.6, 8, 0.2, 1));
  const columnGeometry = b.own(new THREE.BoxGeometry(0.7, STOREY - 0.6, 0.7));
  const paneGeometry = b.own(new THREE.PlaneGeometry(1, 1));
  const lampGeometry = b.own(new THREE.SphereGeometry(0.25, 8, 6));
  const columns = 5;
  const bottom = ctx.stageStartY - 20;
  const top = ctx.stageStartY + ctx.stageLength + 20;
  let chunk: THREE.Group | null = null;
  let storey = 0;
  for (let y = bottom; y < top; y += STOREY, storey++) {
    if (storey % STOREYS_PER_CHUNK === 0) {
      if (chunk) finishChunk(b, chunk);
      chunk = b.group(b.root, 'tower-chunk');
    }
    const g = chunk!;
    const floor = b.mesh(slabGeometry, slab, g, NO_SHADOW);
    floor.position.set(x, y, z);
    const kind = rng.next();
    for (let i = 0; i < columns; i++) {
      const cx = x + (i / (columns - 1) - 0.5) * (width - 1.2);
      const c = b.mesh(columnGeometry, column, g, NO_SHADOW);
      c.position.set(cx, y + STOREY / 2, z + 3.4);
      if (i < columns - 1) {
        const bayWidth = (width - 1.2) / (columns - 1) - 0.7;
        const bayX = cx + (width - 1.2) / (columns - 1) / 2;
        if (kind < 0.45) {
          // Glazed bay.
          const pane = b.mesh(paneGeometry, glass, g, NO_SHADOW);
          pane.scale.set(bayWidth, STOREY - 0.8, 1);
          pane.position.set(bayX, y + STOREY / 2, z + 3.2);
        } else if (kind < 0.7) {
          // Safety net bay.
          const pane = b.mesh(paneGeometry, net, g, NO_SHADOW);
          pane.scale.set(bayWidth, STOREY - 0.8, 1);
          pane.position.set(bayX, y + STOREY / 2, z + 3.5);
        }
        // Otherwise: open bay, you can see through to the sky. A work lamp sometimes.
        else if (rng.chance(0.3)) {
          const l = b.mesh(lampGeometry, lamp, g, NO_SHADOW);
          l.position.set(bayX, y + STOREY - 0.9, z + 2.5);
        }
      }
    }
  }
  if (chunk) finishChunk(b, chunk);
}

/** Merges a chunk and keeps it as its own cullable mesh. */
function finishChunk(b: ModelBuilder, chunk: THREE.Group): void {
  fastMergeStatic(b, chunk);
  chunk.userData['keepSeparate'] = true;
}

/**
 * Two tower cranes (one at ~1/3 and one at ~5/6 of the stage) with lattice
 * masts, a jib and a hook on a cable carrying a load. Returns the hooks.
 */
function buildCranes(b: ModelBuilder, ctx: BiomeContext): SwingingHook[] {
  const rng = ctx.rng;
  const yellow = liftedToon(b, C.crane, CRANE_LIFT);
  const dark = liftedToon(b, C.craneDark, CRANE_LIFT);
  const cable = b.unlit(0x8a7f98);
  const hooks: SwingingHook[] = [];
  const bar = b.own(new THREE.BoxGeometry(1, 1, 1));
  for (const [fraction, side] of [
    [0.32, rng.sign()],
    [0.82, rng.sign()],
  ] as const) {
    const z = -105;
    const crane = b.group(b.root, 'crane');
    const jibY = ctx.stageStartY + ctx.stageLength * fraction;
    const mastX = side * rng.range(14, 22);
    crane.position.set(mastX, jibY, z);
    // Mast: two legs plus zig-zag braces, from far below up to the jib.
    const mastHeight = 70;
    for (const legX of [-0.8, 0.8]) {
      const leg = b.mesh(bar, yellow, crane, NO_SHADOW);
      leg.scale.set(0.3, mastHeight, 0.3);
      leg.position.set(legX, -mastHeight / 2, 0);
    }
    for (let y = -mastHeight; y < 0; y += 2) {
      const brace = b.mesh(bar, dark, crane, NO_SHADOW);
      brace.scale.set(2.2, 0.18, 0.18);
      brace.rotation.z = (y / 2) % 2 === 0 ? 0.75 : -0.75;
      brace.position.set(0, y + 1, 0);
    }
    // Jib pointing towards the play column, counter-jib with a weight behind.
    const jibLength = 26;
    const toward = -Math.sign(mastX);
    const jib = b.mesh(bar, yellow, crane, NO_SHADOW);
    jib.scale.set(jibLength, 0.8, 0.5);
    jib.position.set((toward * jibLength) / 2, 0.4, 0);
    const counter = b.mesh(bar, yellow, crane, NO_SHADOW);
    counter.scale.set(9, 0.7, 0.5);
    counter.position.set(-toward * 4.5, 0.4, 0);
    const weight = b.mesh(roundedSlab(2.6, 2, 1.4, 0.4), liftedToon(b, C.concreteDark, CRANE_LIFT), crane, NO_SHADOW);
    weight.position.set(-toward * 7.5, 0.6, 0);
    const peak = b.mesh(new THREE.ConeGeometry(0.9, 4, 4), yellow, crane, NO_SHADOW);
    peak.position.set(0, 2.6, 0);
    // Tie lines from the peak to the jib tips.
    for (const [tipX, length] of [
      [toward * jibLength * 0.75, jibLength * 0.78],
      [-toward * 8, 9],
    ] as const) {
      const tie = b.mesh(bar, cable, crane, NO_SHADOW);
      tie.scale.set(length, 0.1, 0.1);
      tie.position.set(tipX / 2, 2.4, 0);
      tie.rotation.z = Math.atan2(0.6 - 4.4, tipX) + (tipX < 0 ? Math.PI : 0);
    }
    // Operator cab with a round window.
    const cab = b.mesh(roundedSlab(2, 1.6, 1.6, 0.4), liftedToon(b, 0xfff4dc, CRANE_LIFT), crane, NO_SHADOW);
    cab.position.set(toward * 1.6, 0, 0.6);
    const window = b.mesh(new THREE.CircleGeometry(0.45, 16), b.unlit(0x9fd3ff), crane, NO_SHADOW);
    window.position.set(toward * 1.6, -0.75, 1.42);
    // Trolley + swinging hook (kept separate so it can animate).
    const trolleyX = toward * rng.range(12, 20);
    const pivot = b.group(crane, 'hook');
    pivot.position.set(trolleyX, 0, 0.3);
    pivot.userData['keepSeparate'] = true;
    const cableLength = rng.range(8, 14);
    const line = b.mesh(bar, cable, pivot, NO_SHADOW);
    line.scale.set(0.1, cableLength, 0.1);
    line.position.y = -cableLength / 2;
    const hook = b.mesh(new THREE.TorusGeometry(0.45, 0.14, 8, 14, Math.PI * 1.4), liftedToon(b, C.steelDark, CRANE_LIFT), pivot, NO_SHADOW);
    hook.position.y = -cableLength - 0.4;
    hook.rotation.z = Math.PI * 0.8;
    const load = buildLoad(b, pivot, rng);
    load.position.y = -cableLength - 1.2;
    fastMergeStatic(b, pivot);
    hooks.push({ pivot, amplitude: rng.range(0.06, 0.12), speed: rng.range(0.45, 0.7), phase: rng.range(0, 6) });
    fastMergeStatic(b, crane);
    crane.userData['keepSeparate'] = true;
  }
  return hooks;
}

/** What hangs from a crane hook: a bundle of girders or a pallet of bricks. */
function buildLoad(b: ModelBuilder, parent: THREE.Object3D, rng: Rng): THREE.Group {
  const load = b.group(parent, 'load');
  if (rng.chance(0.5)) {
    for (let i = 0; i < 3; i++) {
      const beam = b.mesh(roundedSlab(7, 0.5, 0.6, 0.15), liftedToon(b, i === 1 ? C.girderDark : C.girder, CRANE_LIFT), load, NO_SHADOW);
      beam.position.set((i - 1) * 0.3, -i * 0.5, (i - 1) * 0.6);
    }
  } else {
    const pallet = b.mesh(roundedSlab(3.4, 0.35, 2, 0.1), liftedToon(b, C.wood, CRANE_LIFT), load, NO_SHADOW);
    pallet.position.y = -1.9;
    const bricks = b.mesh(roundedSlab(3, 1.5, 1.8, 0.2), liftedToon(b, C.brick, CRANE_LIFT), load, NO_SHADOW);
    bricks.position.y = -0.4;
  }
  // Two slings from the hook to the load.
  for (const side of [-1, 1]) {
    const sling = b.mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.4, 5), b.unlit(0x8a7f98), load, NO_SHADOW);
    sling.position.set(side * 0.6, 0.5, 0);
    sling.rotation.z = side * 0.6;
  }
  return load;
}

/** Geometries and materials shared by every scaffold of one background (built once: speed). */
interface ScaffoldKit {
  /** Unit-height pole / rail / brace (scaled along its length). */
  rod: THREE.BufferGeometry;
  deck: THREE.BufferGeometry;
  bucket: THREE.BufferGeometry;
  bricks: THREE.BufferGeometry;
  pole: THREE.Material;
  plank: THREE.Material;
  brick: THREE.Material;
  buckets: THREE.Material[];
}

/** Creates the scaffold kit (owned by the builder). */
function createScaffoldKit(b: ModelBuilder): ScaffoldKit {
  return {
    rod: b.own(new THREE.CylinderGeometry(1, 1, 1, 6)),
    deck: b.own(roundedSlab(1, 0.22, 2, 0.06, 1)),
    bucket: b.own(new THREE.CylinderGeometry(0.3, 0.24, 0.5, 12)),
    bricks: b.own(roundedSlab(0.9, 0.5, 0.6, 0.08, 1)),
    pole: b.toon(C.steel),
    plank: b.toon(C.wood),
    brick: b.toon(C.brick),
    buckets: [0x8fd3ff, 0xff9fb8, 0xfff0a0].map((c) => b.toon(c)),
  };
}

/** One scaffold tower: poles, plank decks, rails, a cross brace and some site clutter. */
function buildScaffold(b: ModelBuilder, kit: ScaffoldKit, group: THREE.Group, side: -1 | 1, rng: Rng): void {
  const height = rng.range(7, 10);
  const width = rng.range(3.2, 4.6);
  const rod = (radius: number, length: number) => {
    const mesh = b.mesh(kit.rod, kit.pole, group, NO_SHADOW);
    mesh.scale.set(radius, length, radius);
    return mesh;
  };
  for (const x of [-width / 2, width / 2]) {
    for (const z of [-0.8, 0.8]) rod(0.1, height).position.set(x, height / 2, z);
  }
  for (let y = 2.4; y < height; y += 3) {
    const deck = b.mesh(kit.deck, kit.plank, group, NO_SHADOW);
    deck.scale.x = width + 0.5;
    deck.position.set(0, y, 0);
    // Rail at the front of each deck.
    const rail = rod(0.07, width);
    rail.rotation.z = Math.PI / 2;
    rail.position.set(0, y + 0.9, 0.85);
    // Clutter on the deck: a cone, a bucket or a stack of bricks.
    const roll = rng.next();
    const x = rng.range(-width / 3, width / 3);
    if (roll < 0.4) addCone(b, group, x, y, 0.2, 1.3);
    else if (roll < 0.65) b.mesh(kit.bucket, rng.pick(kit.buckets), group, NO_SHADOW).position.set(x, y + 0.25, 0.2);
    else if (roll < 0.85) b.mesh(kit.bricks, kit.brick, group, NO_SHADOW).position.set(x, y + 0.5, 0);
  }
  // A diagonal brace across the front face.
  const brace = rod(0.07, Math.hypot(width, 3));
  brace.position.set(0, 1.2, 0.85);
  brace.rotation.z = side * Math.atan2(width, 3);
}

