/**
 * BodySurface — the one mathematical description of a monster's body shape.
 *
 * Every body silhouette (round, cube, pear) is the same implicit surface with
 * different parameters:
 *
 *     |x / (rx·w)|ⁿ + |y / ry|ⁿ + |z / (rz·w)|ⁿ = 1,    w(y) = 1 − taper·(y / ry)
 *
 *  - n = 2 is an ellipsoid; n ≈ 3.6 is a "squircle" rounded cube (jelly).
 *  - taper > 0 makes the body wider at the bottom than at the top (pear).
 *
 * Because the rig builds the body mesh from THIS function, and costumes,
 * faces, bellies and skin details are placed with it too, everything sits
 * exactly on the surface whatever the character. Coordinates are relative to
 * the body centre (the rig's `anchors.body`), +z = front (towards camera).
 *
 * Angles: `theta` is the angle around +y (0 = front/+z, +π/2 = right/+x),
 * `phi` is the elevation (−π/2 bottom … +π/2 top).
 */
import * as THREE from 'three';
import type { BodyShape, MonsterLook } from './types';

/** Shape exponent and taper for each body shape. */
const SHAPE_PARAMS: Record<BodyShape, { exponent: number; taper: number }> = {
  round: { exponent: 2, taper: 0 },
  // 3.6 reads as a soft jelly cube; 4+ starts to look like a hard box.
  cube: { exponent: 3.6, taper: 0 },
  pear: { exponent: 2, taper: 0.16 },
};

/** `sign(v)·|v|^p`: the signed power used by superellipsoid parametrisation. */
function signedPow(value: number, power: number): number {
  return Math.sign(value) * Math.abs(value) ** power;
}

/** Options for a conforming patch (see `BodySurface.patchGeometry`). */
export interface PatchOptions {
  /** Centre angle around +y (0 = front). */
  theta: number;
  /** Centre elevation. */
  phi: number;
  /** Half-size of the patch along the surface, horizontally / vertically (m). */
  halfWidth: number;
  halfHeight: number;
  /** Distance above the surface (m) — a few mm avoids z-fighting. */
  offset?: number;
  /** In-surface rotation of the ellipse (rad, counter-clockwise seen from outside). */
  rotation?: number;
  /** Rings / segments of the disc tessellation. */
  rings?: number;
  segments?: number;
}

/** Options for a conforming band between two elevations (see `BodySurface.bandGeometry`). */
export interface BandOptions {
  phiMin: number;
  phiMax: number;
  /** Angular range around +y. Default: full turn. */
  thetaMin?: number;
  thetaMax?: number;
  offset?: number;
  segmentsAround?: number;
  segmentsUp?: number;
}

/** The analytic body surface of one monster. */
export class BodySurface {
  readonly rx: number;
  readonly ry: number;
  readonly rz: number;
  /** Superellipsoid exponent n. */
  readonly exponent: number;
  /** Pear taper (0 = none). */
  readonly taper: number;

  constructor(look: Required<MonsterLook>) {
    this.rx = look.bodyRadiusX;
    this.ry = look.bodyRadiusY;
    this.rz = look.bodyRadiusZ;
    const params = SHAPE_PARAMS[look.bodyShape];
    this.exponent = params.exponent;
    this.taper = params.taper;
  }

  /** Width factor w(y) of the taper at height y. */
  private widthAt(y: number): number {
    return 1 - this.taper * (y / this.ry);
  }

  /**
   * Surface point for the angles (theta, phi). Uses the superellipsoid
   * parametrisation x = rx·|cos φ|^(2/n)·sin θ^(2/n)…, which satisfies the
   * implicit equation exactly (the |·|ⁿ terms collapse to cos²+sin² = 1).
   */
  point(theta: number, phi: number, out = new THREE.Vector3()): THREE.Vector3 {
    const e = 2 / this.exponent;
    const cosPhi = Math.cos(phi);
    const horizontal = Math.abs(cosPhi) ** e;
    const y = this.ry * signedPow(Math.sin(phi), e);
    const w = this.widthAt(y);
    return out.set(
      this.rx * w * horizontal * signedPow(Math.sin(theta), e),
      y,
      this.rz * w * horizontal * signedPow(Math.cos(theta), e),
    );
  }

  /**
   * Outward unit normal at a surface point: the normalised gradient of the
   * implicit function. With a = x/(rx·w), b = y/ry, c = z/(rz·w):
   *   ∂f/∂x = n·|a|ⁿ⁻¹·sgn(a)/(rx·w),   ∂f/∂z likewise,
   *   ∂f/∂y = n/ry·(|b|ⁿ⁻¹·sgn(b) + (|a|ⁿ + |c|ⁿ)·taper/w)
   * (the last term because w itself depends on y). The common factor n is dropped.
   */
  normalAt(p: THREE.Vector3, out = new THREE.Vector3()): THREE.Vector3 {
    const n = this.exponent;
    const w = this.widthAt(p.y);
    const a = p.x / (this.rx * w);
    const b = p.y / this.ry;
    const c = p.z / (this.rz * w);
    const gx = signedPow(a, n - 1) / (this.rx * w);
    const gz = signedPow(c, n - 1) / (this.rz * w);
    const gy = (signedPow(b, n - 1) + (Math.abs(a) ** n + Math.abs(c) ** n) * (this.taper / w)) / this.ry;
    out.set(gx, gy, gz);
    // Degenerate only at exact poles of a cube-ish shape; fall back to "up/down".
    if (out.lengthSq() < 1e-12) return out.set(0, Math.sign(p.y) || 1, 0);
    return out.normalize();
  }

  /** Z of the front surface at local (x, y), or 0 outside the silhouette. */
  frontZ(x: number, y: number): number {
    const n = this.exponent;
    const w = this.widthAt(y);
    const inside = 1 - Math.abs(x / (this.rx * w)) ** n - Math.abs(y / this.ry) ** n;
    return this.rz * w * Math.max(0, inside) ** (1 / n);
  }

  /**
   * Inverse of `point` on the front half: the (theta, phi) whose surface
   * point has the given x, y. Lets callers think in front-view metres
   * ("a cheek 0.27 m right of centre") and still build conforming patches.
   */
  anglesAt(x: number, y: number): { theta: number; phi: number } {
    const n = this.exponent;
    const clampUnit = (v: number) => Math.max(-1, Math.min(1, v));
    // y = ry·sgn(sin φ)|sin φ|^(2/n)  ⇒  sin φ = sgn(b)|b|^(n/2) with b = y/ry.
    const phi = Math.asin(clampUnit(signedPow(y / this.ry, n / 2)));
    const horizontal = Math.abs(Math.cos(phi)) ** (2 / n);
    const s = x / (this.rx * this.widthAt(y) * Math.max(1e-4, horizontal));
    const theta = Math.asin(clampUnit(signedPow(clampUnit(s), n / 2)));
    return { theta, phi };
  }

  /** Half-width of the body silhouette at height y (0 above/below the body). */
  halfWidthAt(y: number): number {
    const n = this.exponent;
    const inside = 1 - Math.abs(y / this.ry) ** n;
    return this.rx * this.widthAt(y) * Math.max(0, inside) ** (1 / n);
  }

  /**
   * Builds the body mesh geometry: a UV sphere whose vertices are moved onto
   * this surface, with analytic normals (computeVertexNormals would leave a
   * visible seam where the sphere's duplicated seam vertices meet).
   */
  bodyGeometry(widthSegments = 40, heightSegments = 28): THREE.BufferGeometry {
    const geometry = new THREE.SphereGeometry(1, widthSegments, heightSegments);
    const position = geometry.attributes['position'] as THREE.BufferAttribute;
    const normal = geometry.attributes['normal'] as THREE.BufferAttribute;
    const p = new THREE.Vector3();
    const nrm = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i);
      const y = position.getY(i);
      const z = position.getZ(i);
      this.point(Math.atan2(x, z), Math.asin(THREE.MathUtils.clamp(y, -1, 1)), p);
      this.normalAt(p, nrm);
      position.setXYZ(i, p.x, p.y, p.z);
      normal.setXYZ(i, nrm.x, nrm.y, nrm.z);
    }
    position.needsUpdate = true;
    normal.needsUpdate = true;
    geometry.computeBoundingSphere();
    return geometry;
  }

  /**
   * Projects a point onto the surface along the ray from the body centre.
   * f(t·p) grows monotonically with t for these star-shaped bodies, so a
   * short bisection on t finds f = 1 robustly (the pear taper makes f
   * non-homogeneous, so there is no closed form in general).
   */
  projectRadial(p: THREE.Vector3, out = new THREE.Vector3()): THREE.Vector3 {
    const n = this.exponent;
    const f = (t: number) => {
      const y = p.y * t;
      const w = this.widthAt(y);
      return Math.abs((p.x * t) / (this.rx * w)) ** n + Math.abs(y / this.ry) ** n + Math.abs((p.z * t) / (this.rz * w)) ** n;
    };
    let lo = 0;
    let hi = 1;
    while (f(hi) < 1 && hi < 64) hi *= 2;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (f(mid) < 1) lo = mid;
      else hi = mid;
    }
    return out.copy(p).multiplyScalar((lo + hi) / 2);
  }

  /**
   * An elliptical disc lying on the surface (bellies, cheeks, spots,
   * stripes). Each disc vertex is found by walking from the centre direction
   * along the surface (rotating the direction by distance / mean radius —
   * the exponential map of a sphere), then projecting onto the real body.
   * Unlike stepping in (theta, phi), this keeps patches undistorted on the
   * flat faces of a cube body. Vertices are lifted `offset` along the normal.
   */
  patchGeometry(options: PatchOptions): THREE.BufferGeometry {
    const rings = options.rings ?? 4;
    const segments = options.segments ?? 18;
    const offset = options.offset ?? 0.004;
    const rotation = options.rotation ?? 0;
    const meanRadius = (this.rx + this.ry + this.rz) / 3;
    // Orthonormal frame at the centre: radial direction + horizontal / vertical tangents.
    const centre = this.point(options.theta, options.phi);
    const radial = centre.clone().normalize();
    const surfaceNormal = this.normalAt(centre);
    let tangentU = new THREE.Vector3(0, 1, 0).cross(surfaceNormal);
    if (tangentU.lengthSq() < 1e-6) tangentU = new THREE.Vector3(1, 0, 0);
    tangentU.normalize();
    const tangentV = surfaceNormal.clone().cross(tangentU).normalize();
    const cosR = Math.cos(rotation);
    const sinR = Math.sin(rotation);

    const positions: number[] = [];
    const normals: number[] = [];
    const indices: number[] = [];
    const direction = new THREE.Vector3();
    const p = new THREE.Vector3();
    const nrm = new THREE.Vector3();
    const push = (u: number, v: number) => {
      // Offset in metres along the surface, rotated within the tangent plane.
      const du = (u * cosR - v * sinR) * options.halfWidth;
      const dv = (u * sinR + v * cosR) * options.halfHeight;
      const distance = Math.hypot(du, dv);
      const angle = distance / meanRadius;
      direction.copy(radial).multiplyScalar(Math.cos(angle));
      if (distance > 1e-9) {
        direction.addScaledVector(tangentU, (Math.sin(angle) * du) / distance);
        direction.addScaledVector(tangentV, (Math.sin(angle) * dv) / distance);
      }
      this.projectRadial(direction, p);
      this.normalAt(p, nrm);
      positions.push(p.x + nrm.x * offset, p.y + nrm.y * offset, p.z + nrm.z * offset);
      normals.push(nrm.x, nrm.y, nrm.z);
    };
    push(0, 0);
    for (let r = 1; r <= rings; r++) {
      for (let s = 0; s < segments; s++) {
        const a = (s / segments) * Math.PI * 2;
        push((Math.cos(a) * r) / rings, (Math.sin(a) * r) / rings);
      }
    }
    // Centre fan, then quads between consecutive rings.
    for (let s = 0; s < segments; s++) indices.push(0, 1 + s, 1 + ((s + 1) % segments));
    for (let r = 1; r < rings; r++) {
      const inner = 1 + (r - 1) * segments;
      const outer = 1 + r * segments;
      for (let s = 0; s < segments; s++) {
        const s1 = (s + 1) % segments;
        indices.push(inner + s, outer + s, outer + s1, inner + s, outer + s1, inner + s1);
      }
    }
    return this.finish(positions, normals, indices);
  }

  /**
   * A band of the surface between two elevations (and optionally an angular
   * range) lifted by `offset` — beanie caps, belts, stripes that wrap around.
   */
  bandGeometry(options: BandOptions): THREE.BufferGeometry {
    const thetaMin = options.thetaMin ?? -Math.PI;
    const thetaMax = options.thetaMax ?? Math.PI;
    const around = options.segmentsAround ?? 36;
    const up = options.segmentsUp ?? 6;
    const offset = options.offset ?? 0.004;
    const positions: number[] = [];
    const normals: number[] = [];
    const indices: number[] = [];
    const p = new THREE.Vector3();
    const nrm = new THREE.Vector3();
    for (let j = 0; j <= up; j++) {
      const phi = THREE.MathUtils.lerp(options.phiMin, options.phiMax, j / up);
      for (let i = 0; i <= around; i++) {
        const theta = THREE.MathUtils.lerp(thetaMin, thetaMax, i / around);
        this.point(theta, Math.min(phi, Math.PI / 2 - 1e-4), p);
        this.normalAt(p, nrm);
        positions.push(p.x + nrm.x * offset, p.y + nrm.y * offset, p.z + nrm.z * offset);
        normals.push(nrm.x, nrm.y, nrm.z);
      }
    }
    const row = around + 1;
    for (let j = 0; j < up; j++) {
      for (let i = 0; i < around; i++) {
        const a = j * row + i;
        const b = a + row;
        indices.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
    return this.finish(positions, normals, indices);
  }

  /**
   * A point `offset` metres above the surface plus its normal — the usual way
   * to place a small part (a spot, a spike, a strap buckle) on any body.
   */
  placement(theta: number, phi: number, offset = 0): { position: THREE.Vector3; normal: THREE.Vector3 } {
    const position = this.point(theta, phi);
    const normal = this.normalAt(position);
    position.addScaledVector(normal, offset);
    return { position, normal };
  }

  private finish(positions: number[], normals: number[], indices: number[]): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setIndex(indices);
    geometry.computeBoundingSphere();
    return geometry;
  }
}

/**
 * Orients `object` so its +z axis points along `normal` (handy for parts that
 * stick out of the surface: spikes, spots, buttons).
 */
export function alignToNormal(object: THREE.Object3D, normal: THREE.Vector3): void {
  object.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
}
