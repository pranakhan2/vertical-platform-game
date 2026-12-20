/**
 * Forest platform skins. Each type keeps a clear gameplay tell:
 *
 *   solid      – a mossy branch with a cut end ring, a knot and a sprout
 *   moving     – a wooden swing hanging on leafy vines + chevrons
 *   crumbling  – a pale rotten log with cracks, holes and sawdust crumbs
 *   falling    – a big drooping leaf with dew drops dripping off it
 *   bouncy     – a pink spotted mushroom with a happy face on its stem
 *   blinking   – a translucent glow-pad full of fireflies that pulse
 *   checkpoint – a tree-house deck with a rope rail, a mushroom lamp and a flag
 *
 * Unknown (future) types return null → the core's default skin is used.
 */
import * as THREE from 'three';
import { ModelBuilder } from '../../render/ModelBuilder';
import { pill, roundedSlab } from '../../render/geometry';
import { addFlag } from '../../world/platforms/defaultSkin';
import { PlatformTypes } from '../../world/platforms/types';
import { addChevrons, addCracks, addCuteFace, addDrips, addGlowStrip, NO_CAST } from '../common/skinParts';
import type { PlatformSkin, PlatformSkinRequest } from '../types';
import { FOREST_COLOURS as C } from './palette';

/** Platform depth (m) along z. */
const DEPTH = 1.4;
/** Height (m) the swing's vines reach above the seat. */
const VINE_HEIGHT = 3.2;

/** Builds the Forest skin for a platform, or null for unknown types. */
export function createForestPlatformSkin(request: PlatformSkinRequest): PlatformSkin | null {
  const { spec, rng } = request;
  const b = new ModelBuilder(`forest-${spec.typeId}`);
  const w = spec.width;
  let update: PlatformSkin['update'];

  switch (spec.typeId) {
    case PlatformTypes.SOLID:
      buildBranch(b, w, rng.next());
      break;
    case PlatformTypes.MOVING:
      buildSwing(b, w);
      break;
    case PlatformTypes.CRUMBLING:
      buildRottenLog(b, w, rng.next.bind(rng));
      break;
    case PlatformTypes.FALLING:
      update = buildLeaf(b, w);
      break;
    case PlatformTypes.BOUNCY:
      buildMushroom(b, w, rng.next.bind(rng));
      break;
    case PlatformTypes.BLINKING:
      update = buildFireflyPad(b, w, rng.next.bind(rng));
      break;
    case PlatformTypes.CHECKPOINT:
      update = buildTreehouse(b, w, spec.isSummit);
      break;
    default:
      b.dispose();
      return null;
  }
  b.mergeStatic();
  return { root: b.root, update, dispose: () => b.dispose() };
}

/** A mossy branch lying along x: bark log, moss on top, cut ring, knot, sprout or berries. */
function buildBranch(b: ModelBuilder, w: number, roll: number): void {
  const radius = 0.3;
  const log = b.mesh(pill(w, radius, 14), b.toon(C.bark));
  log.scale.z = DEPTH / (radius * 2);
  // Moss blanket on top: a flatter, lighter pill so the standing surface pops.
  const moss = b.mesh(pill(w - 0.15, 0.12, 12), b.toon(C.moss));
  moss.scale.z = (DEPTH - 0.1) / 0.24;
  moss.position.y = 0.04;
  // Bark grooves along the front.
  const groove = b.toon(C.barkDark);
  for (let i = 0; i < 2; i++) {
    const line = b.mesh(pill(w * (0.5 - i * 0.15), 0.025, 6), groove, b.root, NO_CAST);
    line.position.set((i - 0.5) * w * 0.15, -0.3 - i * 0.12, DEPTH / 2 - 0.05);
  }
  // A freshly cut end ring on one side.
  const side = roll < 0.5 ? -1 : 1;
  const ring = b.mesh(new THREE.CircleGeometry(radius - 0.02, 18), b.toon(C.cutRing), b.root, NO_CAST);
  ring.rotation.y = side * (Math.PI / 2);
  ring.scale.x = DEPTH / (radius * 2);
  ring.position.set(side * (w / 2 + 0.002), -radius, 0);
  const core = b.mesh(new THREE.CircleGeometry(0.08, 12), b.toon(C.barkLight), b.root, NO_CAST);
  core.rotation.y = side * (Math.PI / 2);
  core.position.set(side * (w / 2 + 0.006), -radius, 0);
  const knot = b.mesh(new THREE.SphereGeometry(0.08, 8, 6), groove, b.root, NO_CAST);
  knot.scale.set(1.3, 1, 0.5);
  knot.position.set(-side * w * 0.2, -0.28, DEPTH / 2 - 0.02);
  // Decoration on the other end: a leafy sprout or a pair of berries.
  const x = -side * (w / 2 - 0.3);
  if (roll < 0.25 || roll > 0.75) {
    const leaf = b.toon(C.leafLight);
    for (const lean of [-0.6, 0.6]) {
      const l = b.mesh(new THREE.SphereGeometry(0.12, 10, 6), leaf, b.root, NO_CAST);
      l.scale.set(1.4, 0.45, 0.7);
      l.position.set(x + lean * 0.12, 0.17, -0.35);
      l.rotation.z = lean;
    }
    const stem = b.mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.18, 5), b.toon(C.leafDark), b.root, NO_CAST);
    stem.position.set(x, 0.1, -0.35);
  } else {
    const berry = b.toon(C.berry);
    for (const dx of [-0.07, 0.07]) {
      const r = b.mesh(new THREE.SphereGeometry(0.08, 10, 8), berry, b.root, NO_CAST);
      r.position.set(x + dx, 0.12, -0.4 + Math.abs(dx));
    }
  }
}

/** A wooden swing seat on two leafy vines, with chevrons for its travel. */
function buildSwing(b: ModelBuilder, w: number): void {
  b.mesh(roundedSlab(w, 0.26, DEPTH - 0.2, 0.1), b.toon(C.plank));
  const top = b.mesh(roundedSlab(w - 0.04, 0.05, DEPTH - 0.24, 0.02), b.toon(0xf0c898), b.root, NO_CAST);
  top.position.y = 0.02;
  addChevrons(b, w, -0.13, (DEPTH - 0.2) / 2 + 0.01);
  const vine = b.toon(C.vine);
  const leaf = b.toon(C.leafLight);
  for (const side of [-1, 1]) {
    const x = side * (w / 2 - 0.15);
    const line = b.mesh(new THREE.CylinderGeometry(0.035, 0.035, VINE_HEIGHT, 6), vine, b.root, NO_CAST);
    line.position.set(x, VINE_HEIGHT / 2, -0.2);
    // Little leaves sprouting along each vine, alternating sides.
    for (let i = 0; i < 3; i++) {
      const l = b.mesh(new THREE.SphereGeometry(0.1, 8, 5), leaf, b.root, NO_CAST);
      const lean = i % 2 === 0 ? 1 : -1;
      l.scale.set(1.5, 0.45, 0.7);
      l.rotation.z = lean * 0.6;
      l.position.set(x + lean * 0.12, 0.5 + i * 0.85, -0.2);
    }
    // Knot where the vine wraps the seat.
    const knot = b.mesh(new THREE.SphereGeometry(0.08, 8, 6), vine, b.root, NO_CAST);
    knot.position.set(x, 0.03, -0.2);
  }
  const flower = b.mesh(new THREE.SphereGeometry(0.09, 10, 8), b.toon(C.flower), b.root, NO_CAST);
  flower.position.set(-w / 2 + 0.15, 1.2, -0.08);
}

/** A pale rotten log: cracks, a hollow, mushrooms and sawdust crumbs falling off. */
function buildRottenLog(b: ModelBuilder, w: number, rand: () => number): void {
  const radius = 0.3;
  const log = b.mesh(pill(w, radius, 14), b.toon(C.rottenWood));
  log.scale.z = DEPTH / (radius * 2);
  const top = b.mesh(pill(w - 0.2, 0.1, 10), b.toon(0xe0ccb6));
  top.scale.z = (DEPTH - 0.2) / 0.2;
  top.position.y = 0.02;
  addCracks(b, w, -0.3, DEPTH / 2 + 0.01, C.rottenDark, rand);
  // A dark hollow at one end.
  const hollow = b.mesh(new THREE.CircleGeometry(0.2, 16), b.toon(0x6e5446), b.root, NO_CAST);
  hollow.rotation.y = Math.PI / 2;
  hollow.scale.x = 1.8;
  hollow.position.set(w / 2 + 0.002, -radius, 0);
  // Tiny shelf mushrooms growing out of the rot.
  const shelf = b.toon(0xffd6a0);
  for (let i = 0; i < 2; i++) {
    const s = b.mesh(new THREE.SphereGeometry(0.11, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), shelf, b.root, NO_CAST);
    s.scale.set(1.2, 0.5, 0.9);
    s.position.set(-w * 0.3 + i * 0.22, -0.22 - i * 0.12, DEPTH / 2 - 0.05);
  }
  const crumb = b.toon(C.rottenDark);
  for (let i = 0; i < 4; i++) {
    const c = b.mesh(new THREE.DodecahedronGeometry(0.05 + rand() * 0.03, 0), crumb, b.root, NO_CAST);
    c.position.set((rand() - 0.5) * w * 0.8, -0.68 - rand() * 0.2, (rand() - 0.5) * 0.6);
  }
}

/** A big drooping leaf: lens-shaped blade, midrib & veins, curled tip, stem, dew drips. */
function buildLeaf(b: ModelBuilder, w: number): PlatformSkin['update'] {
  const blade = b.toon(C.leaf);
  const leaf = b.mesh(new THREE.SphereGeometry(1, 28, 12), blade);
  leaf.scale.set(w / 2, 0.24, DEPTH / 2);
  leaf.position.y = -0.24;
  // Lighter upper face (another flattened sphere slightly above).
  const upper = b.mesh(new THREE.SphereGeometry(1, 28, 8, 0, Math.PI * 2, 0, Math.PI / 2), b.toon(C.leafLight), b.root, NO_CAST);
  upper.scale.set(w / 2 - 0.05, 0.06, DEPTH / 2 - 0.05);
  upper.position.y = -0.055;
  // Midrib and veins on top.
  const rib = b.toon(C.leafDark);
  const midrib = b.mesh(pill(w * 0.85, 0.025, 6), rib, b.root, NO_CAST);
  midrib.position.y = 0.015;
  for (let i = -2; i <= 2; i++) {
    if (i === 0) continue;
    for (const side of [-1, 1]) {
      const vein = b.mesh(new THREE.BoxGeometry(0.35, 0.02, 0.025), rib, b.root, NO_CAST);
      vein.position.set(i * w * 0.15 + 0.08, 0.0, side * 0.17);
      vein.rotation.y = side * 0.7;
    }
  }
  // Curled tip on the right and a drooping stem on the left: "this leaf sags".
  const tip = b.mesh(new THREE.ConeGeometry(0.16, 0.5, 10), blade, b.root, NO_CAST);
  tip.rotation.z = -Math.PI / 2 + 0.5;
  tip.scale.z = 0.5;
  tip.position.set(w / 2 + 0.12, -0.02, 0);
  const stem = b.mesh(new THREE.CylinderGeometry(0.035, 0.03, 0.6, 6), rib, b.root, NO_CAST);
  stem.rotation.z = -1.0;
  stem.position.set(-w / 2 - 0.18, -0.32, 0);
  addDrips(b, w * 0.7, -0.3, C.dew, { emissive: true, z: 0.2 });
  // A tiny ladybird hitching a ride (separate so it can wiggle).
  const bug = b.group(b.root, 'ladybird');
  bug.position.set(-w * 0.25, 0.04, 0.35);
  bug.userData['keepSeparate'] = true;
  const shell = b.mesh(new THREE.SphereGeometry(0.09, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), b.toon(C.berry), bug, NO_CAST);
  shell.scale.set(1, 0.8, 1);
  const head = b.mesh(new THREE.SphereGeometry(0.045, 8, 6), b.toon(0x4a3550), bug, NO_CAST);
  head.position.set(0.09, 0.02, 0);
  b.mergeStatic(bug);
  return (_dt, visual, time) => {
    bug.rotation.y = Math.sin(time * 1.5) * 0.6;
    // A nervous little hop while the leaf shivers.
    bug.position.y = 0.04 + visual.wobble * Math.abs(Math.sin(time * 18)) * 0.05;
  };
}

/** A pink spotted mushroom: wide dome cap you bounce on, stem with a happy face. */
function buildMushroom(b: ModelBuilder, w: number, rand: () => number): void {
  const capHeight = 0.5;
  const capRadiusX = w / 2;
  const capRadiusZ = DEPTH / 2 + 0.1;
  const cap = b.mesh(new THREE.SphereGeometry(1, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2), b.toon(C.mushroomCap));
  cap.scale.set(capRadiusX, capHeight, capRadiusZ);
  cap.position.y = -capHeight;
  // Darker rim underneath (gills).
  const gills = b.mesh(new THREE.CylinderGeometry(1, 0.5, 0.12, 28), b.toon(0xffe0d0), b.root, NO_CAST);
  gills.scale.set(capRadiusX * 0.98, 1, capRadiusZ * 0.98);
  gills.position.y = -capHeight - 0.06;
  // White spots placed on the dome surface (ellipsoid parametrisation).
  const spot = b.toon(C.mushroomSpot);
  const spots = Math.max(4, Math.round(w * 2.2));
  for (let i = 0; i < spots; i++) {
    // Golden-angle spiral spreads spots evenly; elevation kept on the visible upper front.
    const azimuth = i * 2.399 + rand() * 0.4;
    const elevation = 0.35 + rand() * 0.8;
    const nx = Math.cos(elevation) * Math.cos(azimuth);
    const ny = Math.sin(elevation);
    const nz = Math.cos(elevation) * Math.sin(azimuth);
    const s = b.mesh(new THREE.SphereGeometry(0.1 + rand() * 0.06, 10, 6), spot, b.root, NO_CAST);
    s.scale.set(1, 0.35, 1);
    s.position.set(nx * capRadiusX, -capHeight + ny * capHeight, nz * capRadiusZ);
    // Tilt each spot to follow the dome.
    s.lookAt(s.position.x * 2, s.position.y + 1.5, s.position.z * 2);
    s.rotateX(Math.PI / 2);
  }
  const stemHeight = 0.7;
  const stem = b.mesh(new THREE.CylinderGeometry(0.32, 0.42, stemHeight, 18), b.toon(C.mushroomStem));
  stem.position.y = -capHeight - stemHeight / 2;
  addCuteFace(b, b.root, { x: 0, y: -capHeight - 0.32, z: 0.4, scale: 0.9 });
  // A tuft of grass at the stem's foot.
  const grass = b.mesh(new THREE.SphereGeometry(0.4, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), b.toon(C.moss), b.root, NO_CAST);
  grass.scale.set(1.2, 0.4, 0.9);
  grass.position.y = -capHeight - stemHeight;
}

/** Translucent glow-pad with fireflies that pulse; the glow fades with the platform. */
function buildFireflyPad(b: ModelBuilder, w: number, rand: () => number): PlatformSkin['update'] {
  b.mesh(roundedSlab(w, 0.4, DEPTH, 0.18), b.toon(0x8fe0b8, { transparent: true, opacity: 0.78, emissive: 0x8fe0b8, emissiveIntensity: 0.4 }));
  const rim = b.mesh(roundedSlab(w + 0.06, 0.06, DEPTH + 0.06, 0.03), b.toon(C.firefly, { emissive: C.firefly, emissiveIntensity: 0.8 }), b.root, NO_CAST);
  rim.position.y = 0.01;
  // Fireflies: two groups pulsing out of phase so the pad twinkles.
  const groups = [b.group(b.root, 'fireflies-a'), b.group(b.root, 'fireflies-b')];
  const bugMaterials = [0, 1].map(() => b.toon(C.firefly, { emissive: C.firefly, emissiveIntensity: 1 }));
  const count = Math.max(4, Math.round(w * 3));
  for (let i = 0; i < count; i++) {
    const g = groups[i % 2]!;
    const fly = b.mesh(new THREE.SphereGeometry(0.07 + rand() * 0.04, 8, 6), bugMaterials[i % 2]!, g, NO_CAST);
    fly.position.set((rand() - 0.5) * (w - 0.3), -0.32 + rand() * 0.26, DEPTH / 2 - 0.02);
  }
  for (const g of groups) {
    b.mergeStatic(g);
    g.userData['keepSeparate'] = true;
  }
  // The merged meshes got cloned materials; pulse those.
  const pulsing = groups.map((g) => (g.children[0] as THREE.Mesh | undefined)?.material as THREE.MeshToonMaterial | undefined);
  return (_dt, _visual, time) => {
    pulsing.forEach((m, i) => {
      if (m) m.emissiveIntensity = 0.5 + 0.5 * Math.sin(time * 3 + i * Math.PI);
    });
  };
}

/** Tree-house deck: planks, a rope rail, a glowing mushroom lamp, a flag, a supporting branch. */
function buildTreehouse(b: ModelBuilder, w: number, isSummit: boolean): PlatformSkin['update'] {
  const plank = b.toon(C.plank);
  const plankDark = b.toon(C.plankDark);
  const count = Math.max(5, Math.round(w / 0.5));
  const plankWidth = w / count;
  const plankGeometry = roundedSlab(plankWidth - 0.04, 0.24, DEPTH + 0.1, 0.05, 2);
  for (let i = 0; i < count; i++) {
    const p = b.mesh(plankGeometry, i % 2 === 0 ? plank : plankDark);
    p.position.x = -w / 2 + plankWidth * (i + 0.5);
  }
  const beam = b.mesh(roundedSlab(w, 0.18, 0.3, 0.06), plankDark);
  beam.position.set(0, -0.24, DEPTH / 2 - 0.05);
  addGlowStrip(b, w - 0.5, -0.32, DEPTH / 2 + 0.12);
  // A crooked supporting branch underneath.
  const support = b.mesh(pill(2.2, 0.16, 10), b.toon(C.bark), b.root, NO_CAST);
  support.rotation.z = 0.7;
  support.position.set(-w * 0.2, -0.9, -0.2);
  // Rope railing at the back.
  const rope = b.toon(C.rope);
  const posts = 3;
  for (let i = 0; i < posts; i++) {
    const post = b.mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.7, 6), plankDark, b.root, NO_CAST);
    post.position.set((i / (posts - 1) - 0.5) * (w - 0.3) - 0.3, 0.35, -DEPTH / 2 + 0.1);
  }
  const line = b.mesh(pill(w - 0.5, 0.03, 6), rope, b.root, NO_CAST);
  line.position.set(-0.3, 0.62, -DEPTH / 2 + 0.1);
  // Glowing mushroom lamp.
  const lampX = -w / 2 + 0.45;
  const stem = b.mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.4, 10), b.toon(C.mushroomStem), b.root, NO_CAST);
  stem.position.set(lampX, 0.2, 0.05);
  const capColour = 0xffe08a;
  const cap = b.mesh(new THREE.SphereGeometry(0.25, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), b.toon(capColour, { emissive: capColour, emissiveIntensity: 0.7 }), b.root, NO_CAST);
  cap.scale.y = 0.8;
  cap.position.set(lampX, 0.38, 0.05);
  const flag = addFlag(b, w / 2 - 0.4, isSummit ? 2.6 : 1.7, isSummit ? 0xffd84a : C.mushroomCap, isSummit);
  const pennant = flag.getObjectByName('pennant');
  return (_dt, _visual, time) => {
    if (pennant) pennant.rotation.y = Math.sin(time * 3) * 0.25;
  };
}
