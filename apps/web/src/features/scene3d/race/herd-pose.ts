import { RACE_TRACK_LENGTH } from '@reindeer/shared';
import { gallopForSpeed, standing, strideAt, type ReindeerPose } from '../characters/pose';
import type { LaneInfo } from './lanes';
import { stateAt } from './run-timeline';
import { WORLD_PER_TRACK_UNIT } from './track-layout';

/** What one reindeer is doing `t` seconds into the leg. Pure, so the choreography can be tested. */
export function poseAt(
  lane: LaneInfo,
  racing: boolean,
  t: number,
): { position: number; pose: ReindeerPose } {
  const run = racing
    ? stateAt({ from: lane.from, to: lane.to, lane: lane.lane }, t)
    : { position: lane.to, speed: 0, running: false, done: true };
  const idle = (Number.isFinite(t) ? t : 0) * 1.8 + lane.lane * 0.9;
  const proud =
    racing && run.done && lane.to > 0 && (lane.rank === 1 || lane.to >= RACE_TRACK_LENGTH);
  const cheerClock = (Number.isFinite(t) ? t : 0) * 5.5 + lane.lane;
  return {
    position: run.position,
    pose: standing({
      stride: strideAt((run.position - lane.from) * WORLD_PER_TRACK_UNIT),
      gallop: gallopForSpeed(run.speed),
      head: 0.2 * gallopForSpeed(run.speed),
      idle,
      cheer: proud ? 0.55 + 0.45 * Math.sin(cheerClock) : 0,
      lift: proud ? Math.abs(Math.sin(cheerClock)) * 0.22 : 0,
    }),
  };
}
