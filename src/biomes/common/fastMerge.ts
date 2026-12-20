/**
 * `fastMergeStatic` — a faster drop-in for `ModelBuilder.mergeStatic()` used
 * by the biome backgrounds, which merge hundreds of small props per stage.
 *
 * Same semantics as `mergeStatic` (see render/ModelBuilder.ts):
 *  - meshes under `target` whose materials differ only in base colour are
 *    merged into one mesh; the colour is baked into an RGB `color` attribute
 *    (multiplied with any existing RGB vertex colour) and a cloned, owned
 *    material with `vertexColors` is used;
 *  - subtrees flagged `userData.keepSeparate`, sprites, instanced meshes,
 *    multi-material meshes and RGBA-coloured geometry are left alone;
 *  - shadow flags and renderOrder must match to share a batch;
 *  - groups left empty are pruned.
 *
 * Why a second implementation: `mergeStatic` clones and de-indexes every
 * part, strips attributes, transforms, then copies everything again in
 * `mergeGeometries`. For a whole background that took 100–200 ms — a visible
 * hitch when the next stage's background is created mid-climb. This version
 * reads each part once (following its index, if any) and writes transformed
 * positions/normals/colours straight into the final arrays.
 */
import * as THREE from 'three';
import type { ModelBuilder } from '../../render/ModelBuilder';

const WHITE = new THREE.Color(0xffffff);

/** Batch key: everything that affects shading except the base colour (mirrors ModelBuilder). */
function batchKey(mesh: THREE.Mesh): string {
  const m = mesh.material as THREE.MeshToonMaterial;
  return [
    m.type,
    m.transparent,
    m.opacity.toFixed(3),
    m.side,
    m.emissive ? m.emissive.getHexString() : '-',
    m.emissiveIntensity ?? '-',
    m.map ? m.map.uuid : '-',
    m.fog,
    m.depthWrite,
    m.blending,
    mesh.castShadow,
    mesh.receiveShadow,
    mesh.renderOrder,
  ].join('|');
}

/** Can this node be merged? */
function mergeable(node: THREE.Object3D): node is THREE.Mesh {
  const mesh = node as THREE.Mesh;
  if (!mesh.isMesh || (mesh as THREE.InstancedMesh).isInstancedMesh || Array.isArray(mesh.material)) return false;
  // RGBA vertex colours (alpha gradients) can't be baked into RGB.
  return mesh.geometry.attributes['color']?.itemSize !== 4;
}

/** Number of vertices a mesh contributes once de-indexed. */
function vertexCount(geometry: THREE.BufferGeometry): number {
  return geometry.index ? geometry.index.count : geometry.attributes['position']!.count;
}

/** Merges static meshes under `target` (see file header). Resources are owned by `b`. */
export function fastMergeStatic(b: ModelBuilder, target: THREE.Object3D): void {
  target.updateWorldMatrix(true, true);
  const inverseTarget = target.matrixWorld.clone().invert();
  const buckets = new Map<string, THREE.Mesh[]>();
  const visit = (node: THREE.Object3D) => {
    for (const child of node.children) {
      if (child.userData['keepSeparate']) continue;
      if (mergeable(child)) {
        const key = batchKey(child);
        let bucket = buckets.get(key);
        if (!bucket) buckets.set(key, (bucket = []));
        bucket.push(child);
      }
      visit(child);
    }
  };
  visit(target);

  const matrix = new THREE.Matrix4();
  const normalMatrix = new THREE.Matrix3();
  const v = new THREE.Vector3();
  const tint = new THREE.Color();
  for (const meshes of buckets.values()) {
    if (meshes.length < 2) continue;
    let total = 0;
    for (const mesh of meshes) total += vertexCount(mesh.geometry);
    const positions = new Float32Array(total * 3);
    const normals = new Float32Array(total * 3);
    const colours = new Float32Array(total * 3);
    let out = 0;
    for (const mesh of meshes) {
      const geometry = mesh.geometry;
      const material = mesh.material as THREE.MeshToonMaterial;
      const position = geometry.attributes['position'] as THREE.BufferAttribute;
      if (!geometry.attributes['normal']) geometry.computeVertexNormals();
      const normal = geometry.attributes['normal'] as THREE.BufferAttribute;
      const existing = material.vertexColors ? (geometry.attributes['color'] as THREE.BufferAttribute | undefined) : undefined;
      const index = geometry.index;
      const count = vertexCount(geometry);
      matrix.multiplyMatrices(inverseTarget, mesh.matrixWorld);
      normalMatrix.getNormalMatrix(matrix);
      tint.copy(material.color ?? WHITE);
      for (let k = 0; k < count; k++, out += 3) {
        const i = index ? index.getX(k) : k;
        v.fromBufferAttribute(position, i).applyMatrix4(matrix);
        positions[out] = v.x;
        positions[out + 1] = v.y;
        positions[out + 2] = v.z;
        v.fromBufferAttribute(normal, i).applyMatrix3(normalMatrix).normalize();
        normals[out] = v.x;
        normals[out + 1] = v.y;
        normals[out + 2] = v.z;
        colours[out] = tint.r * (existing ? existing.getX(i) : 1);
        colours[out + 1] = tint.g * (existing ? existing.getY(i) : 1);
        colours[out + 2] = tint.b * (existing ? existing.getZ(i) : 1);
      }
    }
    const merged = b.own(new THREE.BufferGeometry());
    merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    merged.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    const first = meshes[0]!;
    const material = b.own((first.material as THREE.Material).clone()) as THREE.MeshToonMaterial;
    if (material.color) material.color.set(0xffffff);
    material.vertexColors = true;
    const combined = new THREE.Mesh(merged, material);
    combined.castShadow = first.castShadow;
    combined.receiveShadow = first.receiveShadow;
    combined.renderOrder = first.renderOrder;
    target.add(combined);
    for (const mesh of meshes) mesh.removeFromParent();
  }
  // Groups left empty by merging are useless; prune them.
  const prune = (node: THREE.Object3D) => {
    for (const child of [...node.children]) {
      prune(child);
      if (child.type === 'Group' && child.children.length === 0 && !child.userData['keepSeparate']) child.removeFromParent();
    }
  };
  prune(target);
}
