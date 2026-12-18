import { BoxGeometry, CylinderGeometry, SphereGeometry, type BufferGeometry } from 'three';
import { mergeParts, type Part } from '../core/geometry';
import {
  CHECKPOINTS,
  checkpointsFor,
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
 * The painted parts of the track — start line, checkpoints, the finish and the posts — merged into one geometry in world
 * coordinates, so the whole decoration is one draw call. Each game paints them its own way (`TrackStyle`).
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

/** How a game paints its track. */
export interface TrackStyle {
  /** The lanes, one colour after the other. */
  slabs: readonly [string, string];
  /** The start line's two bands. */
  start: readonly [string, string];
  /** Where a perfect team ends each leg but the last (track units). */
  checkpoints: readonly number[];
  checkpoint: string;
  /** The chequered finish. */
  finish: readonly [string, string];
  /** The posts' rings, in turn, and the ball on top. */
  posts: readonly [string, string];
  postTop: string;
}

/** Game 1: snow and ice lanes, candy-cane posts. */
export const CHRISTMAS_TRACK: TrackStyle = {
  slabs: [TRACK_COLORS.snow, TRACK_COLORS.ice],
  start: [TRACK_COLORS.cherry, TRACK_COLORS.white],
  checkpoints: CHECKPOINTS,
  checkpoint: TRACK_COLORS.gold,
  finish: [TRACK_COLORS.ink, TRACK_COLORS.white],
  posts: [TRACK_COLORS.cherry, TRACK_COLORS.white],
  postTop: TRACK_COLORS.gold,
};

/** Game 2: a road of pale paving blocks through the town, violet and gold party posts. */
export const NEW_YEAR_TRACK: TrackStyle = {
  slabs: ['#f2eadc', '#e2d5c0'],
  start: ['#7c4dff', TRACK_COLORS.white],
  checkpoints: checkpointsFor('new_year'),
  checkpoint: TRACK_COLORS.gold,
  finish: [TRACK_COLORS.ink, TRACK_COLORS.white],
  posts: ['#7c4dff', TRACK_COLORS.gold],
  postTop: '#ff5fa2',
};

const stripe = (x: number, width: number, lane: number, color: string): Part => ({
  geometry: new BoxGeometry(width, 0.05, LANE_SPACING * 0.98),
  color,
  position: [x, laneY(lane) + 0.025, laneZ(lane)],
});

/** The start line: a coloured band with a white band beside it on every lane. */
function startLine(style: TrackStyle): Part[] {
  return Array.from({ length: LANE_COUNT }, (_, lane) => [
    stripe(TRACK_START_X, 0.2, lane, style.start[0]),
    stripe(TRACK_START_X + 0.2, 0.12, lane, style.start[1]),
  ]).flat();
}

/** Gold bands where a perfect team ends the first and the second leg. */
function checkpoints(style: TrackStyle): Part[] {
  return style.checkpoints.flatMap((position) =>
    Array.from({ length: LANE_COUNT }, (_, lane) =>
      stripe(trackToX(position), 0.14, lane, style.checkpoint),
    ),
  );
}

/** The finish: a chequered band, four squares across each lane. */
function finishLine(style: TrackStyle): Part[] {
  const squares = 4;
  const size = (LANE_SPACING * 0.98) / squares;
  const parts: Part[] = [];
  for (let lane = 0; lane < LANE_COUNT; lane += 1) {
    for (let column = 0; column < 2; column += 1) {
      for (let row = 0; row < squares; row += 1) {
        const dark = (column + row + lane) % 2 === 0;
        parts.push({
          geometry: new BoxGeometry(0.17, 0.05, size),
          color: dark ? style.finish[0] : style.finish[1],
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

/** A post: rings in two colours in turn (game 1: a candy cane) and a ball on top. */
function post(style: TrackStyle, x: number, y: number, z: number, height = 2.3): Part[] {
  const rings = 8;
  const ringHeight = height / rings;
  const parts: Part[] = Array.from({ length: rings }, (_, i) => ({
    geometry: new CylinderGeometry(0.075, 0.085, ringHeight * 1.02, 10),
    color: i % 2 === 0 ? style.posts[0] : style.posts[1],
    position: [x, y + ringHeight * (i + 0.5), z],
  }));
  parts.push({
    geometry: new SphereGeometry(0.13, 10, 8),
    color: style.postTop,
    position: [x, y + height + 0.08, z],
  });
  return parts;
}

/** Posts at both ends of the start line, each checkpoint and the finish line: at the back and at the front. */
function posts(style: TrackStyle): Part[] {
  const xs = [TRACK_START_X, ...style.checkpoints.map(trackToX), TRACK_FINISH_X];
  const back = LANE_COUNT - 1;
  return xs.flatMap((x) => [
    ...post(style, x, laneY(0), laneZ(0) - LANE_SPACING * 0.5),
    ...post(style, x, laneY(back), laneZ(back) + LANE_SPACING * 0.5),
  ]);
}

export function buildTrackMarkings(style: TrackStyle = CHRISTMAS_TRACK): BufferGeometry {
  return mergeParts([
    ...startLine(style),
    ...checkpoints(style),
    ...finishLine(style),
    ...posts(style),
  ]);
}

/** The lanes themselves: one slab after another in the style's two colours, each a step higher than the one in front. */
export function buildLaneSlabs(style: TrackStyle = CHRISTMAS_TRACK): BufferGeometry {
  const length = TRACK_FINISH_X - TRACK_START_X + TRACK_MARGIN * 2;
  const thickness = LANE_RISE + 0.7;
  return mergeParts(
    Array.from({ length: LANE_COUNT }, (_, lane): Part => ({
      geometry: new BoxGeometry(length, thickness, LANE_SPACING),
      color: lane % 2 === 0 ? style.slabs[0] : style.slabs[1],
      position: [(TRACK_START_X + TRACK_FINISH_X) / 2, laneY(lane) - thickness / 2, laneZ(lane)],
    })),
  );
}
