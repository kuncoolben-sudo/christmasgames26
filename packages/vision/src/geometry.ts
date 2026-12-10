import type { Point, Quad } from './types';

/** A 3 × 3 projective transform, row-major: `[a b c; d e f; g h i]`. */
export type Mat3 = readonly [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

export function applyHomography(h: Mat3, p: Point): Point {
  const w = h[6] * p.x + h[7] * p.y + h[8];
  return { x: (h[0] * p.x + h[1] * p.y + h[2]) / w, y: (h[3] * p.x + h[4] * p.y + h[5]) / w };
}

/**
 * The projective transform that sends the four `src` points to the four `dst` points (direct linear transform,
 * solved by Gaussian elimination with partial pivoting). Returns null for a degenerate set (collinear points).
 */
export function solveHomography(src: readonly Point[], dst: readonly Point[]): Mat3 | null {
  if (src.length !== 4 || dst.length !== 4)
    throw new RangeError('A homography needs exactly 4 point pairs');
  // 8 unknowns h0…h7 (h8 = 1):  x' = (h0 x + h1 y + h2) / (h6 x + h7 y + 1),  y' = (h3 x + h4 y + h5) / (h6 x + h7 y + 1)
  const a: number[][] = [];
  for (let i = 0; i < 4; i += 1) {
    const s = src[i] as Point;
    const d = dst[i] as Point;
    a.push([s.x, s.y, 1, 0, 0, 0, -d.x * s.x, -d.x * s.y, d.x]);
    a.push([0, 0, 0, s.x, s.y, 1, -d.y * s.x, -d.y * s.y, d.y]);
  }
  for (let col = 0; col < 8; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < 8; row += 1) {
      if (
        Math.abs((a[row] as number[])[col] as number) >
        Math.abs((a[pivot] as number[])[col] as number)
      )
        pivot = row;
    }
    const pivotRow = a[pivot] as number[];
    if (Math.abs(pivotRow[col] as number) < 1e-12) return null;
    [a[col], a[pivot]] = [a[pivot] as number[], a[col] as number[]];
    const current = a[col] as number[];
    for (let row = 0; row < 8; row += 1) {
      if (row === col) continue;
      const target = a[row] as number[];
      const factor = (target[col] as number) / (current[col] as number);
      if (factor === 0) continue;
      for (let k = col; k < 9; k += 1)
        target[k] = (target[k] as number) - factor * (current[k] as number);
    }
  }
  const h = a.map((row, i) => (row[8] as number) / (row[i] as number));
  return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1] as unknown as Mat3;
}

/** Symbol module position → image position, for a symbol whose four corners in the image are `quad` (`modules` per side). */
export function symbolHomography(quad: Quad, modules: number): Mat3 | null {
  return solveHomography(
    [
      { x: 0, y: 0 },
      { x: modules, y: 0 },
      { x: modules, y: modules },
      { x: 0, y: modules },
    ],
    [quad.tl, quad.tr, quad.br, quad.bl],
  );
}

export interface Jacobian2 {
  /** ∂x/∂u, ∂x/∂v, ∂y/∂u, ∂y/∂v of the mapping at one point. */
  a: number;
  b: number;
  c: number;
  d: number;
}

/** Local linearisation of a homography at `p` (what one unit step in the source plane does in the target plane). */
export function jacobianAt(h: Mat3, p: Point): Jacobian2 {
  const w = h[6] * p.x + h[7] * p.y + h[8];
  const x = h[0] * p.x + h[1] * p.y + h[2];
  const y = h[3] * p.x + h[4] * p.y + h[5];
  return {
    a: (h[0] * w - x * h[6]) / (w * w),
    b: (h[1] * w - x * h[7]) / (w * w),
    c: (h[3] * w - y * h[6]) / (w * w),
    d: (h[4] * w - y * h[7]) / (w * w),
  };
}

/** Singular values (largest first) of a 2 × 2 matrix. */
export function singularValues(j: Jacobian2): [number, number] {
  const s1 = j.a * j.a + j.b * j.b + j.c * j.c + j.d * j.d;
  const det = j.a * j.d - j.b * j.c;
  const root = Math.sqrt(Math.max(0, s1 * s1 - 4 * det * det));
  const big = Math.sqrt((s1 + root) / 2);
  const small = big === 0 ? 0 : Math.abs(det) / big;
  return [big, small];
}

export const distance = (p: Point, q: Point): number => Math.hypot(p.x - q.x, p.y - q.y);

/** Signed area (shoelace) of the quad in image pixels; positive for tl→tr→br→bl running clockwise on screen. */
export function quadArea(q: Quad): number {
  const pts = [q.tl, q.tr, q.br, q.bl];
  let sum = 0;
  for (let i = 0; i < 4; i += 1) {
    const p = pts[i] as Point;
    const n = pts[(i + 1) % 4] as Point;
    sum += p.x * n.y - n.x * p.y;
  }
  return sum / 2;
}

/** True when the four corners form a convex quadrilateral in clockwise order (the only shape a real symbol can have). */
export function isConvexClockwise(q: Quad): boolean {
  const pts = [q.tl, q.tr, q.br, q.bl];
  for (let i = 0; i < 4; i += 1) {
    const a = pts[i] as Point;
    const b = pts[(i + 1) % 4] as Point;
    const c = pts[(i + 2) % 4] as Point;
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (!(cross > 0)) return false;
  }
  return true;
}

export const centroid = (q: Quad): Point => ({
  x: (q.tl.x + q.tr.x + q.br.x + q.bl.x) / 4,
  y: (q.tl.y + q.tr.y + q.br.y + q.bl.y) / 4,
});
