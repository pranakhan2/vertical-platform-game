/**
 * Ember — a tiny dragon: little flapping wings, a spiky ridge down the
 * back, horns, a spade-tipped tail, belly scales and a tiny fang.
 */
import * as THREE from 'three';
import type { CharacterDefinition } from '../types';

/** Wing membrane / ridge colours. Belly scales derive from the (possibly re-skinned) belly colour. */
const WING_COLOR = 0x9be8bd;
const WING_EDGE_COLOR = 0x4fb67f;
/** Wing flap speed (rad/s) on the ground / in the air, and amplitude (rad). */
const FLAP_IDLE_SPEED = 3;
const FLAP_AIR_SPEED = 16;
const FLAP_AMPLITUDE = 0.35;

/** A three-fingered bat-wing outline (in the wing's own plane, root at the origin). */
function wingShape(): THREE.Shape {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.quadraticCurveTo(0.12, 0.2, 0.3, 0.2);
  shape.quadraticCurveTo(0.27, 0.1, 0.3, 0.04);
  shape.quadraticCurveTo(0.22, 0.04, 0.22, -0.04);
  shape.quadraticCurveTo(0.14, -0.02, 0.12, -0.1);
  shape.quadraticCurveTo(0.06, -0.04, 0, 0);
  return shape;
}

/** The tiny dragon. */
export const ember: CharacterDefinition = {
  id: 'ember',
  displayName: 'Ember',
  description: 'A pocket dragon. Its wings are decorative. It flaps anyway.',
  priceStars: 60,
  look: {
    bodyColor: 0x7ad9a0,
    bellyColor: 0xfff0a8,
    cheekColor: 0xff9a8a,
    eyeColor: 0x22312a,
    footColor: 0x4fb67f,
    bodyRadiusX: 0.43,
    bodyRadiusY: 0.41,
    bodyRadiusZ: 0.41,
    horns: true,
    hornColor: 0xfff3c4,
    tail: true,
    tailStyle: 'dragon',
    earColor: 0x4fb67f,
  },
  decorate({ builder: b, anchors, surface, look, face, materials }) {
    // Belly scales: three soft bands across the belly patch.
    const scales = b.toon(materials.belly.color.clone().offsetHSL(0, 0.05, -0.12));
    scales.polygonOffset = true;
    scales.polygonOffsetFactor = -4;
    for (const y of [-0.17, -0.25, -0.33]) {
      const { theta, phi } = surface.anglesAt(0, y);
      const width = surface.halfWidthAt(y) * 0.42;
      b.mesh(surface.patchGeometry({ theta, phi, halfWidth: width, halfHeight: 0.012, offset: 0.006, rings: 2, segments: 14 }), scales, anchors.body, {
        cast: false,
      });
    }
    // Spiky ridge down the back.
    const ridgeMaterial = b.toon(look.hornColor);
    const spike = new THREE.ConeGeometry(0.035, 0.09, 8);
    spike.translate(0, 0.045, 0);
    for (let i = 0; i < 5; i++) {
      const phi = 0.95 - i * 0.38;
      const { position, normal } = surface.placement(Math.PI, phi, -0.01);
      const s = b.mesh(spike, ridgeMaterial, anchors.body);
      s.position.copy(position);
      s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
      s.scale.setScalar(1 - i * 0.1);
    }
    // Wings: hinged at the upper back, spreading out past the silhouette so they show from the front.
    const membrane = b.toon(WING_COLOR, { side: THREE.DoubleSide });
    const edge = b.toon(WING_EDGE_COLOR);
    const wingGeometry = new THREE.ExtrudeGeometry(wingShape(), { depth: 0.012, bevelEnabled: false });
    const hinges: THREE.Group[] = [];
    for (const side of [-1, 1]) {
      const { position } = surface.placement(Math.PI - side * 0.55, 0.3, 0);
      const hinge = b.group(anchors.body, 'wing');
      hinge.position.copy(position);
      hinge.rotation.y = side * 0.5;
      const wing = b.mesh(wingGeometry, membrane, hinge);
      wing.scale.set(side * 1.25, 1.25, 1);
      const bone = b.mesh(new THREE.CapsuleGeometry(0.014, 0.26, 3, 6), edge, hinge);
      bone.rotation.z = -side * 1.1;
      bone.position.set(side * 0.13, 0.13, 0.008);
      hinges.push(hinge);
    }
    // A tiny fang poking out of the mouth corner.
    const fang = b.mesh(new THREE.ConeGeometry(0.012, 0.03, 6), b.toon(0xffffff), anchors.face, { cast: false });
    fang.rotation.x = Math.PI;
    fang.position.set(face.mouth.x + 0.025, face.mouth.y + 0.0, face.mouth.z + 0.012);

    let phase = 0;
    return {
      update(dt, motion) {
        // Flap fast while airborne (or bubbling), lazily when standing.
        const flying = !motion.grounded || motion.bubble > 0;
        phase += dt * (flying ? FLAP_AIR_SPEED : FLAP_IDLE_SPEED);
        const flap = Math.sin(phase) * FLAP_AMPLITUDE * (flying ? 1.4 : 0.5);
        hinges.forEach((hinge, i) => {
          const side = i === 0 ? -1 : 1;
          hinge.rotation.y = side * (0.5 + flap);
        });
      },
    };
  },
};
