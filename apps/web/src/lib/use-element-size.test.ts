import { describe, expect, it } from 'vitest';
import { aspectOf, hasArea } from './use-element-size';

describe('aspectOf', () => {
  it('is width over height', () => {
    expect(aspectOf({ width: 1600, height: 800 })).toBe(2);
  });

  it('uses the fallback until the element has been measured', () => {
    expect(aspectOf({ width: 0, height: 0 })).toBeCloseTo(16 / 9);
    expect(aspectOf({ width: 300, height: 0 }, 2.5)).toBe(2.5);
  });
});

describe('hasArea', () => {
  it('is true for an element that has both a width and a height', () => {
    expect(hasArea({ width: 1920, height: 1080 })).toBe(true);
    expect(hasArea({ width: 0.5, height: 0.5 })).toBe(true);
  });

  it('is false for an element that is not measured yet, hidden, or squeezed flat by its layout', () => {
    expect(hasArea({ width: 0, height: 0 })).toBe(false);
    expect(hasArea({ width: 461, height: 0 })).toBe(false);
    expect(hasArea({ width: 0, height: 270 })).toBe(false);
  });
});
