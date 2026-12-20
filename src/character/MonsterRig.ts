/**
 * MonsterRig — builds a cute monster from a CharacterDefinition plus equipped
 * costumes, and animates it.
 *
 * Animation layers (all spring/damp based, so they react smoothly to any
 * input timing):
 *  - squash & stretch: crouch while aiming, stretch on take-off and in the
 *    air, squash on landing, breathing when idle (volume-preserving scale);
 *  - eyes: blinking, irises that track the aim / flight direction, idle
 *    glances around, expressions (happy, joy ^^, surprised, focused, cheer,
 *    and a "surprised-but-fine" face in the rescue bubble);
 *  - limbs: arms flap in the air, tuck while aiming, cheer on stage clear,
 *    paddle in the bubble; feet tuck in the air;
 *  - secondary motion: ears, antenna and tail are springy (see springs.ts).
 *
 * Hierarchy (origin at the feet, facing +z):
 *
 *   root
 *   ├─ turn              (yaw toward look direction, lean, hop/float offset)
 *   │  ├─ pivot          (squash/stretch scale, origin at the feet)
 *   │  │  └─ bodyCentre  (at the body centre; BodySurface coordinates)
 *   │  │     ├─ static   (body, belly, horns — merged into few draw calls)
 *   │  │     ├─ face     (eyes, cheeks, mouths, brows)
 *   │  │     ├─ ears, antenna, tail, arms   (animated individually)
 *   │  │     └─ anchors: head / face / back / body   ← costumes attach here
 *   │  └─ feet           (not squashed, stay planted)
 *   └─ bubble            (rescue bubble)
 */
import * as THREE from 'three';
import { ModelBuilder } from '../render/ModelBuilder';
import { clamp, damp, degToRad, lerp } from '../core/math';
import { Rng } from '../core/Rng';
import { BodySurface } from './BodySurface';
import { Jiggle, Spring } from './springs';
import type {
  CharacterDefinition,
  CostumeAnimator,
  CostumeBuildContext,
  CostumeDefinition,
  FaceEye,
  FaceLayout,
  MonsterAnchors,
  MonsterAvatar,
  MonsterExpression,
  MonsterLook,
  MonsterMaterials,
  MonsterMotionState,
  RigMotionState,
} from './types';

/* ------------------------------------------------------------------------ */
/* Animation tuning (local to the rig; gameplay tuning lives in config/tuning.ts). */
/* ------------------------------------------------------------------------ */

/** Spring stiffness (1/s²) and damping (1/s) of the squash/stretch value: underdamped → one or two wobbles. */
const SQUASH_STIFFNESS = 220;
const SQUASH_DAMPING = 13;
/** Squash value limits (fraction of height). */
const SQUASH_LIMIT = 0.45;
/** Max crouch while aiming at full power (fraction of height). */
const AIM_CROUCH = 0.22;
/** Above this aim power the monster trembles with anticipation. */
const AIM_TREMBLE_FROM = 0.75;
/** Tremble amplitude (m) and frequency (rad/s) at full power. */
const AIM_TREMBLE_AMPLITUDE = 0.008;
const AIM_TREMBLE_SPEED = 55;
/** Stretch per m/s of vertical speed in the air, and its clamp. */
const AIR_STRETCH_PER_SPEED = 0.012;
const AIR_STRETCH_MIN = -0.08;
const AIR_STRETCH_MAX = 0.16;
/** Take-off impulse on the squash spring: base + per unit of power (1/s). */
const JUMP_KICK_BASE = 5;
const JUMP_KICK_PER_POWER = 4;
/** Landing impulse per m/s of impact speed, clamped (1/s). */
const LAND_KICK_PER_SPEED = 0.45;
const LAND_KICK_MIN = 1.5;
const LAND_KICK_MAX = 7;
/** Extra little bounce when a Perfect makes the monster beam (1/s). */
const JOY_KICK = 2.5;
/** Breathing amplitude (fraction of height) and speed (rad/s) while idle. */
const BREATH_AMPLITUDE = 0.025;
const BREATH_SPEED = 2.4;
/** Blink timing (s). */
const BLINK_MIN_INTERVAL = 1.8;
const BLINK_MAX_INTERVAL = 4.5;
const BLINK_DURATION = 0.14;
/** Chance that a blink is a quick double blink. */
const DOUBLE_BLINK_CHANCE = 0.2;
/** Idle glances: wait between glances and how long one is held (s). */
const GLANCE_MIN_INTERVAL = 2.5;
const GLANCE_MAX_INTERVAL = 6;
const GLANCE_MIN_HOLD = 0.6;
const GLANCE_MAX_HOLD = 1.3;
/** Max yaw (rad) of the whole body when looking sideways. */
const MAX_TURN = 0.4;
/** How far the irises can slide inside the eye, as a fraction of the eye radius. */
const IRIS_TRAVEL_X = 0.24;
const IRIS_TRAVEL_Y = 0.18;
/** Look-direction smoothing rate (1/s). */
const LOOK_RATE = 10;
/** Cheer hop height (m) and speed (rad/s). */
const CHEER_HOP_HEIGHT = 0.12;
const CHEER_HOP_SPEED = 9;
/** Seconds of open-mouthed surprise in the bubble before relaxing into "this is fine". */
const BUBBLE_SURPRISE_TIME = 0.7;
/** Bubble float bob (m) and speed (rad/s). */
const BUBBLE_FLOAT_AMPLITUDE = 0.05;
const BUBBLE_FLOAT_SPEED = 2.2;
/** Bubble radius (m). */
const BUBBLE_RADIUS = 0.78;
/** Falling faster than this (m/s) makes the monster look alarmed (cutely). */
const SCARY_FALL_SPEED = 12;

/* ------------------------------------------------------------------------ */
/* Face geometry                                                            */
/* ------------------------------------------------------------------------ */

/** Default eye half-width / half-height (m) at eyeScale 1. */
const EYE_HALF_WIDTH = 0.085;
const EYE_HALF_HEIGHT = 0.112;
/** Eye centre height above the body centre (two-eyed / one-eyed). */
const EYE_Y = 0.06;
const CYCLOPS_EYE_Y = 0.08;
/** Eye spacing from the centre line at the default body width (m). */
const EYE_SPACING = 0.155;
/** Default body radius X, used to scale face spacing for wider/narrower bodies. */
const DEFAULT_RADIUS_X = 0.46;
/** Cyclops eyes are this much bigger than a normal eye. */
const CYCLOPS_EYE_SCALE = 1.45;
/** Mouth height below the body centre (m). */
const MOUTH_Y = -0.085;
/** Cheek position (front-view metres from the body centre). */
const CHEEK_X = 0.27;
const CHEEK_Y = -0.065;

/** Fills a look's optional fields with defaults. */
export function resolveLook(look: MonsterLook): Required<MonsterLook> {
  return {
    bodyRadiusX: 0.46,
    bodyRadiusY: 0.42,
    bodyRadiusZ: 0.42,
    eyeScale: 1,
    ears: 'none',
    earColor: look.bodyColor,
    horns: false,
    hornColor: 0xfff4d6,
    antenna: false,
    tail: false,
    bodyShape: 'round',
    eyeCount: 2,
    tailStyle: 'puff',
    mouthStyle: 'smile',
    bodyOpacity: 1,
    belly: true,
    ...look,
  };
}

/** Which mouth mesh a face shows. */
type MouthShape = 'smile' | 'cat' | 'grin' | 'o';
/** Brow poses. */
type BrowPose = 'none' | 'determined' | 'raised' | 'worried';

/** Everything a facial expression decides (see FACES). */
interface FacePose {
  /** Show ^ ^ arcs instead of open eyes. */
  joyEyes: boolean;
  /** Eye openness (1 = normal) and size (1 = normal). */
  eyeOpen: number;
  eyeSize: number;
  mouth: MouthShape;
  /** Mouth size multiplier. */
  mouthScale: number;
  brows: BrowPose;
}

/** Internal face modes: the public expressions plus the bubble's "this is fine". */
type FaceMode = MonsterExpression | 'bubbleFine';

/** The look of each face mode. */
const FACES: Record<FaceMode, FacePose> = {
  neutral: { joyEyes: false, eyeOpen: 1, eyeSize: 1, mouth: 'smile', mouthScale: 1, brows: 'none' },
  happy: { joyEyes: false, eyeOpen: 0.78, eyeSize: 1, mouth: 'grin', mouthScale: 0.8, brows: 'none' },
  joy: { joyEyes: true, eyeOpen: 1, eyeSize: 1, mouth: 'grin', mouthScale: 1.1, brows: 'none' },
  cheer: { joyEyes: true, eyeOpen: 1, eyeSize: 1, mouth: 'grin', mouthScale: 1.25, brows: 'none' },
  surprised: { joyEyes: false, eyeOpen: 1.08, eyeSize: 1.14, mouth: 'o', mouthScale: 1, brows: 'raised' },
  focused: { joyEyes: false, eyeOpen: 0.8, eyeSize: 1, mouth: 'smile', mouthScale: 0.6, brows: 'determined' },
  bubbleFine: { joyEyes: false, eyeOpen: 1.05, eyeSize: 1.08, mouth: 'smile', mouthScale: 0.8, brows: 'worried' },
};

/** One built eye and the parts the animation moves. */
interface EyeParts {
  /** Group on the surface (blink scales it). */
  root: THREE.Group;
  /** Iris + highlights (slides for eye tracking). */
  iris: THREE.Group;
  /** ^ ^ arc for joy. */
  joy: THREE.Object3D;
  /** Eyebrow pivot. */
  brow: THREE.Object3D;
  side: number;
  layout: FaceEye;
  /** Resting brow height (body coordinates) and the eye's half-height (m). */
  browY: number;
  halfHeight: number;
}

/** The standard monster avatar. */
export class MonsterRig implements MonsterAvatar {
  readonly root: THREE.Group;
  readonly anchors: MonsterAnchors;
  readonly materials: MonsterMaterials;
  /** The body shape (additive): same object costumes receive as `ctx.surface`. */
  readonly surface: BodySurface;

  private readonly builder = new ModelBuilder('monster');
  private readonly look: Required<MonsterLook>;
  private readonly turn: THREE.Group;
  private readonly pivot: THREE.Group;
  private readonly bodyCentre: THREE.Group;
  private readonly staticParts: THREE.Group;
  private readonly faceRig: THREE.Group;
  private readonly bodyMesh: THREE.Mesh;
  private readonly ball: THREE.SphereGeometry;
  private readonly eyes: EyeParts[] = [];
  private readonly mouths: Record<MouthShape, THREE.Object3D>;
  private readonly feet: THREE.Object3D[] = [];
  private readonly arms: THREE.Object3D[] = [];
  private readonly jiggles: Array<{ jiggle: Jiggle; wag: number }> = [];
  private readonly faceLayout: FaceLayout;
  private readonly bubble: THREE.Group;
  private readonly animators: CostumeAnimator[] = [];
  private readonly rng = new Rng(Math.floor(Math.random() * 1e9));
  private readonly squashSpring = new Spring(SQUASH_STIFFNESS, SQUASH_DAMPING);

  private time = 0;
  private blinkTimer = 2;
  private blinkPhase = 0;
  private pendingDoubleBlink = false;
  private glanceTimer = 3;
  private glanceHold = 0;
  private glanceX = 0;
  private glanceY = 0;
  private lookX = 0;
  private lookY = 0;
  private expression: MonsterExpression = 'neutral';
  private expressionTimer = 0;
  private faceMode: FaceMode | null = null;
  private bubbleTime = 0;
  private eyeOpen = 1;
  private eyeSize = 1;
  private hop = 0;
  /** Distance of each foot from the centre line (m), scaled a little with body width. */
  private readonly footSpacing: number;
  /** The motion object handed to costume animators (reused every frame, no garbage). */
  private readonly rigMotion: RigMotionState = {
    vx: 0, vy: 0, grounded: true, aiming: false, aimAngle: 0, aimPower: 0, bubble: 0,
    squash: 0, squashVelocity: 0, time: 0, expression: 'neutral',
  };

  constructor(character: CharacterDefinition, costumes: readonly CostumeDefinition[] = []) {
    this.look = resolveLook(character.look);
    const look = this.look;
    const b = this.builder;
    this.surface = new BodySurface(look);
    this.footSpacing = clamp(look.bodyRadiusX * 0.4, 0.15, 0.2);
    this.root = b.root;
    this.turn = b.group(this.root, 'turn');
    this.pivot = b.group(this.turn, 'pivot');
    this.bodyCentre = b.group(this.pivot, 'body-centre');
    this.bodyCentre.position.y = look.bodyRadiusY;
    this.staticParts = b.group(this.bodyCentre, 'static');
    this.faceRig = b.group(this.bodyCentre, 'face');
    // One unit sphere reused by most round parts (scaled per mesh).
    this.ball = b.own(new THREE.SphereGeometry(1, 18, 14));

    const translucent = look.bodyOpacity < 1;
    this.materials = {
      body: b.toon(look.bodyColor, translucent ? { transparent: true, opacity: look.bodyOpacity } : {}),
      belly: b.toon(look.bellyColor),
      cheek: b.toon(look.cheekColor, { transparent: true, opacity: 0.75 }),
      foot: b.toon(look.footColor),
      ear: b.toon(look.earColor),
      eye: b.toon(look.eyeColor),
    };
    // Patches lie a few mm above the body: polygon offset keeps them from flickering at a distance.
    for (const material of [this.materials.belly, this.materials.cheek]) {
      material.polygonOffset = true;
      material.polygonOffsetFactor = -2;
      material.polygonOffsetUnits = -2;
    }

    this.bodyMesh = this.buildBody();
    this.faceLayout = this.buildFace();
    this.mouths = this.buildMouths();
    this.buildArmsAndFeet();
    this.buildEars();
    this.buildHornsAndAntenna();
    this.buildTail();
    this.anchors = this.buildAnchors();
    this.bubble = this.buildBubble();

    const ctx: CostumeBuildContext = {
      builder: b,
      anchors: this.anchors,
      materials: this.materials,
      look,
      surface: this.surface,
      face: this.faceLayout,
      bodyMesh: this.bodyMesh,
    };
    // Order: skins recolour first, then the character's own parts (which may derive
    // their colours from the recoloured materials), then the other costumes on top.
    const build = (part: { build(ctx: CostumeBuildContext): CostumeAnimator | void }) => {
      const animator = part.build(ctx);
      if (animator) this.animators.push(animator);
    };
    for (const costume of costumes) if (costume.slot === 'skin') build(costume);
    if (character.decorate) build({ build: (c) => character.decorate!(c) });
    for (const costume of costumes) if (costume.slot !== 'skin') build(costume);
    // Body, belly and horns never move relative to each other: merge them (fewer draw calls on phones).
    b.mergeStatic(this.staticParts);
    this.applyFace('neutral');
  }

  /* ---------------------------------------------------------------------- */
  /* Building                                                               */
  /* ---------------------------------------------------------------------- */

  /** Places `object` on the front surface at front-view (x, y), facing along the surface normal. */
  private placeOnFront(object: THREE.Object3D, x: number, y: number, lift: number): void {
    const { theta, phi } = this.surface.anglesAt(x, y);
    const { position, normal } = this.surface.placement(theta, phi, lift);
    object.position.copy(position);
    object.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
  }

  private buildBody(): THREE.Mesh {
    const b = this.builder;
    const look = this.look;
    const body = b.mesh(this.surface.bodyGeometry(), this.materials.body, this.staticParts);
    if (look.belly) {
      // A lighter belly patch on the lower front, conforming to the body.
      const bellyY = -look.bodyRadiusY * 0.3;
      const { theta, phi } = this.surface.anglesAt(0, bellyY);
      const belly = this.surface.patchGeometry({
        theta,
        phi,
        halfWidth: look.bodyRadiusX * 0.58,
        halfHeight: look.bodyRadiusY * 0.5,
        offset: 0.004,
        rings: 5,
        segments: 24,
      });
      b.mesh(belly, this.materials.belly, this.staticParts, { cast: false });
    }
    return body;
  }

  /** Builds eyes, brows and cheeks; returns the layout costumes receive. */
  private buildFace(): FaceLayout {
    const b = this.builder;
    const look = this.look;
    const cyclops = look.eyeCount === 1;
    const scale = look.eyeScale * (cyclops ? CYCLOPS_EYE_SCALE : 1);
    const spacing = EYE_SPACING * clamp(look.bodyRadiusX / DEFAULT_RADIUS_X, 0.85, 1.15);
    const eyeY = cyclops ? CYCLOPS_EYE_Y : EYE_Y;
    const halfWidth = EYE_HALF_WIDTH * scale;
    const halfHeight = EYE_HALF_HEIGHT * scale;

    const sclera = b.toon(0xffffff);
    const highlight = b.toon(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.7 });
    const arcGeometry = b.own(new THREE.TorusGeometry(halfWidth * 0.75, 0.018 * Math.sqrt(scale), 8, 18, Math.PI));
    const browGeometry = b.own(new THREE.CapsuleGeometry(0.014, halfWidth * 0.9, 3, 8));
    browGeometry.rotateZ(Math.PI / 2);

    const faceZ = this.surface.frontZ(0, eyeY);
    const eyes: FaceEye[] = [];
    const sides = cyclops ? [0] : [-1, 1];
    for (const side of sides) {
      const x = side * spacing;
      const root = b.group(this.faceRig, 'eye');
      // Pressed slightly into the body so the eye reads as part of the face (not on translucent jelly).
      this.placeOnFront(root, x, eyeY, look.bodyOpacity < 1 ? 0.004 : -0.01);
      // White rim behind the dark eye: makes the eyes pop on any body colour.
      const white = b.mesh(this.ball, sclera, root, { cast: false });
      white.scale.set(halfWidth * 1.14, halfHeight * 1.11, 0.03);
      const iris = b.group(root, 'iris');
      const dark = b.mesh(this.ball, this.materials.eye, iris, { cast: false });
      dark.scale.set(halfWidth, halfHeight, 0.04);
      dark.position.z = 0.006;
      // Two catch-lights: one big upper-left, one small lower-right — the classic "sparkly" eye.
      const shine = b.mesh(this.ball, highlight, iris, { cast: false });
      shine.scale.set(halfWidth * 0.36, halfWidth * 0.4, 0.01);
      shine.position.set(-halfWidth * 0.32, halfHeight * 0.38, 0.046);
      const shine2 = b.mesh(this.ball, highlight, iris, { cast: false });
      shine2.scale.setScalar(halfWidth * 0.17);
      shine2.scale.z = 0.01;
      shine2.position.set(halfWidth * 0.34, -halfHeight * 0.36, 0.046);

      // "^ ^" joy eye, hidden until a Perfect.
      const joy = b.group(this.faceRig, 'joy-eye');
      this.placeOnFront(joy, x, eyeY - halfHeight * 0.15, 0.004);
      const arc = b.mesh(arcGeometry, this.materials.eye, joy, { cast: false });
      arc.scale.y = 1.15;

      // Brow (hidden unless the expression wants it).
      const brow = b.group(this.faceRig, 'brow');
      this.placeOnFront(brow, x, eyeY + halfHeight * 1.45, 0.004);
      b.mesh(browGeometry, this.materials.eye, brow, { cast: false });

      // Face-anchor coordinates: the anchor sits on the centre line at eye height.
      const layout: FaceEye = { x, y: 0, z: this.surface.frontZ(x, eyeY) - faceZ, radius: halfWidth };
      eyes.push(layout);
      this.eyes.push({ root, iris, joy, brow, side, layout, browY: brow.position.y, halfHeight });
    }

    // Blushing cheeks (conforming patches).
    const cheekX = CHEEK_X * clamp(look.bodyRadiusX / DEFAULT_RADIUS_X, 0.85, 1.15);
    for (const side of [-1, 1]) {
      const { theta, phi } = this.surface.anglesAt(side * cheekX, CHEEK_Y);
      const cheek = this.surface.patchGeometry({ theta, phi, halfWidth: 0.068, halfHeight: 0.04, offset: 0.005 });
      b.mesh(cheek, this.materials.cheek, this.faceRig, { cast: false });
    }

    const mouthY = cyclops ? MOUTH_Y - 0.04 : MOUTH_Y;
    return {
      eyes,
      mouth: { x: 0, y: mouthY - eyeY, z: this.surface.frontZ(0, mouthY) - faceZ },
    };
  }

  /** Builds the four mouth shapes (only one is visible at a time). */
  private buildMouths(): Record<MouthShape, THREE.Object3D> {
    const b = this.builder;
    const mouthY = this.faceLayout.mouth.y + (this.look.eyeCount === 1 ? CYCLOPS_EYE_Y : EYE_Y);
    const make = (name: string) => {
      const group = b.group(this.faceRig, name);
      // Lifted above the belly patch (which may reach up to the mouth).
      this.placeOnFront(group, 0, mouthY, 0.01);
      return group;
    };
    const lineGeometry = (radius: number) => b.own(new THREE.TorusGeometry(radius, 0.013, 8, 16, Math.PI));

    // Smile: an arc opening upward.
    const smile = make('mouth-smile');
    const smileArc = b.mesh(lineGeometry(0.042), this.materials.eye, smile, { cast: false });
    smileArc.rotation.z = Math.PI;
    smileArc.position.y = 0.02;

    // Cat mouth: two small arcs side by side, a "w".
    const cat = make('mouth-cat');
    for (const side of [-1, 1]) {
      const arc = b.mesh(lineGeometry(0.024), this.materials.eye, cat, { cast: false });
      arc.rotation.z = Math.PI;
      arc.position.set(side * 0.024, 0.012, 0);
    }

    // Grin: an open half-disc with a little tongue.
    const grin = make('mouth-grin');
    const mouthDark = b.toon(0x5b2337);
    const half = b.mesh(b.own(new THREE.CircleGeometry(0.07, 20, Math.PI, Math.PI)), mouthDark, grin, { cast: false });
    half.position.y = 0.018;
    const tongue = b.mesh(this.ball, b.toon(0xff7f9e), grin, { cast: false });
    tongue.scale.set(0.038, 0.02, 0.004);
    tongue.position.set(0, -0.026, 0.003);

    // "o": round surprised mouth.
    const o = make('mouth-o');
    const hole = b.mesh(this.ball, mouthDark, o, { cast: false });
    hole.scale.set(0.032, 0.042, 0.006);
    return { smile, cat, grin, o };
  }

  private buildArmsAndFeet(): void {
    const b = this.builder;
    const surface = this.surface;
    for (const side of [-1, 1]) {
      // Feet: plump ovals under the front of the body, on the un-squashed `turn` group so they stay planted.
      const foot = b.group(this.turn, 'foot');
      foot.position.set(side * this.footSpacing, 0.06, 0.08);
      const sole = b.mesh(this.ball, this.materials.foot, foot);
      sole.scale.set(0.13, 0.08, 0.16);
      this.feet.push(foot);

      // Arms: little nubs that pivot at the shoulder (on the side surface, just below the middle).
      const shoulderY = -0.06;
      const shoulder = b.group(this.bodyCentre, 'arm');
      shoulder.position.set(side * surface.halfWidthAt(shoulderY) * 0.93, shoulderY, 0.03);
      const arm = b.mesh(this.ball, this.materials.body, shoulder);
      arm.scale.set(0.09, 0.14, 0.09);
      arm.position.set(side * 0.03, -0.1, 0);
      this.arms.push(shoulder);
    }
  }

  private buildEars(): void {
    const b = this.builder;
    const look = this.look;
    if (look.ears === 'none') return;
    const inner = b.toon(look.cheekColor);
    const earY = look.bodyRadiusY * 0.78;
    const earX = this.surface.halfWidthAt(earY) * 0.72;
    for (const side of [-1, 1]) {
      const ear = b.group(this.bodyCentre, 'ear');
      ear.position.set(side * earX, earY, 0);
      ear.rotation.z = -side * 0.35;
      if (look.ears === 'round') {
        const mesh = b.mesh(this.ball, this.materials.ear, ear);
        mesh.scale.set(0.12, 0.12, 0.07);
        mesh.position.y = 0.07;
        const pad = b.mesh(this.ball, inner, ear, { cast: false });
        pad.scale.set(0.07, 0.07, 0.03);
        pad.position.set(0, 0.07, 0.05);
      } else if (look.ears === 'cat') {
        const mesh = b.mesh(b.own(new THREE.ConeGeometry(0.115, 0.21, 14)), this.materials.ear, ear);
        mesh.position.y = 0.09;
        mesh.scale.z = 0.6;
        const pad = b.mesh(b.own(new THREE.ConeGeometry(0.065, 0.13, 10)), inner, ear, { cast: false });
        pad.position.set(0, 0.075, 0.035);
        pad.scale.z = 0.4;
      } else if (look.ears === 'bunny') {
        const mesh = b.mesh(b.own(new THREE.CapsuleGeometry(0.06, 0.22, 4, 10)), this.materials.ear, ear);
        mesh.position.y = 0.17;
        mesh.scale.z = 0.6;
        const pad = b.mesh(b.own(new THREE.CapsuleGeometry(0.032, 0.16, 4, 8)), inner, ear, { cast: false });
        pad.position.set(0, 0.17, 0.03);
        pad.scale.z = 0.4;
      } else {
        // Floppy: long ears hanging down the sides of the head.
        ear.rotation.z = -side * 2.2;
        const mesh = b.mesh(b.own(new THREE.CapsuleGeometry(0.07, 0.2, 4, 10)), this.materials.ear, ear);
        mesh.position.y = 0.15;
        mesh.scale.z = 0.55;
        const pad = b.mesh(b.own(new THREE.CapsuleGeometry(0.038, 0.15, 4, 8)), inner, ear, { cast: false });
        pad.position.set(0, 0.15, 0.03);
        pad.scale.z = 0.35;
      }
      // Long ears are floppier (softer spring, more bend).
      const long = look.ears === 'bunny' || look.ears === 'floppy';
      this.jiggles.push({
        jiggle: new Jiggle(ear, side, { stiffness: long ? 110 : 170, damping: long ? 5.5 : 7, gain: long ? 0.07 : 0.045 }),
        wag: 0,
      });
    }
  }

  private buildHornsAndAntenna(): void {
    const b = this.builder;
    const look = this.look;
    const topY = look.bodyRadiusY;
    if (look.horns) {
      const hornMaterial = b.toon(look.hornColor);
      const hornGeometry = b.own(new THREE.ConeGeometry(0.055, 0.17, 12));
      for (const side of [-1, 1]) {
        const x = side * look.bodyRadiusX * 0.36;
        const horn = b.mesh(hornGeometry, hornMaterial, this.staticParts);
        // Sit the horn's base just inside the surface wherever the top curves.
        const surfaceY = this.surfaceTopY(x);
        horn.position.set(x, surfaceY + 0.06, 0.05);
        horn.rotation.z = -side * 0.3;
      }
    }
    if (look.antenna) {
      const stem = b.group(this.bodyCentre, 'antenna');
      stem.position.set(0, topY - 0.02, 0);
      const stalk = b.mesh(b.own(new THREE.CylinderGeometry(0.012, 0.016, 0.22, 6)), this.materials.ear, stem);
      stalk.position.y = 0.11;
      const bobble = b.mesh(this.ball, b.toon(look.cheekColor, { emissive: look.cheekColor, emissiveIntensity: 0.45 }), stem);
      bobble.scale.setScalar(0.055);
      bobble.position.y = 0.23;
      // Very bouncy: low stiffness, little damping, big gain.
      this.jiggles.push({ jiggle: new Jiggle(stem, 0, { stiffness: 90, damping: 3.5, gain: 0.08, limit: 0.7 }), wag: 0.6 });
    }
  }

  /** Height of the top surface above x (body coordinates). */
  private surfaceTopY(x: number): number {
    // Walk down from the top until the silhouette is wide enough to contain x.
    for (let y = this.look.bodyRadiusY; y > 0; y -= 0.005) if (this.surface.halfWidthAt(y) >= Math.abs(x)) return y;
    return 0;
  }

  private buildTail(): void {
    const b = this.builder;
    const look = this.look;
    if (!look.tail) return;
    const baseY = -look.bodyRadiusY * 0.5;
    const tail = b.group(this.bodyCentre, 'tail');
    // Off-centre so the tail peeks out beside the body in the side-on camera.
    const baseX = look.bodyRadiusX * 0.35;
    tail.position.set(baseX, baseY, -this.surface.frontZ(baseX, baseY) * 0.92);
    if (look.tailStyle === 'puff') {
      const puff = b.mesh(this.ball, this.materials.body, tail);
      puff.scale.setScalar(0.095);
    } else {
      // A chain of shrinking beads along a curve: reads as a soft tail without tube geometry.
      const dragon = look.tailStyle === 'dragon';
      const beads = dragon ? 6 : 8;
      for (let i = 0; i < beads; i++) {
        const t = i / (beads - 1);
        const bead = b.mesh(this.ball, this.materials.body, tail);
        const radius = dragon ? lerp(0.075, 0.03, t) : lerp(0.05, 0.04, t);
        bead.scale.setScalar(radius);
        // Cat tail curls out and up; dragon tail sweeps out sideways and lifts at the tip.
        const angle = dragon ? t * 0.9 : t * 1.9;
        const reach = dragon ? 0.34 : 0.3;
        bead.position.set(Math.sin(angle) * reach * (dragon ? 1.1 : 0.9) + t * 0.08, (1 - Math.cos(angle)) * reach * (dragon ? 0.5 : 1.1), -t * 0.08);
      }
      if (dragon) {
        const spade = b.mesh(b.own(new THREE.ConeGeometry(0.06, 0.12, 4)), b.toon(look.hornColor), tail);
        const end = 0.9;
        spade.position.set(Math.sin(end) * 0.374 + 0.08 + 0.05, (1 - Math.cos(end)) * 0.17 + 0.02, -0.08);
        spade.rotation.z = -1.1;
        spade.scale.z = 0.4;
      } else {
        // A lighter tip on the cat tail.
        const tip = b.mesh(this.ball, this.materials.belly, tail);
        tip.scale.setScalar(0.046);
        tip.position.set(Math.sin(1.9) * 0.27 + 0.08, (1 - Math.cos(1.9)) * 0.33, -0.08);
      }
    }
    this.jiggles.push({ jiggle: new Jiggle(tail, 0, { stiffness: 70, damping: 4, gain: 0.05, limit: 0.6 }), wag: 1 });
  }

  private buildAnchors(): MonsterAnchors {
    const b = this.builder;
    const look = this.look;
    const eyeY = look.eyeCount === 1 ? CYCLOPS_EYE_Y : EYE_Y;
    const head = b.group(this.bodyCentre, 'anchor-head');
    head.position.set(0, look.bodyRadiusY - 0.02, 0);
    const face = b.group(this.faceRig, 'anchor-face');
    face.position.set(0, eyeY, this.surface.frontZ(0, eyeY));
    const back = b.group(this.bodyCentre, 'anchor-back');
    back.position.set(0, 0, -this.surface.frontZ(0, 0));
    // No rotation: the back sits at −z, so local +z already points INTO the body (and +x stays screen-right).
    const body = b.group(this.bodyCentre, 'anchor-body');
    return { head, face, back, body };
  }

  private buildBubble(): THREE.Group {
    const b = this.builder;
    const bubble = b.group(this.root, 'bubble');
    bubble.position.y = this.look.bodyRadiusY;
    const film = b.mesh(
      new THREE.SphereGeometry(BUBBLE_RADIUS, 32, 24),
      b.toon(0xbfe9ff, { transparent: true, opacity: 0.32, emissive: 0x9fd8ff, emissiveIntensity: 0.25 }),
      bubble,
      { cast: false, receive: false },
    );
    film.renderOrder = 10;
    const shine = b.mesh(
      this.ball,
      b.toon(0xffffff, { transparent: true, opacity: 0.8, emissive: 0xffffff, emissiveIntensity: 0.8 }),
      bubble,
      { cast: false, receive: false },
    );
    shine.scale.set(0.12, 0.072, 0.036);
    shine.position.set(-0.36, 0.42, 0.5);
    shine.rotation.z = 0.6;
    bubble.visible = false;
    return bubble;
  }

  /* ---------------------------------------------------------------------- */
  /* Animation                                                              */
  /* ---------------------------------------------------------------------- */

  onJump(power: number): void {
    this.squashSpring.velocity += JUMP_KICK_BASE + power * JUMP_KICK_PER_POWER;
  }

  onLand(impactSpeed: number): void {
    this.squashSpring.velocity -= clamp(impactSpeed * LAND_KICK_PER_SPEED, LAND_KICK_MIN, LAND_KICK_MAX);
  }

  showExpression(expression: MonsterExpression, seconds: number): void {
    this.expression = expression;
    this.expressionTimer = seconds;
    if (expression === 'joy') this.squashSpring.velocity += JOY_KICK;
  }

  update(dt: number, motion: MonsterMotionState): void {
    this.time += dt;
    this.bubbleTime = motion.bubble > 0 ? this.bubbleTime + dt : 0;
    const mode = this.updateExpression(dt, motion);
    this.updateSquash(dt, motion, mode);
    this.updateLook(dt, motion);
    this.updateEyes(dt);
    this.updateLimbs(dt, motion, mode);
    this.updateBubble(motion);

    const rigMotion = this.rigMotion;
    Object.assign(rigMotion, motion);
    rigMotion.squash = this.squashSpring.value;
    rigMotion.squashVelocity = this.squashSpring.velocity;
    rigMotion.time = this.time;
    rigMotion.expression = mode === 'bubbleFine' ? 'surprised' : mode;
    for (const { jiggle, wag } of this.jiggles) {
      // Idle wag (tails, antennae) on top of the springy follow-through; faster when happy.
      const excited = mode === 'joy' || mode === 'cheer' || mode === 'happy';
      const wagAngle = wag * Math.sin(this.time * (excited ? 9 : 2.6)) * (excited ? 0.35 : 0.12);
      jiggle.update(dt, rigMotion, wagAngle);
    }
    for (const animator of this.animators) animator.update(dt, rigMotion);
  }

  /** Decides which face to show this frame (and applies it). */
  private updateExpression(dt: number, motion: MonsterMotionState): FaceMode {
    if (this.expressionTimer > 0) {
      this.expressionTimer -= dt;
      if (this.expressionTimer <= 0) this.expression = 'neutral';
    }
    let mode: FaceMode = this.expression;
    if (motion.bubble > 0) mode = this.bubbleTime < BUBBLE_SURPRISE_TIME ? 'surprised' : 'bubbleFine';
    else if (mode === 'neutral' && motion.aiming) mode = 'focused';
    else if (mode === 'neutral' && motion.vy < -SCARY_FALL_SPEED) mode = 'surprised';
    this.applyFace(mode);
    return mode;
  }

  /** Shows/hides face parts for a mode (no-op when unchanged). */
  private applyFace(mode: FaceMode): void {
    if (mode === this.faceMode) return;
    this.faceMode = mode;
    const pose = FACES[mode];
    for (const eye of this.eyes) {
      eye.root.visible = !pose.joyEyes;
      eye.joy.visible = pose.joyEyes;
      eye.brow.visible = pose.brows !== 'none';
      // Brow angle: + rotation.z tilts the inner end (toward the centre line) up for the right eye.
      const inward = -eye.side;
      const tilt = pose.brows === 'determined' ? -0.35 : pose.brows === 'worried' ? 0.3 : 0.08;
      eye.brow.rotation.z = tilt * inward;
      eye.brow.position.y = eye.browY + (pose.brows === 'raised' ? eye.halfHeight * 0.3 : 0);
    }
    const relaxed = this.look.mouthStyle === 'cat' && pose.mouth === 'smile' ? 'cat' : pose.mouth;
    for (const [shape, mesh] of Object.entries(this.mouths) as Array<[MouthShape, THREE.Object3D]>) {
      mesh.visible = shape === relaxed;
      mesh.scale.setScalar(pose.mouthScale);
    }
  }

  private updateSquash(dt: number, motion: MonsterMotionState, mode: FaceMode): void {
    let target: number;
    let hopTarget = 0;
    if (motion.bubble > 0) {
      target = Math.sin(this.time * 5) * 0.05;
      hopTarget = Math.sin(this.time * BUBBLE_FLOAT_SPEED) * BUBBLE_FLOAT_AMPLITUDE;
    } else if (motion.aiming && motion.grounded) {
      target = -AIM_CROUCH * motion.aimPower;
    } else if (!motion.grounded) {
      target = clamp(motion.vy * AIR_STRETCH_PER_SPEED, AIR_STRETCH_MIN, AIR_STRETCH_MAX);
    } else if (mode === 'cheer') {
      // Little celebratory hops: |sin| gives a bounce with a sharp contact; squash at contact, stretch at the top.
      const phase = Math.abs(Math.sin(this.time * CHEER_HOP_SPEED));
      hopTarget = phase * CHEER_HOP_HEIGHT;
      target = (phase - 0.3) * 0.15;
    } else {
      target = Math.sin(this.time * BREATH_SPEED) * BREATH_AMPLITUDE;
    }
    const squash = clamp(this.squashSpring.step(target, dt), -SQUASH_LIMIT, SQUASH_LIMIT);
    this.squashSpring.value = squash;
    // Volume preservation: height × width² stays constant ⇒ width = 1/√(height).
    const sy = 1 + squash;
    const sxz = 1 / Math.sqrt(sy);
    this.pivot.scale.set(sxz, sy, sxz);
    this.hop += (hopTarget - this.hop) * damp(mode === 'cheer' ? 30 : 8, dt);
    this.turn.position.y = this.hop;
    // Anticipation tremble at high aim power.
    const tremble = motion.aiming ? Math.max(0, (motion.aimPower - AIM_TREMBLE_FROM) / (1 - AIM_TREMBLE_FROM)) : 0;
    this.turn.position.x = Math.sin(this.time * AIM_TREMBLE_SPEED) * AIM_TREMBLE_AMPLITUDE * tremble;
  }

  private updateLook(dt: number, motion: MonsterMotionState): void {
    let targetX = 0;
    let targetY = 0;
    if (motion.bubble > 0) {
      // Peeking around the bubble.
      targetX = Math.sin(this.time * 1.3) * 0.7;
      targetY = 0.3;
    } else if (motion.aiming) {
      const angle = degToRad(motion.aimAngle);
      targetX = Math.sin(angle);
      targetY = 0.35 + 0.65 * Math.cos(angle) * (0.4 + motion.aimPower * 0.6);
    } else if (!motion.grounded) {
      const speed = Math.hypot(motion.vx, motion.vy) || 1;
      targetX = motion.vx / speed;
      targetY = clamp(motion.vy / 10, -1, 1);
    } else {
      this.updateGlance(dt);
      targetX = this.glanceX;
      targetY = this.glanceY;
    }
    const k = damp(LOOK_RATE, dt);
    this.lookX += (targetX - this.lookX) * k;
    this.lookY += (targetY - this.lookY) * k;
    this.turn.rotation.y = this.lookX * MAX_TURN;
    // Lean into the aim / flight direction; the head tips back a touch when looking up.
    const lean = motion.aiming
      ? -this.lookX * 0.18 * motion.aimPower
      : !motion.grounded
        ? -clamp(motion.vx * 0.025, -0.25, 0.25)
        : 0;
    this.turn.rotation.z += (lean - this.turn.rotation.z) * k;
    this.turn.rotation.x = -this.lookY * 0.08;
  }

  /** Idle look-around: every few seconds glance somewhere, hold, come back. */
  private updateGlance(dt: number): void {
    if (this.glanceHold > 0) {
      this.glanceHold -= dt;
      if (this.glanceHold <= 0) {
        this.glanceX = 0;
        this.glanceY = 0;
        this.glanceTimer = this.rng.range(GLANCE_MIN_INTERVAL, GLANCE_MAX_INTERVAL);
      }
      return;
    }
    this.glanceTimer -= dt;
    if (this.glanceTimer <= 0) {
      this.glanceX = this.rng.range(-0.9, 0.9);
      this.glanceY = this.rng.range(-0.3, 0.6);
      this.glanceHold = this.rng.range(GLANCE_MIN_HOLD, GLANCE_MAX_HOLD);
    }
  }

  private updateEyes(dt: number): void {
    // Blinking: |cos| over the blink duration closes then reopens the eye.
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0 && this.blinkPhase <= 0) {
      this.blinkPhase = BLINK_DURATION;
      if (this.pendingDoubleBlink) {
        this.pendingDoubleBlink = false;
        this.blinkTimer = this.rng.range(BLINK_MIN_INTERVAL, BLINK_MAX_INTERVAL);
      } else if (this.rng.next() < DOUBLE_BLINK_CHANCE) {
        this.pendingDoubleBlink = true;
        this.blinkTimer = BLINK_DURATION * 1.6;
      } else {
        this.blinkTimer = this.rng.range(BLINK_MIN_INTERVAL, BLINK_MAX_INTERVAL);
      }
    }
    let blink = 1;
    if (this.blinkPhase > 0) {
      this.blinkPhase -= dt;
      blink = Math.abs(Math.cos((1 - Math.max(0, this.blinkPhase) / BLINK_DURATION) * Math.PI));
    }
    const pose = FACES[this.faceMode ?? 'neutral'];
    const k = damp(18, dt);
    this.eyeOpen += (pose.eyeOpen - this.eyeOpen) * k;
    this.eyeSize += (pose.eyeSize - this.eyeSize) * k;
    const open = Math.max(0.08, this.eyeOpen * blink);
    for (const eye of this.eyes) {
      eye.root.scale.set(this.eyeSize, this.eyeSize * open, 1);
      // Irises slide toward the look direction (eyes on the left/right also converge slightly).
      eye.iris.position.set(this.lookX * IRIS_TRAVEL_X * eye.layout.radius, this.lookY * IRIS_TRAVEL_Y * eye.layout.radius * 1.3, 0);
    }
  }

  private updateLimbs(dt: number, motion: MonsterMotionState, mode: FaceMode): void {
    const k = damp(12, dt);
    const inBubble = motion.bubble > 0;
    const airborne = !motion.grounded || inBubble;
    this.arms.forEach((arm, i) => {
      const side = i === 0 ? -1 : 1;
      let raise: number;
      if (mode === 'cheer') {
        // Both arms up, waving out of phase.
        raise = 2.3 + Math.sin(this.time * 16 + i * Math.PI) * 0.35;
      } else if (inBubble) {
        // Paddle: alternate arms.
        raise = 1.2 + Math.sin(this.time * 6 + i * Math.PI) * 0.5;
      } else if (mode === 'joy') {
        raise = 1.8 + Math.sin(this.time * 20) * 0.2;
      } else if (airborne) {
        // Flap in the air; arms go higher while rising.
        raise = 1.0 + clamp(motion.vy * 0.04, -0.3, 0.4) + Math.sin(this.time * 14) * 0.15;
      } else if (motion.aiming) {
        // Tuck back, ready to spring.
        raise = -0.3 - motion.aimPower * 0.2;
      } else {
        raise = 0.05 + Math.sin(this.time * BREATH_SPEED) * 0.08;
      }
      arm.rotation.z += (side * raise - arm.rotation.z) * k;
      const swingX = motion.aiming ? 0.4 * motion.aimPower : 0;
      arm.rotation.x += (swingX - arm.rotation.x) * k;
    });
    // Feet tuck up in the air (dangle in the bubble) and spread while crouching.
    this.feet.forEach((foot, i) => {
      const side = i === 0 ? -1 : 1;
      const targetY = inBubble ? 0.04 + Math.sin(this.time * 4 + i) * 0.03 : airborne ? 0.12 : 0.06;
      const spread = motion.aiming ? 1.18 : 1;
      foot.position.y += (targetY - foot.position.y) * k;
      foot.position.x += (side * this.footSpacing * spread - foot.position.x) * k;
      foot.rotation.x += ((airborne ? 0.5 : 0) - foot.rotation.x) * k;
    });
  }

  private updateBubble(motion: MonsterMotionState): void {
    this.bubble.visible = motion.bubble > 0.01;
    if (!this.bubble.visible) return;
    // Wobble: stretch one axis and shrink the other by the same factor so the bubble looks liquid.
    const wobble = 1 + Math.sin(this.time * 7) * 0.03;
    this.bubble.scale.set(motion.bubble * wobble, motion.bubble / wobble, motion.bubble);
    this.bubble.position.y = this.look.bodyRadiusY + this.hop;
  }

  dispose(): void {
    this.builder.dispose();
  }
}
