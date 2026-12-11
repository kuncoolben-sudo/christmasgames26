import { santaPose, type SantaPose } from '../../characters/santa-pose';
import { gallopForSpeed, standing, strideAt, type ReindeerPose } from '../../characters/pose';
import { progress, type Track, type Vec3 } from '../../../cinematics/track';
import { INTRO_SCRIPT, type IntroShotId } from '../../../cinematics/scripts';
import { at, NOWHERE, type Posed } from '../stage/placement';
import { byShot } from './by-shot';

/**
 * The rally: the ten teams of reindeer gallop in from the village and line up in an arc facing the Grinch's mountain, and
 * Santa points the way. The race-start horn sounds at `GO_AT`: they rear up and cheer.
 */

export const TEAM_COUNT = 10;
/** The arc the reindeer line up on: its centre, its radius and the angle between neighbours. */
const ARC = { centre: [-9, 0, 0] as Vec3, radius: 13.5, step: 0.102 };
/** Where each gallop begins (far to the left, in the snow of the village). */
const GALLOP_FROM_X = -22;
const GALLOP_START = 0.25;
const GALLOP_SECONDS = 4.1;
const GALLOP_STAGGER = 0.08;
export const GO_AT = 5.2;

/** Where reindeer `index` (0 … 9) stands in the line-up, and the way it faces (towards the mountain, fanned out). */
export function rallySlot(index: number): { position: Vec3; yaw: number } {
  const angle = (index - (TEAM_COUNT - 1) / 2) * ARC.step;
  return {
    position: [
      ARC.centre[0] + Math.cos(angle) * ARC.radius,
      0,
      ARC.centre[2] + Math.sin(angle) * ARC.radius,
    ],
    yaw: -angle,
  };
}

const HIDDEN: Posed<ReindeerPose> = { placement: NOWHERE, pose: standing() };

export function rallyReindeer(index: number): Track<Posed<ReindeerPose>> {
  const slot = rallySlot(index);
  const begin = GALLOP_START + index * GALLOP_STAGGER;
  const end = begin + GALLOP_SECONDS;
  const run = slot.position[0] - GALLOP_FROM_X;
  return byShot<IntroShotId, Posed<ReindeerPose>>(INTRO_SCRIPT, HIDDEN, {
    rally: (l) => {
      const u = Math.min(1, Math.max(0, (l - begin) / GALLOP_SECONDS));
      const eased = progress(l, begin, end, 'inOut');
      const x = GALLOP_FROM_X + run * eased;
      const speed = l > begin && l < end ? (run * 6 * u * (1 - u)) / GALLOP_SECONDS : 0;
      const arrived = l >= end;
      // Once the horn sounds they rear up and hop, each a little out of step with its neighbour.
      const cheer = progress(l, GO_AT, GO_AT + 0.45, 'out');
      const beat = Math.sin((l - GO_AT) * 5.6 + index * 0.9);
      const hop = arrived ? Math.max(0, beat) * 0.55 * cheer : 0;
      const yaw = arrived ? slot.yaw : slot.yaw * eased;
      return {
        placement: at([x, 0, slot.position[2]], yaw),
        pose: standing({
          stride: strideAt(x - GALLOP_FROM_X),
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

/** Santa on the left of the line, one arm out towards the Grinch's mountain. */
export const SANTA_RALLY_SPOT: Vec3 = [1.6, 0, -8.8];
const POINT_AT = 1.6;

export function rallySanta(l: number): Posed<SantaPose> {
  const point = progress(l, POINT_AT, POINT_AT + 0.8, 'back');
  const cheer = progress(l, GO_AT, GO_AT + 0.4, 'out');
  return {
    placement: at(SANTA_RALLY_SPOT, Math.PI / 2 - 0.25),
    pose: santaPose({
      idle: l * 1.6,
      mood: 'jolly',
      armRight: [-1.2 * point, 0.35 * point + 1.8 * cheer + Math.sin(l * 7) * 0.2 * cheer],
      armLeft: [0, 0.2 * point],
      look: -0.15 * point,
      lift: Math.max(0, Math.sin((l - GO_AT) * 6)) * 0.35 * cheer,
    }),
  };
}
