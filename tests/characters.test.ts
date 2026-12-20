/**
 * Character & costume content tests: registries are well-formed (unique ids,
 * valid slots, prices in the GDD §9 ranges), and every costume builds and
 * animates on every character body (round, cube, pear; one or two eyes)
 * without throwing or producing NaNs. Also covers the BodySurface maths and
 * the springs used for secondary motion.
 */
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { COSTUME_SLOTS, type EquippedCostumes } from '../src/core/types';
import { characters, costumeRarity, costumes, createMonster, registerBuiltInCharacters } from '../src/character';
import { BodySurface } from '../src/character/BodySurface';
import { resolveLook } from '../src/character/MonsterRig';
import { Spring } from '../src/character/springs';
import type { MonsterMotionState } from '../src/character/types';

const EMPTY: EquippedCostumes = { head: null, face: null, back: null, skin: null };

/** A scripted little life: idle, aim, jump, fall, land, bubble. */
const MOTIONS: MonsterMotionState[] = [
  { vx: 0, vy: 0, grounded: true, aiming: false, aimAngle: 0, aimPower: 0, bubble: 0 },
  { vx: 0, vy: 0, grounded: true, aiming: true, aimAngle: -40, aimPower: 1, bubble: 0 },
  { vx: 4, vy: 11, grounded: false, aiming: false, aimAngle: 0, aimPower: 0, bubble: 0 },
  { vx: -3, vy: -15, grounded: false, aiming: false, aimAngle: 0, aimPower: 0, bubble: 0 },
  { vx: 0, vy: 0, grounded: true, aiming: false, aimAngle: 0, aimPower: 0, bubble: 0 },
  { vx: 0, vy: 0, grounded: false, aiming: false, aimAngle: 0, aimPower: 0, bubble: 1 },
];

/** Runs an avatar through every motion and expression. */
function exercise(avatar: ReturnType<typeof createMonster>): void {
  MOTIONS.forEach((motion, i) => {
    if (i === 2) avatar.onJump(1);
    if (i === 4) {
      avatar.onLand(14);
      avatar.showExpression('joy', 0.3);
    }
    if (i === 5) avatar.showExpression('cheer', 0.5);
    for (let f = 0; f < 20; f++) avatar.update(1 / 60, motion);
  });
}

/** True if any object under root has a non-finite transform. */
function hasNaN(root: THREE.Object3D): boolean {
  let bad = false;
  root.traverse((o) => {
    for (const v of [...o.position.toArray(), ...o.scale.toArray(), o.rotation.x, o.rotation.y, o.rotation.z]) {
      if (!Number.isFinite(v)) bad = true;
    }
  });
  return bad;
}

beforeAll(() => registerBuiltInCharacters());

describe('character registry', () => {
  it('has at least six characters with unique ids and sane metadata', () => {
    const all = characters.all();
    expect(all.length).toBeGreaterThanOrEqual(6);
    expect(new Set(all.map((c) => c.id)).size).toBe(all.length);
    for (const c of all) {
      expect(c.displayName.length).toBeGreaterThan(0);
      expect(c.description.length).toBeGreaterThan(0);
    }
  });

  it('has a free starter and prices other characters at 10–60 stars (GDD §9)', () => {
    expect(characters.require('mochi').priceStars).toBe(0);
    for (const c of characters.all().filter((c) => c.id !== 'mochi')) {
      expect(c.priceStars).toBeGreaterThanOrEqual(10);
      expect(c.priceStars).toBeLessThanOrEqual(60);
    }
  });

  it('is idempotent', () => {
    const before = characters.size;
    registerBuiltInCharacters();
    expect(characters.size).toBe(before);
  });
});

describe('costume registry', () => {
  it('has unique ids, valid slots and prices in 50–1500 coins', () => {
    const all = costumes.all();
    expect(new Set(all.map((c) => c.id)).size).toBe(all.length);
    for (const c of all) {
      expect(COSTUME_SLOTS).toContain(c.slot);
      expect(c.priceCoins).toBeGreaterThanOrEqual(50);
      expect(c.priceCoins).toBeLessThanOrEqual(1500);
      expect(c.displayName.length).toBeGreaterThan(0);
      expect(c.description.length).toBeGreaterThan(0);
    }
  });

  it('offers at least six items per slot, with a cheap first item', () => {
    for (const slot of COSTUME_SLOTS) {
      const items = costumes.all().filter((c) => c.slot === slot);
      expect(items.length, slot).toBeGreaterThanOrEqual(6);
      expect(Math.min(...items.map((c) => c.priceCoins)), slot).toBeLessThanOrEqual(100);
    }
    expect(Math.min(...costumes.all().map((c) => c.priceCoins))).toBe(50);
  });

  it('derives rarity tiers from price', () => {
    expect(costumeRarity(costumes.require('party-hat'))).toBe('common');
    expect(costumeRarity(costumes.require('tiny-cape'))).toBe('rare');
    expect(costumeRarity(costumes.require('fairy-wings'))).toBe('epic');
    expect(costumeRarity(costumes.require('golden-skin'))).toBe('legendary');
  });
});

describe('avatars', () => {
  it('builds and animates every character', () => {
    for (const c of characters.all()) {
      const avatar = createMonster(c.id, EMPTY);
      exercise(avatar);
      expect(hasNaN(avatar.root), c.id).toBe(false);
      avatar.dispose();
    }
  });

  it('builds every costume on every character without throwing', () => {
    for (const character of characters.all()) {
      for (const costume of costumes.all()) {
        const equipped = { ...EMPTY, [costume.slot]: costume.id };
        const avatar = createMonster(character.id, equipped);
        exercise(avatar);
        expect(hasNaN(avatar.root), `${costume.id} on ${character.id}`).toBe(false);
        avatar.dispose();
      }
    }
  });

  it('wears a full outfit (one item per slot) on every character', () => {
    const outfit: EquippedCostumes = { head: 'crown', face: 'star-shades', back: 'jetpack', skin: 'rainbow-skin' };
    for (const character of characters.all()) {
      const avatar = createMonster(character.id, outfit);
      exercise(avatar);
      expect(hasNaN(avatar.root)).toBe(false);
      avatar.dispose();
    }
  });

  it('falls back gracefully on unknown ids and wrong slots', () => {
    const avatar = createMonster('no-such-monster', { head: 'monocle', face: 'nope', back: null, skin: null });
    expect(avatar.root).toBeInstanceOf(THREE.Object3D);
    avatar.dispose();
  });
});

describe('BodySurface', () => {
  const shapes = ['round', 'cube', 'pear'] as const;

  it('puts points on the implicit surface and inverts front angles', () => {
    for (const bodyShape of shapes) {
      const look = resolveLook({ bodyColor: 0, bellyColor: 0, cheekColor: 0, eyeColor: 0, footColor: 0, bodyShape });
      const surface = new BodySurface(look);
      for (const [x, y] of [
        [0, 0],
        [0.2, 0.1],
        [-0.25, -0.2],
        [0.1, 0.3],
      ] as const) {
        const z = surface.frontZ(x, y);
        const { theta, phi } = surface.anglesAt(x, y);
        const p = surface.point(theta, phi);
        expect(p.x, bodyShape).toBeCloseTo(x, 4);
        expect(p.y, bodyShape).toBeCloseTo(y, 4);
        expect(p.z, bodyShape).toBeCloseTo(z, 4);
        // A radially projected point lands back on the same spot.
        const projected = surface.projectRadial(p.clone().multiplyScalar(1.7));
        expect(projected.distanceTo(p)).toBeLessThan(1e-4);
      }
    }
  });

  it('has outward unit normals', () => {
    const look = resolveLook({ bodyColor: 0, bellyColor: 0, cheekColor: 0, eyeColor: 0, footColor: 0, bodyShape: 'pear' });
    const surface = new BodySurface(look);
    for (let i = 0; i < 20; i++) {
      const p = surface.point(i * 0.7, Math.sin(i) * 1.3);
      const n = surface.normalAt(p);
      expect(n.length()).toBeCloseTo(1, 5);
      expect(n.dot(p)).toBeGreaterThan(0);
    }
  });
});

describe('Spring', () => {
  it('settles on its target with any frame rate', () => {
    for (const dt of [1 / 144, 1 / 60, 1 / 20]) {
      const spring = new Spring(160, 7);
      for (let t = 0; t < 4; t += dt) spring.step(1, dt);
      expect(spring.value).toBeCloseTo(1, 3);
    }
  });
});
