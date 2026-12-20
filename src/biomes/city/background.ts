/**
 * City background for one stage: climbing between skyscrapers at dusk.
 *
 * Layers, far to near:
 *   z ≈ -160  moon with a halo and twinkly stars             (trails the camera)
 *   z ≈ -150  distant skyline silhouettes with a few lit windows (trails the camera)
 *   z ≈ -95…-45  drifting pink dusk clouds
 *   z ≈ -90   tall towers full of warm lit windows spanning the whole stage,
 *             with rooftop water tanks and antennas with blinking red lights
 *   z ≈ -10   building facades flanking the column: windows, balconies with
 *             plants, AC units, and blinking neon signs
 *
 * The tower layer and the distant skyline are each a single mesh built with
 * `GeometryBatch` (thousands of windows, built in a few milliseconds).
 * Layout is relative to the stage and deterministic via `ctx.rng`.
 */
import * as THREE from 'three';
import type { Rng } from '../../core/Rng';
import { heartGeometry, roundedSlab, starGeometry } from '../../render/geometry';
import { fastMergeStatic } from '../common/fastMerge';
import { ModelBuilder } from '../../render/ModelBuilder';
import { buildCloudLayers, buildFlankers, buildGlowDisc } from '../common/backgroundParts';
import { followCamera, updateDrifters } from '../common/motion';
import { GeometryBatch } from '../common/GeometryBatch';
import { vertexColoured } from '../common/paint';
import { NO_SHADOW } from '../common/skinParts';
import type { BiomeBackground, BiomeContext, BiomeViewState } from '../types';
import { CITY_COLOURS as C, CITY_PALETTE } from './palette';

/** How strongly the far layer (moon, stars, skyline) trails the camera. */
const FAR_FOLLOW = 0.8;
/** Depth (m) of the tall tower layer. */
const TOWER_Z = -90;
/** How far (0..1) tower colours are pre-blended towards the fog, so they sit back behind the platforms. */
const TOWER_HAZE = 0.35;
/** Window grid spacing (m) on the towers: horizontal / vertical. */
const WINDOW_DX = 1.7;
const WINDOW_DY = 2.4;

/** A neon sign whose lit tubes switch on and off in a rhythm. */
interface NeonSign {
  tubes: THREE.Object3D;
  period: number;
  phase: number;
  /** Fraction of the period the sign is lit (0..1). */
  duty: number;
}

/** Builds the background for one City stage. */
export function createCityBackground(ctx: BiomeContext): BiomeBackground {
  const b = new ModelBuilder('city-background');
  const rng = ctx.rng;

  const far = b.group(b.root, 'far');
  far.userData['keepSeparate'] = true;
  buildGlowDisc(b, far, new THREE.Vector3(28, 30, -165), 6, C.moon, 0xffe8f0, 7, 0.45);
  const stars = buildStars(b, far, rng);
  buildDistantSkyline(b, far, rng);
  fastMergeStatic(b, far);

  const clouds = buildCloudLayers(b, ctx, [
    { z: -95, count: 10, size: [5, 8], speed: 0.2, halfRange: 90, colour: C.cloud, glow: 0.4 },
    { z: -45, count: 8, size: [2.5, 4], speed: 0.35, halfRange: 50, colour: 0xffe6ee, glow: 0.4 },
  ]);
  const beacons = buildTowers(b, ctx, rng);
  const signs: NeonSign[] = [];
  const kit = createFacadeKit(b);
  buildFlankers(b, ctx, {
    spacing: 9,
    offset: [3.2, 4.2],
    z: [-11, -9.5],
    jitter: 0.3,
    build: (builder, group, side, r) => buildFacade(builder, kit, group, side, r, signs),
  });
  fastMergeStatic(b, b.root);

  return {
    root: b.root,
    update(view: BiomeViewState) {
      const t = view.time;
      followCamera(far, ctx.stageStartY, view.cameraY, FAR_FOLLOW);
      updateDrifters(clouds, t);
      // Stars twinkle by gently pulsing their material (times presence, so the biome cross-fade still works).
      stars.opacity = (0.75 + Math.sin(t * 2.1) * 0.2) * view.presence;
      // Antenna beacons blink slowly (about every 2 s).
      beacons.emissiveIntensity = Math.sin(t * 3) > 0.2 ? 1.2 : 0.15;
      for (const sign of signs) sign.tubes.visible = ((t + sign.phase) % sign.period) / sign.period < sign.duty;
    },
    dispose: () => b.dispose(),
  };
}

/**
 * Little four-point star sparkles in the upper sky, merged into one mesh.
 * Returns the merged mesh's material so update() can make them twinkle.
 */
function buildStars(b: ModelBuilder, parent: THREE.Object3D, rng: Rng): THREE.Material {
  const group = b.group(parent, 'stars');
  const material = b.unlit(0xfff8e8, { fog: false, transparent: true, opacity: 0.85 });
  const geometry = b.own(starGeometry(0.5, 0.18, 0.05, 4));
  for (let i = 0; i < 40; i++) {
    const star = b.mesh(geometry, material, group, NO_SHADOW);
    star.position.set(rng.range(-120, 120), rng.range(18, 75), -170);
    star.scale.setScalar(rng.range(0.6, 1.4));
    star.rotation.z = rng.range(0, 1);
  }
  fastMergeStatic(b, group);
  group.userData['keepSeparate'] = true;
  // mergeStatic replaced the stars with one mesh using a cloned material.
  return (group.children[0] as THREE.Mesh).material as THREE.Material;
}

/** Two rows of soft purple skyline silhouettes with sparse warm windows (one mesh). */
function buildDistantSkyline(b: ModelBuilder, parent: THREE.Object3D, rng: Rng): void {
  const block = GeometryBatch.template(new THREE.BoxGeometry(1, 1, 1));
  const pane = GeometryBatch.template(new THREE.PlaneGeometry(0.9, 1.2));
  const spire = GeometryBatch.template(new THREE.ConeGeometry(1.2, 6, 4));
  const batch = new GeometryBatch();
  for (const [colour, z, minH, maxH] of [
    [C.skylineFar, -155, 25, 50],
    [C.skylineMid, -150, 15, 35],
  ] as const) {
    for (let x = -160; x < 160; x += rng.range(8, 14)) {
      const width = rng.range(7, 12);
      const height = rng.range(minH, maxH);
      // Bases sit well below the screen (y = -35), so only the upper floors show above the haze.
      batch.add(block, x, -35 + height / 2, z, colour, width, height, 1);
      for (let i = 0; i < 6; i++) batch.add(pane, x + rng.range(-width / 2 + 1, width / 2 - 1), -35 + rng.range(10, height - 2), z + 0.6, C.windowWarm);
      if (rng.chance(0.3)) batch.add(spire, x, -35 + height + 3, z, colour);
    }
  }
  b.mesh(batch.build(), vertexColoured(b.unlit(0xffffff)), parent, NO_SHADOW);
  for (const template of [block, pane, spire]) template.dispose();
}

/** Pre-blends a colour towards the city fog (see TOWER_HAZE). */
function haze(colour: number): number {
  return new THREE.Color(colour).lerp(new THREE.Color(CITY_PALETTE.fog), TOWER_HAZE).getHex();
}

/**
 * The tall tower layer: towers of varied colours spanning the stage, each with
 * a grid of lit/dark windows, some ending in a rooftop (water tank or antenna
 * with a beacon) part-way up. Everything is ONE mesh (built with
 * GeometryBatch: thousands of windows), plus one mesh for all the beacons.
 * Returns the beacon material (blinked by update()).
 */
function buildTowers(b: ModelBuilder, ctx: BiomeContext, rng: Rng): THREE.MeshToonMaterial {
  const bottom = ctx.stageStartY - 25;
  const top = ctx.stageStartY + ctx.stageLength + 25;
  const block = GeometryBatch.template(new THREE.BoxGeometry(1, 1, 1));
  const pane = GeometryBatch.template(new THREE.PlaneGeometry(0.9, 1.3));
  const tank = GeometryBatch.template(new THREE.CylinderGeometry(1.4, 1.4, 2.4, 12));
  const lid = GeometryBatch.template(new THREE.ConeGeometry(1.6, 1.1, 12));
  const bulb = GeometryBatch.template(new THREE.SphereGeometry(0.45, 10, 8));
  const windowColours = [haze(C.windowLit), haze(C.windowWarm), haze(0x8d84c4)];
  const batch = new GeometryBatch();
  const beacons = new GeometryBatch();
  for (let x = -60; x < 60; x += rng.range(10, 15)) {
    const towerX = x + rng.range(-1, 1);
    const width = rng.range(7, 11);
    const colour = haze(rng.pick([0xc2b2ea, 0xe8b6cc, 0xa9cde4, 0xf0cdb4]));
    // 40 % run past the top of the stage; the rest end in a rooftop somewhere in the stage.
    const roof = rng.chance(0.4) ? top : ctx.stageStartY + rng.range(15, ctx.stageLength);
    batch.add(block, towerX, (bottom + roof) / 2, TOWER_Z, colour, width, roof - bottom, 6);
    const columns = Math.floor((width - 1) / WINDOW_DX);
    for (let y = Math.ceil(bottom / WINDOW_DY) * WINDOW_DY; y < roof - 1.5; y += WINDOW_DY) {
      for (let c = 0; c < columns; c++) {
        const roll = rng.next();
        const tint = windowColours[roll < 0.45 ? 0 : roll < 0.6 ? 1 : 2]!;
        batch.add(pane, towerX + (c - (columns - 1) / 2) * WINDOW_DX, y, TOWER_Z + 3.05, tint);
      }
    }
    if (roof >= top) continue;
    // Rooftop details: a parapet, then a water tank or an antenna with a beacon.
    batch.add(block, towerX, roof, TOWER_Z, 0xf4ecfa, width + 0.6, 0.6, 6.6);
    if (rng.chance(0.5)) {
      const tankX = towerX + rng.range(-2, 2);
      batch.add(tank, tankX, roof + 2.6, TOWER_Z, 0xc99a7a);
      batch.add(lid, tankX, roof + 4.3, TOWER_Z, 0xa57c68);
      for (const dx of [-1, 1]) batch.add(block, tankX + dx, roof + 0.7, TOWER_Z + 1, 0x8f80c4, 0.2, 1.4, 0.2);
    } else {
      batch.add(block, towerX, roof + 3, TOWER_Z, 0xf4ecfa, 0.3, 6, 0.3);
      beacons.add(bulb, towerX, roof + 6.2, TOWER_Z, 0xffffff);
    }
  }
  b.mesh(batch.build(), vertexColoured(b.unlit(0xffffff)), b.root, NO_SHADOW).userData['keepSeparate'] = true;
  // All beacons share one material so they blink together.
  const beacon = vertexColoured(b.toon(C.lightRed, { emissive: C.lightRed, emissiveIntensity: 1, fog: false }));
  if (beacons.vertexCount > 0) b.mesh(beacons.build(), beacon, b.root, NO_SHADOW).userData['keepSeparate'] = true;
  for (const template of [block, pane, tank, lid, bulb]) template.dispose();
  return beacon;
}

/**
 * Geometries and materials shared by every facade of one background. Built
 * once: generating rounded boxes per window made a stage take ~200 ms to build.
 */
interface FacadeKit {
  wall: THREE.BufferGeometry;
  cornice: THREE.BufferGeometry;
  frame: THREE.BufferGeometry;
  pane: THREE.BufferGeometry;
  drape: THREE.BufferGeometry;
  balcony: THREE.BufferGeometry;
  railBar: THREE.BufferGeometry;
  plant: THREE.BufferGeometry;
  ac: THREE.BufferGeometry;
  board: THREE.BufferGeometry;
  heart: THREE.BufferGeometry;
  star: THREE.BufferGeometry;
  dot: THREE.BufferGeometry;
  wallMaterials: THREE.Material[];
  curtainMaterials: THREE.Material[];
  neonMaterials: THREE.Material[];
  /** White window frames. */
  frame_: THREE.Material;
  lit: THREE.Material;
  dim: THREE.Material;
  coping: THREE.Material;
  rail: THREE.Material;
  green: THREE.Material;
  acBody: THREE.Material;
  boardBody: THREE.Material;
}

/** Facade block size (m). */
const FACADE_WIDTH = 7;
const FACADE_HEIGHT = 9.2;

/** Creates the shared facade kit (owned by the builder). */
function createFacadeKit(b: ModelBuilder): FacadeKit {
  const g = <T extends THREE.BufferGeometry>(geometry: T): T => b.own(geometry);
  return {
    wall: g(roundedSlab(FACADE_WIDTH, FACADE_HEIGHT, 3, 0.3, 1)),
    cornice: g(roundedSlab(FACADE_WIDTH + 0.3, 0.4, 3.3, 0.12, 1)),
    frame: g(roundedSlab(1.3, 1.7, 0.1, 0.12, 1)),
    pane: g(roundedSlab(1.05, 1.45, 0.1, 0.1, 1)),
    drape: g(roundedSlab(0.28, 1.3, 0.05, 0.08, 1)),
    balcony: g(roundedSlab(1.9, 0.18, 0.9, 0.06, 1)),
    railBar: g(new THREE.CylinderGeometry(0.03, 0.03, 0.6, 5)),
    plant: g(new THREE.SphereGeometry(0.32, 10, 8)),
    ac: g(roundedSlab(1, 0.6, 0.7, 0.1, 1)),
    board: g(roundedSlab(0.9, 2.4, 0.25, 0.2, 1)),
    heart: g(heartGeometry(0.6, 0.06)),
    star: g(starGeometry(0.34, 0.15, 0.06)),
    dot: g(new THREE.SphereGeometry(0.13, 8, 6)),
    wallMaterials: [C.facadeA, C.facadeB, C.facadeC, C.facadeD].map((c) => b.toon(c)),
    curtainMaterials: [C.awningA, C.awningMint, 0xfff07a].map((c) => b.toon(c)),
    neonMaterials: [C.neonPink, C.neonCyan, C.neonYellow].map((c) => b.toon(c, { emissive: c, emissiveIntensity: 1.1, fog: false })),
    frame_: b.toon(0xffffff),
    lit: b.toon(C.windowLit, { emissive: C.windowLit, emissiveIntensity: 0.65 }),
    dim: b.toon(C.windowDark),
    coping: b.toon(C.coping),
    rail: b.toon(C.cable),
    green: b.toon(C.plant),
    acBody: b.toon(C.ac),
    boardBody: b.toon(C.neonBoard),
  };
}

/**
 * One building facade beside the column (fills ~9 m of height): coloured
 * wall, framed windows (lit or with curtains), a balcony with plants or an
 * AC unit, and sometimes a neon sign that blinks (registered in `signs`).
 */
function buildFacade(b: ModelBuilder, kit: FacadeKit, group: THREE.Group, side: -1 | 1, rng: Rng, signs: NeonSign[]): void {
  const wall = b.mesh(kit.wall, rng.pick(kit.wallMaterials), group);
  wall.position.set(side * (FACADE_WIDTH / 2 - 1), FACADE_HEIGHT, 0);
  // A pale cornice band at the top of each block.
  const cornice = b.mesh(kit.cornice, kit.coping, group);
  cornice.position.set(wall.position.x, FACADE_HEIGHT, 0);
  const curtain = rng.pick(kit.curtainMaterials);
  // Two rows of two windows.
  for (const wy of [2.2, 5.6]) {
    for (const wx of [-1.6, 1.6]) {
      const x = wall.position.x + wx;
      b.mesh(kit.frame, kit.frame_, group).position.set(x, wy + 0.85, 1.52);
      const on = rng.chance(0.6);
      b.mesh(kit.pane, on ? kit.lit : kit.dim, group).position.set(x, wy + 0.72, 1.56);
      if (on && rng.chance(0.5)) {
        // Curtains drawn half-way: two little coloured drapes.
        for (const cx of [-0.38, 0.38]) b.mesh(kit.drape, curtain, group).position.set(x + cx, wy + 0.65, 1.63);
      }
    }
  }
  const roll = rng.next();
  const innerX = wall.position.x - side * 1.6;
  if (roll < 0.45) {
    // Balcony with railing and a plant under the lower inner window.
    b.mesh(kit.balcony, kit.coping, group).position.set(innerX, 2.1, 1.9);
    for (let i = 0; i < 6; i++) b.mesh(kit.railBar, kit.rail, group).position.set(innerX - 0.85 + i * 0.34, 2.4, 2.3);
    b.mesh(kit.plant, kit.green, group).position.set(innerX + 0.5, 2.5, 1.95);
  } else if (roll < 0.75) {
    // Window AC unit.
    b.mesh(kit.ac, kit.acBody, group).position.set(innerX, 5.4, 1.9);
  }
  if (rng.chance(0.55)) addFacadeSign(b, kit, group, side, rng, signs, wall.position.x);
}

/** A neon sign hanging off a facade: a dark board plus lit tubes that blink. */
function addFacadeSign(b: ModelBuilder, kit: FacadeKit, group: THREE.Group, side: -1 | 1, rng: Rng, signs: NeonSign[], wallX: number): void {
  const x = wallX - side * (FACADE_WIDTH / 2 + 0.1);
  const y = rng.range(3.5, 6.5);
  b.mesh(kit.board, kit.boardBody, group).position.set(x, y + 1.2, 1.4);
  const tubes = b.group(group, 'neon');
  tubes.userData['keepSeparate'] = true;
  const glow = rng.pick(kit.neonMaterials);
  const shape = rng.next();
  if (shape < 0.4) b.mesh(kit.heart, glow, tubes, NO_SHADOW).position.set(x, y + 1.3, 1.56);
  else if (shape < 0.7) b.mesh(kit.star, glow, tubes, NO_SHADOW).position.set(x, y + 1.3, 1.56);
  else {
    // A column of dots: a "word" in a language only monsters can read.
    for (let i = 0; i < 4; i++) b.mesh(kit.dot, glow, tubes, NO_SHADOW).position.set(x, y + 0.4 + i * 0.55, 1.56);
  }
  fastMergeStatic(b, tubes);
  signs.push({ tubes, period: rng.range(1.6, 3.2), phase: rng.range(0, 3), duty: rng.range(0.55, 0.85) });
}
