/**
 * Sandy Beach platform skins. Every built-in type gets a beachy look while
 * keeping the gameplay tell readable:
 *
 *   solid      – sand slab with a shell or starfish
 *   moving     – a surfboard (with the default travel chevrons)
 *   crumbling  – a sandcastle block: crenellations + cracks
 *   falling    – a driftwood log with a leafy sprout
 *   bouncy     – a striped pool ring (beach-ball colours)
 *   blinking   – a translucent pink jellyfish raft with dangling tentacles
 *   checkpoint – a wooden pier deck with posts, an umbrella and a flag
 *
 * Unknown (future) types return null → the core's default skin is used.
 */
import * as THREE from 'three';
import { ModelBuilder } from '../../render/ModelBuilder';
import { pill, roundedSlab, starGeometry } from '../../render/geometry';
import { addFlag } from '../../world/platforms/defaultSkin';
import { PlatformTypes } from '../../world/platforms/types';
import type { PlatformSkin, PlatformSkinRequest } from '../types';
import { BEACH_COLOURS as C } from './palette';

/** Platform depth (m) along z. */
const DEPTH = 1.4;

export function createBeachPlatformSkin(request: PlatformSkinRequest): PlatformSkin | null {
  const { spec, rng } = request;
  const b = new ModelBuilder(`beach-${spec.typeId}`);
  const w = spec.width;
  let update: PlatformSkin['update'];

  switch (spec.typeId) {
    case PlatformTypes.SOLID:
      buildSandSlab(b, w, C.sand, C.sandLight);
      addBeachTrinket(b, w, rng.next());
      break;
    case PlatformTypes.MOVING:
      buildSurfboard(b, w);
      break;
    case PlatformTypes.CRUMBLING:
      buildSandcastle(b, w, rng.next.bind(rng));
      break;
    case PlatformTypes.FALLING:
      buildDriftwood(b, w);
      break;
    case PlatformTypes.BOUNCY:
      buildPoolRing(b, w);
      break;
    case PlatformTypes.BLINKING:
      update = buildJellyRaft(b, w);
      break;
    case PlatformTypes.CHECKPOINT:
      update = buildPier(b, w, spec.isSummit);
      break;
    default:
      b.dispose();
      return null;
  }
  // Collapse static parts into a few draw calls (animated parts are flagged keepSeparate).
  b.mergeStatic();
  return { root: b.root, update, dispose: () => b.dispose() };
}

/** Rounded sand slab with a darker wet band at the bottom. */
function buildSandSlab(b: ModelBuilder, w: number, body: number, top: number): void {
  b.mesh(roundedSlab(w, 0.5, DEPTH, 0.2), b.toon(body));
  const crust = b.mesh(roundedSlab(w + 0.06, 0.14, DEPTH + 0.06, 0.06), b.toon(top));
  crust.position.y = 0.02;
  const wet = b.mesh(roundedSlab(w - 0.1, 0.14, DEPTH - 0.1, 0.06), b.toon(C.wetSand), b.root, { cast: false });
  wet.position.y = -0.42;
}

/** A pink starfish or a little shell sitting on top, off-centre (so the centre stays clear). */
function addBeachTrinket(b: ModelBuilder, w: number, roll: number): void {
  const x = (roll < 0.5 ? -1 : 1) * (w / 2 - 0.35);
  if (roll < 0.25 || roll > 0.75) {
    const star = b.mesh(starGeometry(0.17, 0.08, 0.04), b.toon(C.coral), b.root, { cast: false });
    star.rotation.x = -Math.PI / 2;
    star.position.set(x, 0.04, 0.35);
  } else {
    const shell = b.mesh(new THREE.ConeGeometry(0.1, 0.18, 8), b.toon(C.pink), b.root, { cast: false });
    shell.rotation.z = Math.PI / 2;
    shell.position.set(x, 0.08, 0.4);
  }
}

/** A surfboard with a stripe, plus travel chevrons. */
function buildSurfboard(b: ModelBuilder, w: number): void {
  const board = b.mesh(pill(w + 0.2, 0.16, 14), b.toon(C.surfboard));
  board.scale.z = 4;
  const stripe = b.mesh(pill(w + 0.22, 0.05, 10), b.toon(0xffffff));
  stripe.position.set(0, -0.11, 0.62);
  const fin = b.mesh(new THREE.ConeGeometry(0.12, 0.3, 3), b.toon(0xff8fa3));
  fin.rotation.z = Math.PI;
  fin.position.set(-w / 2 + 0.3, -0.38, 0);
  const arrow = b.toon(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.3 });
  for (const side of [-1, 1]) {
    const cone = b.mesh(new THREE.ConeGeometry(0.1, 0.22, 3), arrow, b.root, { cast: false });
    cone.rotation.z = -side * (Math.PI / 2);
    cone.position.set(side * (w / 2 - 0.2), -0.16, 0.66);
  }
}

/** Sandcastle block: crenellations along the back edge and cracks on the front. */
function buildSandcastle(b: ModelBuilder, w: number, rand: () => number): void {
  buildSandSlab(b, w, C.sandDark, C.sand);
  const block = b.toon(C.sand);
  const count = Math.max(3, Math.round(w / 0.45));
  const tower = new THREE.BoxGeometry(0.28, 0.3, 0.28);
  for (let i = 0; i < count; i += 2) {
    const merlon = b.mesh(tower, block);
    merlon.position.set((i / (count - 1) - 0.5) * (w - 0.3), 0.15, -DEPTH / 2 + 0.2);
  }
  const crack = b.toon(0xa8774e);
  for (let i = 0; i < 3; i++) {
    const line = b.mesh(new THREE.BoxGeometry(0.045, 0.28, 0.03), crack, b.root, { cast: false });
    line.position.set((i - 1) * w * 0.28 + (rand() - 0.5) * 0.2, -0.25, DEPTH / 2 + 0.02);
    line.rotation.z = (rand() - 0.5) * 1.1;
  }
  const flag = b.mesh(new THREE.ConeGeometry(0.08, 0.2, 3), b.toon(C.umbrellaA));
  flag.rotation.z = -Math.PI / 2;
  flag.position.set(w / 2 - 0.25, 0.42, -DEPTH / 2 + 0.2);
}

/** Driftwood log with end rings and a sprout: "won't hold for long". */
function buildDriftwood(b: ModelBuilder, w: number): void {
  const log = b.mesh(pill(w, 0.28, 14), b.toon(C.wood));
  log.scale.z = 2.2;
  const ringMaterial = b.toon(C.sandLight);
  for (const side of [-1, 1]) {
    const ring = b.mesh(new THREE.CircleGeometry(0.22, 16), ringMaterial, b.root, { cast: false });
    ring.rotation.y = side * (Math.PI / 2);
    ring.scale.x = 2.2;
    ring.position.set(side * (w / 2 + 0.005), -0.28, 0);
  }
  const knot = b.mesh(new THREE.SphereGeometry(0.07, 8, 6), b.toon(C.woodDark), b.root, { cast: false });
  knot.position.set(w * 0.15, -0.25, 0.62);
  const sprout = b.mesh(new THREE.SphereGeometry(0.12, 10, 6), b.toon(C.palmLeaf), b.root, { cast: false });
  sprout.scale.set(1.4, 0.4, 0.6);
  sprout.position.set(-w / 2 + 0.3, 0.05, -0.3);
  sprout.rotation.z = 0.5;
}

/** A striped pool ring: vertex-coloured torus lying flat. */
function buildPoolRing(b: ModelBuilder, w: number): void {
  const tube = 0.22;
  const radius = w / 2 - tube;
  const geometry = new THREE.TorusGeometry(radius, tube, 14, 40);
  // Colour stripes by angle around the ring (8 segments, alternating).
  const positions = geometry.attributes['position'] as THREE.BufferAttribute;
  const red = new THREE.Color(C.umbrellaA);
  const white = new THREE.Color(C.umbrellaB);
  const colours: number[] = [];
  for (let i = 0; i < positions.count; i++) {
    const angle = Math.atan2(positions.getY(i), positions.getX(i));
    const stripe = Math.floor(((angle + Math.PI) / (Math.PI * 2)) * 8) % 2;
    const c = stripe === 0 ? red : white;
    colours.push(c.r, c.g, c.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, -tube, 0);
  const material = b.toon(0xffffff);
  material.vertexColors = true;
  const ring = b.mesh(geometry, material);
  ring.scale.z = 0.75; // a bit flatter in depth so it reads well side-on
  // Soft water-coloured centre so the hole doesn't look like a hazard.
  const middle = b.mesh(new THREE.CircleGeometry(radius, 24), b.toon(C.seaFar), b.root, { cast: false });
  middle.rotation.x = -Math.PI / 2;
  middle.scale.y = 0.75;
  middle.position.y = -tube * 0.9;
}

/** Translucent jelly raft with tentacles that sway. */
function buildJellyRaft(b: ModelBuilder, w: number): PlatformSkin['update'] {
  const jelly = b.toon(C.jelly, { transparent: true, opacity: 0.78, emissive: C.jelly, emissiveIntensity: 0.25 });
  const dome = b.mesh(new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), jelly);
  dome.scale.set(w / 2, 0.35, DEPTH / 2);
  dome.rotation.x = Math.PI; // bowl hanging down, flat side on top
  const lid = b.mesh(new THREE.CircleGeometry(1, 32), b.toon(0xffd6ee, { transparent: true, opacity: 0.9 }), b.root, { cast: false });
  lid.rotation.x = -Math.PI / 2;
  lid.scale.set(w / 2, DEPTH / 2, 1);
  lid.position.y = 0.005;
  const tentacleMaterial = b.toon(0xffc4e4, { transparent: true, opacity: 0.75 });
  const tentacles: THREE.Mesh[] = [];
  const count = Math.max(3, Math.round(w * 1.6));
  const geometry = new THREE.CapsuleGeometry(0.035, 0.42, 3, 6);
  geometry.translate(0, -0.25, 0);
  for (let i = 0; i < count; i++) {
    const tentacle = b.mesh(geometry, tentacleMaterial, b.root, { cast: false });
    tentacle.position.set((i / (count - 1) - 0.5) * (w * 0.7), -0.25, 0.2 * Math.sin(i * 2.1));
    tentacle.userData['keepSeparate'] = true; // animated
    tentacles.push(tentacle);
  }
  const eyes = b.toon(0x5a2a55);
  for (const side of [-1, 1]) {
    const eye = b.mesh(new THREE.SphereGeometry(0.045, 8, 6), eyes, b.root, { cast: false });
    eye.position.set(side * 0.16, -0.12, DEPTH / 2 - 0.12);
  }
  return (_dt, _visual, time) => {
    tentacles.forEach((t, i) => {
      t.rotation.z = Math.sin(time * 2.4 + i * 0.9) * 0.25;
    });
  };
}

/** Wooden pier deck: planks, posts into the depths, an umbrella and a flag. */
function buildPier(b: ModelBuilder, w: number, isSummit: boolean): PlatformSkin['update'] {
  const plank = b.toon(C.wood);
  const plankDark = b.toon(C.woodDark);
  const plankCount = Math.max(5, Math.round(w / 0.55));
  const plankWidth = w / plankCount;
  const plankGeometry = roundedSlab(plankWidth - 0.04, 0.22, DEPTH + 0.2, 0.05, 2);
  for (let i = 0; i < plankCount; i++) {
    const p = b.mesh(plankGeometry, i % 2 === 0 ? plank : plankDark);
    p.position.x = -w / 2 + plankWidth * (i + 0.5);
  }
  const beam = b.mesh(roundedSlab(w, 0.16, 0.25, 0.05), plankDark);
  beam.position.set(0, -0.22, DEPTH / 2 - 0.05);
  const post = new THREE.CylinderGeometry(0.13, 0.15, 2.6, 10);
  for (const x of [-w / 2 + 0.35, w / 2 - 0.35]) {
    const p = b.mesh(post, plankDark);
    p.position.set(x, -1.3, 0.35);
  }
  // Glowing lantern strip to read as "safe spot".
  const glow = b.toon(0xfff6b8, { emissive: 0xffe680, emissiveIntensity: 0.9 });
  const strip = b.mesh(roundedSlab(w - 0.4, 0.07, 0.05, 0.02), glow, b.root, { cast: false });
  strip.position.set(0, -0.08, DEPTH / 2 + 0.1);

  // Beach umbrella on the left side.
  const umbrella = b.group(b.root, 'umbrella');
  umbrella.position.set(-w / 2 + 0.55, 0, -0.35);
  const pole = b.mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.5, 8), b.toon(0xffffff), umbrella);
  pole.position.y = 0.75;
  const canopyGeometry = new THREE.ConeGeometry(0.85, 0.42, 12, 1, true);
  const positions = canopyGeometry.attributes['position'] as THREE.BufferAttribute;
  const a = new THREE.Color(C.umbrellaA);
  const c2 = new THREE.Color(C.umbrellaB);
  const colours: number[] = [];
  for (let i = 0; i < positions.count; i++) {
    const angle = Math.atan2(positions.getZ(i), positions.getX(i));
    const stripe = Math.floor(((angle + Math.PI) / (Math.PI * 2)) * 12) % 2;
    const col = stripe === 0 ? a : c2;
    colours.push(col.r, col.g, col.b);
  }
  canopyGeometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  const canopyMaterial = b.toon(0xffffff, { side: THREE.DoubleSide });
  canopyMaterial.vertexColors = true;
  const canopy = b.mesh(canopyGeometry, canopyMaterial, umbrella);
  canopy.position.y = 1.55;
  umbrella.rotation.z = 0.12;

  const flag = addFlag(b, w / 2 - 0.4, isSummit ? 2.6 : 1.7, isSummit ? 0xffd84a : C.umbrellaA, isSummit);
  const pennant = flag.getObjectByName('pennant');
  return (_dt, _visual, time) => {
    if (pennant) pennant.rotation.y = Math.sin(time * 3) * 0.25;
  };
}
