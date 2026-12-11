import { describe, expect, it } from 'vitest';
import { nameFontSize, PLATE_FILL, plateMetrics } from './plate-size';

describe('plateMetrics', () => {
  it('grows the lettering with the plate', () => {
    expect(plateMetrics(80).name).toBeGreaterThan(plateMetrics(40).name);
    expect(plateMetrics(80).badge).toBeGreaterThan(plateMetrics(40).badge);
  });

  it('never goes below a size that can be read from the back of the room', () => {
    const tiny = plateMetrics(10);
    expect(tiny.name).toBeGreaterThanOrEqual(13);
    expect(tiny.score).toBeGreaterThanOrEqual(15);
  });

  it('stops growing on a huge plate', () => {
    expect(plateMetrics(1000).name).toBe(plateMetrics(500).name);
  });

  it('handles an unmeasured (zero or negative) height', () => {
    expect(plateMetrics(-5).height).toBe(0);
    expect(PLATE_FILL).toBeGreaterThan(0.5);
    expect(PLATE_FILL).toBeLessThan(1);
  });
});

describe('nameFontSize', () => {
  it('keeps the full size for a short name', () => {
    expect(nameFontSize('Rudolph', 30)).toBe(30);
    expect(nameFontSize('  Holly ', 30)).toBe(30);
  });

  it('shrinks a longer name in steps, never growing it back', () => {
    const sizes = ['Rudolph', 'Red Rockets', 'The Merry Reindeer Team', 'x'.repeat(24)].map(
      (name) => nameFontSize(name, 40),
    );
    expect(sizes).toEqual([40, 31, 25, 25]);
    for (let i = 1; i < sizes.length; i += 1) {
      expect(sizes[i]).toBeLessThanOrEqual(sizes[i - 1] ?? 0);
    }
  });

  it('never goes below a size that can be read from the back of the room', () => {
    expect(nameFontSize('A very long team name!!!', 14)).toBe(14);
    expect(nameFontSize('A very long team name!!!', 10)).toBe(14);
  });

  it('counts what a person reads: an emoji or a Thai letter is one, not two', () => {
    expect(nameFontSize('🦌🦌🦌🦌🦌🦌🦌', 30)).toBe(30);
    expect(nameFontSize('ทีมกวางเรนเดียร์', 30)).toBe(19);
  });
});
