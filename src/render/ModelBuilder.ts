/**
 * `ModelBuilder` — a small helper for assembling procedural models while
 * keeping track of everything that must be disposed later.
 *
 * Typical use (platform skins, props, costumes):
 *
 *   const b = new ModelBuilder();
 *   const body = b.mesh(roundedSlab(2, 0.5, 1.4), b.toon(0xffd9a8));
 *   body.position.y = -0.1;
 *   return { root: b.root, dispose: () => b.dispose() };
 *
 * Geometries/materials created via the builder (or passed to `mesh`) are
 * owned and disposed by it, unless registered with `share()` (cached
 * resources reused across instances).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { toonMaterial, unlitMaterial, type ToonOptions } from './materials';

const WHITE = new THREE.Color(0xffffff);

/**
 * Key grouping materials that can share one batch: everything that affects
 * shading except the base colour (which gets baked into vertex colours).
 */
function batchKey(material: THREE.Material): string {
  const m = material as THREE.MeshToonMaterial;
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
  ].join('|');
}

export class ModelBuilder {
  /** The model's root; add it to the scene (or a parent). */
  readonly root: THREE.Group;
  private readonly owned = new Set<{ dispose(): void }>();
  private readonly shared = new Set<unknown>();

  constructor(name = 'model') {
    this.root = new THREE.Group();
    this.root.name = name;
  }

  /** Creates an owned toon material. */
  toon(color: THREE.ColorRepresentation, options?: ToonOptions): THREE.MeshToonMaterial {
    return this.own(toonMaterial(color, options));
  }

  /** Creates an owned unlit material. */
  unlit(color: THREE.ColorRepresentation, options?: Parameters<typeof unlitMaterial>[1]): THREE.MeshBasicMaterial {
    return this.own(unlitMaterial(color, options));
  }

  /** Takes ownership of a disposable resource and returns it. */
  own<T extends { dispose(): void }>(resource: T): T {
    if (!this.shared.has(resource)) this.owned.add(resource);
    return resource;
  }

  /** Marks a resource as shared: it will NOT be disposed by this builder. */
  share<T>(resource: T): T {
    this.shared.add(resource);
    this.owned.delete(resource as unknown as { dispose(): void });
    return resource;
  }

  /**
   * Creates a mesh (casting and receiving shadows by default) and adds it to
   * `parent` (the root if omitted). Geometry/material become owned unless shared.
   */
  mesh(
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    parent: THREE.Object3D = this.root,
    shadows: { cast?: boolean; receive?: boolean } = {},
  ): THREE.Mesh {
    this.own(geometry);
    this.own(material);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = shadows.cast ?? true;
    mesh.receiveShadow = shadows.receive ?? true;
    parent.add(mesh);
    return mesh;
  }

  /** Creates an empty group under `parent`. */
  group(parent: THREE.Object3D = this.root, name = ''): THREE.Group {
    const group = new THREE.Group();
    group.name = name;
    parent.add(group);
    return group;
  }

  /**
   * Draw-call optimisation: merges every static mesh under `target` into as
   * few meshes as possible.
   *
   * Meshes whose materials differ only in `color` are merged together: each
   * part's colour is baked into a vertex-colour attribute and one (cloned,
   * owned) material with `vertexColors` is used for the whole batch. Parts
   * with different shading settings (emissive, transparency, side, texture,
   * shadow flags) land in separate batches.
   *
   * Call it once the model is fully built. Subtrees whose
   * `userData.keepSeparate` is true are left untouched — flag anything you
   * animate individually (a waving flag, a drifting cloud) BEFORE merging.
   * Sprites/points are never merged. Fading still works (materials remain
   * per-model), as do shadows.
   */
  mergeStatic(target: THREE.Object3D = this.root): void {
    target.updateWorldMatrix(true, true);
    const inverseTarget = target.matrixWorld.clone().invert();
    const buckets = new Map<string, THREE.Mesh[]>();

    const visit = (node: THREE.Object3D) => {
      for (const child of [...node.children]) {
        if (child.userData['keepSeparate']) continue;
        const mesh = child as THREE.Mesh;
        // RGBA vertex colours (alpha gradients) can't be baked into RGB, so such meshes stay as they are.
        const rgba = mesh.isMesh && mesh.geometry.attributes['color']?.itemSize === 4;
        if (mesh.isMesh && !rgba && !Array.isArray(mesh.material) && !(mesh as unknown as THREE.InstancedMesh).isInstancedMesh) {
          const key = `${batchKey(mesh.material)}|${mesh.castShadow}|${mesh.receiveShadow}|${mesh.renderOrder}`;
          let bucket = buckets.get(key);
          if (!bucket) buckets.set(key, (bucket = []));
          bucket.push(mesh);
        }
        visit(child);
      }
    };
    visit(target);

    const tint = new THREE.Color();
    for (const meshes of buckets.values()) {
      if (meshes.length < 2) continue;
      const parts = meshes.map((mesh) => {
        const material = mesh.material as THREE.MeshToonMaterial;
        let geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
        // Bake the material colour (times any existing RGB vertex colour) into an RGB colour attribute.
        const count = geometry.attributes['position']!.count;
        const existing = material.vertexColors ? (geometry.attributes['color'] as THREE.BufferAttribute | undefined) : undefined;
        const colours = new Float32Array(count * 3);
        tint.copy(material.color ?? WHITE);
        for (let i = 0; i < count; i++) {
          colours[i * 3] = tint.r * (existing ? existing.getX(i) : 1);
          colours[i * 3 + 1] = tint.g * (existing ? existing.getY(i) : 1);
          colours[i * 3 + 2] = tint.b * (existing ? existing.getZ(i) : 1);
        }
        for (const name of Object.keys(geometry.attributes)) {
          if (name !== 'position' && name !== 'normal' && !(name === 'uv' && material.map)) geometry.deleteAttribute(name);
        }
        geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
        if (!geometry.attributes['normal']) geometry.computeVertexNormals();
        geometry = geometry.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverseTarget, mesh.matrixWorld));
        return geometry;
      });
      const merged = mergeGeometries(parts, false);
      for (const part of parts) part.dispose();
      if (!merged) continue;
      const first = meshes[0]!;
      const material = this.own((first.material as THREE.Material).clone()) as THREE.MeshToonMaterial;
      if (material.color) material.color.set(0xffffff);
      material.vertexColors = true;
      const combined = new THREE.Mesh(this.own(merged), material);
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

  /** Disposes all owned resources and detaches the root. */
  dispose(): void {
    for (const resource of this.owned) resource.dispose();
    this.owned.clear();
    this.root.removeFromParent();
  }
}
