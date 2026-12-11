import { describe, expect, it } from 'vitest';
import { buildPresentsPile, PRESENT_COLORS } from './presents';

describe('the stolen presents', () => {
  const pile = buildPresentsPile();

  it('is one coloured model, standing on the ground', () => {
    expect(pile.getAttribute('color')).toBeDefined();
    expect(pile.boundingBox?.min.y).toBeGreaterThanOrEqual(-0.01);
    expect(pile.boundingBox?.min.y).toBeLessThan(0.05);
  });

  it('is a heap about as big as the scenes expect it to be (2.2 wide, 1.8 high), centred', () => {
    const box = pile.boundingBox;
    const width = (box?.max.x ?? 0) - (box?.min.x ?? 0);
    expect(width).toBeGreaterThan(1.8);
    expect(width).toBeLessThan(2.6);
    expect(box?.max.y).toBeGreaterThan(1.5);
    expect(box?.max.y).toBeLessThan(2.1);
    expect(Math.abs((box?.min.x ?? 0) + (box?.max.x ?? 0))).toBeLessThan(0.3);
  });

  it('is wrapped in the festive colours, with gold ribbon', () => {
    expect(PRESENT_COLORS.length).toBeGreaterThanOrEqual(5);
    expect(new Set(PRESENT_COLORS).size).toBe(PRESENT_COLORS.length);
    const colors = pile.getAttribute('color');
    const seen = new Set<string>();
    for (let i = 0; i < colors.count; i += 1) {
      seen.add([colors.getX(i), colors.getY(i), colors.getZ(i)].map((c) => c.toFixed(2)).join(','));
    }
    expect(seen.size).toBeGreaterThanOrEqual(6);
  });

  it('stays cheap', () => {
    expect((pile.index?.count ?? 0) / 3).toBeLessThan(1500);
  });
});
