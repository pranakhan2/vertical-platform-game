/**
 * Building blocks for risers (the slowly rising hazard of each biome).
 *
 *  - `buildLiquidBody`: a thick liquid (cement, honey...) — a front wall with
 *    a vertical gradient whose top edge follows an animated wave, a crest
 *    band, a glossy highlight band and a surface plane fading into the
 *    distance. Only the top row of vertices is rewritten per frame.
 *  - `buildPuffBank`: a soft bank of puffs (fog, storm cloud) as ONE
 *    InstancedMesh whose puffs bob gently, plus an opaque-ish fill below so
 *    the bank reads as a solid mass rather than a row of balls.
 *
 * Everything is local to the riser root: the caller places the root at
 * (cameraX, surfaceY, 0) each frame, so local y = 0 is the riser surface.
 */
import * as THREE from 'three';
import type { ModelBuilder } from '../../render/ModelBuilder';
import { NO_SHADOW } from './skinParts';

/** Width (m) of riser content; generous so ultra-wide screens never see an edge. */
export const RISER_WIDTH = 220;
/** How far (m) the front wall extends below the surface (always fills the screen bottom). */
const WALL_DEPTH = 45;
/** Horizontal segments of the animated crest (more = smoother wave). */
const CREST_SEGMENTS = 120;
/** How far back (m) the surface plane reaches. */
const SURFACE_DEPTH = 30;

/** Options for `buildLiquidBody`. */
export interface LiquidOptions {
  /** Colour just under the surface. */
  top: number;
  /** Colour deep down. */
  deep: number;
  /** Crest band colour (foam / light lip). */
  crest: number;
  /** Glossy highlight colour (drawn just under the crest). */
  highlight: number;
  /** Surface plane colour (seen from above, fading with distance). */
  surface: number;
  /** z of the front wall: in front of platforms (≈ 2.5) so the liquid visibly covers them. */
  frontZ: number;
  /** Wall opacity (0..1). Thick liquids ≈ 0.95. */
  opacity: number;
  /** Crest offset (m) at world x and time t (s). Keep it slow & low for thick liquids. */
  wave(x: number, t: number): number;
  /**
   * Optional slow "fold" bands drawn on the wall below the crest (m below the
   * surface each), in the highlight colour: they make a thick liquid look
   * like it's slowly rolling over rather than a flat wall.
   */
  folds?: readonly number[];
}

/** Builds the liquid; returns a per-frame updater taking the camera x and time. */
export function buildLiquidBody(b: ModelBuilder, parent: THREE.Object3D, options: LiquidOptions): (cameraX: number, time: number) => void {
  const wallGeometry = new THREE.PlaneGeometry(RISER_WIDTH, WALL_DEPTH, CREST_SEGMENTS, 2);
  wallGeometry.translate(0, -WALL_DEPTH / 2, 0);
  // Three rows: the top row tracks the wave; the gradient goes top → deep within ~4 m.
  const top = new THREE.Color(options.top);
  const deep = new THREE.Color(options.deep);
  const wallPositions = wallGeometry.attributes['position'] as THREE.BufferAttribute;
  for (let i = 0; i < wallPositions.count; i++) {
    // Move the middle row up to 4 m below the surface so the gradient happens near the top.
    if (Math.abs(wallPositions.getY(i) + WALL_DEPTH / 2) < 0.01) wallPositions.setY(i, -4);
  }
  const colours: number[] = [];
  for (let i = 0; i < wallPositions.count; i++) {
    const c = wallPositions.getY(i) > -0.5 ? top : deep;
    colours.push(c.r, c.g, c.b);
  }
  wallGeometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  const wall = b.mesh(
    wallGeometry,
    b.own(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: options.opacity < 1, opacity: options.opacity, depthWrite: false })),
    parent,
    NO_SHADOW,
  );
  wall.position.z = options.frontZ;
  wall.renderOrder = 5;

  // Crest lip and glossy highlight: thin strips following the same wave.
  const crestGeometry = new THREE.PlaneGeometry(RISER_WIDTH, 1, CREST_SEGMENTS, 1);
  const crest = b.mesh(crestGeometry, b.unlit(options.crest, { transparent: true, opacity: 0.95 }), parent, NO_SHADOW);
  crest.position.z = options.frontZ + 0.01;
  crest.renderOrder = 6;
  const glossGeometry = new THREE.PlaneGeometry(RISER_WIDTH, 1, CREST_SEGMENTS, 1);
  const gloss = b.mesh(glossGeometry, b.unlit(options.highlight, { transparent: true, opacity: 0.55 }), parent, NO_SHADOW);
  gloss.position.z = options.frontZ + 0.02;
  gloss.renderOrder = 6;

  // Surface seen from above, alpha fading with distance (RGBA vertex colours).
  const surfaceGeometry = new THREE.PlaneGeometry(RISER_WIDTH, SURFACE_DEPTH, 1, 4);
  surfaceGeometry.rotateX(-Math.PI / 2);
  surfaceGeometry.translate(0, -0.05, options.frontZ - SURFACE_DEPTH / 2);
  const surfaceColour = new THREE.Color(options.surface);
  const surfacePositions = surfaceGeometry.attributes['position'] as THREE.BufferAttribute;
  const surfaceColours: number[] = [];
  for (let i = 0; i < surfacePositions.count; i++) {
    const distanceBack = options.frontZ - surfacePositions.getZ(i);
    // Squared fade: dense near the front edge, gone well before the background.
    const alpha = Math.max(0, 1 - distanceBack / SURFACE_DEPTH) ** 2 * 0.9;
    surfaceColours.push(surfaceColour.r, surfaceColour.g, surfaceColour.b, alpha);
  }
  surfaceGeometry.setAttribute('color', new THREE.Float32BufferAttribute(surfaceColours, 4));
  const surface = b.mesh(surfaceGeometry, b.own(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false })), parent, NO_SHADOW);
  surface.renderOrder = 4;

  // Fold bands: thin translucent strips that follow a slower, offset copy of the wave.
  const foldMaterial = b.unlit(options.highlight, { transparent: true, opacity: 0.22 });
  const folds = (options.folds ?? []).map((depth) => {
    const geometry = new THREE.PlaneGeometry(RISER_WIDTH, 1, CREST_SEGMENTS, 1);
    const mesh = b.mesh(geometry, foldMaterial, parent, NO_SHADOW);
    mesh.position.z = options.frontZ + 0.015;
    mesh.renderOrder = 6;
    return { depth, positions: geometry.attributes['position'] as THREE.BufferAttribute };
  });

  const crestPositions = crestGeometry.attributes['position'] as THREE.BufferAttribute;
  const glossPositions = glossGeometry.attributes['position'] as THREE.BufferAttribute;
  // PlaneGeometry vertex order: top row first, CREST_SEGMENTS + 1 vertices per row.
  const row = CREST_SEGMENTS + 1;
  return (cameraX, time) => {
    for (let i = 0; i < row; i++) {
      const h = options.wave(wallPositions.getX(i) + cameraX, time);
      wallPositions.setY(i, h);
      crestPositions.setY(i, h + 0.07);
      crestPositions.setY(i + row, h - 0.13);
      // The highlight sits a little lower and thins/thickens with the wave slope: a cheap "gloss".
      glossPositions.setY(i, h - 0.24);
      glossPositions.setY(i + row, h - 0.32 - Math.max(0, h) * 0.6);
    }
    folds.forEach((fold, k) => {
      for (let i = 0; i < row; i++) {
        // Half speed and shifted phase, so folds drift lazily under the crest.
        const h = options.wave(wallPositions.getX(i) + cameraX + 7 * (k + 1), time * 0.5) * 0.6 - fold.depth;
        fold.positions.setY(i, h + 0.05);
        fold.positions.setY(i + row, h - 0.05);
      }
      fold.positions.needsUpdate = true;
    });
    wallPositions.needsUpdate = true;
    crestPositions.needsUpdate = true;
    glossPositions.needsUpdate = true;
  };
}

/** Options for `buildPuffBank`. */
export interface PuffBankOptions {
  /** Puff colours (cycled; slightly varied per puff). */
  colours: readonly number[];
  /** Colour of the fill below the puffs. */
  fill: number;
  /** Fill opacity (0..1). */
  fillOpacity: number;
  /** Puff opacity (0..1). */
  opacity: number;
  /** Puff radius range (m). */
  radius: readonly [number, number];
  /** Rows of puffs (front row is lowest & biggest). */
  rows: number;
  /** Horizontal spacing (m) between puffs in a row. */
  spacing: number;
  /** z of the front row. */
  frontZ: number;
  /** Emissive lift so puffs look soft and light rather than grey. */
  glow: number;
  /** Bob amplitude (m) and speed (rad/s). */
  bob: number;
  bobSpeed: number;
  /** Deterministic random source in [0,1). */
  rand(): number;
}

/** Builds a puff bank; returns a per-frame updater taking the time (s). */
export function buildPuffBank(b: ModelBuilder, parent: THREE.Object3D, options: PuffBankOptions): (time: number) => void {
  // Only cover the visible area around the camera: wide screens show ~±40 m at the front.
  const halfSpan = 48;
  const perRow = Math.ceil((halfSpan * 2) / options.spacing);
  const count = perRow * options.rows;
  const material = b.toon(0xffffff, {
    emissive: options.colours[0]!,
    emissiveIntensity: options.glow,
    transparent: options.opacity < 1,
    opacity: options.opacity,
  });
  // Modest tessellation: ~150 puffs are drawn, and soft toon shading hides the facets.
  const geometry = b.own(new THREE.SphereGeometry(1, 12, 8));
  // Owned so its instance buffers are released with the builder.
  const puffs = b.own(new THREE.InstancedMesh(geometry, material, count));
  puffs.castShadow = false;
  puffs.receiveShadow = false;
  // The instanced bounds would otherwise be the single unit sphere at the origin.
  puffs.frustumCulled = false;
  puffs.renderOrder = 6;
  parent.add(puffs);

  interface Puff {
    x: number;
    y: number;
    z: number;
    r: number;
    phase: number;
  }
  const layout: Puff[] = [];
  const colour = new THREE.Color();
  for (let row = 0; row < options.rows; row++) {
    for (let i = 0; i < perRow; i++) {
      const r = THREE.MathUtils.lerp(options.radius[0], options.radius[1], options.rand()) * (1 - row * 0.12);
      layout.push({
        x: -halfSpan + (i + 0.5 + (row % 2) * 0.5 + (options.rand() - 0.5) * 0.4) * options.spacing,
        // Back rows peek above the front row, giving a layered, billowy top edge.
        y: -r * 0.55 + row * 0.35 + options.rand() * 0.25,
        z: options.frontZ - row * 1.6,
        r,
        phase: options.rand() * Math.PI * 2,
      });
      colour.setHex(options.colours[(row + i) % options.colours.length]!);
      // ±6 % brightness variation so neighbouring puffs separate visually.
      colour.multiplyScalar(0.94 + options.rand() * 0.12);
      puffs.setColorAt(layout.length - 1, colour);
    }
  }

  // Fill below the puffs so you never see through the bank.
  const fillMaterial = b.unlit(options.fill, { transparent: options.fillOpacity < 1, opacity: options.fillOpacity });
  fillMaterial.depthWrite = false;
  const fill = b.mesh(new THREE.PlaneGeometry(RISER_WIDTH, WALL_DEPTH), fillMaterial, parent, NO_SHADOW);
  fill.position.set(0, -WALL_DEPTH / 2 - 0.6, options.frontZ - 0.3);
  fill.renderOrder = 5;

  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  return (time) => {
    layout.forEach((p, i) => {
      // Two out-of-phase sines: vertical bob + a gentle "breathing" of the radius.
      position.set(p.x, p.y + Math.sin(time * options.bobSpeed + p.phase) * options.bob, p.z);
      const breathe = 1 + Math.sin(time * options.bobSpeed * 0.7 + p.phase * 1.3) * 0.04;
      scale.set(p.r * breathe * 1.15, p.r * breathe, p.r * breathe);
      matrix.compose(position, quaternion, scale);
      puffs.setMatrixAt(i, matrix);
    });
    puffs.instanceMatrix.needsUpdate = true;
  };
}
