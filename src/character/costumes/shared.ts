/**
 * Small helpers shared by costume definitions so every item fits every body
 * (round, cube, pear; one or two eyes).
 */
import * as THREE from 'three';
import type { ModelBuilder } from '../../render/ModelBuilder';
import type { ToonOptions } from '../../render/materials';
import type { CostumeBuildContext, MonsterMaterials } from '../types';

/**
 * A toon material for flat details lying on the body (spots, stripes,
 * straps): polygon offset pulls it toward the camera in the depth test so it
 * never flickers against the body underneath.
 */
export function decalMaterial(b: ModelBuilder, color: number, options?: ToonOptions, strength = 2): THREE.MeshToonMaterial {
  const material = b.toon(color, options);
  material.polygonOffset = true;
  material.polygonOffsetFactor = -strength;
  material.polygonOffsetUnits = -strength;
  return material;
}

/**
 * Z (in face-anchor coordinates) of the body surface at face-anchor (x, y).
 * Use it to rest things on the face below or beside the eyes (noses,
 * moustaches) on any body shape.
 */
export function faceSurfaceZ(ctx: CostumeBuildContext, x: number, y: number): number {
  // The face anchor's parent (the face rig) sits at the body centre with no rotation,
  // so its position is directly in BodySurface coordinates.
  const anchor = ctx.anchors.face.position;
  return ctx.surface.frontZ(x, anchor.y + y) - anchor.z;
}

/**
 * True when (theta, phi) is inside the front "face window" (eyes, cheeks,
 * mouth). Skin details skip it so the face always stays readable.
 */
export function inFaceWindow(theta: number, phi: number): boolean {
  return Math.abs(theta) < 0.95 && phi > -0.6 && phi < 0.65;
}

/** Recolours several rig materials at once (skin costumes). */
export function recolour(materials: MonsterMaterials, colours: Partial<Record<keyof MonsterMaterials, number>>): void {
  for (const [key, colour] of Object.entries(colours) as Array<[keyof MonsterMaterials, number]>) {
    materials[key].color.setHex(colour);
  }
}

/** Twinkle factor 0..1 for a sparkle with its own phase: mostly dim, briefly bright. */
export function twinkle(time: number, phase: number, speed = 2.5): number {
  // A raised, sharpened sine: (0.5 + 0.5 sin)^4 spends most of its time low with short peaks.
  return (0.5 + 0.5 * Math.sin(time * speed + phase)) ** 4;
}

/** A flat four-pointed sparkle shape (for glints on skins and items), centred at the origin, facing +z. */
export function sparkleGeometry(size: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const inner = size * 0.28;
  for (let i = 0; i < 8; i++) {
    const radius = i % 2 === 0 ? size : inner;
    const angle = (i / 8) * Math.PI * 2 + Math.PI / 2;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return new THREE.ShapeGeometry(shape);
}
