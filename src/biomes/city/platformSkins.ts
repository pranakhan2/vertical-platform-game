/**
 * City platform skins (dusk rooftops). Each type keeps a clear tell:
 *
 *   solid      – a rooftop: lilac building top with a pale parapet, two lit
 *                windows on the front and a vent, antenna or potted plant
 *   moving     – a window-cleaner gondola hanging on two cables + chevrons
 *   crumbling  – an old stone window ledge with a flower box, cracks, crumbs
 *   falling    – a window air-conditioner dripping water ("won't hold long")
 *   bouncy     – a candy-striped shop awning with a scalloped edge
 *   blinking   – a neon sign (heart + star tubes) that buzzes as it flickers
 *   checkpoint – a rooftop garden with fairy lights, plants and a flag
 *
 * Unknown (future) types return null → the core's default skin is used.
 */
import * as THREE from 'three';
import { ModelBuilder } from '../../render/ModelBuilder';
import { heartGeometry, pill, roundedSlab, starGeometry } from '../../render/geometry';
import { addFlag } from '../../world/platforms/defaultSkin';
import { PlatformTypes } from '../../world/platforms/types';
import { bandStripes, vertexColoured } from '../common/paint';
import { addChevrons, addCracks, addCuteFace, addDrips, addGlowStrip, NO_CAST } from '../common/skinParts';
import type { PlatformSkin, PlatformSkinRequest } from '../types';
import { CITY_COLOURS as C } from './palette';

/** Platform depth (m) along z. */
const DEPTH = 1.4;
/** Height (m) the gondola cables reach above the deck (they fade into the sky). */
const CABLE_HEIGHT = 3.2;

/** Builds the City skin for a platform, or null for unknown types. */
export function createCityPlatformSkin(request: PlatformSkinRequest): PlatformSkin | null {
  const { spec, rng } = request;
  const b = new ModelBuilder(`city-${spec.typeId}`);
  const w = spec.width;
  let update: PlatformSkin['update'];

  switch (spec.typeId) {
    case PlatformTypes.SOLID:
      buildRooftop(b, w, rng.pick(C.roofs));
      addRooftopTrinket(b, w, rng.next());
      break;
    case PlatformTypes.MOVING:
      buildGondola(b, w);
      break;
    case PlatformTypes.CRUMBLING:
      buildLedge(b, w, rng.next.bind(rng));
      break;
    case PlatformTypes.FALLING:
      update = buildAirConditioner(b, w);
      break;
    case PlatformTypes.BOUNCY:
      buildAwning(b, w, rng.chance(0.5) ? C.awningA : C.awningMint);
      break;
    case PlatformTypes.BLINKING:
      update = buildNeonSign(b, w);
      break;
    case PlatformTypes.CHECKPOINT:
      update = buildRooftopGarden(b, w, spec.isSummit);
      break;
    default:
      b.dispose();
      return null;
  }
  b.mergeStatic();
  return { root: b.root, update, dispose: () => b.dispose() };
}

/** A building top: coloured body, pale parapet coping and two lit windows on the front. */
function buildRooftop(b: ModelBuilder, w: number, facade: number): void {
  b.mesh(roundedSlab(w, 0.6, DEPTH, 0.12), b.toon(facade));
  const coping = b.mesh(roundedSlab(w + 0.1, 0.14, DEPTH + 0.1, 0.06), b.toon(C.coping));
  coping.position.y = 0.02;
  const lit = b.toon(C.windowLit, { emissive: C.windowLit, emissiveIntensity: 0.7 });
  const frame = b.toon(0xffffff);
  const windows = Math.max(1, Math.floor(w / 1.1));
  for (let i = 0; i < windows; i++) {
    const x = windows === 1 ? 0 : (i / (windows - 1) - 0.5) * (w - 1.1);
    const pane = b.mesh(roundedSlab(0.36, 0.26, 0.04, 0.05, 1), lit, b.root, NO_CAST);
    pane.position.set(x, -0.22, DEPTH / 2 + 0.01);
    const sill = b.mesh(roundedSlab(0.46, 0.05, 0.1, 0.02, 1), frame, b.root, NO_CAST);
    sill.position.set(x, -0.49, DEPTH / 2 + 0.03);
  }
}

/** Something cute on the roof: a vent, an antenna or a potted plant (off-centre). */
function addRooftopTrinket(b: ModelBuilder, w: number, roll: number): void {
  if (w < 1.6) return;
  const x = (roll < 0.5 ? -1 : 1) * (w / 2 - 0.35);
  if (roll < 0.3 || roll > 0.85) {
    const vent = b.mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.35, 12), b.toon(C.ac), b.root, NO_CAST);
    vent.position.set(x, 0.2, -0.35);
    const cap = b.mesh(new THREE.ConeGeometry(0.22, 0.14, 12), b.toon(C.acShade), b.root, NO_CAST);
    cap.position.set(x, 0.44, -0.35);
  } else if (roll < 0.55) {
    const mast = b.mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.9, 6), b.toon(C.acShade), b.root, NO_CAST);
    mast.position.set(x, 0.47, -0.45);
    const tip = b.mesh(new THREE.SphereGeometry(0.06, 8, 6), b.toon(C.lightRed, { emissive: C.lightRed, emissiveIntensity: 0.8 }), b.root, NO_CAST);
    tip.position.set(x, 0.94, -0.45);
  } else {
    addPottedPlant(b, x, 0.08, -0.35, 1);
  }
}

/** A round terracotta pot with a bushy plant. */
function addPottedPlant(b: ModelBuilder, x: number, y: number, z: number, scale: number): void {
  const pot = b.mesh(new THREE.CylinderGeometry(0.16 * scale, 0.12 * scale, 0.24 * scale, 12), b.toon(C.pot), b.root, NO_CAST);
  pot.position.set(x, y + 0.12 * scale, z);
  const leaves = b.toon(C.plant);
  for (const [dx, dy, r] of [
    [0, 0.34, 0.16],
    [-0.1, 0.28, 0.12],
    [0.11, 0.27, 0.11],
  ] as const) {
    const bush = b.mesh(new THREE.SphereGeometry(r * scale, 10, 8), leaves, b.root, NO_CAST);
    bush.position.set(x + dx * scale, y + dy * scale, z);
  }
}

/** Window-cleaner gondola: a blue cradle with railings, two cables and chevrons. */
function buildGondola(b: ModelBuilder, w: number): void {
  b.mesh(roundedSlab(w, 0.42, DEPTH - 0.1, 0.1), b.toon(C.gondola));
  const deck = b.mesh(roundedSlab(w + 0.04, 0.08, DEPTH - 0.06, 0.04), b.toon(0xeaf6ff), b.root, NO_CAST);
  deck.position.y = 0.01;
  const stripe = b.mesh(roundedSlab(w - 0.1, 0.07, 0.03, 0.02), b.toon(0xffffff), b.root, NO_CAST);
  stripe.position.set(0, -0.32, DEPTH / 2 - 0.03);
  addChevrons(b, w, -0.17, DEPTH / 2 - 0.02);
  // Railing at the back and the two hoist cables rising out of view.
  const metal = b.toon(C.gondolaDark);
  const rail = b.mesh(pill(w - 0.1, 0.04, 8), metal, b.root, NO_CAST);
  rail.position.set(0, 0.62, -DEPTH / 2 + 0.12);
  const cable = b.toon(C.cable);
  for (const side of [-1, 1]) {
    const post = b.mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.6, 6), metal, b.root, NO_CAST);
    post.position.set(side * (w / 2 - 0.1), 0.3, -DEPTH / 2 + 0.12);
    const line = b.mesh(new THREE.CylinderGeometry(0.018, 0.018, CABLE_HEIGHT, 5), cable, b.root, NO_CAST);
    line.position.set(side * (w / 2 - 0.1), 0.6 + CABLE_HEIGHT / 2, -DEPTH / 2 + 0.12);
  }
  // A tiny bucket with a squeegee.
  const bucket = b.mesh(new THREE.CylinderGeometry(0.12, 0.1, 0.2, 10), b.toon(C.awningA), b.root, NO_CAST);
  bucket.position.set(-w / 2 + 0.35, 0.1, -0.3);
}

/** Old stone window ledge with a flower box, cracks and crumbs. */
function buildLedge(b: ModelBuilder, w: number, rand: () => number): void {
  b.mesh(roundedSlab(w, 0.36, DEPTH, 0.1), b.toon(C.stone));
  const lip = b.mesh(roundedSlab(w + 0.12, 0.1, DEPTH + 0.1, 0.04), b.toon(0xfff6ea));
  lip.position.y = 0.02;
  // Corbels (little supporting brackets) underneath.
  const corbel = b.toon(C.stoneDark);
  for (const side of [-1, 1]) {
    const bracket = b.mesh(roundedSlab(0.22, 0.34, 0.8, 0.08, 1), corbel);
    bracket.position.set(side * (w / 2 - 0.4), -0.34, 0);
  }
  addCracks(b, w, -0.18, DEPTH / 2 + 0.01, 0xa58a70, rand);
  // Flower box on the back half with round flowers.
  const box = b.mesh(roundedSlab(w * 0.45, 0.22, 0.3, 0.05), b.toon(C.brick), b.root, NO_CAST);
  box.position.set(w * 0.12, 0.22, -0.42);
  const petals = [C.awningA, 0xfff07a, 0xffffff];
  const flowers = Math.max(2, Math.floor(w * 1.2));
  for (let i = 0; i < flowers; i++) {
    const flower = b.mesh(new THREE.SphereGeometry(0.07, 8, 6), b.toon(petals[i % petals.length]!), b.root, NO_CAST);
    flower.position.set(w * 0.12 + (i / (flowers - 1) - 0.5) * w * 0.38, 0.3, -0.42 + (rand() - 0.5) * 0.12);
  }
  const crumbs = b.toon(C.stoneDark);
  for (let i = 0; i < 3; i++) {
    const crumb = b.mesh(new THREE.DodecahedronGeometry(0.07, 0), crumbs, b.root, NO_CAST);
    crumb.position.set((rand() - 0.5) * w * 0.7, -0.45 - rand() * 0.2, (rand() - 0.5) * 0.5);
  }
}

/** Window air-conditioner on a bracket, its fan spinning, dripping water beneath. */
function buildAirConditioner(b: ModelBuilder, w: number): PlatformSkin['update'] {
  b.mesh(roundedSlab(w, 0.62, DEPTH, 0.16), b.toon(C.ac));
  const top = b.mesh(roundedSlab(w - 0.06, 0.05, DEPTH - 0.06, 0.02), b.toon(0xffffff), b.root, NO_CAST);
  top.position.y = 0.02;
  // Horizontal vent slats on the left of the front face.
  const slat = b.toon(C.acShade);
  const ventWidth = Math.max(0.5, w - 1.1);
  for (let i = 0; i < 4; i++) {
    const s = b.mesh(roundedSlab(ventWidth, 0.04, 0.04, 0.015, 1), slat, b.root, NO_CAST);
    s.position.set(-w / 2 + 0.15 + ventWidth / 2, -0.12 - i * 0.11, DEPTH / 2 + 0.01);
  }
  // Round fan grille on the right with spinning blades (separate, animated).
  const fanX = w / 2 - 0.45;
  const grille = b.mesh(new THREE.TorusGeometry(0.22, 0.035, 8, 20), slat, b.root, NO_CAST);
  grille.position.set(fanX, -0.3, DEPTH / 2 + 0.02);
  const fan = b.group(b.root, 'fan');
  fan.position.set(fanX, -0.3, DEPTH / 2 + 0.01);
  fan.userData['keepSeparate'] = true;
  const blade = b.toon(C.fan);
  for (let i = 0; i < 3; i++) {
    const bladeMesh = b.mesh(new THREE.CircleGeometry(0.1, 10), blade, fan, NO_CAST);
    bladeMesh.scale.set(1.6, 0.6, 1);
    bladeMesh.rotation.z = (i / 3) * Math.PI * 2;
    bladeMesh.position.set(Math.cos((i / 3) * Math.PI * 2) * 0.09, Math.sin((i / 3) * Math.PI * 2) * 0.09, 0);
  }
  b.mergeStatic(fan);
  // Little bracket arms below, and water drips: the falling tell.
  const bracket = b.toon(C.fan);
  for (const side of [-1, 1]) {
    const arm = b.mesh(new THREE.BoxGeometry(0.06, 0.4, 0.06), bracket, b.root, NO_CAST);
    arm.position.set(side * (w / 2 - 0.3), -0.75, -0.3);
    arm.rotation.x = 0.6;
  }
  addDrips(b, w * 0.7, -0.62, C.water, { emissive: true, z: 0.3 });
  addCuteFace(b, b.root, { x: -w / 2 + 0.15 + ventWidth / 2, y: -0.05, z: DEPTH / 2 + 0.03, scale: 0.55, sleepy: true });
  return (dt, visual) => {
    // Faster spin while it shivers: a "whirr" before it drops.
    fan.rotation.z -= dt * (4 + visual.wobble * 20);
  };
}

/** Candy-striped shop awning: rounded canopy, scalloped valance, little brackets. */
function buildAwning(b: ModelBuilder, w: number, stripe: number): void {
  const colours = [stripe, C.awningB];
  const stripeWidth = w / Math.max(4, Math.round(w / 0.32));
  const material = vertexColoured(b.toon(0xffffff));
  // Canopy: a half cylinder along x, squashed, so the top is a soft dome you bounce on.
  // theta 0..π is the +x half of the cylinder; rotating about z turns +x into +y (the top half).
  const stripeCount = Math.round(w / stripeWidth);
  const cylinder = new THREE.CylinderGeometry(1, 1, w, 24, stripeCount, false, 0, Math.PI);
  cylinder.rotateZ(Math.PI / 2);
  // One height segment per stripe, so every stripe border falls on a face edge.
  const canopy = bandStripes(cylinder, colours, stripeWidth, 'x');
  const dome = b.mesh(canopy, material);
  dome.scale.set(1, 0.32, DEPTH / 2);
  dome.position.y = -0.3;
  // Scalloped valance along the front: half discs alternating colours.
  const scallopMaterials = colours.map((c) => b.toon(c));
  for (let i = 0; i < stripeCount; i++) {
    const scallop = new THREE.CircleGeometry(stripeWidth / 2, 12, Math.PI, Math.PI);
    const mesh = b.mesh(scallop, scallopMaterials[i % 2]!, b.root, NO_CAST);
    mesh.position.set(-w / 2 + stripeWidth * (i + 0.5), -0.32, DEPTH / 2 + 0.01);
  }
  const valance = bandStripes(new THREE.BoxGeometry(w, 0.16, 0.06, stripeCount, 1, 1), colours, stripeWidth, 'x');
  const band = b.mesh(valance, material, b.root, NO_CAST);
  band.position.set(0, -0.32, DEPTH / 2 - 0.02);
  // Wall bar and brackets at the back.
  const metal = b.toon(C.cable);
  const bar = b.mesh(pill(w, 0.05, 8), metal, b.root, NO_CAST);
  bar.position.set(0, -0.28, -DEPTH / 2 + 0.05);
  for (const side of [-1, 1]) {
    const arm = b.mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 6), metal, b.root, NO_CAST);
    arm.rotation.x = 1.0;
    arm.position.set(side * (w / 2 - 0.15), -0.55, -0.25);
  }
}

/** Neon sign: dark rounded board with glowing heart and star tubes and a border. */
function buildNeonSign(b: ModelBuilder, w: number): PlatformSkin['update'] {
  b.mesh(roundedSlab(w, 0.5, 0.5, 0.14), b.toon(C.neonBoard, { transparent: true, opacity: 0.9 }));
  // Top is a glowing translucent strip so you can see where to land.
  const pink = b.toon(C.neonPink, { emissive: C.neonPink, emissiveIntensity: 1 });
  const cyan = b.toon(C.neonCyan, { emissive: C.neonCyan, emissiveIntensity: 1 });
  const yellow = b.toon(C.neonYellow, { emissive: C.neonYellow, emissiveIntensity: 1 });
  const top = b.mesh(pill(w, 0.07, 10), cyan, b.root, NO_CAST);
  top.scale.z = 6;
  top.position.y = 0.04;
  const bottom = b.mesh(pill(w - 0.1, 0.035, 8), pink, b.root, NO_CAST);
  bottom.position.set(0, -0.44, 0.26);
  // A heart and a star on the face of the board.
  const heart = b.mesh(heartGeometry(0.3, 0.04), pink, b.root, NO_CAST);
  heart.position.set(-w * 0.22, -0.24, 0.27);
  const star = b.mesh(starGeometry(0.15, 0.07, 0.04), yellow, b.root, NO_CAST);
  star.position.set(w * 0.22, -0.24, 0.27);
  const dots = Math.max(2, Math.floor(w / 0.9));
  for (let i = 0; i < dots; i++) {
    const dot = b.mesh(new THREE.SphereGeometry(0.035, 6, 4), cyan, b.root, NO_CAST);
    dot.position.set((i / Math.max(1, dots - 1) - 0.5) * w * 0.15, -0.24, 0.27);
  }
  // A thin back-glow plane makes the sign halo against the dusk sky.
  const halo = b.mesh(roundedSlab(w + 0.3, 0.75, 0.02, 0.1), b.toon(C.neonPink, { transparent: true, opacity: 0.22, emissive: C.neonPink, emissiveIntensity: 1 }), b.root, NO_CAST);
  halo.position.set(0, 0.1, -0.3);
  halo.userData['keepSeparate'] = true;
  const haloMaterial = halo.material as THREE.MeshToonMaterial;
  return (_dt, visual, time) => {
    // A neon buzz: tiny constant shimmer, plus a stutter during the vanish warning.
    const stutter = visual.warning > 0 && Math.sin(time * 31) > 0.3 ? 0.4 : 1;
    haloMaterial.emissiveIntensity = (0.85 + Math.sin(time * 9) * 0.15) * stutter;
  };
}

/** Rooftop garden: rooftop slab, fairy lights on two posts, potted plants and a flag. */
function buildRooftopGarden(b: ModelBuilder, w: number, isSummit: boolean): PlatformSkin['update'] {
  buildRooftop(b, w, C.roofs[1]!);
  addGlowStrip(b, w - 0.5, -0.04, DEPTH / 2 + 0.07);
  // Fake turf.
  const turf = b.mesh(roundedSlab(w - 0.3, 0.05, DEPTH - 0.3, 0.02), b.toon(C.plant), b.root, NO_CAST);
  turf.position.y = 0.05;
  addPottedPlant(b, -w / 2 + 0.4, 0.05, -0.35, 1.3);
  addPottedPlant(b, -w / 2 + 0.95, 0.05, -0.45, 1);
  // Fairy lights: a sagging string of glowing bulbs between two poles.
  const poleMaterial = b.toon(C.cable);
  const left = -w / 2 + 0.15;
  const right = w / 2 - 0.95;
  for (const x of [left, right]) {
    const pole = b.mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.4, 6), poleMaterial, b.root, NO_CAST);
    pole.position.set(x, 0.7, -0.6);
  }
  const bulbColours = [C.bulb, C.awningA, C.neonCyan, C.neonYellow];
  const bulbs = 7;
  for (let i = 0; i < bulbs; i++) {
    const t = i / (bulbs - 1);
    // Parabolic sag: lowest in the middle.
    const sag = 0.35 * (1 - (2 * t - 1) ** 2);
    const colour = bulbColours[i % bulbColours.length]!;
    // Same warm emissive for every bulb (only the base colour differs) so they merge into one draw call.
    const bulb = b.mesh(new THREE.SphereGeometry(0.07, 8, 6), b.toon(colour, { emissive: 0xfff0c0, emissiveIntensity: 0.6 }), b.root, NO_CAST);
    bulb.position.set(left + (right - left) * t, 1.32 - sag, -0.6);
  }
  const flag = addFlag(b, w / 2 - 0.4, isSummit ? 2.6 : 1.7, isSummit ? 0xffd84a : C.neonPink, isSummit);
  const pennant = flag.getObjectByName('pennant');
  return (_dt, _visual, time) => {
    if (pennant) pennant.rotation.y = Math.sin(time * 3) * 0.25;
  };
}
