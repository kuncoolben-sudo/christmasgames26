import { santaPose, type SantaPose } from '../../characters/santa-pose';
import { gallopForSpeed, standing, strideAt, type ReindeerPose } from '../../characters/pose';
import { progress, type Track, type Vec3 } from '../../../cinematics/track';
import { INTRO_SCRIPT, type IntroShotId } from '../../../cinematics/scripts';
import { at, NOWHERE, type Posed } from '../stage/placement';
import { byShot } from './by-shot';

/**
 * The rally: the ten teams of reindeer gallop in from the west across the open snow south of the village and line up in a
 * shallow arc facing the camera, team 1 on the left, and Santa points the way to the Grinch's mountain. The race-start horn
 * sounds at `GO_AT`: they rear up and cheer.
 */

export const TEAM_COUNT = 10;
/** The line-up: the gap between neighbours, the row's depth, how far its middle bulges towards the camera, and the fan. */
const LINE = { spacing: 1.95, z: 5.2, bulge: 1.4, fan: 0.32 };
/** A reindeer starts its gallop this far (in x) from its place, so they all cover the same ground in the same time. */
const GALLOP_RUN = 25;
const GALLOP_START = 0.25;
const GALLOP_SECONDS = 4.1;
const GALLOP_STAGGER = 0.08;
/** The last stretch of the gallop, in which each reindeer swings round to face the camera. */
const TURN_SECONDS = 1.2;
export const GO_AT = 5.2;
/** The way a reindeer faces when it looks straight at the camera (towards +z), and the way it runs (towards +x). */
const FACING_CAMERA = -Math.PI / 2;
const HALF_ROW = ((TEAM_COUNT - 1) / 2) * LINE.spacing;

/** Where reindeer `index` (0 … 9) stands in the line-up, and the way it faces (at the camera, fanned out a little). */
export function rallySlot(index: number): { position: Vec3; yaw: number } {
  const x = (index - (TEAM_COUNT - 1) / 2) * LINE.spacing;
  const across = x / HALF_ROW;
  return {
    position: [x, 0, LINE.z + LINE.bulge * (1 - across * across)],
    yaw: FACING_CAMERA + LINE.fan * across,
  };
}

const HIDDEN: Posed<ReindeerPose> = { placement: NOWHERE, pose: standing() };

export function rallyReindeer(index: number): Track<Posed<ReindeerPose>> {
  const slot = rallySlot(index);
  const begin = GALLOP_START + index * GALLOP_STAGGER;
  const end = begin + GALLOP_SECONDS;
  const fromX = slot.position[0] - GALLOP_RUN;
  return byShot<IntroShotId, Posed<ReindeerPose>>(INTRO_SCRIPT, HIDDEN, {
    rally: (l) => {
      const u = Math.min(1, Math.max(0, (l - begin) / GALLOP_SECONDS));
      const eased = progress(l, begin, end, 'inOut');
      const x = fromX + GALLOP_RUN * eased;
      const speed = l > begin && l < end ? (GALLOP_RUN * 6 * u * (1 - u)) / GALLOP_SECONDS : 0;
      const arrived = l >= end;
      // Once the horn sounds they rear up and hop, each a little out of step with its neighbour.
      const cheer = progress(l, GO_AT, GO_AT + 0.45, 'out');
      const beat = Math.sin((l - GO_AT) * 5.6 + index * 0.9);
      const hop = arrived ? Math.max(0, beat) * 0.55 * cheer : 0;
      // They run along +x, and swing round to face the camera as they pull up.
      const yaw = slot.yaw * progress(l, end - TURN_SECONDS, end, 'inOut');
      return {
        placement: at([x, 0, slot.position[2]], yaw),
        pose: standing({
          stride: strideAt(x - fromX),
          gallop: gallopForSpeed(speed, 6),
          head: 0.25 * gallopForSpeed(speed, 6) + 0.4 * cheer,
          cheer: arrived ? cheer * (0.55 + 0.45 * Math.max(0, beat)) : 0,
          lift: hop,
          idle: l * 1.8 + index,
          squash: arrived ? 1 - 0.06 * Math.max(0, -beat) * cheer : 1,
        }),
      };
    },
  });
}

export const RALLY_TRACKS: readonly Track<Posed<ReindeerPose>>[] = Array.from(
  { length: TEAM_COUNT },
  (_, index) => rallyReindeer(index),
);

/** Santa at the right end of the line, one arm out towards the Grinch's mountain (to the right, out of the picture). */
export const SANTA_RALLY_SPOT: Vec3 = [12.4, 0, 5.4];
const POINT_AT = 1.6;

export function rallySanta(l: number): Posed<SantaPose> {
  const point = progress(l, POINT_AT, POINT_AT + 0.8, 'back');
  const cheer = progress(l, GO_AT, GO_AT + 0.4, 'out');
  return {
    placement: at(SANTA_RALLY_SPOT, Math.PI / 2 - 0.4),
    pose: santaPose({
      idle: l * 1.6,
      mood: 'jolly',
      // The arm on the camera's side (the model's left one, as he faces east) points the way, then punches the air.
      armLeft: [-1.2 * point, -(0.35 * point + 1.8 * cheer + Math.sin(l * 7) * 0.2 * cheer)],
      armRight: [0, 0.2 * point],
      look: -0.15 * point,
      lift: Math.max(0, Math.sin((l - GO_AT) * 6)) * 0.35 * cheer,
    }),
  };
}
