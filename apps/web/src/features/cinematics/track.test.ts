import { describe, expect, it } from 'vitest';
import {
  EASINGS,
  ease,
  k,
  k3,
  numberTrack,
  progress,
  vec3Track,
  within,
  type Easing,
} from './track';

describe('easings', () => {
  const kinds = Object.keys(EASINGS) as Easing[];

  it.each(kinds)('%s starts at 0 and ends at 1', (kind) => {
    expect(ease(kind, 0)).toBeCloseTo(0, 6);
    expect(ease(kind, 1)).toBeCloseTo(1, 6);
  });

  it.each(kinds)('%s stays a finite number everywhere, even outside 0…1', (kind) => {
    for (const u of [-5, -0.01, 0, 0.13, 0.5, 0.87, 1, 1.01, 9]) {
      expect(Number.isFinite(ease(kind, u))).toBe(true);
    }
  });

  it('is clamped: asking beyond the ends gives the ends', () => {
    expect(ease('inOut', -3)).toBe(0);
    expect(ease('inOut', 3)).toBe(1);
  });

  it('starts slowly for in, ends slowly for out, and is symmetric for inOut', () => {
    expect(ease('in', 0.25)).toBeLessThan(0.25);
    expect(ease('out', 0.25)).toBeGreaterThan(0.25);
    expect(ease('inOut', 0.25) + ease('inOut', 0.75)).toBeCloseTo(1, 6);
  });

  it('overshoots for back and rebounds for bounce', () => {
    expect(Math.max(...[0.6, 0.7, 0.8, 0.9].map((u) => ease('back', u)))).toBeGreaterThan(1);
    // The first bounce reaches the ground at 1/2.75 of the way, and the ball is back in the air just after.
    expect(ease('bounce', 1 / 2.75)).toBeCloseTo(1, 2);
    expect(ease('bounce', 1.2 / 2.75)).toBeLessThan(0.95);
  });
});

describe('numberTrack', () => {
  const track = numberTrack([k(0, 10, 'linear'), k(2, 20, 'linear'), k(6, 0, 'linear')]);

  it('holds the first value before the first key and the last value after the last', () => {
    expect(track(-4)).toBe(10);
    expect(track(0)).toBe(10);
    expect(track(6)).toBe(0);
    expect(track(100)).toBe(0);
  });

  it('interpolates between the two keys around the time', () => {
    expect(track(1)).toBeCloseTo(15, 6);
    expect(track(2)).toBeCloseTo(20, 6);
    expect(track(4)).toBeCloseTo(10, 6);
  });

  it('eases a segment with the easing of the key that leaves it, else the default', () => {
    const eased = numberTrack([k(0, 0, 'in'), k(1, 1), k(2, 2)], 'linear');
    expect(eased(0.5)).toBeCloseTo(0.125, 6); // 'in' on the first segment
    expect(eased(1.5)).toBeCloseTo(1.5, 6); // the default (linear) on the second
  });

  it('works with a single key (a constant)', () => {
    const constant = numberTrack([k(3, 7)]);
    expect([constant(0), constant(3), constant(9)]).toEqual([7, 7, 7]);
  });

  it('refuses keys that are missing, unordered, repeated or not numbers', () => {
    expect(() => numberTrack([])).toThrow(/at least one/);
    expect(() => numberTrack([k(2, 0), k(1, 1)])).toThrow(/increasing/);
    expect(() => numberTrack([k(1, 0), k(1, 1)])).toThrow(/increasing/);
    expect(() => numberTrack([k(Number.NaN, 0)])).toThrow(/valid time/);
  });
});

describe('vec3Track', () => {
  const track = vec3Track([k3(0, 0, 0, 0, 'linear'), k3(4, 8, -4, 2)]);

  it('moves each coordinate on its own', () => {
    expect(track(2)).toEqual([4, -2, 1]);
    expect(track(0)).toEqual([0, 0, 0]);
    expect(track(9)).toEqual([8, -4, 2]);
  });
});

describe('progress and within', () => {
  it('say how far along a window the time is', () => {
    expect(progress(0, 1, 3)).toBe(0);
    expect(progress(2, 1, 3, 'linear')).toBeCloseTo(0.5, 6);
    expect(progress(5, 1, 3)).toBe(1);
    expect(within(2, 1, 3)).toBeCloseTo(0.5, 6);
  });

  it('treats an empty window as a switch', () => {
    expect(progress(1.9, 2, 2)).toBe(0);
    expect(progress(2, 2, 2)).toBe(1);
    expect(progress(3, 2, 1)).toBe(1);
  });
});
