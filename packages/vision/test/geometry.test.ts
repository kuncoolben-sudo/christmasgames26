import { describe, expect, it } from 'vitest';
import {
  applyHomography,
  isConvexClockwise,
  jacobianAt,
  quadArea,
  singularValues,
  solveHomography,
  symbolHomography,
  type Mat3,
} from '../src/geometry';
import type { Point, Quad } from '../src/types';

const unit: Point[] = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

describe('solveHomography', () => {
  it('maps the four source points exactly onto the four targets', () => {
    const dst: Point[] = [
      { x: 120, y: 80 },
      { x: 410, y: 95 },
      { x: 380, y: 330 },
      { x: 100, y: 300 },
    ];
    const h = solveHomography(unit, dst);
    expect(h).not.toBeNull();
    unit.forEach((p, i) => {
      const q = applyHomography(h as Mat3, p);
      expect(q.x).toBeCloseTo((dst[i] as Point).x, 6);
      expect(q.y).toBeCloseTo((dst[i] as Point).y, 6);
    });
  });

  it('recovers a known projective transform and predicts points that were not used to fit it', () => {
    const truth: Mat3 = [1.2, 0.15, 30, -0.1, 0.9, 12, 0.0004, 0.0002, 1];
    const src: Point[] = [
      { x: 0, y: 0 },
      { x: 210, y: 0 },
      { x: 210, y: 210 },
      { x: 0, y: 210 },
    ];
    const h = solveHomography(
      src,
      src.map((p) => applyHomography(truth, p)),
    ) as Mat3;
    for (const probe of [
      { x: 105, y: 105 },
      { x: -140, y: 60 },
      { x: 300, y: 330 },
    ]) {
      const want = applyHomography(truth, probe);
      const got = applyHomography(h, probe);
      expect(got.x).toBeCloseTo(want.x, 4);
      expect(got.y).toBeCloseTo(want.y, 4);
    }
  });

  it('returns null when three of the points lie on a line', () => {
    const line: Point[] = [
      { x: 0, y: 0 },
      { x: 1, y: 1 },
      { x: 2, y: 2 },
      { x: 5, y: 0 },
    ];
    expect(solveHomography(line, unit)).toBeNull();
  });

  it('refuses a point count other than four', () => {
    expect(() => solveHomography(unit.slice(0, 3), unit.slice(0, 3))).toThrow(RangeError);
  });
});

describe('jacobianAt and singularValues', () => {
  it('matches a numerical derivative of the mapping', () => {
    const h: Mat3 = [1.1, 0.2, 5, -0.15, 0.95, 9, 0.001, 0.0006, 1];
    const at = { x: 40, y: 25 };
    const j = jacobianAt(h, at);
    const e = 1e-4;
    const dx = applyHomography(h, { x: at.x + e, y: at.y });
    const d0 = applyHomography(h, { x: at.x - e, y: at.y });
    const dy = applyHomography(h, { x: at.x, y: at.y + e });
    const d1 = applyHomography(h, { x: at.x, y: at.y - e });
    expect(j.a).toBeCloseTo((dx.x - d0.x) / (2 * e), 4);
    expect(j.c).toBeCloseTo((dx.y - d0.y) / (2 * e), 4);
    expect(j.b).toBeCloseTo((dy.x - d1.x) / (2 * e), 4);
    expect(j.d).toBeCloseTo((dy.y - d1.y) / (2 * e), 4);
  });

  it('gives equal singular values for a rotation with uniform scale, and the stretch factors for a shear-free map', () => {
    const a = (30 * Math.PI) / 180;
    const [big, small] = singularValues({
      a: 3 * Math.cos(a),
      b: -3 * Math.sin(a),
      c: 3 * Math.sin(a),
      d: 3 * Math.cos(a),
    });
    expect(big).toBeCloseTo(3, 9);
    expect(small).toBeCloseTo(3, 9);
    const [s1, s2] = singularValues({ a: 2, b: 0, c: 0, d: 1 });
    expect(s1).toBeCloseTo(2, 9);
    expect(s2).toBeCloseTo(1, 9);
  });
});

describe('quad shape tests', () => {
  const upright: Quad = {
    tl: { x: 10, y: 10 },
    tr: { x: 110, y: 10 },
    br: { x: 110, y: 110 },
    bl: { x: 10, y: 110 },
  };

  it('accepts a convex quad running clockwise on screen', () => {
    expect(isConvexClockwise(upright)).toBe(true);
    expect(quadArea(upright)).toBe(10_000);
  });

  it('rejects a mirror image (counter-clockwise), a bow-tie and a collapsed quad', () => {
    expect(
      isConvexClockwise({ tl: upright.tr, tr: upright.tl, br: upright.bl, bl: upright.br }),
    ).toBe(false);
    expect(isConvexClockwise({ ...upright, br: upright.bl, bl: upright.br })).toBe(false);
    expect(
      isConvexClockwise({ tl: upright.tl, tr: upright.tl, br: upright.tl, bl: upright.tl }),
    ).toBe(false);
  });

  it('maps symbol modules onto the quad corners', () => {
    const h = symbolHomography(upright, 21) as Mat3;
    expect(applyHomography(h, { x: 0, y: 0 }).x).toBeCloseTo(10, 9);
    expect(applyHomography(h, { x: 21, y: 21 }).y).toBeCloseTo(110, 9);
    const mid = applyHomography(h, { x: 10.5, y: 10.5 });
    expect(mid.x).toBeCloseTo(60, 9);
    expect(mid.y).toBeCloseTo(60, 9);
  });
});
