import { describe, expect, it } from 'vitest';
import { seeded } from './random';

describe('seeded', () => {
  it('gives the same sequence for the same seed, so the snow and the stars look the same on every load', () => {
    const a = seeded(7);
    const b = seeded(7);
    expect(Array.from({ length: 20 }, a)).toEqual(Array.from({ length: 20 }, b));
  });

  it('gives different sequences for different seeds', () => {
    expect(Array.from({ length: 5 }, seeded(1))).not.toEqual(Array.from({ length: 5 }, seeded(2)));
  });

  it('stays in [0, 1) and spreads over the range', () => {
    const next = seeded(99);
    const values = Array.from({ length: 2000 }, next);
    expect(Math.min(...values)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...values)).toBeLessThan(1);
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
    expect(mean).toBeGreaterThan(0.45);
    expect(mean).toBeLessThan(0.55);
    // No bucket of tenths is empty.
    const buckets = new Set(values.map((value) => Math.floor(value * 10)));
    expect(buckets.size).toBe(10);
  });
});
