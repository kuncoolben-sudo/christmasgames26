import { describe, expect, it } from 'vitest';
import { popSlot } from './pop-slot';

/** The widest a text can be in the scene: "Hit! −10" at the size the pops use is about a fifth of the scene wide. */
const TEXT_WIDTH_PERCENT = 20;

describe('popSlot', () => {
  it('throws consecutive numbers wide apart, so two that are on screen together never overlap', () => {
    for (let index = 0; index < 12; index += 1) {
      const a = popSlot(index);
      const b = popSlot(index + 1);
      expect(Math.abs(a.dx - b.dx)).toBeGreaterThan(TEXT_WIDTH_PERCENT);
    }
  });

  it('keeps the numbers inside the scene, which is wider than the numbers either side of the middle', () => {
    for (let index = 0; index < 12; index += 1) {
      expect(Math.abs(popSlot(index).dx)).toBeLessThanOrEqual(50 - TEXT_WIDTH_PERCENT / 2);
    }
  });

  it('separates the numbers two apart by height too (they rise together while the first still shows)', () => {
    for (let index = 0; index < 12; index += 1) {
      const a = popSlot(index);
      const c = popSlot(index + 2);
      const apartSideways = Math.abs(a.dx - c.dx) > TEXT_WIDTH_PERCENT;
      expect(apartSideways || a.dy !== c.dy).toBe(true);
    }
  });

  it('repeats every few numbers, whatever the index', () => {
    expect(popSlot(9)).toEqual(popSlot(1));
  });
});
