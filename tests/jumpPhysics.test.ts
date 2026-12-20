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
  maxHorizontalReach,
  positionAt,
  sampleArc,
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

  it('samples the preview arc as rising points', () => {
    const points = sampleArc(launchVelocity({ angle: 0, power: 0.6 }), SWIPE.PREVIEW_DOTS, SWIPE.PREVIEW_ARC_FRACTION);
    expect(points).toHaveLength(SWIPE.PREVIEW_DOTS);
    expect(points[0]!.y).toBeGreaterThan(0);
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
