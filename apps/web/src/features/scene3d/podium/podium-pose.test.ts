import { describe, expect, it } from 'vitest';
import { cheerPose, proudPose } from './podium-pose';

describe('cheerPose', () => {
  it('never sinks below the ground or leaves the pose limits', () => {
    for (let index = 0; index < 10; index += 1) {
      for (let step = 0; step < 200; step += 1) {
        for (const winner of [true, false]) {
          const pose = cheerPose(index, step * 0.05, winner);
          expect(pose.lift).toBeGreaterThanOrEqual(0);
          expect(pose.cheer).toBeGreaterThanOrEqual(0.3 - 1e-9);
          expect(pose.cheer).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it('lets the winners jump higher than the others', () => {
    const peak = (winner: boolean) =>
      Math.max(...Array.from({ length: 400 }, (_, i) => cheerPose(0, i * 0.01, winner).lift));
    expect(peak(true)).toBeGreaterThan(peak(false));
  });

  it('puts the reindeer out of step with each other', () => {
    expect(cheerPose(0, 1, false).lift).not.toBeCloseTo(cheerPose(3, 1, false).lift, 3);
  });

  it('has one still pose for reduced motion', () => {
    const pose = proudPose();
    expect(pose.lift).toBe(0);
    expect(pose.cheer).toBeGreaterThan(0.5);
  });
});
