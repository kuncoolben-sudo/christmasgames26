import type { BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { details, mergeBlockOutline, mergeBlocks, mirrored, shifted, type Block } from './blocks';

const triangles = (geometry: BufferGeometry) => (geometry.index?.count ?? 0) / 3;

const house: Block[] = [
  { size: [2, 1, 1], color: '#ffe8c2', position: [0, 0.5, 0] },
  { size: [0.4, 0.4, 0.05], color: '#ffd86b', position: [0.5, 0.6, 0.52], detail: true },
];

describe('blocks', () => {
  it('merge into ONE geometry painted with their colours, twelve triangles a block', () => {
    const geometry = mergeBlocks(house);
    expect(Object.keys(geometry.attributes).sort()).toEqual(['color', 'normal', 'position']);
    expect(triangles(geometry)).toBe(24);
    expect(geometry.boundingBox?.max.y).toBeCloseTo(1, 5);
  });

  it('get an outline shell that leaves the details out and grows every other block on each side', () => {
    const shell = mergeBlockOutline(house, 0.05);
    expect(triangles(shell)).toBe(12);
    expect(shell.boundingBox?.min.x).toBeCloseTo(-1.05, 5);
    expect(shell.boundingBox?.max.y).toBeCloseTo(1.05, 5);
    expect(shell.boundingBox?.max.z).toBeCloseTo(0.55, 5);
  });

  it('are moved, marked as details and mirrored without changing the originals', () => {
    const [wall] = house;
    if (!wall) throw new Error('no wall');
    expect(shifted(wall, [1, 2, 3]).position).toEqual([1, 2.5, 3]);
    expect(wall.position).toEqual([0, 0.5, 0]);
    expect(details(house).every((block) => block.detail)).toBe(true);
    expect(house[0]?.detail).toBeUndefined();
    const ears = mirrored((side) => [
      { size: [0.1, 0.1, 0.1], color: '#fff', position: [0, 1, side * 0.4] },
    ]);
    expect(ears.map((block) => block.position?.[2])).toEqual([-0.4, 0.4]);
  });
});
