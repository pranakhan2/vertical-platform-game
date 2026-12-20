/**
 * The shared default platform skin.
 *
 * Every platform type gets a readable, cute look here so a biome only needs
 * to override the types it cares about (return null from
 * `BiomeDefinition.createPlatformSkin` for the rest). Biomes can also call
 * `createDefaultPlatformSkin(request, colours)` with their own palette.
 *
 * Each type has a clear visual tell (GDD §4):
 *   solid      – plain slab with a soft "frosting" top
 *   moving     – white chevrons pointing along its travel
 *   crumbling  – cracks and loose crumbs
 *   falling    – little drips hanging underneath, warm warning colour
 *   bouncy     – a puffy cushion on top
 *   blinking   – translucent jelly with a dotted rim
 *   checkpoint – wide, glowing strip and a flag (bigger flag + star on Summits)
 */
import * as THREE from 'three';
import { ModelBuilder } from '../../render/ModelBuilder';
import { pill, roundedSlab, starGeometry } from '../../render/geometry';
import type { PlatformSkin, PlatformSkinRequest } from '../../biomes/types';
import { PlatformTypes } from './types';

/** Colours for one platform type: body, top layer, and an accent. */
export interface SkinColours {
  body: number;
  top: number;
  accent: number;
}

/** Default pastel colours per built-in type. Unknown types use `solid`. */
export const DEFAULT_SKIN_COLOURS: Record<string, SkinColours> = {
  [PlatformTypes.SOLID]: { body: 0xffd6a5, top: 0x9fe3a8, accent: 0xffffff },
  [PlatformTypes.MOVING]: { body: 0x9fd3ff, top: 0xe8f6ff, accent: 0xffffff },
  [PlatformTypes.CRUMBLING]: { body: 0xe3bf96, top: 0xf2dcc0, accent: 0x9b7354 },
  [PlatformTypes.FALLING]: { body: 0xffae8a, top: 0xffe1cc, accent: 0xff8a6a },
  [PlatformTypes.BOUNCY]: { body: 0xa18dff, top: 0xff8fc8, accent: 0xffffff },
  [PlatformTypes.BLINKING]: { body: 0xc6a9ff, top: 0xf1e8ff, accent: 0xffffff },
  [PlatformTypes.CHECKPOINT]: { body: 0xfff0c4, top: 0xffdf6b, accent: 0xff7fae },
};

/** Standard slab dimensions (m). */
export const SLAB = {
  HEIGHT: 0.55,
  DEPTH: 1.4,
  TOP_HEIGHT: 0.16,
} as const;

/** Builds the default skin for any platform. */
export function createDefaultPlatformSkin(request: PlatformSkinRequest, colours?: Partial<SkinColours>): PlatformSkin {
  const { spec } = request;
  const base = DEFAULT_SKIN_COLOURS[spec.typeId] ?? DEFAULT_SKIN_COLOURS[PlatformTypes.SOLID]!;
  const c: SkinColours = { ...base, ...colours };
  const b = new ModelBuilder(`platform-${spec.typeId}`);
  const width = spec.width;
  const transparent = spec.typeId === PlatformTypes.BLINKING;

  // Body + frosting top, shared by all types.
  const bodyMaterial = b.toon(c.body, transparent ? { transparent: true, opacity: 0.82 } : {});
  b.mesh(roundedSlab(width, SLAB.HEIGHT, SLAB.DEPTH, 0.2), bodyMaterial);
  const top = b.mesh(roundedSlab(width + 0.08, SLAB.TOP_HEIGHT, SLAB.DEPTH + 0.08, 0.07), b.toon(c.top));
  top.position.y = 0.02;

  switch (spec.typeId) {
    case PlatformTypes.MOVING:
      addChevrons(b, width, c.accent);
      break;
    case PlatformTypes.CRUMBLING:
      addCracks(b, width, c.accent, request.rng.next.bind(request.rng));
      break;
    case PlatformTypes.FALLING:
      addDrips(b, width, c.accent);
      break;
    case PlatformTypes.BOUNCY:
      addCushion(b, width, c.top);
      break;
    case PlatformTypes.BLINKING:
      addDottedRim(b, width, c.accent);
      break;
    case PlatformTypes.CHECKPOINT:
      addCheckpointDecor(b, width, c, spec.isSummit);
      break;
    default:
      break;
  }
  b.mergeStatic();
  return { root: b.root, dispose: () => b.dispose() };
}

/** Two white chevrons on the front face, pointing outwards (left/right travel). */
function addChevrons(b: ModelBuilder, width: number, colour: number): void {
  const material = b.toon(colour, { emissive: colour, emissiveIntensity: 0.25 });
  for (const side of [-1, 1]) {
    const cone = b.mesh(new THREE.ConeGeometry(0.11, 0.24, 3), material, b.root, { cast: false });
    cone.rotation.z = -side * (Math.PI / 2);
    cone.position.set(side * (width / 2 - 0.35), -SLAB.HEIGHT * 0.5, SLAB.DEPTH / 2 + 0.01);
  }
}

/** Zig-zag cracks on the front face plus a couple of loose crumbs. */
function addCracks(b: ModelBuilder, width: number, colour: number, rand: () => number): void {
  const material = b.toon(colour);
  const crackCount = Math.max(2, Math.round(width * 1.2));
  for (let i = 0; i < crackCount; i++) {
    const crack = b.mesh(new THREE.BoxGeometry(0.05, 0.3, 0.04), material, b.root, { cast: false });
    crack.position.set((i / (crackCount - 1) - 0.5) * (width - 0.6), -0.3, SLAB.DEPTH / 2 + 0.01);
    crack.rotation.z = (rand() - 0.5) * 1.2;
  }
  const crumb = new THREE.DodecahedronGeometry(0.09, 0);
  for (let i = 0; i < 3; i++) {
    const piece = b.mesh(i === 0 ? crumb : crumb.clone(), material);
    piece.position.set((rand() - 0.5) * width * 0.8, -SLAB.HEIGHT - 0.05 - rand() * 0.08, (rand() - 0.5) * 0.8);
  }
}

/** Little drips hanging beneath: "this one won't hold you for long". */
function addDrips(b: ModelBuilder, width: number, colour: number): void {
  const material = b.toon(colour);
  const geometry = new THREE.SphereGeometry(0.13, 12, 8);
  const count = Math.max(2, Math.floor(width / 0.7));
  for (let i = 0; i < count; i++) {
    const drip = b.mesh(i === 0 ? geometry : geometry.clone(), material);
    drip.scale.set(1, 1.5, 1);
    drip.position.set((i / (count - 1) - 0.5) * (width - 0.6), -SLAB.HEIGHT - 0.05, 0.2);
  }
}

/** A puffy cushion on top that visibly invites a bounce. */
function addCushion(b: ModelBuilder, width: number, colour: number): void {
  const cushion = b.mesh(pill(width - 0.1, 0.2), b.toon(colour));
  cushion.position.y = 0.2;
  cushion.scale.z = 3;
  const stripe = b.mesh(pill(width - 0.05, 0.05), b.toon(0xffffff));
  stripe.position.set(0, 0.17, 0.55);
}

/** A dotted rim of tiny pearls along the top edge. */
function addDottedRim(b: ModelBuilder, width: number, colour: number): void {
  const material = b.toon(colour, { emissive: colour, emissiveIntensity: 0.4 });
  const geometry = new THREE.SphereGeometry(0.06, 8, 6);
  const count = Math.max(4, Math.floor(width / 0.35));
  for (let i = 0; i < count; i++) {
    const dot = b.mesh(i === 0 ? geometry : geometry.clone(), material, b.root, { cast: false });
    dot.position.set((i / (count - 1) - 0.5) * (width - 0.3), 0.04, SLAB.DEPTH / 2 + 0.02);
  }
}

/** Glowing strip, flag, and (for Summits) a star on the flagpole. */
function addCheckpointDecor(b: ModelBuilder, width: number, c: SkinColours, isSummit: boolean): void {
  const glow = b.toon(0xfff6b8, { emissive: 0xffe680, emissiveIntensity: 0.9 });
  const strip = b.mesh(roundedSlab(width - 0.3, 0.09, 0.06, 0.03), glow, b.root, { cast: false });
  strip.position.set(0, -0.22, SLAB.DEPTH / 2 + 0.03);
  addFlag(b, width / 2 - 0.45, isSummit ? 2.4 : 1.6, c.accent, isSummit);
}

/**
 * A little pennant on a pole standing on the platform at local x.
 * Exported so biome skins can reuse it on their checkpoints.
 */
export function addFlag(b: ModelBuilder, x: number, height: number, colour: number, withStar: boolean): THREE.Group {
  const group = b.group(b.root, 'flag');
  group.position.set(x, 0, -0.35);
  const pole = b.mesh(new THREE.CylinderGeometry(0.04, 0.05, height, 8), b.toon(0xffffff), group);
  pole.position.y = height / 2;
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(0.75, -0.22);
  shape.lineTo(0, -0.44);
  shape.closePath();
  // Emissive so the back face (seen when it waves) doesn't go dark.
  const pennant = b.mesh(new THREE.ShapeGeometry(shape), b.toon(colour, { side: THREE.DoubleSide, emissive: colour, emissiveIntensity: 0.35 }), group);
  pennant.position.set(0.03, height - 0.05, 0);
  pennant.name = 'pennant';
  // Skins may animate the pennant, so keep it out of static merging.
  pennant.userData['keepSeparate'] = true;
  if (withStar) {
    const star = b.mesh(starGeometry(0.22, 0.1, 0.08), b.toon(0xffd84a, { emissive: 0xffb800, emissiveIntensity: 0.5 }), group);
    star.position.y = height + 0.2;
  } else {
    const knob = b.mesh(new THREE.SphereGeometry(0.08, 10, 8), b.toon(0xffd84a), group);
    knob.position.y = height + 0.04;
  }
  return group;
}
