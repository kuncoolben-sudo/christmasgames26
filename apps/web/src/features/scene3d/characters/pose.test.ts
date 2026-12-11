import { describe, expect, it } from 'vitest';
import {
  bodyHeight,
  gallopForSpeed,
  legAngles,
  standing,
  STANDING,
  strideAt,
  STRIDE_LENGTH,
} from './pose';

describe('reindeer pose', () => {
  it('starts standing still, and `standing` only overrides what it is told to', () => {
    expect(standing()).toEqual(STANDING);
    expect(standing({ cheer: 0.5 })).toEqual({ ...STANDING, cheer: 0.5 });
    // A fresh object each time: a scene may change it without touching the shared one.
    expect(standing()).not.toBe(STANDING);
  });

  it('turns the legs once for each stride length run', () => {
    expect(strideAt(0)).toBe(0);
    expect(strideAt(STRIDE_LENGTH)).toBeCloseTo(Math.PI * 2, 9);
    expect(strideAt(STRIDE_LENGTH * 2.5)).toBeCloseTo(Math.PI * 5, 9);
  });

  it('works the legs harder the faster it goes, between standing and flat out', () => {
    expect(gallopForSpeed(0)).toBe(0);
    expect(gallopForSpeed(2.5)).toBeCloseTo(0.5, 9);
    expect(gallopForSpeed(5)).toBe(1);
    expect(gallopForSpeed(50)).toBe(1);
    expect(gallopForSpeed(-2.5)).toBeCloseTo(0.5, 9);
    expect(gallopForSpeed(3, 0)).toBe(0);
  });

  it('swings the diagonal pairs of legs against each other when galloping', () => {
    const legs = legAngles({ stride: Math.PI / 2, gallop: 1, cheer: 0 });
    expect(legs.frontLeft).toBeCloseTo(legs.backRight, 9);
    expect(legs.frontRight).toBeCloseTo(legs.backLeft, 9);
    expect(legs.frontLeft).toBeCloseTo(-legs.frontRight, 9);
    expect(Math.abs(legs.frontLeft)).toBeGreaterThan(0.5);
  });

  it('keeps the legs still when standing, and raises only the front ones when cheering', () => {
    const still = legAngles({ stride: 1.3, gallop: 0, cheer: 0 });
    expect(still).toEqual({ frontLeft: 0, frontRight: 0, backLeft: -0, backRight: 0 });
    const cheering = legAngles({ stride: 1.3, gallop: 0, cheer: 1 });
    expect(cheering.frontLeft).toBeGreaterThan(1);
    expect(cheering.frontRight).toBeGreaterThan(1);
    expect(cheering.backLeft).toBeCloseTo(0, 9);
    expect(cheering.backRight).toBeCloseTo(0, 9);
  });

  it('bobs the body in a gallop, breathes when standing, and adds any jump', () => {
    expect(bodyHeight({ stride: 0, gallop: 0, lift: 0, idle: 0 })).toBe(0);
    const breathing = bodyHeight({ stride: 0, gallop: 0, lift: 0, idle: Math.PI / 2 });
    expect(breathing).toBeGreaterThan(0);
    expect(breathing).toBeLessThan(0.02);
    const galloping = bodyHeight({ stride: Math.PI / 2, gallop: 1, lift: 0, idle: 0 });
    expect(galloping).toBeGreaterThan(0.05);
    expect(bodyHeight({ stride: 0, gallop: 0, lift: 0.4, idle: 0 })).toBeCloseTo(0.4, 9);
  });
});
