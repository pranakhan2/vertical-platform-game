/**
 * MonsterRig — builds a cute monster from a CharacterDefinition plus equipped
 * costumes, and animates it (squash & stretch, blinking, looking where it's
 * going, crouching while aiming, expressions, rescue bubble).
 *
 * Hierarchy (origin at the feet, facing +z):
 *
 *   root
 *   ├─ turn            (yaw toward look direction, lean)
 *   │  ├─ pivot        (squash/stretch scale, origin at the feet)
 *   │  │  ├─ body, belly, ears, horns, arms...
 *   │  │  ├─ faceRig   (eyes, cheeks, mouth; shifts with the look direction)
 *   │  │  └─ anchors: head / face / back / body   ← costumes attach here
 *   │  └─ feet         (not squashed, stay planted)
 *   └─ bubble          (rescue bubble)
 *
 * The animation is spring-based so it reacts smoothly to any input timing.
 */
import * as THREE from 'three';
import { ModelBuilder } from '../render/ModelBuilder';
import { clamp, damp, degToRad } from '../core/math';
import { Rng } from '../core/Rng';
import type {
  CharacterDefinition,
  CostumeAnimator,
  CostumeBuildContext,
  CostumeDefinition,
  MonsterAnchors,
  MonsterAvatar,
  MonsterExpression,
  MonsterLook,
  MonsterMaterials,
  MonsterMotionState,
} from './types';

/* Animation tuning (local to the rig; gameplay tuning lives in config/tuning.ts). */
/** Spring stiffness (1/s²) and damping (1/s) of the squash/stretch value. */
const SQUASH_STIFFNESS = 220;
const SQUASH_DAMPING = 13;
/** Max crouch while aiming at full power (fraction of height). */
const AIM_CROUCH = 0.3;
/** Stretch per m/s of vertical speed in the air, clamped. */
const AIR_STRETCH_PER_SPEED = 0.012;
/** Breathing amplitude and speed while idle. */
const BREATH_AMPLITUDE = 0.025;
const BREATH_SPEED = 2.4;
/** Blink timing (s). */
const BLINK_MIN_INTERVAL = 1.8;
const BLINK_MAX_INTERVAL = 4.5;
const BLINK_DURATION = 0.14;
/** Max yaw (rad) when looking sideways. */
const MAX_TURN = 0.45;
/** How far the face features slide when looking around (m). */
const LOOK_SHIFT_X = 0.06;
const LOOK_SHIFT_Y = 0.04;
/** Bubble radius (m). */
const BUBBLE_RADIUS = 0.78;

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
    ...look,
  };
}

/** The standard monster avatar. */
export class MonsterRig implements MonsterAvatar {
  readonly root: THREE.Group;
  readonly anchors: MonsterAnchors;
  readonly materials: MonsterMaterials;

  private readonly builder = new ModelBuilder('monster');
  private readonly look: Required<MonsterLook>;
  private readonly turn: THREE.Group;
  private readonly pivot: THREE.Group;
  private readonly faceRig: THREE.Group;
  private readonly eyes: THREE.Object3D[] = [];
  private readonly joyEyes: THREE.Object3D[] = [];
  private readonly feet: THREE.Object3D[] = [];
  private readonly arms: THREE.Object3D[] = [];
  private readonly smile: THREE.Mesh;
  private readonly openMouth: THREE.Mesh;
  private readonly bubble: THREE.Group;
  private readonly animators: CostumeAnimator[] = [];
  private readonly rng = new Rng(Math.floor(Math.random() * 1e9));

  private squash = 0;
  private squashVelocity = 0;
  private time = 0;
  private blinkTimer = 2;
  private blinkPhase = 0;
  private lookX = 0;
  private lookY = 0;
  private expression: MonsterExpression = 'neutral';
  private expressionTimer = 0;
  /** Surprised eyes are drawn a bit bigger. */
  private eyesWide = false;

  constructor(character: CharacterDefinition, costumes: readonly CostumeDefinition[] = []) {
    this.look = resolveLook(character.look);
    const b = this.builder;
    this.root = b.root;
    this.turn = b.group(this.root, 'turn');
    this.pivot = b.group(this.turn, 'pivot');

    const look = this.look;
    this.materials = {
      body: b.toon(look.bodyColor),
      belly: b.toon(look.bellyColor),
      cheek: b.toon(look.cheekColor, { transparent: true, opacity: 0.85 }),
      foot: b.toon(look.footColor),
      ear: b.toon(look.earColor),
      eye: b.toon(look.eyeColor),
    };

    const centreY = look.bodyRadiusY;
    this.buildBody(centreY);
    this.faceRig = b.group(this.pivot, 'face');
    const { smile, openMouth } = this.buildFace(centreY);
    this.smile = smile;
    this.openMouth = openMouth;
    this.buildFeetAndArms(centreY);
    this.buildExtras(centreY);
    this.anchors = this.buildAnchors(centreY);
    this.bubble = this.buildBubble(centreY);

    const ctx: CostumeBuildContext = { builder: b, anchors: this.anchors, materials: this.materials, look };
    const decoration = character.decorate?.(ctx);
    if (decoration) this.animators.push(decoration);
    for (const costume of costumes) {
      const animator = costume.build(ctx);
      if (animator) this.animators.push(animator);
    }
  }

  /** A point on the front surface of the body ellipsoid at local (x, y) from the body centre. */
  private frontSurfaceZ(x: number, y: number): number {
    const { bodyRadiusX: rx, bodyRadiusY: ry, bodyRadiusZ: rz } = this.look;
    const inside = 1 - (x / rx) ** 2 - (y / ry) ** 2;
    return rz * Math.sqrt(Math.max(0, inside));
  }

  private buildBody(centreY: number): void {
    const b = this.builder;
    const { bodyRadiusX: rx, bodyRadiusY: ry, bodyRadiusZ: rz } = this.look;
    const sphere = new THREE.SphereGeometry(1, 32, 24);
    const body = b.mesh(sphere, this.materials.body, this.pivot);
    body.scale.set(rx, ry, rz);
    body.position.y = centreY;
    // Belly: a flattened, lighter patch on the lower front.
    const belly = b.mesh(sphere.clone(), this.materials.belly, this.pivot, { cast: false });
    belly.scale.set(rx * 0.62, ry * 0.55, rz * 0.3);
    belly.position.set(0, centreY - ry * 0.32, this.frontSurfaceZ(0, -ry * 0.32) - rz * 0.18);
  }

  private buildFace(centreY: number): { smile: THREE.Mesh; openMouth: THREE.Mesh } {
    const b = this.builder;
    const look = this.look;
    const s = look.eyeScale;
    const eyeGeometry = new THREE.SphereGeometry(1, 20, 16);
    const highlight = b.toon(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.6 });
    const eyeY = 0.06;
    for (const side of [-1, 1]) {
      const x = side * 0.155;
      const z = this.frontSurfaceZ(x, eyeY);
      const eye = b.group(this.faceRig, 'eye');
      eye.position.set(x, centreY + eyeY, z - 0.012);
      const pupil = b.mesh(eyeGeometry, this.materials.eye, eye, { cast: false });
      pupil.scale.set(0.085 * s, 0.112 * s, 0.05);
      const shine = b.mesh(eyeGeometry, highlight, eye, { cast: false });
      shine.scale.setScalar(0.03 * s);
      shine.position.set(-0.03 * s, 0.045 * s, 0.04);
      const shine2 = b.mesh(eyeGeometry, highlight, eye, { cast: false });
      shine2.scale.setScalar(0.014 * s);
      shine2.position.set(0.028 * s, -0.035 * s, 0.042);
      this.eyes.push(eye);

      // "^ ^" joy eyes, hidden until a Perfect.
      const arc = b.mesh(new THREE.TorusGeometry(0.06 * s, 0.018, 8, 16, Math.PI), this.materials.eye, this.faceRig, { cast: false });
      arc.position.set(x, centreY + eyeY - 0.02, z + 0.01);
      arc.visible = false;
      this.joyEyes.push(arc);

      const cheek = b.mesh(eyeGeometry, this.materials.cheek, this.faceRig, { cast: false });
      const cheekX = side * 0.27;
      const cheekY = -0.06;
      cheek.scale.set(0.07, 0.04, 0.02);
      cheek.position.set(cheekX, centreY + cheekY, this.frontSurfaceZ(cheekX, cheekY) - 0.005);
    }
    // Mouth: a small smile arc (default) or a round "o" (surprised).
    const mouthY = -0.075;
    const mouthZ = this.frontSurfaceZ(0, mouthY) + 0.002;
    const smile = b.mesh(new THREE.TorusGeometry(0.045, 0.014, 8, 16, Math.PI), this.materials.eye, this.faceRig, { cast: false });
    smile.rotation.z = Math.PI; // arc opening upward = smile
    smile.position.set(0, centreY + mouthY + 0.02, mouthZ);
    const openMouth = b.mesh(new THREE.SphereGeometry(1, 14, 10), this.materials.eye, this.faceRig, { cast: false });
    openMouth.scale.set(0.04, 0.05, 0.02);
    openMouth.position.set(0, centreY + mouthY - 0.005, mouthZ - 0.01);
    openMouth.visible = false;
    return { smile, openMouth };
  }

  private buildFeetAndArms(centreY: number): void {
    const b = this.builder;
    const { bodyRadiusX: rx } = this.look;
    const ball = new THREE.SphereGeometry(1, 16, 12);
    for (const side of [-1, 1]) {
      const foot = b.mesh(ball, this.materials.foot, this.turn);
      foot.scale.set(0.13, 0.08, 0.16);
      foot.position.set(side * 0.18, 0.06, 0.08);
      this.feet.push(foot);
      // Arms: tiny nubs that pivot at the shoulder.
      const shoulder = b.group(this.pivot, 'arm');
      shoulder.position.set(side * rx * 0.92, centreY - 0.06, 0.02);
      const arm = b.mesh(ball, this.materials.body, shoulder);
      arm.scale.set(0.09, 0.14, 0.09);
      arm.position.set(side * 0.03, -0.09, 0);
      this.arms.push(shoulder);
    }
  }

  private buildExtras(centreY: number): void {
    const b = this.builder;
    const look = this.look;
    const { bodyRadiusX: rx, bodyRadiusY: ry } = look;
    const topY = centreY + ry;
    const ball = new THREE.SphereGeometry(1, 16, 12);
    if (look.ears !== 'none') {
      for (const side of [-1, 1]) {
        const ear = b.group(this.pivot, 'ear');
        ear.position.set(side * rx * 0.55, topY - 0.08, 0);
        ear.rotation.z = -side * 0.35;
        if (look.ears === 'round') {
          const mesh = b.mesh(ball, this.materials.ear, ear);
          mesh.scale.set(0.12, 0.12, 0.07);
          mesh.position.y = 0.06;
        } else if (look.ears === 'cat') {
          const mesh = b.mesh(new THREE.ConeGeometry(0.11, 0.2, 12), this.materials.ear, ear);
          mesh.position.y = 0.09;
          mesh.scale.z = 0.6;
        } else {
          const mesh = b.mesh(new THREE.CapsuleGeometry(0.06, 0.22, 4, 10), this.materials.ear, ear);
          mesh.position.y = 0.17;
          mesh.scale.z = 0.6;
        }
      }
    }
    if (look.horns) {
      const hornMaterial = b.toon(look.hornColor);
      for (const side of [-1, 1]) {
        const horn = b.mesh(new THREE.ConeGeometry(0.055, 0.17, 10), hornMaterial, this.pivot);
        horn.position.set(side * rx * 0.36, topY - 0.01, 0.05);
        horn.rotation.z = -side * 0.3;
      }
    }
    if (look.antenna) {
      const stalk = b.mesh(new THREE.CylinderGeometry(0.012, 0.015, 0.2, 6), this.materials.ear, this.pivot);
      stalk.position.set(0, topY + 0.09, 0);
      const bobble = b.mesh(ball, b.toon(look.cheekColor, { emissive: look.cheekColor, emissiveIntensity: 0.4 }), this.pivot);
      bobble.scale.setScalar(0.05);
      bobble.position.set(0, topY + 0.2, 0);
    }
    if (look.tail) {
      const tail = b.mesh(ball, this.materials.body, this.pivot);
      tail.scale.setScalar(0.09);
      tail.position.set(rx * 0.35, centreY - ry * 0.55, -look.bodyRadiusZ * 0.9);
    }
  }

  private buildAnchors(centreY: number): MonsterAnchors {
    const b = this.builder;
    const look = this.look;
    const head = b.group(this.pivot, 'anchor-head');
    head.position.set(0, centreY + look.bodyRadiusY - 0.02, 0);
    const face = b.group(this.pivot, 'anchor-face');
    face.position.set(0, centreY + 0.06, this.frontSurfaceZ(0, 0.06));
    const back = b.group(this.pivot, 'anchor-back');
    back.position.set(0, centreY, -look.bodyRadiusZ);
    back.rotation.y = Math.PI; // +z into the body
    const body = b.group(this.pivot, 'anchor-body');
    body.position.set(0, centreY, 0);
    return { head, face, back, body };
  }

  private buildBubble(centreY: number): THREE.Group {
    const b = this.builder;
    const bubble = b.group(this.root, 'bubble');
    bubble.position.y = centreY;
    const film = b.mesh(
      new THREE.SphereGeometry(BUBBLE_RADIUS, 32, 24),
      b.toon(0xbfe9ff, { transparent: true, opacity: 0.32, emissive: 0x9fd8ff, emissiveIntensity: 0.25 }),
      bubble,
      { cast: false, receive: false },
    );
    film.renderOrder = 10;
    const shine = b.mesh(
      new THREE.SphereGeometry(0.12, 12, 8),
      b.toon(0xffffff, { transparent: true, opacity: 0.8, emissive: 0xffffff, emissiveIntensity: 0.8 }),
      bubble,
      { cast: false, receive: false },
    );
    shine.scale.set(1, 0.6, 0.3);
    shine.position.set(-0.36, 0.42, 0.5);
    shine.rotation.z = 0.6;
    bubble.visible = false;
    return bubble;
  }

  /* ---------------------------------------------------------------------- */
  /* Animation                                                              */
  /* ---------------------------------------------------------------------- */

  onJump(power: number): void {
    this.squashVelocity += 5 + power * 4;
  }

  onLand(impactSpeed: number): void {
    this.squashVelocity -= clamp(impactSpeed * 0.45, 1.5, 7);
  }

  showExpression(expression: MonsterExpression, seconds: number): void {
    this.expression = expression;
    this.expressionTimer = seconds;
  }

  update(dt: number, motion: MonsterMotionState): void {
    this.time += dt;
    this.updateSquash(dt, motion);
    this.updateLook(dt, motion);
    this.updateExpression(dt, motion);
    this.updateBlink(dt);
    this.updateLimbs(dt, motion);
    this.updateBubble(motion);
    for (const animator of this.animators) animator.update(dt, motion);
  }

  private updateSquash(dt: number, motion: MonsterMotionState): void {
    let target: number;
    if (motion.bubble > 0) target = Math.sin(this.time * 5) * 0.05;
    else if (motion.aiming && motion.grounded) target = -AIM_CROUCH * motion.aimPower;
    else if (!motion.grounded) target = clamp(motion.vy * AIR_STRETCH_PER_SPEED, -0.08, 0.16);
    else target = Math.sin(this.time * BREATH_SPEED) * BREATH_AMPLITUDE;
    // Damped spring toward the target (semi-implicit Euler).
    const accel = (target - this.squash) * SQUASH_STIFFNESS - this.squashVelocity * SQUASH_DAMPING;
    this.squashVelocity += accel * dt;
    this.squash = clamp(this.squash + this.squashVelocity * dt, -0.45, 0.45);
    // Preserve volume-ish: taller ⇒ thinner.
    this.pivot.scale.set(1 - this.squash * 0.5, 1 + this.squash, 1 - this.squash * 0.5);
  }

  private updateLook(dt: number, motion: MonsterMotionState): void {
    let targetX = 0;
    let targetY = 0;
    if (motion.aiming) {
      const angle = degToRad(motion.aimAngle);
      targetX = Math.sin(angle);
      targetY = 0.4 + 0.6 * Math.cos(angle);
    } else if (!motion.grounded) {
      const speed = Math.hypot(motion.vx, motion.vy) || 1;
      targetX = motion.vx / speed;
      targetY = clamp(motion.vy / 12, -1, 1);
    } else {
      // Idle: occasionally glance around.
      targetX = Math.sin(this.time * 0.7) > 0.85 ? 0.6 : Math.sin(this.time * 0.43) < -0.9 ? -0.6 : 0;
      targetY = 0.1;
    }
    const k = damp(10, dt);
    this.lookX += (targetX - this.lookX) * k;
    this.lookY += (targetY - this.lookY) * k;
    this.faceRig.position.set(this.lookX * LOOK_SHIFT_X, this.lookY * LOOK_SHIFT_Y, 0);
    this.turn.rotation.y = this.lookX * MAX_TURN;
    // Lean into the aim / flight direction.
    const lean = motion.aiming ? -this.lookX * 0.18 * motion.aimPower : !motion.grounded ? -clamp(motion.vx * 0.025, -0.25, 0.25) : 0;
    this.turn.rotation.z += (lean - this.turn.rotation.z) * k;
  }

  private updateBlink(dt: number): void {
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0 && this.blinkPhase <= 0) {
      this.blinkPhase = BLINK_DURATION;
      this.blinkTimer = this.rng.range(BLINK_MIN_INTERVAL, BLINK_MAX_INTERVAL);
    }
    let open = 1;
    if (this.blinkPhase > 0) {
      this.blinkPhase -= dt;
      // Close then open: |cos| shaped over the blink duration.
      open = Math.abs(Math.cos((1 - this.blinkPhase / BLINK_DURATION) * Math.PI));
    }
    const widen = this.eyesWide ? 1.15 : 1;
    for (const eye of this.eyes) eye.scale.set(widen, Math.max(0.08, open) * widen, 1);
  }

  private updateExpression(dt: number, motion: MonsterMotionState): void {
    if (this.expressionTimer > 0) {
      this.expressionTimer -= dt;
      if (this.expressionTimer <= 0) this.expression = 'neutral';
    }
    let expression = this.expression;
    if (motion.bubble > 0) expression = 'surprised';
    else if (expression === 'neutral' && motion.aiming) expression = 'focused';
    else if (expression === 'neutral' && motion.vy < -12) expression = 'surprised';

    const joy = expression === 'joy';
    for (const eye of this.eyes) eye.visible = !joy;
    for (const arc of this.joyEyes) arc.visible = joy;
    this.smile.visible = expression !== 'surprised';
    this.openMouth.visible = expression === 'surprised';
    const smileScale = expression === 'happy' || joy ? 1.35 : expression === 'focused' ? 0.7 : 1;
    this.smile.scale.setScalar(smileScale);
    this.eyesWide = expression === 'surprised';
  }

  private updateLimbs(dt: number, motion: MonsterMotionState): void {
    const k = damp(12, dt);
    // Arms flap up in the air, tuck when crouching, sway gently when idle.
    const airborne = !motion.grounded || motion.bubble > 0;
    const armTarget = airborne ? 1.1 + Math.sin(this.time * 14) * 0.15 : motion.aiming ? -0.25 : Math.sin(this.time * BREATH_SPEED) * 0.08;
    this.arms.forEach((arm, i) => {
      const side = i === 0 ? -1 : 1;
      arm.rotation.z += (side * armTarget - arm.rotation.z) * k;
    });
    // Feet tuck up in the air and spread while crouching.
    this.feet.forEach((foot, i) => {
      const side = i === 0 ? -1 : 1;
      const targetY = airborne ? 0.12 : 0.06;
      const targetX = side * (motion.aiming ? 0.21 : 0.18);
      foot.position.y += (targetY - foot.position.y) * k;
      foot.position.x += (targetX - foot.position.x) * k;
    });
  }

  private updateBubble(motion: MonsterMotionState): void {
    this.bubble.visible = motion.bubble > 0.01;
    if (!this.bubble.visible) return;
    const wobble = 1 + Math.sin(this.time * 7) * 0.03;
    this.bubble.scale.set(motion.bubble * wobble, motion.bubble / wobble, motion.bubble);
  }

  dispose(): void {
    this.builder.dispose();
  }
}
