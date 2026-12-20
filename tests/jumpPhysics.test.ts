/**
 * Slingshot drag → launch maths tests.
 */
import { describe, expect, it } from 'vitest';
import { PLAYER, SWIPE } from '../src/config/tuning';
import {
  aimFromSwipe,
  apexHeight,
  descendingTimeAtHeight,
  launchVelocity,
  layoutArcDashes,
  maxHorizontalReach,
  positionAt,
  type ArcDash,
} from '../src/player/JumpPhysics';

describe('JumpPhysics', () => {
  it('maps power to the configured launch speed range', () => {
    const low = launchVelocity({ angle: 0, power: 0 });
    const high = launchVelocity({ angle: 0, power: 1 });
    expect(low.y).toBeCloseTo(PLAYER.MIN_LAUNCH_SPEED);
    expect(high.y).toBeCloseTo(PLAYER.MAX_LAUNCH_SPEED);
    expect(low.x).toBeCloseTo(0);
  });

  it('clamps the launch angle to the upward cone', () => {
    const v = launchVelocity({ angle: 89, power: 1 });
    const angle = (Math.atan2(v.x, v.y) * 180) / Math.PI;
    expect(angle).toBeCloseTo(PLAYER.MAX_LAUNCH_ANGLE);
  });

  it('closed-form positions agree with the apex and landing times', () => {
    const v = launchVelocity({ angle: 20, power: 0.7 });
    const apex = apexHeight(v);
    const tApex = v.y / PLAYER.GRAVITY;
    expect(positionAt(v, tApex).y).toBeCloseTo(apex);
    const tLand = descendingTimeAtHeight(v, 1)!;
    expect(positionAt(v, tLand).y).toBeCloseTo(1);
    expect(descendingTimeAtHeight(v, apex + 0.1)).toBeNull();
  });

  describe('layoutArcDashes (aim preview)', () => {
    const pool = (n: number): ArcDash[] => Array.from({ length: n }, () => ({ x: 0, y: 0, dirX: 0, dirY: 0, along: 0 }));
    const layout = {
      fraction: SWIPE.PREVIEW_ARC_FRACTION,
      spacing: SWIPE.PREVIEW_DASH_LENGTH + SWIPE.PREVIEW_DASH_GAP,
      startOffset: SWIPE.PREVIEW_START_OFFSET,
      phase: 0,
      samples: SWIPE.PREVIEW_ARC_SAMPLES,
    };

    it('places evenly spaced dashes tangent to the arc, starting clear of the monster', () => {
      const v = launchVelocity({ angle: 25, power: 0.7 });
      const out = pool(SWIPE.PREVIEW_MAX_DASHES);
      const count = layoutArcDashes(v, layout, out);
      expect(count).toBeGreaterThan(3);
      const first = out[0]!;
      expect(Math.hypot(first.x, first.y)).toBeCloseTo(SWIPE.PREVIEW_START_OFFSET, 1);
      // A right-leaning launch heads up and to the right.
      expect(first.dirX).toBeGreaterThan(0);
      expect(first.dirY).toBeGreaterThan(0);
      for (let i = 0; i < count; i++) {
        const d = out[i]!;
        expect(Math.hypot(d.dirX, d.dirY)).toBeCloseTo(1);
        if (i > 0) {
          const prev = out[i - 1]!;
          // Chord ≈ arc spacing (slightly less on the curve); along increases.
          const gap = Math.hypot(d.x - prev.x, d.y - prev.y);
          expect(gap).toBeGreaterThan(layout.spacing * 0.9);
          expect(gap).toBeLessThanOrEqual(layout.spacing + 1e-6);
          expect(d.along).toBeGreaterThan(prev.along);
        }
      }
      expect(out[count - 1]!.along).toBeLessThanOrEqual(1);
    });

    it('fits the strongest (trampoline) launch inside the dash pool', () => {
      const v = launchVelocity({ angle: 0, power: 1 }, PLAYER.BOUNCE_SPEED_MULTIPLIER);
      const big = pool(SWIPE.PREVIEW_MAX_DASHES + 20);
      expect(layoutArcDashes(v, layout, big)).toBeLessThan(SWIPE.PREVIEW_MAX_DASHES);
    });

    it('never writes past the pool', () => {
      const out = pool(2);
      expect(layoutArcDashes(launchVelocity({ angle: 0, power: 1 }), layout, out)).toBe(2);
    });
  });

  it('reach shrinks as the target gets higher and is 0 when unreachable', () => {
    const near = maxHorizontalReach(0.5, 0.8, 50, 0.3);
    const far = maxHorizontalReach(2.5, 0.8, 50, 0.3);
    expect(near).toBeGreaterThan(far);
    expect(maxHorizontalReach(10, 0.8, 50, 0.3)).toBe(0);
  });

  describe('aimFromSwipe (slingshot: launch is opposite the drag)', () => {
    const shortSide = 1000;
    it('treats a full pull straight DOWN as a full-power jump straight up', () => {
      const aim = aimFromSwipe(0, SWIPE.FULL_POWER_FRACTION * shortSide, shortSide);
      expect(aim.valid).toBe(true);
      expect(aim.angle).toBeCloseTo(0);
      expect(aim.power).toBeCloseTo(1);
    });
    it('pulling down-left aims up-right', () => {
      const aim = aimFromSwipe(-100, 100, shortSide);
      expect(aim.valid).toBe(true);
      expect(aim.angle).toBeCloseTo(45);
    });
    it('pulling down-right aims up-left', () => {
      const aim = aimFromSwipe(100, 100, shortSide);
      expect(aim.angle).toBeCloseTo(-45);
    });
    it('ignores taps and cancels upward drags (they would launch downward)', () => {
      expect(aimFromSwipe(1, 1, shortSide).valid).toBe(false);
      expect(aimFromSwipe(0, -300, shortSide).valid).toBe(false);
      expect(aimFromSwipe(100, -300, shortSide).valid).toBe(false);
    });
    it('clamps sideways pulls to the max angle on the opposite side', () => {
      const aim = aimFromSwipe(300, 0, shortSide);
      expect(aim.valid).toBe(true);
      expect(aim.angle).toBeCloseTo(-PLAYER.MAX_LAUNCH_ANGLE);
    });
  });
});
