import {
  ACTIVITY_IDS,
  GAME_QUESTION_COUNTS,
  RACE_TRACK_LENGTH,
  raceUnitsPerCorrect,
  TEAM_COUNT,
  type GameId,
} from '@reindeer/shared';
import {
  fitCameraToBox,
  projectedExtent as projectedExtentOf,
  type CameraPlan,
} from '../core/camera-fit';
import type { Vec3 } from '../core/geometry';

export type { CameraPlan };

/**
 * The race track in world units — pure geometry, so the layout is tested without a GPU.
 *
 * The track runs left → right: the start line on the left, the Grinch's lair on the right. The ten lanes climb the hill
 * like the rows of a stadium, lane 0 (team 1) at the back and highest, lane 9 (team 10) at the front, so every reindeer
 * stays in view and the teams read top to bottom in team order — the same order as their name plates on the left.
 */
export const LANE_COUNT = TEAM_COUNT;
export const LANE_SPACING = 1.08;
/** How much higher each lane is than the one in front of it. */
export const LANE_RISE = 0.36;
/** World x of track position 0 (the start line) and of `RACE_TRACK_LENGTH` (the finish line at the lair). */
export const TRACK_START_X = -8.2;
export const TRACK_FINISH_X = 8.2;
/** The track's snowy ground reaches this far beyond both ends. */
export const TRACK_MARGIN = 1.7;
/** World units per track unit. */
export const WORLD_PER_TRACK_UNIT = (TRACK_FINISH_X - TRACK_START_X) / RACE_TRACK_LENGTH;
/**
 * Where a team with every answer right stands at the end of each leg but the last: the gold bands across the track. Game 1
 * (10 + 10 questions, 4 units each): 40 and 80; game 2 (12 + 12, 3.125 units each): 37.5 and 75.
 */
export function checkpointsFor(game: GameId): number[] {
  const counts: Record<string, number> = GAME_QUESTION_COUNTS[game];
  const step = raceUnitsPerCorrect(game);
  const marks: number[] = [];
  let questions = 0;
  for (const activity of ACTIVITY_IDS.slice(0, -1)) {
    questions += counts[activity] ?? 0;
    marks.push(questions * step);
  }
  return marks;
}

/** The checkpoints of game 1. */
export const CHECKPOINTS = checkpointsFor('christmas');

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** World x of a track position (0 … 100). Positions outside the track are clamped onto it. */
export function trackToX(position: number): number {
  return (
    TRACK_START_X +
    (clamp(position, 0, RACE_TRACK_LENGTH) / RACE_TRACK_LENGTH) * (TRACK_FINISH_X - TRACK_START_X)
  );
}

/** Lane 0 is the farthest lane (z smallest), lane `LANE_COUNT - 1` the nearest. */
export function laneZ(lane: number): number {
  return (lane - (LANE_COUNT - 1) / 2) * LANE_SPACING;
}

/** The surface of a lane: the far lanes are the highest. */
export function laneY(lane: number): number {
  return (LANE_COUNT - 1 - lane) * LANE_RISE;
}

/** Where a reindeer of `lane` stands at a track position. */
export function lanePoint(lane: number, position: number): Vec3 {
  return [trackToX(position), laneY(lane), laneZ(lane)];
}

/** What the camera must always show: the start gate to the lair, every lane, and the tops of the antlers. */
const SHOWN_BOX = {
  minX: TRACK_START_X - 1.1,
  maxX: TRACK_FINISH_X + 5.4,
  minZ: laneZ(0) - 0.6,
  maxZ: laneZ(LANE_COUNT - 1) + 0.7,
  minY: -0.3,
  maxY: laneY(0) + 2.9,
} as const;

/** The left part of the race screen kept free of 3D for the name plates, in percent of the width. */
export const PLATES_WIDTH_PERCENT = 13.4;
const PLATES_RESERVED = 0.14;
/** The strip along the bottom kept free of 3D for the caption, as a fraction of the height. */
const CAPTION_RESERVED = 0.085;

const ELEVATION = (36 * Math.PI) / 180;
const FOV = 34;

/** The smallest and largest screen coordinate (−1 … 1) of the shown box seen from `plan`. */
export function projectedExtent(
  plan: CameraPlan,
  aspect: number,
  box: typeof SHOWN_BOX = SHOWN_BOX,
): { minX: number; maxX: number; minY: number; maxY: number } {
  return projectedExtentOf(plan, aspect, box);
}

/**
 * Where to put the camera for a canvas of this shape: as close as possible while the whole track still fits, with the
 * left part of the picture (`reserveLeft`, a fraction of the width) kept free for the team name plates and a strip along
 * the bottom (`reserveBottom`, a fraction of the height) for the caption.
 */
export function fitTrackCamera(
  aspect: number,
  reserveLeft = PLATES_RESERVED,
  margin = 0.03,
  reserveBottom = CAPTION_RESERVED,
): CameraPlan {
  return fitCameraToBox(SHOWN_BOX, aspect, {
    fov: FOV,
    elevation: ELEVATION,
    aimY: 1.5,
    margin,
    reserve: { left: reserveLeft, bottom: reserveBottom },
  });
}

/**
 * Where the ten name plates go on the screen: an even column from the top of the canvas to the bottom, in team order — the
 * same order as the lanes, team 1 at the top. (Plates level with their lanes would be too small to read from the back of a
 * classroom: the lanes are only about 4.5 % of the canvas height apart.) Rows are the vertical middle of each plate and the
 * pitch the distance between two plates, both as percentages of the canvas height (0 = top).
 */
export function plateColumn(
  count: number = LANE_COUNT,
  top = 4,
  bottom = 95,
): { rows: number[]; pitch: number } {
  const pitch = (bottom - top) / count;
  return { rows: Array.from({ length: count }, (_, i) => top + pitch * (i + 0.5)), pitch };
}
