/**
 * Construction Site platform skins. Each type keeps a clear gameplay tell:
 *
 *   solid      – a coral steel I-beam with rivets and lightening holes
 *   moving     – a butter-yellow flatbed trolley on round wheels + chevrons
 *   crumbling  – a stack of pastel bricks with zig-zag cracks and loose bricks
 *   falling    – a scaffold plank with hazard-taped ends, hanging by frayed
 *                ropes with drips of wet cement underneath
 *   bouncy     – a tyre with a striped trampoline stretched over it
 *   blinking   – a translucent glowing blueprint panel with a grid
 *   checkpoint – a concrete floor slab with a safety railing, cone, hard hat
 *
 * Unknown (future) types return null → the core's default skin is used.
 */
import * as THREE from 'three';
import { ModelBuilder } from '../../render/ModelBuilder';
import { pill, roundedSlab } from '../../render/geometry';
import { addFlag } from '../../world/platforms/defaultSkin';
import { PlatformTypes } from '../../world/platforms/types';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { angularStripes, bandStripes, paintVertices, vertexColoured } from '../common/paint';
import { addChevrons, addCracks, addCuteFace, addDrips, addGlowStrip, NO_CAST } from '../common/skinParts';
import type { PlatformSkin, PlatformSkinRequest } from '../types';
import { CONSTRUCTION_COLOURS as C } from './palette';

/** Platform depth (m) along z. */
const DEPTH = 1.4;
/** Width (m) of one hazard-tape stripe. */
const HAZARD_STRIPE = 0.16;
/** Trolley wheel radius (m). */
const WHEEL_RADIUS = 0.17;

/** Builds the Construction Site skin for a platform, or null for unknown types. */
export function createConstructionPlatformSkin(request: PlatformSkinRequest): PlatformSkin | null {
  const { spec, rng } = request;
  const b = new ModelBuilder(`construction-${spec.typeId}`);
  const w = spec.width;
  let update: PlatformSkin['update'];

  switch (spec.typeId) {
    case PlatformTypes.SOLID:
      buildGirder(b, w);
      addSiteTrinket(b, w, rng.next());
      break;
    case PlatformTypes.MOVING:
      update = buildTrolley(b, w);
      break;
    case PlatformTypes.CRUMBLING:
      buildBrickStack(b, w, rng.next.bind(rng));
      break;
    case PlatformTypes.FALLING:
      update = buildHangingPlank(b, w);
      break;
    case PlatformTypes.BOUNCY:
      buildTyreTrampoline(b, w);
      break;
    case PlatformTypes.BLINKING:
      update = buildBlueprint(b, w);
      break;
    case PlatformTypes.CHECKPOINT:
      update = buildSiteFloor(b, w, spec.isSummit);
      break;
    default:
      b.dispose();
      return null;
  }
  b.mergeStatic();
  return { root: b.root, update, dispose: () => b.dispose() };
}

/** Coral I-beam: top flange, web with round holes, bottom flange, rivets. */
function buildGirder(b: ModelBuilder, w: number): void {
  const steel = b.toon(C.girder);
  const dark = b.toon(C.girderDark);
  const topFlange = b.mesh(roundedSlab(w, 0.18, DEPTH, 0.07), steel);
  topFlange.position.y = 0;
  // A lighter top so the standing surface pops against the sky.
  const topCoat = b.mesh(roundedSlab(w - 0.04, 0.05, DEPTH - 0.04, 0.02, 1), b.toon(C.girderLight), b.root, NO_CAST);
  topCoat.position.y = 0.025;
  const web = b.mesh(roundedSlab(w - 0.16, 0.32, 0.5, 0.05, 1), dark);
  web.position.y = -0.18;
  const bottomFlange = b.mesh(roundedSlab(w, 0.14, 1.1, 0.06, 2), steel);
  bottomFlange.position.y = -0.48;
  // Lightening holes along the web (dark discs on its front face).
  const holeMaterial = b.toon(0x9a4f48);
  const holes = Math.max(2, Math.floor(w / 0.7));
  const hole = new THREE.CircleGeometry(0.09, 14);
  for (let i = 0; i < holes; i++) {
    const h = b.mesh(i === 0 ? hole : hole.clone(), holeMaterial, b.root, NO_CAST);
    h.position.set((i / (holes - 1) - 0.5) * (w - 0.7), -0.33, 0.255);
  }
  // Rivets along the front edges of both flanges.
  const rivetMaterial = b.toon(C.rivet);
  const rivet = new THREE.SphereGeometry(0.045, 6, 4);
  const rivets = Math.max(3, Math.floor(w / 0.4));
  for (let i = 0; i < rivets; i++) {
    const x = (i / (rivets - 1) - 0.5) * (w - 0.3);
    for (const [y, z] of [
      [-0.09, DEPTH / 2],
      [-0.55, 0.55],
    ] as const) {
      const r = b.mesh(rivet.clone(), rivetMaterial, b.root, NO_CAST);
      r.position.set(x, y, z);
    }
  }
  rivet.dispose();
}

/** A little traffic cone, hard hat or paint bucket on top, off-centre. */
function addSiteTrinket(b: ModelBuilder, w: number, roll: number): void {
  if (w < 1.6) return;
  const x = (roll < 0.5 ? -1 : 1) * (w / 2 - 0.3);
  if (roll < 0.33 || roll > 0.85) {
    addCone(b, b.root, x, 0.05, -0.35, 0.7);
  } else if (roll < 0.6) {
    const hat = b.mesh(new THREE.SphereGeometry(0.2, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), b.toon(C.hardHat), b.root, NO_CAST);
    hat.position.set(x, 0.05, -0.35);
    const brim = b.mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.04, 16), b.toon(C.hardHat), b.root, NO_CAST);
    brim.position.set(x, 0.07, -0.35);
  } else {
    const bucket = b.mesh(new THREE.CylinderGeometry(0.17, 0.14, 0.3, 14), b.toon(C.steel), b.root, NO_CAST);
    bucket.position.set(x, 0.17, -0.35);
    const paint = b.mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.02, 14), b.toon(0x8fd3ff), b.root, NO_CAST);
    paint.position.set(x, 0.31, -0.35);
  }
}

/** Cone part geometries, created once and shared by every cone (see `addCone`). */
let coneGeometries: { base: THREE.BufferGeometry; body: THREE.BufferGeometry; band: THREE.BufferGeometry; tip: THREE.BufferGeometry } | null = null;

/**
 * A cute traffic cone (orange with a white band) standing at (x, y, z).
 * Geometries are a shared cache (registered with `b.share`, never disposed:
 * they're tiny and reused by every cone in every construction stage).
 */
export function addCone(b: ModelBuilder, parent: THREE.Object3D, x: number, y: number, z: number, scale = 1): THREE.Group {
  coneGeometries ??= {
    base: roundedSlab(0.42, 0.06, 0.42, 0.02),
    body: new THREE.ConeGeometry(0.16, 0.55, 16),
    band: new THREE.CylinderGeometry(0.1, 0.125, 0.1, 16),
    tip: new THREE.SphereGeometry(0.035, 8, 6),
  };
  const g = coneGeometries;
  for (const geometry of Object.values(g)) b.share(geometry);
  const cone = b.group(parent, 'cone');
  cone.position.set(x, y, z);
  cone.scale.setScalar(scale);
  const orange = b.toon(C.cone);
  b.mesh(g.base, orange, cone, NO_CAST).position.y = 0.06;
  b.mesh(g.body, orange, cone, NO_CAST).position.y = 0.32;
  b.mesh(g.band, b.toon(C.coneStripe), cone, NO_CAST).position.y = 0.3;
  b.mesh(g.tip, orange, cone, NO_CAST).position.y = 0.6;
  return cone;
}

/** Yellow flatbed trolley on round wheels that spin while it travels. */
function buildTrolley(b: ModelBuilder, w: number): PlatformSkin['update'] {
  b.mesh(roundedSlab(w, 0.26, DEPTH, 0.1), b.toon(C.crane));
  const deck = b.mesh(roundedSlab(w - 0.05, 0.06, DEPTH - 0.05, 0.025), b.toon(0xfff0b8), b.root, NO_CAST);
  deck.position.y = 0.03;
  const skirt = b.mesh(roundedSlab(w - 0.1, 0.14, DEPTH - 0.2, 0.05), b.toon(C.craneDark));
  skirt.position.y = -0.24;
  addChevrons(b, w, -0.13, DEPTH / 2 + 0.01);
  // Two wheels on the visible side. Each is ONE mesh (tyre, hub and spoke painted into
  // a single geometry) so rolling them costs one draw call each.
  const wheelGeometry = buildWheelGeometry();
  const wheelMaterial = vertexColoured(b.toon(0xffffff));
  const wheels: THREE.Mesh[] = [];
  for (const x of [-w / 2 + 0.38, w / 2 - 0.38]) {
    const wheel = b.mesh(x < 0 ? wheelGeometry : wheelGeometry.clone(), wheelMaterial, b.root, NO_CAST);
    wheel.position.set(x, -0.46, DEPTH / 2 - 0.2);
    wheel.userData['keepSeparate'] = true;
    wheels.push(wheel);
  }
  // The core moves the skin root before calling update(), so the wheels can roll
  // exactly with the travel: angle = -distance / radius (rolling without slipping).
  return () => {
    for (const wheel of wheels) wheel.rotation.z = -b.root.position.x / WHEEL_RADIUS;
  };
}

/** A wheel facing +z: lavender tyre, white hub and a spoke so the roll is visible. */
function buildWheelGeometry(): THREE.BufferGeometry {
  const parts: [THREE.BufferGeometry, number][] = [
    [new THREE.CylinderGeometry(WHEEL_RADIUS, WHEEL_RADIUS, 0.12, 16).rotateX(Math.PI / 2), C.tyre],
    [new THREE.CylinderGeometry(0.07, 0.07, 0.14, 10).rotateX(Math.PI / 2), 0xffffff],
    [new THREE.BoxGeometry(0.26, 0.035, 0.145), 0xffffff],
  ];
  const painted = parts.map(([geometry, colour]) => {
    const flat = geometry.toNonIndexed();
    geometry.dispose();
    const c = new THREE.Color(colour);
    return paintVertices(flat, (_x, _y, _z, out) => out.copy(c));
  });
  const merged = mergeGeometries(painted, false)!;
  for (const part of painted) part.dispose();
  return merged;
}

/** Pastel brick stack: staggered courses, cracks and a couple of loose bricks. */
function buildBrickStack(b: ModelBuilder, w: number, rand: () => number): void {
  const mortar = b.mesh(roundedSlab(w - 0.04, 0.6, DEPTH - 0.1, 0.06), b.toon(C.mortar));
  mortar.position.y = -0.02;
  const brickA = b.toon(C.brick);
  const brickB = b.toon(C.brickDark);
  const brickLength = 0.5;
  const course = 0.18;
  for (let row = 0; row < 3; row++) {
    // Half-brick offset on alternate courses: the classic running bond.
    const offset = row % 2 === 0 ? 0 : brickLength / 2;
    for (let x = -w / 2 + offset; x < w / 2 - 0.05; x += brickLength) {
      const left = Math.max(x, -w / 2);
      const right = Math.min(x + brickLength, w / 2);
      const length = right - left - 0.04;
      if (length < 0.12) continue;
      const brick = b.mesh(roundedSlab(length, course - 0.035, DEPTH, 0.035, 1), (Math.floor(x * 7) + row) % 3 === 0 ? brickB : brickA);
      brick.position.set((left + right) / 2, -row * course, 0);
    }
  }
  addCracks(b, w, -0.25, DEPTH / 2 + 0.02, 0x9a5a50, rand);
  // Loose bricks tumbling off the bottom.
  for (let i = 0; i < 2; i++) {
    const loose = b.mesh(roundedSlab(0.22, 0.1, 0.18, 0.03, 1), brickA, b.root, NO_CAST);
    loose.position.set((rand() - 0.5) * w * 0.7, -0.62 - rand() * 0.1, (rand() - 0.5) * 0.6);
    loose.rotation.z = (rand() - 0.5) * 1.2;
  }
}

/** Scaffold plank with hazard-taped ends, hanging on frayed ropes, dripping cement. */
function buildHangingPlank(b: ModelBuilder, w: number): PlatformSkin['update'] {
  const plank = b.mesh(roundedSlab(w, 0.24, DEPTH, 0.08), b.toon(C.wood));
  plank.position.y = 0;
  const top = b.mesh(roundedSlab(w - 0.04, 0.05, DEPTH - 0.04, 0.02), b.toon(C.woodLight), b.root, NO_CAST);
  top.position.y = 0.02;
  // Wood grain lines on the front.
  const grain = b.toon(C.woodDark);
  for (let i = 0; i < 2; i++) {
    const line = b.mesh(roundedSlab(w * 0.55, 0.025, 0.02, 0.01), grain, b.root, NO_CAST);
    line.position.set((i - 0.5) * w * 0.2, -0.08 - i * 0.07, DEPTH / 2 + 0.01);
  }
  // Hazard tape wrapped round each end: diagonal stripes painted into one geometry.
  const tapeMaterial = vertexColoured(b.toon(0xffffff));
  for (const side of [-1, 1]) {
    const tape = bandStripes(new THREE.BoxGeometry(0.34, 0.27, DEPTH + 0.03, 8, 4, 1), [C.hazard, C.hazardDark], HAZARD_STRIPE, 'x', 1);
    tape.translate(0, -0.12, 0);
    const mesh = b.mesh(tape, tapeMaterial, b.root, NO_CAST);
    mesh.position.x = side * (w / 2 - 0.22);
  }
  // Frayed ropes dangling below: the "loosely tied, about to drop" tell.
  const rope = b.toon(0xd9c3a0);
  const ropes: THREE.Object3D[] = [];
  for (const x of [-w / 2 + 0.55, w / 2 - 0.55]) {
    const pivot = b.group(b.root, 'rope');
    pivot.position.set(x, -0.22, 0.45);
    pivot.userData['keepSeparate'] = true;
    const strand = b.mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.5, 6), rope, pivot, NO_CAST);
    strand.position.y = -0.25;
    const fray = b.mesh(new THREE.SphereGeometry(0.06, 8, 6), rope, pivot, NO_CAST);
    fray.scale.set(1, 0.7, 1);
    fray.position.y = -0.52;
    b.mergeStatic(pivot);
    ropes.push(pivot);
  }
  addDrips(b, w * 0.6, -0.24, C.cementTop, { z: -0.1 });
  return (_dt, visual, time) => {
    // Ropes sway lazily, harder while the plank shivers.
    const sway = 0.12 + visual.wobble * 0.4;
    ropes.forEach((r, i) => (r.rotation.z = Math.sin(time * 2.2 + i * 1.7) * sway));
  };
}

/** Tyre lying flat with a striped trampoline skin and a cheeky face on the tyre. */
function buildTyreTrampoline(b: ModelBuilder, w: number): void {
  const tube = 0.24;
  const radius = w / 2 - tube;
  const tyreGeometry = new THREE.TorusGeometry(radius, tube, 14, 40);
  tyreGeometry.rotateX(Math.PI / 2);
  const tyre = b.mesh(tyreGeometry, b.toon(C.tyre));
  tyre.position.y = -tube;
  tyre.scale.z = DEPTH / w + 0.15;
  // Tread bumps along the front read as "rubber".
  const tread = b.toon(0x585068);
  const bumps = Math.max(4, Math.floor(w / 0.35));
  for (let i = 0; i < bumps; i++) {
    const bump = b.mesh(new THREE.BoxGeometry(0.06, 0.32, 0.05), tread, b.root, NO_CAST);
    const angle = Math.PI * (0.15 + 0.7 * (i / (bumps - 1)));
    bump.position.set(-Math.cos(angle) * (radius + tube * 0.6), -tube, Math.sin(angle) * (radius + tube * 0.6) * tyre.scale.z + 0.05);
  }
  // Striped stretchy trampoline top, slightly domed so it looks springy.
  const skinGeometry = angularStripes(new THREE.SphereGeometry(1, 30, 8, 0, Math.PI * 2, 0, Math.PI / 2), [C.trampoline, C.trampolineB], 10);
  const skin = b.mesh(skinGeometry, vertexColoured(b.toon(0xffffff)), b.root, NO_CAST);
  skin.scale.set(radius + tube * 0.3, 0.1, (radius + tube * 0.3) * tyre.scale.z);
  skin.position.y = -0.06;
  addCuteFace(b, b.root, { x: 0, y: -0.27, z: (radius + tube) * tyre.scale.z + 0.01, scale: 0.8 });
}

/** Translucent glowing blueprint with a white grid; the grid pulses gently. */
function buildBlueprint(b: ModelBuilder, w: number): PlatformSkin['update'] {
  const panelMaterial = b.toon(C.blueprint, { transparent: true, opacity: 0.72, emissive: C.blueprint, emissiveIntensity: 0.45 });
  b.mesh(roundedSlab(w, 0.36, DEPTH, 0.12), panelMaterial);
  const lineMaterial = b.toon(C.blueprintLine, { emissive: C.blueprintLine, emissiveIntensity: 0.7 });
  // Grid on the top surface…
  const cells = Math.max(3, Math.round(w / 0.45));
  for (let i = 1; i < cells; i++) {
    const line = b.mesh(new THREE.BoxGeometry(0.025, 0.01, DEPTH - 0.1), lineMaterial, b.root, NO_CAST);
    line.position.set(-w / 2 + (w / cells) * i, 0.005, 0);
  }
  for (const z of [-DEPTH / 4, 0, DEPTH / 4]) {
    const line = b.mesh(new THREE.BoxGeometry(w - 0.1, 0.01, 0.025), lineMaterial, b.root, NO_CAST);
    line.position.set(0, 0.005, z);
  }
  // …and a tiny drawing of a house on the front face (it IS a blueprint).
  const house = b.group(b.root, 'sketch');
  house.position.set(0, -0.2, DEPTH / 2 + 0.01);
  for (const [x, y, sx, sy] of [
    [0, -0.04, 0.3, 0.02],
    [-0.15, 0.03, 0.02, 0.15],
    [0.15, 0.03, 0.02, 0.15],
  ] as const) {
    const stroke = b.mesh(new THREE.BoxGeometry(sx, sy, 0.01), lineMaterial, house, NO_CAST);
    stroke.position.set(x, y, 0);
  }
  for (const side of [-1, 1]) {
    const roof = b.mesh(new THREE.BoxGeometry(0.22, 0.02, 0.01), lineMaterial, house, NO_CAST);
    roof.position.set(side * 0.08, 0.15, 0);
    roof.rotation.z = -side * 0.6;
  }
  // Corner marks: bright little L brackets so the edges read when it's ghosted.
  for (const side of [-1, 1]) {
    const mark = b.mesh(new THREE.BoxGeometry(0.2, 0.04, 0.04), lineMaterial, b.root, NO_CAST);
    mark.position.set(side * (w / 2 - 0.12), -0.02, DEPTH / 2 + 0.01);
  }
  const glow = b.mesh(roundedSlab(w + 0.12, 0.06, DEPTH + 0.12, 0.03), b.toon(0xbfe2ff, { transparent: true, opacity: 0.5, emissive: 0xbfe2ff, emissiveIntensity: 0.8 }), b.root, NO_CAST);
  glow.position.y = -0.34;
  glow.userData['keepSeparate'] = true;
  return (_dt, _visual, time) => {
    glow.scale.y = 1 + Math.sin(time * 4) * 0.4;
  };
}

/** Concrete floor slab with a yellow safety railing, a cone, a hard hat and a flag. */
function buildSiteFloor(b: ModelBuilder, w: number, isSummit: boolean): PlatformSkin['update'] {
  b.mesh(roundedSlab(w, 0.5, DEPTH + 0.1, 0.14), b.toon(C.concrete));
  const topCoat = b.mesh(roundedSlab(w + 0.04, 0.08, DEPTH + 0.14, 0.04), b.toon(0xf2ede9), b.root, NO_CAST);
  topCoat.position.y = 0.01;
  // Rebar stubs poking out of the underside: it's still being built.
  const rebar = b.toon(C.girderDark);
  for (let i = 0; i < 4; i++) {
    const bar = b.mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.4, 6), rebar, b.root, NO_CAST);
    bar.position.set((i / 3 - 0.5) * (w - 0.8), -0.62, 0.2);
  }
  addGlowStrip(b, w - 0.4, -0.25, DEPTH / 2 + 0.07);
  // Safety railing along the back edge.
  const rail = b.toon(C.hazard);
  const posts = Math.max(3, Math.round(w / 0.9));
  for (let i = 0; i < posts; i++) {
    const post = b.mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.7, 8), rail, b.root, NO_CAST);
    post.position.set((i / (posts - 1) - 0.5) * (w - 0.3), 0.35, -DEPTH / 2 + 0.1);
  }
  // `pill` has its top at y = 0, so this puts the rail's top just above the posts.
  const bar = b.mesh(pill(w - 0.2, 0.05, 8), rail, b.root, NO_CAST);
  bar.position.set(0, 0.74, -DEPTH / 2 + 0.1);
  addCone(b, b.root, -w / 2 + 0.45, 0.04, 0.1, 1);
  // Hard hat on a little crate.
  const crate = b.mesh(roundedSlab(0.5, 0.34, 0.45, 0.05), b.toon(C.wood), b.root, NO_CAST);
  crate.position.set(-w / 2 + 1.05, 0.34, -0.25);
  const hat = b.mesh(new THREE.SphereGeometry(0.2, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), b.toon(C.hardHat), b.root, NO_CAST);
  hat.position.set(-w / 2 + 1.05, 0.36, -0.25);
  const flag = addFlag(b, w / 2 - 0.4, isSummit ? 2.6 : 1.7, isSummit ? 0xffd84a : C.cone, isSummit);
  const pennant = flag.getObjectByName('pennant');
  return (_dt, _visual, time) => {
    if (pennant) pennant.rotation.y = Math.sin(time * 3) * 0.25;
  };
}
