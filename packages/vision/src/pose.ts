import { QR_MODULES } from '@reindeer/cards/layout';
import {
  isConvexClockwise,
  jacobianAt,
  quadArea,
  singularValues,
  symbolHomography,
  applyHomography,
  type Mat3,
} from './geometry';
import type { Point, Quad } from './types';

export interface Pose {
  /** Degrees clockwise, (-180, 180] — see `@reindeer/shared` cards.ts for what that means for A/B/C/D. */
  angleDeg: number;
  /** Image pixels per QR module at the middle of the symbol. */
  moduleSizePx: number;
  /** 0 = square-on … 1 = edge-on, from the ratio of the two stretch factors of the symbol. */
  skew: number;
  center: Point;
  /** Symbol module position → image position. */
  homography: Mat3;
}

/**
 * Where the card is and how it is turned, from the four corners the decoder reported.
 *
 * The angle is the rotation part of the symbol → image map at the middle of the symbol: the local linearisation
 * (Jacobian) J is split into a rotation and a stretch, and the rotation is `atan2(c − b, a + d)` — the average of how
 * the symbol's "right" axis and its "down" axis are turned. For a card seen square-on that is exactly the angle of
 * its top edge. For a card seen at an angle, perspective bends the two axes by different amounts (a card tilted back
 * and held off to one side shows converging "vertical" lines); using both axes roughly halves the error that using
 * one axis alone would take, and the quarter-turn design makes the rest harmless (docs/CARDS.md, "How tilt affects
 * the reading").
 *
 * Returns null for a quad that cannot be a symbol seen from the front: not convex / not clockwise (a mirror image,
 * or garbage corners), or degenerate.
 */
export function estimatePose(quad: Quad, modules: number = QR_MODULES): Pose | null {
  if (!isConvexClockwise(quad) || quadArea(quad) < 4) return null;
  const homography = symbolHomography(quad, modules);
  if (!homography) return null;
  const middle = { x: modules / 2, y: modules / 2 };
  const jac = jacobianAt(homography, middle);
  const [big, small] = singularValues(jac);
  if (!(big > 0) || !Number.isFinite(big)) return null;
  const angleDeg = (Math.atan2(jac.c - jac.b, jac.a + jac.d) * 180) / Math.PI;
  const center = applyHomography(homography, middle);
  return {
    angleDeg,
    moduleSizePx: Math.sqrt(Math.abs(jac.a * jac.d - jac.b * jac.c)),
    skew: 1 - small / big,
    center,
    homography,
  };
}
