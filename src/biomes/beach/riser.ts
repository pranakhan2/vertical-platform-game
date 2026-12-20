/**
 * The beach riser: the incoming tide (GDD §6).
 *
 * A wide wall of translucent sea water whose top edge ripples with layered
 * sine waves, a foam line along the crest, and a surface plane stretching
 * back into the distance (visible because the camera looks down on it).
 * Everything is rebuilt per frame only where cheap (one row of vertices).
 */
import * as THREE from 'three';
import { ModelBuilder } from '../../render/ModelBuilder';
import type { BiomeContext, BiomeViewState, RiserVisual } from '../types';
import { BEACH_COLOURS } from './palette';

/** Width (m) of the water; generous so ultra-wide screens never see its edge. */
const WATER_WIDTH = 220;
/** Depth (m) the front wall extends below the surface. */
const WALL_DEPTH = 45;
/** Horizontal segments for the wave crest. */
const SEGMENTS = 120;
/** z of the front wall: in front of platforms so the tide visibly covers them. */
const FRONT_Z = 2.5;
/** Number of drifting sparkle streaks on the surface (each is a draw call). */
const SPARKLE_COUNT = 12;
/** How far back the surface plane reaches (m). */
const SURFACE_DEPTH = 30;

/** Crest height offset at x and time t: three layered waves for an organic look. */
function waveHeight(x: number, t: number): number {
  return Math.sin(x * 0.55 + t * 1.6) * 0.12 + Math.sin(x * 1.3 - t * 2.3) * 0.05 + Math.sin(x * 0.17 + t * 0.7) * 0.1;
}

export function createTide(_ctx: BiomeContext): RiserVisual {
  const b = new ModelBuilder('tide');
  const root = b.root;

  // Front wall with a vertical colour gradient (vertex colours).
  const wallGeometry = new THREE.PlaneGeometry(WATER_WIDTH, WALL_DEPTH, SEGMENTS, 1);
  wallGeometry.translate(0, -WALL_DEPTH / 2, 0);
  const colours: number[] = [];
  const top = new THREE.Color(BEACH_COLOURS.seaNear);
  const deep = new THREE.Color(BEACH_COLOURS.seaDeep);
  const positions = wallGeometry.attributes['position'] as THREE.BufferAttribute;
  for (let i = 0; i < positions.count; i++) {
    const c = positions.getY(i) > -1 ? top : deep;
    colours.push(c.r, c.g, c.b);
  }
  wallGeometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  const wall = b.mesh(
    wallGeometry,
    new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false }),
    root,
    { cast: false, receive: false },
  );
  wall.position.z = FRONT_Z;
  wall.renderOrder = 5;

  // Foam crest: a thin white strip following the same waves.
  const foamGeometry = new THREE.PlaneGeometry(WATER_WIDTH, 0.22, SEGMENTS, 1);
  const foam = b.mesh(foamGeometry, b.unlit(BEACH_COLOURS.foam, { transparent: true, opacity: 0.95 }), root, { cast: false, receive: false });
  foam.position.z = FRONT_Z + 0.01;
  foam.renderOrder = 6;

  // Surface stretching back toward the horizon.
  // Its alpha fades out with distance (RGBA vertex colours) so the tide reads
  // as a band of water at the bottom of the screen, not as the far-away sea.
  const surfaceGeometry = new THREE.PlaneGeometry(WATER_WIDTH, SURFACE_DEPTH, 1, 4);
  surfaceGeometry.rotateX(-Math.PI / 2);
  surfaceGeometry.translate(0, -0.05, FRONT_Z - SURFACE_DEPTH / 2);
  const surfaceColour = new THREE.Color(BEACH_COLOURS.seaNear);
  const surfacePositions = surfaceGeometry.attributes['position'] as THREE.BufferAttribute;
  const surfaceColours: number[] = [];
  for (let i = 0; i < surfacePositions.count; i++) {
    const distanceBack = FRONT_Z - surfacePositions.getZ(i);
    const alpha = Math.max(0, 1 - distanceBack / SURFACE_DEPTH) ** 2 * 0.9;
    surfaceColours.push(surfaceColour.r, surfaceColour.g, surfaceColour.b, alpha);
  }
  surfaceGeometry.setAttribute('color', new THREE.Float32BufferAttribute(surfaceColours, 4));
  const surface = b.mesh(
    surfaceGeometry,
    new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }),
    root,
    { cast: false, receive: false },
  );
  surface.renderOrder = 4;

  // A few drifting sparkles on the surface.
  const sparkleMaterial = b.unlit(0xffffff, { transparent: true, opacity: 0.8 });
  const sparkleGeometry = new THREE.PlaneGeometry(0.5, 0.05);
  sparkleGeometry.rotateX(-Math.PI / 2);
  const sparkles: THREE.Mesh[] = [];
  for (let i = 0; i < SPARKLE_COUNT; i++) {
    const sparkle = b.mesh(sparkleGeometry, sparkleMaterial, root, { cast: false, receive: false });
    sparkle.position.set((i / SPARKLE_COUNT - 0.5) * 60 + Math.sin(i * 12.9) * 2, 0.0, FRONT_Z - 1 - ((i * 7.3) % 12));
    sparkle.renderOrder = 5;
    sparkles.push(sparkle);
  }

  const wallPositions = wallGeometry.attributes['position'] as THREE.BufferAttribute;
  const foamPositions = foamGeometry.attributes['position'] as THREE.BufferAttribute;
  // PlaneGeometry vertex order: row 0 (top) first, SEGMENTS + 1 vertices per row.
  const rowLength = SEGMENTS + 1;

  return {
    root,
    update(surfaceY: number, view: BiomeViewState) {
      root.position.set(view.cameraX, surfaceY, 0);
      const t = view.time;
      for (let i = 0; i < rowLength; i++) {
        const x = wallPositions.getX(i) + view.cameraX;
        const h = waveHeight(x, t);
        wallPositions.setY(i, h);
        foamPositions.setY(i, h + 0.08);
        foamPositions.setY(i + rowLength, h - 0.12);
      }
      wallPositions.needsUpdate = true;
      foamPositions.needsUpdate = true;
      sparkles.forEach((sparkle, i) => {
        sparkle.position.x = ((((i / SPARKLE_COUNT - 0.5) * 60 + t * 0.4 * (1 + (i % 3))) % 60) + 60) % 60 - 30;
        sparkle.scale.x = 0.6 + 0.4 * Math.sin(t * 2 + i);
      });
    },
    dispose: () => b.dispose(),
  };
}
