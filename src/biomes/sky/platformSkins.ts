/**
 * Sky platform skins. Each type keeps a clear gameplay tell:
 *
 *   solid      – a puffy white cloud with a flat, slightly pink top
 *   moving     – a big paper airplane (it obviously flies) + chevrons
 *   crumbling  – a thin, wispy cloud already coming apart: gaps, cracks,
 *                puff crumbs drifting off underneath
 *   falling    – a little grey-blue rain cloud with raindrops dripping and
 *                a wide-eyed face
 *   bouncy     – a rainbow cushion with fluffy cloud ends
 *   blinking   – a translucent stardust raft whose stars twinkle
 *   checkpoint – a big cloud with a glow strip, a flag and a tethered balloon
 *
 * Unknown (future) types return null → the core's default skin is used.
 */
import * as THREE from 'three';
import { ModelBuilder } from '../../render/ModelBuilder';
import { pill, roundedSlab, starGeometry } from '../../render/geometry';
import { addFlag } from '../../world/platforms/defaultSkin';
import { PlatformTypes } from '../../world/platforms/types';
import { angularStripes, bandStripes, vertexColoured } from '../common/paint';
import { addChevrons, addCracks, addCuteFace, addDrips, addGlowStrip, NO_CAST } from '../common/skinParts';
import type { PlatformSkin, PlatformSkinRequest } from '../types';
import { SKY_COLOURS as C } from './palette';

/** Platform depth (m) along z. */
const DEPTH = 1.4;
/** White emissive lift (0..1) on clouds so they glow softly instead of going grey in shade. */
const CLOUD_GLOW = 0.2;

/** Builds the Sky skin for a platform, or null for unknown types. */
export function createSkyPlatformSkin(request: PlatformSkinRequest): PlatformSkin | null {
  const { spec, rng } = request;
  const b = new ModelBuilder(`sky-${spec.typeId}`);
  const w = spec.width;
  const rand = rng.next.bind(rng);
  let update: PlatformSkin['update'];

  switch (spec.typeId) {
    case PlatformTypes.SOLID:
      buildCloud(b, w, rand, { body: C.cloud, top: C.cloudPink, shade: C.cloudShade, lip: 0xff9ecf });
      break;
    case PlatformTypes.MOVING:
      buildPaperPlane(b, w);
      break;
    case PlatformTypes.CRUMBLING:
      buildWisp(b, w, rand);
      break;
    case PlatformTypes.FALLING:
      buildRainCloud(b, w, rand);
      break;
    case PlatformTypes.BOUNCY:
      buildRainbowCushion(b, w, rand);
      break;
    case PlatformTypes.BLINKING:
      update = buildStardust(b, w, rand);
      break;
    case PlatformTypes.CHECKPOINT:
      update = buildCheckpointCloud(b, w, rand, spec.isSummit);
      break;
    default:
      b.dispose();
      return null;
  }
  b.mergeStatic();
  return { root: b.root, update, dispose: () => b.dispose() };
}

/** Colours for a cloud platform. */
interface CloudColours {
  body: number;
  top: number;
  shade: number;
  /** Front-edge lip colour. */
  lip: number;
}

/**
 * A cloud platform: a flat-topped rounded core with puffs bulging out of its
 * sides and belly. The top stays flat so landings read clearly.
 */
function buildCloud(b: ModelBuilder, w: number, rand: () => number, colours: CloudColours, options: { transparent?: boolean; opacity?: number } = {}): void {
  // Every part shares the same white emissive "glow" so they all merge into one draw call.
  const look = { emissive: 0xffffff, emissiveIntensity: CLOUD_GLOW, transparent: options.transparent ?? false, opacity: options.opacity ?? 1 };
  const body = b.toon(colours.body, look);
  const shade = b.toon(colours.shade, look);
  b.mesh(roundedSlab(w, 0.4, DEPTH, 0.18), body);
  const top = b.mesh(roundedSlab(w - 0.1, 0.08, DEPTH - 0.1, 0.04), b.toon(colours.top, look));
  top.position.y = 0.02;
  // A candy-coloured "frosting" lip along the front edge: marks the standing surface and
  // tells platform clouds apart from the (tinted, see-through) background clouds.
  const lip = b.mesh(pill(w - 0.3, 0.05, 8), b.toon(colours.lip, look));
  lip.position.set(0, -0.01, DEPTH / 2 - 0.02);
  // Modest tessellation: a cloud has ~16 puffs and there are many clouds on screen.
  const sphere = new THREE.SphereGeometry(1, 9, 6);
  // Puffs along the front/back rims: big in the middle, smaller towards the ends.
  const count = Math.max(3, Math.round(w / 0.55));
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const r = 0.26 + Math.sin(t * Math.PI) * 0.14 + rand() * 0.06;
    for (const z of [DEPTH / 2 - 0.15, -DEPTH / 2 + 0.2]) {
      const puff = b.mesh(sphere.clone(), body);
      puff.scale.setScalar(r);
      // Tops of the rim puffs stay just under the standing surface so the top reads flat.
      puff.position.set((t - 0.5) * (w - 0.35), -r - 0.02 - rand() * 0.05, z);
    }
  }
  // Rounded belly made of shaded puffs (darker underside sells the volume).
  const belly = Math.max(2, Math.round(w / 0.8));
  for (let i = 0; i < belly; i++) {
    const t = belly === 1 ? 0.5 : i / (belly - 1);
    const puff = b.mesh(sphere.clone(), shade);
    puff.scale.set(0.42, 0.3, 0.55);
    puff.position.set((t - 0.5) * (w - 0.8), -0.55, 0.05);
  }
  // End caps so the silhouette is round, not boxy.
  for (const side of [-1, 1]) {
    const cap = b.mesh(sphere.clone(), body);
    cap.scale.set(0.3, 0.26, 0.6);
    cap.position.set(side * (w / 2 - 0.12), -0.24, 0);
  }
  sphere.dispose();
}

/** A paper airplane: a flat folded deck with a keel and fold lines, and chevrons. */
function buildPaperPlane(b: ModelBuilder, w: number): void {
  const paper = b.toon(C.paper);
  const fold = b.toon(C.paperFold);
  // Deck: a thin slab tapering to a nose on the right (scaled cone for the nose).
  b.mesh(roundedSlab(w - 0.5, 0.12, DEPTH, 0.05), paper).position.x = -0.25;
  // Nose: a 4-sided cone pointing +x, squashed flat (its local x becomes world y after the turn).
  const nose = b.mesh(new THREE.ConeGeometry(DEPTH / 2, 0.8, 4), paper);
  nose.rotation.z = -Math.PI / 2;
  nose.scale.x = 0.09;
  nose.position.set(w / 2 - 0.1, -0.06, 0);
  // Keel: a triangle hanging below the centre line (the classic paper plane fuselage).
  const keelShape = new THREE.Shape();
  keelShape.moveTo(-(w - 0.4) / 2, 0);
  keelShape.lineTo(w / 2 - 0.2, 0);
  keelShape.lineTo(-(w - 0.4) / 2 + 0.3, -0.5);
  keelShape.closePath();
  const keel = b.mesh(new THREE.ExtrudeGeometry(keelShape, { depth: 0.14, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 1 }), fold);
  keel.position.set(0, -0.1, -0.07);
  // Fold lines and a little stripe decoration on the deck.
  for (const z of [-0.3, 0.3]) {
    const crease = b.mesh(new THREE.BoxGeometry(w - 0.7, 0.01, 0.03), fold, b.root, NO_CAST);
    crease.position.set(-0.2, 0.005, z);
  }
  const stripe = b.mesh(new THREE.BoxGeometry(0.12, 0.13, DEPTH - 0.1), b.toon(C.paperAccent), b.root, NO_CAST);
  stripe.position.set(-w / 2 + 0.55, -0.06, 0);
  // Tail fins flipped up at the back.
  for (const z of [-DEPTH / 2 + 0.12, DEPTH / 2 - 0.12]) {
    const fin = b.mesh(new THREE.BoxGeometry(0.3, 0.25, 0.04), paper, b.root, NO_CAST);
    fin.position.set(-w / 2 + 0.15, 0.1, z);
    fin.rotation.z = 0.3;
  }
  addChevrons(b, w - 0.6, -0.06, DEPTH / 2 + 0.01, C.paperAccent);
  // Little speed streaks trailing behind it.
  const streakMaterial = b.toon(0xffffff, { transparent: true, opacity: 0.7, emissive: 0xffffff, emissiveIntensity: 0.6 });
  for (const [y, length] of [
    [0.05, 0.6],
    [-0.2, 0.9],
  ] as const) {
    const streak = b.mesh(pill(length, 0.025, 6), streakMaterial, b.root, NO_CAST);
    streak.position.set(-w / 2 - length / 2 - 0.15, y, 0.4);
  }
}

/** A wispy, thinning cloud: translucent, with cracks, gaps and puff crumbs falling. */
function buildWisp(b: ModelBuilder, w: number, rand: () => number): void {
  buildCloud(b, w, rand, { body: C.wisp, top: 0xffffff, shade: 0xd8d4f0, lip: 0xc4b4ff }, { transparent: true, opacity: 0.88 });
  addCracks(b, w, -0.2, DEPTH / 2 + 0.12, 0xa8a0d8, rand);
  // Little puffs drifting off underneath: it's coming apart.
  const crumb = b.toon(C.wisp, { transparent: true, opacity: 0.7, emissive: 0xffffff, emissiveIntensity: 0.3 });
  for (let i = 0; i < 4; i++) {
    const puff = b.mesh(new THREE.SphereGeometry(0.06 + rand() * 0.06, 8, 6), crumb, b.root, NO_CAST);
    puff.position.set((rand() - 0.5) * w * 0.8, -0.72 - rand() * 0.3, (rand() - 0.5) * 0.6);
  }
}

/** A small rain cloud: grey-blue, droopy, raindrops below and a worried little face. */
function buildRainCloud(b: ModelBuilder, w: number, rand: () => number): void {
  buildCloud(b, w, rand, { body: C.rainCloud, top: 0xd4d8f4, shade: C.rainCloudDark, lip: 0x8fc8ff });
  addCuteFace(b, b.root, { x: 0, y: -0.3, z: DEPTH / 2 + 0.38, scale: 0.8, smile: false });
  // Raindrops hanging underneath: the falling tell.
  addDrips(b, w * 0.8, -0.72, C.rain, { emissive: true, z: 0.15 });
}

/** Rainbow cushion: a fat pill with rainbow bands top-to-bottom and cloud puffs at each end. */
function buildRainbowCushion(b: ModelBuilder, w: number, rand: () => number): void {
  const radius = 0.34;
  // Bands by height: red on top down to violet. Segment counts give crisp-ish bands.
  const geometry = new THREE.CapsuleGeometry(radius, w - radius * 2 - 0.3, 12, 18);
  geometry.rotateZ(Math.PI / 2);
  // Lift to y ∈ [0, 2r] so band index 0 (violet) is the bottom and the last (red) the top…
  geometry.translate(0, radius, 0);
  const bands = bandStripes(geometry, [...C.rainbow].reverse(), (radius * 2) / C.rainbow.length, 'y');
  // …then drop it so the top sits at y = 0 (platform convention).
  bands.translate(0, -radius * 2, 0);
  const cushion = b.mesh(bands, vertexColoured(b.toon(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.12 })));
  cushion.scale.z = DEPTH / (radius * 2);
  // Fluffy cloud puffs hugging both ends.
  const puff = b.toon(C.cloud, { emissive: C.cloud, emissiveIntensity: 0.25 });
  for (const side of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      const p = b.mesh(new THREE.SphereGeometry(0.24 + rand() * 0.08, 12, 8), puff);
      p.position.set(side * (w / 2 - 0.25 + (k === 2 ? -0.15 : 0)), -radius - 0.1 + (k - 1) * 0.15, (k - 1) * 0.35);
    }
  }
  addCuteFace(b, b.root, { x: 0, y: -radius - 0.05, z: DEPTH / 2 + 0.01, scale: 0.75, eyeColour: 0x5a4a7a });
}

/** Translucent stardust raft: lavender glow, a starry rim and twinkling stars. */
function buildStardust(b: ModelBuilder, w: number, rand: () => number): PlatformSkin['update'] {
  b.mesh(roundedSlab(w, 0.36, DEPTH, 0.16), b.toon(0xb49cff, { transparent: true, opacity: 0.75, emissive: 0xb49cff, emissiveIntensity: 0.5 }));
  const top = b.mesh(roundedSlab(w + 0.04, 0.06, DEPTH + 0.04, 0.03), b.toon(0xf2ecff, { emissive: 0xffffff, emissiveIntensity: 0.4 }), b.root, NO_CAST);
  top.position.y = 0.01;
  const twinkle = b.group(b.root, 'twinkle');
  twinkle.userData['keepSeparate'] = true;
  const starMaterial = b.toon(C.star, { emissive: C.star, emissiveIntensity: 0.9 });
  const count = Math.max(3, Math.round(w * 1.4));
  const stars: THREE.Mesh[] = [];
  for (let i = 0; i < count; i++) {
    const star = b.mesh(starGeometry(0.11, 0.05, 0.03), starMaterial, twinkle, NO_CAST);
    star.position.set((i / (count - 1) - 0.5) * (w - 0.4), -0.18 + (rand() - 0.5) * 0.12, DEPTH / 2 + 0.03);
    star.rotation.z = rand();
    stars.push(star);
  }
  return (_dt, _visual, time) => {
    stars.forEach((star, i) => {
      star.scale.setScalar(0.75 + 0.35 * Math.max(0, Math.sin(time * 4 + i * 1.9)));
      star.rotation.z += 0.01;
    });
  };
}

/** Big checkpoint cloud: glow strip, flag, and a little striped balloon tied to it. */
function buildCheckpointCloud(b: ModelBuilder, w: number, rand: () => number, isSummit: boolean): PlatformSkin['update'] {
  buildCloud(b, w, rand, { body: C.cloud, top: 0xfff3c8, shade: C.cloudShade, lip: 0xffd36b });
  addGlowStrip(b, w - 0.6, -0.12, DEPTH / 2 + 0.3);
  const flag = addFlag(b, w / 2 - 0.4, isSummit ? 2.6 : 1.7, isSummit ? 0xffd84a : C.balloonA, isSummit);
  const pennant = flag.getObjectByName('pennant');
  // A balloon on a string, tied near the left edge, bobbing gently.
  const balloon = b.group(b.root, 'balloon');
  balloon.position.set(-w / 2 + 0.4, 0, -0.3);
  balloon.userData['keepSeparate'] = true;
  const string = b.mesh(new THREE.CylinderGeometry(0.01, 0.01, 1.4, 4), b.toon(0xffffff), balloon, NO_CAST);
  string.position.y = 0.7;
  const envelope = b.mesh(angularStripes(new THREE.SphereGeometry(0.34, 16, 12), [C.balloonA, C.balloonB], 8), vertexColoured(b.toon(0xffffff)), balloon, NO_CAST);
  envelope.scale.y = 1.15;
  envelope.position.y = 1.75;
  const knot = b.mesh(new THREE.ConeGeometry(0.06, 0.1, 8), b.toon(C.balloonA), balloon, NO_CAST);
  knot.rotation.z = Math.PI;
  knot.position.y = 1.38;
  b.mergeStatic(balloon);
  return (_dt, _visual, time) => {
    if (pennant) pennant.rotation.y = Math.sin(time * 3) * 0.25;
    balloon.rotation.z = Math.sin(time * 1.2) * 0.12;
  };
}
