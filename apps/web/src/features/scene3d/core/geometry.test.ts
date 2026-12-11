import { BoxGeometry, BufferGeometry, Float32BufferAttribute, SphereGeometry } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mergeParts } from './geometry';

afterEach(() => vi.restoreAllMocks());

describe('mergeParts', () => {
  it('merges the pieces into one geometry, so a whole model is one draw call', () => {
    const merged = mergeParts([
      { geometry: new BoxGeometry(1, 1, 1), color: '#ff0000' },
      { geometry: new BoxGeometry(1, 1, 1), color: '#00ff00', position: [3, 0, 0] },
    ]);
    // A box has 24 vertices and 12 triangles.
    expect(merged.getAttribute('position').count).toBe(48);
    expect((merged.index?.count ?? 0) / 3).toBe(24);
  });

  it('moves, turns and scales each piece into place', () => {
    const merged = mergeParts([
      {
        geometry: new BoxGeometry(1, 1, 1),
        color: '#ffffff',
        position: [10, 0, 0],
        scale: [2, 4, 6],
      },
    ]);
    const box = merged.boundingBox;
    expect(box?.min.x).toBeCloseTo(9, 5);
    expect(box?.max.x).toBeCloseTo(11, 5);
    expect(box?.min.y).toBeCloseTo(-2, 5);
    expect(box?.max.y).toBeCloseTo(2, 5);
    expect(box?.max.z).toBeCloseTo(3, 5);

    const turned = mergeParts([
      { geometry: new BoxGeometry(2, 1, 1), color: '#ffffff', rotation: [0, Math.PI / 2, 0] },
    ]);
    expect(turned.boundingBox?.max.x).toBeCloseTo(0.5, 5);
    expect(turned.boundingBox?.max.z).toBeCloseTo(1, 5);
  });

  it("paints every vertex of a piece in the piece's own colour", () => {
    const merged = mergeParts([
      { geometry: new BoxGeometry(1, 1, 1), color: '#ff0000' },
      { geometry: new SphereGeometry(1, 6, 4), color: '#0000ff' },
    ]);
    const colors = merged.getAttribute('color');
    expect(colors.itemSize).toBe(3);
    expect(colors.count).toBe(merged.getAttribute('position').count);
    // The first vertex belongs to the red box, the last to the blue sphere.
    expect([colors.getX(0), colors.getY(0), colors.getZ(0)]).toEqual([1, 0, 0]);
    const last = colors.count - 1;
    expect([colors.getX(last), colors.getY(last), colors.getZ(last)]).toEqual([0, 0, 1]);
  });

  it('keeps only positions, normals and colours, so pieces of any primitive merge', () => {
    const merged = mergeParts([{ geometry: new SphereGeometry(1, 6, 4), color: '#123456' }]);
    expect(Object.keys(merged.attributes).sort()).toEqual(['color', 'normal', 'position']);
  });

  it('computes the bounds, which the camera framing and the culling use', () => {
    const merged = mergeParts([{ geometry: new BoxGeometry(2, 2, 2), color: '#ffffff' }]);
    expect(merged.boundingBox).not.toBeNull();
    expect(merged.boundingSphere?.radius).toBeGreaterThan(1);
  });

  it('disposes the geometries it is given, which it has copied', () => {
    const geometry = new BoxGeometry(1, 1, 1);
    const dispose = vi.spyOn(geometry, 'dispose');
    mergeParts([{ geometry, color: '#ffffff' }]);
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it('refuses to merge a piece that is not indexed with pieces that are', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const flat = new BufferGeometry();
    flat.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
    flat.setAttribute('normal', new Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
    expect(() =>
      mergeParts([
        { geometry: new BoxGeometry(1, 1, 1), color: '#ffffff' },
        { geometry: flat, color: '#ffffff' },
      ]),
    ).toThrow(/do not share the same attributes/);
  });
});
