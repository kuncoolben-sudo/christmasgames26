import type { Vec3 } from '../core/geometry';
import { LANE_SPACING, laneY, laneZ } from './track-layout';

/**
 * The hillside behind the race track: it rises behind the highest lane, so the lanes look like the rows of a stadium.
 * Both games build their backdrop on it (game 1: snow and pines; game 2: the block town).
 */

/** The hillside rises behind the highest lane at this angle. */
export const SLOPE = (27 * Math.PI) / 180;
const SLOPE_START = { y: laneY(0), z: laneZ(0) - LANE_SPACING / 2 - 0.05 } as const;
const SLOPE_LENGTH = 70;
/** Thick enough that the face of the hillside reaches the ground in front of it: a wall behind the top lane. */
const SLOPE_THICKNESS = 10;
export const GROUND_Y = -0.62;

/** Height of the hillside at a depth `z` (behind the track `z` is smaller). */
export function slopeY(z: number): number {
  return SLOPE_START.y + Math.max(0, SLOPE_START.z - z) * Math.tan(SLOPE);
}

/** The box that makes the hillside: where its middle is, how it is tilted and how big it is. */
export function hillsideBox(): { position: Vec3; tilt: number; size: Vec3 } {
  return {
    position: [
      0,
      SLOPE_START.y +
        (Math.sin(SLOPE) * SLOPE_LENGTH) / 2 -
        (Math.cos(SLOPE) * SLOPE_THICKNESS) / 2,
      SLOPE_START.z -
        (Math.cos(SLOPE) * SLOPE_LENGTH) / 2 -
        (Math.sin(SLOPE) * SLOPE_THICKNESS) / 2,
    ],
    tilt: SLOPE,
    size: [110, SLOPE_THICKNESS, SLOPE_LENGTH],
  };
}
