/**
 * The Sky riser: a fluffy, sleepy storm cloud (GDD §6).
 *
 * A big billowy lavender-grey cloud bank (one instanced mesh of puffs) with a
 * huge drowsy face: closed eyes, rosy cheeks and a little "o" mouth that
 * breathes in and out while "Z"s drift up from it. It's a storm cloud only
 * in name — it's mostly napping. A few tiny sparkles of static twinkle on
 * its crest for a hint of "storm".
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ModelBuilder } from '../../render/ModelBuilder';
import { glowMaterial } from '../../render/materials';
import { buildPuffBank } from '../common/riserParts';
import { addCuteFace, NO_SHADOW } from '../common/skinParts';
import type { BiomeContext, BiomeViewState, RiserVisual } from '../types';
import { SKY_COLOURS as C } from './palette';

/** z of the cloud's front row: in front of platforms so it visibly swallows them. */
const FRONT_Z = 2.4;
/** Number of "Z" letters cycling up from the mouth. */
const Z_COUNT = 3;
/** Seconds for one Z to float up and fade. */
const Z_LIFE = 3.6;
/** Breaths per second (slow, sleepy). */
const BREATH_SPEED = 1.4;
/** x (m, relative to the camera) of the face: a little left of centre so it isn't hidden by the player. */
const FACE_X = -2.2;
/** Static sparkles twinkling along the crest. */
const SPARK_COUNT = 4;

/** A "Z" made of three bars (top, bottom, diagonal) merged into one geometry. */
function zGeometry(): THREE.BufferGeometry {
  const top = new THREE.BoxGeometry(0.5, 0.1, 0.06).translate(0, 0.25, 0);
  const bottom = new THREE.BoxGeometry(0.5, 0.1, 0.06).translate(0, -0.25, 0);
  // The diagonal joins the top-right and bottom-left corners: length √(0.5² + 0.5²) ≈ 0.7.
  const diagonal = new THREE.BoxGeometry(0.7, 0.1, 0.06).rotateZ(Math.PI / 4);
  const merged = mergeGeometries([top, bottom, diagonal], false)!;
  for (const part of [top, bottom, diagonal]) part.dispose();
  return merged;
}

/** Builds the sleepy storm cloud riser visual. */
export function createStormCloud(ctx: BiomeContext): RiserVisual {
  const b = new ModelBuilder('storm-cloud');
  const root = b.root;
  const rng = ctx.rng;
  const animateBank = buildPuffBank(b, root, {
    colours: [C.storm, C.stormLight, C.stormDark],
    fill: C.stormFill,
    fillOpacity: 1,
    opacity: 1,
    radius: [1.1, 1.8],
    rows: 3,
    spacing: 2,
    frontZ: FRONT_Z,
    glow: 0.25,
    bob: 0.1,
    bobSpeed: 0.7,
    rand: rng.next.bind(rng),
  });

  // The face sits on a big front puff of its own (so it's always a smooth round cheek).
  const head = b.group(root, 'face');
  head.userData['keepSeparate'] = true;
  const cheek = b.mesh(new THREE.SphereGeometry(1, 24, 16), b.toon(C.stormLight, { emissive: C.stormLight, emissiveIntensity: 0.25 }), head, NO_SHADOW);
  cheek.scale.set(2.6, 1.9, 1.2);
  addCuteFace(b, head, { x: 0, y: 0.1, z: 1.18, scale: 4.2, sleepy: true, smile: false, eyeColour: 0x4a3f78, blushColour: 0xffa8c8 });
  b.mergeStatic(head);
  const mouth = b.mesh(new THREE.TorusGeometry(0.13, 0.05, 8, 16), b.toon(0x4a3f78), head, NO_SHADOW);
  mouth.position.set(0, -0.45, 1.16);

  // Snoring Zs: each a Z drawn with three bars, rising and fading.
  const zMaterial = b.toon(0xffffff, { emissive: 0xf0ecff, emissiveIntensity: 0.6, transparent: true, opacity: 0.95 });
  const letter = b.own(zGeometry());
  const zs: THREE.Mesh[] = [];
  for (let i = 0; i < Z_COUNT; i++) zs.push(b.mesh(letter, zMaterial, root, NO_SHADOW));

  // Tiny static sparkles: soft glows that flicker on the crest.
  const sparks: THREE.Sprite[] = [];
  for (let i = 0; i < SPARK_COUNT; i++) {
    const spark = new THREE.Sprite(b.own(glowMaterial(0xfff4b0, 0.8)));
    spark.position.set(rng.range(-14, 14), rng.range(0.2, 0.8), FRONT_Z + 0.5);
    root.add(spark);
    sparks.push(spark);
  }

  return {
    root,
    update(surfaceY: number, view: BiomeViewState) {
      root.position.set(view.cameraX, surfaceY, 0);
      const t = view.time;
      animateBank(t);
      const breath = Math.sin(t * BREATH_SPEED);
      head.position.set(FACE_X, 0.1 + breath * 0.06, FRONT_Z + 0.2);
      head.scale.setScalar(1 + breath * 0.02);
      mouth.scale.set(1 + breath * 0.25, 1 + breath * 0.45, 1);
      zs.forEach((z, i) => {
        const age = ((t / Z_LIFE + i / Z_COUNT) % 1 + 1) % 1;
        z.position.set(FACE_X + 1.2 + age * 1.6 + Math.sin(age * 6) * 0.2, 0.6 + age * 3.2, FRONT_Z + 1.6);
        // Grow from small to full size while rising.
        z.scale.setScalar(0.35 + age * 0.65);
        z.rotation.z = Math.sin(age * 5) * 0.2;
        z.visible = age < 0.92;
      });
      sparks.forEach((spark, i) => {
        // Brief flickers at irregular moments: |sin|^8 is near 0 most of the time, spiking briefly.
        const flicker = Math.abs(Math.sin(t * 1.7 + i * 2.3)) ** 8;
        spark.scale.setScalar(0.2 + flicker * 0.7);
      });
    },
    dispose: () => b.dispose(),
  };
}
