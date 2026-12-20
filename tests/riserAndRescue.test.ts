/**
 * Riser (rubber band, checkpoint pause) and Bubble Rescue sequencing tests.
 */
import { describe, expect, it } from 'vitest';
import { RESCUE, RISER } from '../src/config/tuning';
import { BubbleRescue } from '../src/world/BubbleRescue';
import { Riser, riserBaseSpeed } from '../src/world/Riser';

describe('Riser', () => {
  const base = { playerY: 20, screenBottomY: -100, onCheckpoint: false, loopIndex: 0 };

  it('rises at base speed when far from the player', () => {
    const riser = new Riser(0);
    riser.update({ ...base, dt: 1 });
    expect(riser.y).toBeCloseTo(riserBaseSpeed(0));
  });

  it('eases off near the player (presence, not chase)', () => {
    const riser = new Riser(19.5);
    expect(riser.speedFor({ playerY: 20, onCheckpoint: false, loopIndex: 0 })).toBeLessThan(riserBaseSpeed(0) * 0.5);
  });

  it('pauses while the player stands on a checkpoint', () => {
    const riser = new Riser(0);
    riser.update({ ...base, dt: 5, onCheckpoint: true });
    expect(riser.y).toBe(0);
  });

  it('never lags too far below the screen', () => {
    const riser = new Riser(-500);
    riser.update({ ...base, dt: 0.01, screenBottomY: 10 });
    expect(riser.y).toBeCloseTo(10 - RISER.MAX_LAG_BELOW_SCREEN);
  });

  it('speeds up per loop but stays clamped', () => {
    expect(riserBaseSpeed(1)).toBeGreaterThan(riserBaseSpeed(0));
    expect(riserBaseSpeed(100)).toBe(RISER.MAX_SPEED);
  });

  it('detects touching and resets below a checkpoint', () => {
    const riser = new Riser(5);
    expect(riser.isTouching(5)).toBe(false);
    expect(riser.isTouching(4)).toBe(true);
    riser.resetBelow(40);
    expect(riser.y).toBe(40 - RISER.RESET_GAP);
  });
});

describe('BubbleRescue', () => {
  it('goes inflate → float → pop → done and ends above the checkpoint', () => {
    const rescue = new BubbleRescue('fell', { x: 3, y: 10 }, { x: 0, y: 40 });
    const phases = new Set<string>();
    let phase = rescue.phase;
    for (let t = 0; t < BubbleRescue.duration + 0.1; t += 1 / 120) {
      phase = rescue.update(1 / 120);
      phases.add(phase);
    }
    expect([...phases]).toEqual(['inflate', 'float', 'pop', 'done']);
    expect(phase).toBe('done');
    expect(rescue.position.x).toBeCloseTo(0, 1);
    expect(rescue.position.y).toBeGreaterThan(40);
    expect(BubbleRescue.duration).toBeCloseTo(RESCUE.INFLATE_TIME + RESCUE.FLOAT_TIME + RESCUE.POP_TIME);
  });
});
