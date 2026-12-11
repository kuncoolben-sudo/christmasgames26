import { describe, expect, it } from 'vitest';
import { joinNames } from './list-text';

describe('joinNames', () => {
  it('says nothing for nobody and the plain name for one', () => {
    expect(joinNames([])).toBe('');
    expect(joinNames(['Rudolph'])).toBe('Rudolph');
  });

  it('joins two and three names with "and"', () => {
    expect(joinNames(['Rudolph', 'Dasher'])).toBe('Rudolph and Dasher');
    expect(joinNames(['Rudolph', 'Dasher', 'Dancer'])).toBe('Rudolph, Dasher and Dancer');
  });

  it('shortens a long list so it still fits on one line', () => {
    expect(joinNames(['A', 'B', 'C', 'D', 'E'])).toBe('A, B and 3 more');
    expect(joinNames(['A', 'B', 'C', 'D'], 4)).toBe('A, B, C and D');
  });
});
