import { describe, expect, it } from 'vitest';
import { buildXmasTree, XMAS_TREE_HEIGHT } from './xmas-tree';

describe('the Christmas tree', () => {
  const geometry = buildXmasTree();

  it('is one coloured model, standing on the ground', () => {
    expect(geometry.getAttribute('color')).toBeDefined();
    const box = geometry.boundingBox;
    expect(box?.min.y).toBeGreaterThanOrEqual(-1e-6);
    expect(box?.min.y).toBeLessThan(0.1);
  });

  it('is about as tall as it claims, with its star on top, and centred', () => {
    const box = geometry.boundingBox;
    expect(box?.max.y).toBeGreaterThan(XMAS_TREE_HEIGHT - 0.6);
    expect(box?.max.y).toBeLessThan(XMAS_TREE_HEIGHT + 0.6);
    expect((box?.min.x ?? 0) + (box?.max.x ?? 0)).toBeCloseTo(0, 0);
    expect((box?.min.z ?? 0) + (box?.max.z ?? 0)).toBeCloseTo(0, 0);
  });

  it('stays cheap: a few thousand triangles at most', () => {
    const triangles = (geometry.index?.count ?? geometry.getAttribute('position').count) / 3;
    expect(triangles).toBeGreaterThan(200);
    expect(triangles).toBeLessThan(4000);
  });

  it('looks the same every time it is built', () => {
    const again = buildXmasTree();
    expect(Array.from(again.getAttribute('position').array)).toEqual(
      Array.from(geometry.getAttribute('position').array),
    );
  });
});
