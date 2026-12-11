import { BoxGeometry, CylinderGeometry, SphereGeometry, type BufferGeometry } from 'three';
import { mergeParts, type Part } from '../core/geometry';
import {
  CHECKPOINTS,
  LANE_COUNT,
  LANE_RISE,
  LANE_SPACING,
  laneY,
  laneZ,
  trackToX,
  TRACK_FINISH_X,
  TRACK_MARGIN,
  TRACK_START_X,
} from './track-layout';

/**
 * The painted parts of the track — start line, checkpoints, the finish and the candy-cane posts — merged into one
 * geometry in world coordinates, so the whole decoration is one draw call.
 */

export const TRACK_COLORS = {
  snow: '#f6faff',
  ice: '#d6e8fb',
  cherry: '#d3122f',
  white: '#ffffff',
  gold: '#ffc61a',
  ink: '#1b1f3a',
  holly: '#1a8f46',
} as const;

const stripe = (x: number, width: number, lane: number, color: string): Part => ({
  geometry: new BoxGeometry(width, 0.05, LANE_SPACING * 0.98),
  color,
  position: [x, laneY(lane) + 0.025, laneZ(lane)],
});

/** The start line: a red band with a white band beside it on every lane. */
function startLine(): Part[] {
  return Array.from({ length: LANE_COUNT }, (_, lane) => [
    stripe(TRACK_START_X, 0.2, lane, TRACK_COLORS.cherry),
    stripe(TRACK_START_X + 0.2, 0.12, lane, TRACK_COLORS.white),
  ]).flat();
}

/** Gold bands where a perfect team ends the first and the second leg. */
function checkpoints(): Part[] {
  return CHECKPOINTS.flatMap((position) =>
    Array.from({ length: LANE_COUNT }, (_, lane) =>
      stripe(trackToX(position), 0.14, lane, TRACK_COLORS.gold),
    ),
  );
}

/** The finish: a chequered band, four squares across each lane. */
function finishLine(): Part[] {
  const squares = 4;
  const size = (LANE_SPACING * 0.98) / squares;
  const parts: Part[] = [];
  for (let lane = 0; lane < LANE_COUNT; lane += 1) {
    for (let column = 0; column < 2; column += 1) {
      for (let row = 0; row < squares; row += 1) {
        const dark = (column + row + lane) % 2 === 0;
        parts.push({
          geometry: new BoxGeometry(0.17, 0.05, size),
          color: dark ? TRACK_COLORS.ink : TRACK_COLORS.white,
          position: [
            TRACK_FINISH_X - 0.17 + column * 0.17,
            laneY(lane) + 0.025,
            laneZ(lane) - LANE_SPACING * 0.49 + size * (row + 0.5),
          ],
        });
      }
    }
  }
  return parts;
}

/** A candy-cane post: red and white rings, a gold ball on top and a pennant. */
function post(x: number, y: number, z: number, height = 2.3): Part[] {
  const rings = 8;
  const ringHeight = height / rings;
  const parts: Part[] = Array.from({ length: rings }, (_, i) => ({
    geometry: new CylinderGeometry(0.075, 0.085, ringHeight * 1.02, 10),
    color: i % 2 === 0 ? TRACK_COLORS.cherry : TRACK_COLORS.white,
    position: [x, y + ringHeight * (i + 0.5), z],
  }));
  parts.push({
    geometry: new SphereGeometry(0.13, 10, 8),
    color: TRACK_COLORS.gold,
    position: [x, y + height + 0.08, z],
  });
  return parts;
}

/** Posts at both ends of the start line, each checkpoint and the finish line: at the back and at the front. */
function posts(): Part[] {
  const xs = [TRACK_START_X, ...CHECKPOINTS.map(trackToX), TRACK_FINISH_X];
  const back = LANE_COUNT - 1;
  return xs.flatMap((x) => [
    ...post(x, laneY(0), laneZ(0) - LANE_SPACING * 0.5),
    ...post(x, laneY(back), laneZ(back) + LANE_SPACING * 0.5),
  ]);
}

export function buildTrackMarkings(): BufferGeometry {
  return mergeParts([...startLine(), ...checkpoints(), ...finishLine(), ...posts()]);
}

/** The lanes themselves: one snow-white and one ice-blue slab after another, each a step higher than the one in front. */
export function buildLaneSlabs(): BufferGeometry {
  const length = TRACK_FINISH_X - TRACK_START_X + TRACK_MARGIN * 2;
  const thickness = LANE_RISE + 0.7;
  return mergeParts(
    Array.from({ length: LANE_COUNT }, (_, lane): Part => ({
      geometry: new BoxGeometry(length, thickness, LANE_SPACING),
      color: lane % 2 === 0 ? TRACK_COLORS.snow : TRACK_COLORS.ice,
      position: [(TRACK_START_X + TRACK_FINISH_X) / 2, laneY(lane) - thickness / 2, laneZ(lane)],
    })),
  );
}
