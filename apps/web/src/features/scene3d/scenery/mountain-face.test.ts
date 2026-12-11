import { describe, expect, it } from 'vitest';
import { mountainFace, MOUNTAIN_SIDES, type MountainShape } from './mountain-face';

const mountain: MountainShape = { x: 1, z: -14, baseY: -0.7, radius: 6.4, height: 9.4 };

/** The distance of a point from the face's plane, positive outside the mountain. */
function offPlane(point: readonly [number, number, number], face: number): number {
  const apothem = mountain.radius * Math.cos(Math.PI / MOUNTAIN_SIDES);
  const turn = ((face + 0.5) * 2 * Math.PI) / MOUNTAIN_SIDES;
  const slope = apothem / mountain.height;
  const length = Math.hypot(1, slope);
  const normal = [Math.sin(turn) / length, slope / length, Math.cos(turn) / length] as const;
  // A point on the plane: the middle of the face's bottom edge.
  const base = [
    mountain.x + apothem * Math.sin(turn),
    mountain.baseY,
    mountain.z + apothem * Math.cos(turn),
  ] as const;
  return (
    (point[0] - base[0]) * normal[0] +
    (point[1] - base[1]) * normal[1] +
    (point[2] - base[2]) * normal[2]
  );
}

describe('mountainFace', () => {
  it.each([0, 3, 7])('puts the spot on face %i, just outside the surface', (face) => {
    const { position } = mountainFace(mountain, face, 0.8, 0.05);
    expect(offPlane(position, face)).toBeCloseTo(0.05, 6);
  });

  it('with no lift lies exactly on the face', () => {
    expect(offPlane(mountainFace(mountain, 4, 2, 0).position, 4)).toBeCloseTo(0, 6);
  });

  it('faces the way the face looks: face 0 is just right of straight ahead, the last one just left', () => {
    const half = Math.PI / MOUNTAIN_SIDES;
    expect(mountainFace(mountain, 0, 0).turn).toBeCloseTo(half, 6);
    expect(mountainFace(mountain, MOUNTAIN_SIDES - 1, 0).turn).toBeCloseTo(2 * Math.PI - half, 6);
  });

  it('leans back by the slope of the mountain: steeper when it is taller and narrower', () => {
    const wide = mountainFace({ ...mountain, radius: 8 }, 0, 0).lean;
    const narrow = mountainFace({ ...mountain, radius: 4 }, 0, 0).lean;
    expect(wide).toBeGreaterThan(narrow);
    expect(narrow).toBeGreaterThan(0);
    expect(wide).toBeLessThan(Math.PI / 2);
  });

  it('moves in towards the axis as it goes up the mountain', () => {
    const low = mountainFace(mountain, 0, 0.2).position;
    const high = mountainFace(mountain, 0, 3).position;
    const reach = (p: readonly [number, number, number]) =>
      Math.hypot(p[0] - mountain.x, p[2] - mountain.z);
    expect(reach(high)).toBeLessThan(reach(low));
  });
});
