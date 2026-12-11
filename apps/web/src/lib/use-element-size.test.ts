import { describe, expect, it } from 'vitest';
import { aspectOf } from './use-element-size';

describe('aspectOf', () => {
  it('is width over height', () => {
    expect(aspectOf({ width: 1600, height: 800 })).toBe(2);
  });

  it('uses the fallback until the element has been measured', () => {
    expect(aspectOf({ width: 0, height: 0 })).toBeCloseTo(16 / 9);
    expect(aspectOf({ width: 300, height: 0 }, 2.5)).toBe(2.5);
  });
});
