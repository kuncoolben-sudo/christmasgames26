import { santaPose, type SantaPose } from '../../characters/santa-pose';
import { standing, type ReindeerPose } from '../../characters/pose';
import { numberTrack, progress, k, type Track, type Vec3 } from '../../../cinematics/track';
import { INTRO_SCRIPT, type IntroShotId } from '../../../cinematics/scripts';
import type { SleighState } from '../parts/Sleigh';
import { at, ballistic, NOWHERE, toWorld, velocityFor, type Posed } from '../stage/placement';
import { byShot } from './by-shot';
import { add, lerp3 } from './camera';
import { CRASH_SITE } from './world';

/**
 * The sleigh, its four reindeer and Santa in the opening: the flight over the village, the snowball that knocks them out of
 * the sky, the crash, and Santa sitting dazed in the snow. Every function takes the time INSIDE its shot.
 */

/** The flight over the village: left to right, high above the roofs. */
export const FLIGHT_START: Vec3 = [-26, 10.2, -6];
export const FLIGHT_END: Vec3 = [22, 11.2, -6];
const FLIGHT_SECONDS = 8;

/** The sleigh as the Grinch sees it from his ledge: far away and a little lower, still flying towards the right. */
const FAR_START: Vec3 = [-1, 15.5, 1];
const FAR_END: Vec3 = [10.5, 14.5, -0.5];
const FAR_SECONDS = 8;

/** The sleigh in the last seconds before the snowball: still flying right. */
const TRAP_START: Vec3 = [3.2, 11.6, 1];
const TRAP_SPEED = 3.2;
/** When the snowball is let go, when it hits, and when the sleigh reaches the snow. */
export const THROW_AT = 1;
export const HIT_AT = 2.6;
export const CRASH_AT = 5;

export const SLEIGH_WRECK: Vec3 = [CRASH_SITE[0] + 2.4, 0, CRASH_SITE[2] - 1];
const WRECK_YAW = 0.55;

const bob = (l: number, size: number, rate = 2.4) => size * Math.sin(l * rate);

/** Where the sleigh is, in the flight shot. */
export function flightSleigh(l: number): Vec3 {
  const p = lerp3(FLIGHT_START, FLIGHT_END, l / FLIGHT_SECONDS);
  return [p[0], p[1] + bob(l, 0.55), p[2]];
}

function farSleigh(l: number): Vec3 {
  const p = lerp3(FAR_START, FAR_END, l / FAR_SECONDS);
  return [p[0], p[1] + bob(l, 0.3, 1.9), p[2]];
}

function trapSleighFlying(l: number): Vec3 {
  return [TRAP_START[0] + TRAP_SPEED * l, TRAP_START[1] + bob(l, 0.35), TRAP_START[2]];
}

/** Where the sleigh was when the snowball hit it. */
export const HIT_SPOT: Vec3 = trapSleighFlying(HIT_AT);

/** Where the sleigh is at `l` seconds into the snowball shot: flying, then falling, then in its wreck. */
export function trapSleighPosition(l: number): Vec3 {
  if (l < HIT_AT) return trapSleighFlying(l);
  if (l < CRASH_AT) return fallingSleigh(l).position;
  return SLEIGH_WRECK;
}

/** After the hit the sleigh spins off the sky and drops to its wreck in the snow. */
function fallingSleigh(l: number): { position: Vec3; pitch: number; roll: number; yaw: number } {
  const u = progress(l, HIT_AT, CRASH_AT, 'linear');
  const drop = u * u;
  const sideways = progress(l, HIT_AT, CRASH_AT, 'out');
  const position: Vec3 = [
    HIT_SPOT[0] + (SLEIGH_WRECK[0] - HIT_SPOT[0]) * sideways,
    HIT_SPOT[1] + (SLEIGH_WRECK[1] - HIT_SPOT[1]) * drop,
    HIT_SPOT[2] + (SLEIGH_WRECK[2] - HIT_SPOT[2]) * sideways,
  ];
  return {
    position,
    pitch: -u * 5.2 + 0.1,
    roll: Math.sin(u * 9) * 0.5 * (1 - u * 0.5),
    yaw: u * (WRECK_YAW + 0.6),
  };
}

/** The wreck, listing on its broken runner. */
const wreckPlacement = () => ({ ...at(SLEIGH_WRECK, WRECK_YAW), pitch: 0.12, roll: 0.34 });

export const SLEIGH_TRACK: Track<SleighState> = byShot<IntroShotId, SleighState>(
  INTRO_SCRIPT,
  { placement: NOWHERE, broken: false },
  {
    sleigh: (l) => {
      const p = flightSleigh(l);
      return {
        placement: {
          ...at(p, 0),
          pitch: Math.sin(l * 2.4 + 0.8) * 0.06,
          roll: Math.sin(l * 1.7) * 0.05,
        },
        broken: false,
      };
    },
    watcher: (l) => ({ placement: { ...at(farSleigh(l), 0), pitch: 0.03 }, broken: false }),
    trap: (l) => {
      if (l < HIT_AT) {
        const p = trapSleighFlying(l);
        return { placement: { ...at(p, 0), pitch: 0.04 }, broken: false };
      }
      if (l < CRASH_AT) {
        const fall = fallingSleigh(l);
        return {
          placement: { ...at(fall.position, fall.yaw), pitch: fall.pitch, roll: fall.roll },
          broken: l > HIT_AT + 0.15,
        };
      }
      return { placement: wreckPlacement(), broken: true };
    },
    sack: () => ({ placement: wreckPlacement(), broken: true }),
    'sad-santa': () => ({ placement: wreckPlacement(), broken: true }),
  },
);

/** The sleigh's path, in film time, for the sparkle trail behind it; and whether it is flying (and so leaving a trail). */
const sleighHeading = byShot<IntroShotId, Vec3>(INTRO_SCRIPT, FLIGHT_START, {
  sleigh: flightSleigh,
  watcher: farSleigh,
  trap: (l) => (l < HIT_AT ? trapSleighFlying(l) : fallingSleigh(l).position),
});
export const SLEIGH_PATH: Track<Vec3> = sleighHeading;
export const TRAIL_ACTIVE: Track<boolean> = byShot<IntroShotId, boolean>(INTRO_SCRIPT, false, {
  sleigh: () => true,
  watcher: () => true,
  trap: (l) => l < HIT_AT + 0.4,
});

/** Where each of the four reindeer pulls, relative to the sleigh: two pairs ahead of it. */
const HARNESS: readonly Vec3[] = [
  [4.3, 0.45, -0.95],
  [4.3, 0.45, 0.95],
  [7.3, 0.55, -0.95],
  [7.3, 0.55, 0.95],
];

/** Where each reindeer goes when it is freed: up and away in its own direction. */
const ESCAPE: readonly Vec3[] = [
  [-3, 5, -6],
  [-1, 6, 8],
  [5, 7, -9],
  [6, 6, 10],
];

const HIDDEN_REINDEER: Posed<ReindeerPose> = { placement: NOWHERE, pose: standing() };

function reindeerFlying(l: number, index: number, sleigh: Vec3, pitch = 0): Posed<ReindeerPose> {
  const harness = HARNESS[index] ?? [4, 0, 0];
  const flap = bob(l, 0.16, 3.1 + index * 0.4);
  return {
    placement: { ...at(add(sleigh, [harness[0], harness[1] + flap, harness[2]]), 0), pitch },
    pose: standing({ stride: l * 9 + index * 1.7, gallop: 1, head: 0.3, idle: l }),
  };
}

export function flyerTrack(index: number): Track<Posed<ReindeerPose>> {
  return byShot<IntroShotId, Posed<ReindeerPose>>(INTRO_SCRIPT, HIDDEN_REINDEER, {
    sleigh: (l) => reindeerFlying(l, index, flightSleigh(l)),
    watcher: (l) => reindeerFlying(l, index, farSleigh(l)),
    trap: (l) => {
      if (l < HIT_AT) return reindeerFlying(l, index, trapSleighFlying(l));
      // Freed by the blow, each reindeer bolts off in its own direction, scrabbling in the air.
      const age = l - HIT_AT;
      const u = progress(age, 0, 2.4, 'in');
      if (u >= 1) return HIDDEN_REINDEER;
      const harness = HARNESS[index] ?? [4, 0, 0];
      const start = add(HIT_SPOT, harness);
      const away = ESCAPE[index] ?? [0, 5, 0];
      const position = add(start, [away[0] * u * 2.6, away[1] * u * 1.8, away[2] * u * 2.6]);
      return {
        placement: { ...at(position, Math.atan2(-away[2], away[0] + 6)), pitch: -0.5 * u },
        pose: standing({ stride: l * 14 + index * 2, gallop: 1, head: 0.8, idle: l }),
      };
    },
  });
}

const SANTA_SCALE = 0.82;
/** The seat in the sleigh, in the sleigh's own frame. */
const SEAT: Vec3 = [-0.45, 0.78, 0];
const SANTA_LANDING: Vec3 = [CRASH_SITE[0] - 3.4, 0, CRASH_SITE[2] + 3.2];
/** Santa's turn to face the camera that looks at the crash from the village side. */
const SANTA_FACES_VILLAGE = -0.7;

const HIDDEN_SANTA: Posed<SantaPose> = { placement: NOWHERE, pose: santaPose() };

function santaSeated(
  l: number,
  sleigh: Vec3,
  sleighPitch: number,
  wave: boolean,
): Posed<SantaPose> {
  const seat = toWorld(sleigh, 0, SEAT);
  return {
    placement: { ...at(seat, Math.PI / 2, SANTA_SCALE), pitch: sleighPitch },
    pose: santaPose({
      sit: 1,
      idle: l * 1.5,
      armRight: wave ? [-0.3, 2.3 + Math.sin(l * 6) * 0.35] : [-0.5, 0.2],
      armLeft: [-0.9, 0.2],
      look: 0.1,
    }),
  };
}

/** Santa thrown out of the sleigh: up, over, landing in the snow, bouncing, then sitting up dazed. */
function santaThrown(l: number): Posed<SantaPose> {
  const g = 9.8;
  const velocity = velocityFor(
    [HIT_SPOT[0] - 0.5, HIT_SPOT[1] + 1, HIT_SPOT[2]],
    SANTA_LANDING,
    g,
    2.3,
  );
  const age = l - HIT_AT;
  if (age < 2.3) {
    const position = ballistic([HIT_SPOT[0] - 0.5, HIT_SPOT[1] + 1, HIT_SPOT[2]], velocity, g, age);
    return {
      placement: { ...at(position, Math.PI / 2 + age * 1.6, SANTA_SCALE), pitch: -age * 5.4 },
      pose: santaPose({ armLeft: [-2.4, 0.6], armRight: [-2.4, 0.6], lift: 0 }),
    };
  }
  // A small bounce, then he settles and sits.
  const settle = age - 2.3;
  const hop = Math.max(0, Math.sin(settle * 7)) * 0.9 * Math.exp(-settle * 3.2);
  return {
    placement: at(SANTA_LANDING, SANTA_FACES_VILLAGE, 1),
    pose: santaPose({
      lift: hop,
      sit: progress(settle, 0.5, 1.4, 'inOut'),
      slump: progress(settle, 0.7, 1.8, 'inOut') * 0.6,
      mood: 'sad',
      idle: l * 1.3,
    }),
  };
}

function santaDazed(l: number, slump: number, nod: number): Posed<SantaPose> {
  return {
    placement: at(SANTA_LANDING, SANTA_FACES_VILLAGE, 1),
    pose: santaPose({
      sit: 1,
      slump,
      nod,
      mood: 'sad',
      idle: l * 1.1,
      armLeft: [-0.3, 0.1],
      armRight: [-0.3, 0.1],
      look: Math.sin(l * 0.45) * 0.18,
    }),
  };
}

export const SANTA_SPOT = SANTA_LANDING;

/** The weeping Santa's sobs: his shoulders shake a little. */
const sob = numberTrack([k(0, 0), k(1, 1), k(2, 0)], 'inOut');

/** What Santa does in each shot he is in (the rally adds its own, in `intro-rally.ts`). */
export const SANTA_SEGMENTS: Partial<Record<IntroShotId, (local: number) => Posed<SantaPose>>> = {
  sleigh: (l) => santaSeated(l, flightSleigh(l), Math.sin(l * 2.4 + 0.8) * 0.06, true),
  watcher: (l) => santaSeated(l, farSleigh(l), 0.03, true),
  trap: (l) => {
    if (l < HIT_AT) return santaSeated(l, trapSleighFlying(l), 0.04, l > 0.4);
    return santaThrown(l);
  },
  sack: (l) => santaDazed(l, 0.5 + 0.2 * Math.sin(l * 1.1), 0.1 * Math.sin(l * 0.9)),
  'sad-santa': (l) => santaDazed(l, 0.85 + 0.1 * sob(l % 2), 0.28 + 0.06 * Math.sin(l * 5)),
};

export { HIDDEN_SANTA };
