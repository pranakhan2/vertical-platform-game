/**
 * Procedural geometry helpers (there are no model files in this project).
 *
 * Shapes are kept soft and rounded to match the cute style. All helpers return
 * new BufferGeometry the caller owns (and must dispose), unless documented.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/**
 * A rounded slab, the basic platform body. The TOP face sits at y = 0 and the
 * slab extends downward, matching the platform convention (spec.y = top).
 */
export function roundedSlab(width: number, height: number, depth: number, radius = 0.18, segments = 3): THREE.BufferGeometry {
  const r = Math.min(radius, height / 2 - 0.001, width / 2 - 0.001, depth / 2 - 0.001);
  const geometry = new RoundedBoxGeometry(width, height, depth, segments, r);
  geometry.translate(0, -height / 2, 0);
  return geometry;
}

/** A capsule-ish pill lying along X, top at y = 0. Useful for logs, planks, clouds. */
export function pill(length: number, radius: number, segments = 10): THREE.BufferGeometry {
  const geometry = new THREE.CapsuleGeometry(radius, Math.max(0.001, length - radius * 2), 4, segments);
  geometry.rotateZ(Math.PI / 2);
  geometry.translate(0, -radius, 0);
  return geometry;
}

/** A five-pointed star prism (for Star pickups and decorations), centred at the origin. */
export function starGeometry(outerRadius: number, innerRadius: number, depth: number, points = 5): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i < points * 2; i++) {
    const radius = i % 2 === 0 ? outerRadius : innerRadius;
    // Start at the top (+y) so the star stands upright.
    const angle = (i / (points * 2)) * Math.PI * 2 + Math.PI / 2;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: depth * 0.4,
    bevelSize: outerRadius * 0.12,
    bevelSegments: 3,
  });
  geometry.translate(0, 0, -depth / 2);
  return geometry;
}

/** A heart prism (cute UI-ish props, costume pieces), centred at the origin. */
export function heartGeometry(size: number, depth: number): THREE.BufferGeometry {
  const s = size;
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.55 * s);
  shape.bezierCurveTo(-0.15 * s, -0.4 * s, -0.6 * s, -0.15 * s, -0.55 * s, 0.15 * s);
  shape.bezierCurveTo(-0.5 * s, 0.45 * s, -0.1 * s, 0.5 * s, 0, 0.25 * s);
  shape.bezierCurveTo(0.1 * s, 0.5 * s, 0.5 * s, 0.45 * s, 0.55 * s, 0.15 * s);
  shape.bezierCurveTo(0.6 * s, -0.15 * s, 0.15 * s, -0.4 * s, 0, -0.55 * s);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: depth * 0.3,
    bevelSize: s * 0.05,
    bevelSegments: 2,
  });
  geometry.translate(0, 0, -depth / 2);
  return geometry;
}

/**
 * A puffy cloud built from overlapping spheres, merged into a Group.
 * @param rng Function returning [0,1) — pass an `Rng.next` bound function for determinism.
 */
export function puffCloud(rng: () => number, material: THREE.Material, size = 1, puffs = 5): THREE.Group {
  const group = new THREE.Group();
  // Low-ish tessellation: clouds are soft blobs and there are many of them.
  const sphere = new THREE.SphereGeometry(1, 10, 7);
  for (let i = 0; i < puffs; i++) {
    const t = puffs === 1 ? 0.5 : i / (puffs - 1);
    const radius = size * (0.45 + 0.35 * Math.sin(t * Math.PI) + rng() * 0.15);
    const puff = new THREE.Mesh(sphere, material);
    puff.position.set((t - 0.5) * size * 2.6, radius * 0.35 + rng() * 0.1 * size, (rng() - 0.5) * size * 0.4);
    puff.scale.setScalar(radius);
    group.add(puff);
  }
  // A flat-ish base so clouds read as cozy rather than lumpy.
  const base = new THREE.Mesh(sphere, material);
  base.scale.set(size * 1.6, size * 0.38, size * 0.6);
  group.add(base);
  return group;
}
