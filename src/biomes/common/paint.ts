/**
 * Vertex-colour painting helpers.
 *
 * Painting colours into a geometry (instead of using several materials) keeps
 * stripes, gradients and two-tone parts in ONE draw call, and survives
 * `ModelBuilder.mergeStatic()` (which multiplies the material colour into
 * existing RGB vertex colours). Remember to set `material.vertexColors = true`
 * on the material you use with a painted geometry (`vertexColoured()` does it).
 */
import * as THREE from 'three';

/** Callback deciding the colour of one vertex from its local position. */
export type VertexPainter = (x: number, y: number, z: number, out: THREE.Color) => void;

/** Writes an RGB `color` attribute computed per vertex. Returns the geometry for chaining. */
export function paintVertices<T extends THREE.BufferGeometry>(geometry: T, painter: VertexPainter): T {
  const positions = geometry.attributes['position'] as THREE.BufferAttribute;
  const colours = new Float32Array(positions.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < positions.count; i++) {
    painter(positions.getX(i), positions.getY(i), positions.getZ(i), c);
    colours[i * 3] = c.r;
    colours[i * 3 + 1] = c.g;
    colours[i * 3 + 2] = c.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  return geometry;
}

/**
 * Vertical gradient between `bottom` (at y ≤ y0) and `top` (at y ≥ y1),
 * blended in linear RGB.
 */
export function verticalGradient<T extends THREE.BufferGeometry>(geometry: T, bottom: number, top: number, y0: number, y1: number): T {
  const a = new THREE.Color(bottom);
  const b = new THREE.Color(top);
  return paintVertices(geometry, (_x, y, _z, out) => {
    const t = THREE.MathUtils.clamp((y - y0) / (y1 - y0), 0, 1);
    out.copy(a).lerp(b, t);
  });
}

/**
 * Paints whole triangles (decided by each triangle's centroid) so colour
 * borders stay crisp instead of blending across a face. Returns a NEW
 * non-indexed geometry and disposes the input. Align the geometry's segments
 * with the pattern (e.g. one segment per stripe) for perfectly straight borders.
 */
export function paintFaces(geometry: THREE.BufferGeometry, painter: VertexPainter): THREE.BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  geometry.dispose();
  const positions = flat.attributes['position'] as THREE.BufferAttribute;
  const colours = new Float32Array(positions.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < positions.count; i += 3) {
    let x = 0;
    let y = 0;
    let z = 0;
    for (let k = 0; k < 3; k++) {
      x += positions.getX(i + k) / 3;
      y += positions.getY(i + k) / 3;
      z += positions.getZ(i + k) / 3;
    }
    painter(x, y, z, c);
    for (let k = 0; k < 3; k++) colours.set([c.r, c.g, c.b], (i + k) * 3);
  }
  flat.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  return flat;
}

/**
 * Crisp stripes by angle around the local Y axis (atan2(z, x)): umbrellas,
 * balloons, mushroom caps. `colours` cycle; `count` is the number of stripes.
 * Returns a new geometry (see `paintFaces`).
 */
export function angularStripes(geometry: THREE.BufferGeometry, colours: readonly number[], count: number): THREE.BufferGeometry {
  const palette = colours.map((c) => new THREE.Color(c));
  return paintFaces(geometry, (x, _y, z, out) => {
    const turn = (Math.atan2(z, x) + Math.PI) / (Math.PI * 2);
    out.copy(palette[Math.floor(turn * count) % palette.length]!);
  });
}

/**
 * Crisp bands along an axis every `period` metres (awnings, hazard tape,
 * rainbows). Returns a new geometry (see `paintFaces`).
 */
export function bandStripes(
  geometry: THREE.BufferGeometry,
  colours: readonly number[],
  period: number,
  axis: 'x' | 'y' | 'z' = 'x',
  /** Shear (m of offset per m along y) for diagonal stripes, e.g. hazard tape. */
  slant = 0,
): THREE.BufferGeometry {
  const palette = colours.map((c) => new THREE.Color(c));
  return paintFaces(geometry, (x, y, z, out) => {
    const along = (axis === 'x' ? x : axis === 'y' ? y : z) + y * slant;
    // Double modulo keeps the index positive for negative coordinates (band 0 starts at 0).
    const n = palette.length;
    out.copy(palette[((Math.floor(along / period) % n) + n) % n]!);
  });
}

/** Enables vertex colours on a material (for painted geometry) and returns it. */
export function vertexColoured<T extends THREE.Material & { vertexColors: boolean }>(material: T): T {
  material.vertexColors = true;
  return material;
}
