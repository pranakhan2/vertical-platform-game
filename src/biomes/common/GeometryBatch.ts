/**
 * `GeometryBatch` — builds ONE vertex-coloured BufferGeometry out of many
 * copies of a few template shapes (windows, floor slabs, columns...), without
 * creating a Mesh per copy.
 *
 * Why: `ModelBuilder.mergeStatic()` is convenient, but every part it merges
 * is a Mesh that gets cloned, de-indexed and transformed. A city stage has
 * thousands of windows, and building them that way took ~200 ms — a visible
 * hitch when the next stage's background is created mid-climb. Writing the
 * transformed vertices straight into typed arrays is ~10x cheaper.
 *
 * Usage:
 *   const batch = new GeometryBatch();
 *   const box = GeometryBatch.template(new THREE.BoxGeometry(1, 1, 1));
 *   batch.add(box, x, y, z, 0xffcc88, sx, sy, sz);
 *   const mesh = b.mesh(batch.build(), vertexColoured(b.unlit(0xffffff)));
 *   box.dispose();
 *
 * Templates must be prepared with `GeometryBatch.template()` (non-indexed,
 * with normals). Rotation is limited to the Y axis, which is all the
 * backgrounds need (it keeps the maths cheap: no full matrix per copy).
 */
import * as THREE from 'three';

/** Initial capacity (floats) of the growable arrays. */
const INITIAL_FLOATS = 3 * 4096;

/** A growable Float32Array. */
class FloatList {
  data = new Float32Array(INITIAL_FLOATS);
  length = 0;

  /** Makes room for `count` more floats. */
  reserve(count: number): void {
    if (this.length + count <= this.data.length) return;
    let size = this.data.length * 2;
    while (size < this.length + count) size *= 2;
    const grown = new Float32Array(size);
    grown.set(this.data.subarray(0, this.length));
    this.data = grown;
  }
}

/** Accumulates transformed, coloured copies of template geometries. */
export class GeometryBatch {
  private readonly positions = new FloatList();
  private readonly normals = new FloatList();
  private readonly colours = new FloatList();
  private readonly colour = new THREE.Color();

  /**
   * Prepares a template: non-indexed with normals. Disposes `geometry` if a
   * converted copy had to be made. The caller owns (and disposes) the result.
   */
  static template(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    if (flat !== geometry) geometry.dispose();
    if (!flat.attributes['normal']) flat.computeVertexNormals();
    return flat;
  }

  /** Number of vertices added so far. */
  get vertexCount(): number {
    return this.positions.length / 3;
  }

  /**
   * Adds one copy of `template`, scaled by (sx, sy, sz), rotated by `rotationY`
   * (radians) and moved to (x, y, z), painted in `colour`.
   */
  add(template: THREE.BufferGeometry, x: number, y: number, z: number, colour: number, sx = 1, sy = 1, sz = 1, rotationY = 0): void {
    const source = template.attributes['position'] as THREE.BufferAttribute;
    const sourceNormals = template.attributes['normal'] as THREE.BufferAttribute;
    const count = source.count;
    this.positions.reserve(count * 3);
    this.normals.reserve(count * 3);
    this.colours.reserve(count * 3);
    const p = this.positions.data;
    const n = this.normals.data;
    const c = this.colours.data;
    let offset = this.positions.length;
    const cos = Math.cos(rotationY);
    const sin = Math.sin(rotationY);
    this.colour.setHex(colour);
    const { r, g, b } = this.colour;
    for (let i = 0; i < count; i++, offset += 3) {
      const px = source.getX(i) * sx;
      const py = source.getY(i) * sy;
      const pz = source.getZ(i) * sz;
      // Rotation about Y: x' = x cos + z sin, z' = -x sin + z cos.
      p[offset] = px * cos + pz * sin + x;
      p[offset + 1] = py + y;
      p[offset + 2] = -px * sin + pz * cos + z;
      // Normals under non-uniform scale transform by the inverse scale, then renormalise.
      let nx = sourceNormals.getX(i) / sx;
      const ny = sourceNormals.getY(i) / sy;
      let nz = sourceNormals.getZ(i) / sz;
      const rx = nx * cos + nz * sin;
      nz = -nx * sin + nz * cos;
      nx = rx;
      const length = Math.hypot(nx, ny, nz) || 1;
      n[offset] = nx / length;
      n[offset + 1] = ny / length;
      n[offset + 2] = nz / length;
      c[offset] = r;
      c[offset + 1] = g;
      c[offset + 2] = b;
    }
    this.positions.length = offset;
    this.normals.length = offset;
    this.colours.length = offset;
  }

  /** Builds the merged geometry (owned by the caller). The batch can be discarded afterwards. */
  build(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    const length = this.positions.length;
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions.data.slice(0, length), 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(this.normals.data.slice(0, length), 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(this.colours.data.slice(0, length), 3));
    geometry.computeBoundingSphere();
    return geometry;
  }
}
