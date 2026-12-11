import type { Posed } from '../stage/placement';
import {
  numberTrack,
  progress,
  vec3Track,
  k,
  k3,
  type Track,
  type Vec3,
} from '../../../cinematics/track';
import { INTRO_SCRIPT, type IntroShotId } from '../../../cinematics/scripts';
import { shotStarts } from '../../../cinematics/script';
import type { SantaPose } from '../../characters/santa-pose';
import { byShot } from './by-shot';
import { add, lerp3, shake, type CameraState } from './camera';
import {
  CATAPULT_TRACK,
  GRINCH_TRACK,
  LOOT_AT,
  PILE_SPOT,
  PILE_TRACK,
  PRESENT_TRACKS,
  runnerAt,
  SACK_AT,
  SACK_TRACK,
  SNOWBALL_TRACK,
  snowballAt,
} from './intro-grinch';
import { RALLY_TRACKS, rallySanta, rallySlot, SANTA_RALLY_SPOT, TEAM_COUNT } from './intro-rally';
import {
  CRASH_AT,
  flightSleigh,
  flyerTrack,
  HIDDEN_SANTA,
  HIT_AT,
  SANTA_SEGMENTS,
  SANTA_SPOT,
  SLEIGH_PATH,
  SLEIGH_TRACK,
  SLEIGH_WRECK,
  THROW_AT,
  trapSleighPosition,
  TRAIL_ACTIVE,
} from './intro-sleigh';
import { CATAPULT_SPOT, CRASH_SITE, LEDGE, TREE_SPOT } from './world';

/**
 * The opening, as one object: for every actor a function of the film's time, and the camera. The 3D stage reads these every
 * frame; the tests read them to check the story without a GPU (nothing leaves the world, nothing jumps, the action is in the
 * picture).
 */

const START = shotStarts(INTRO_SCRIPT);
const startOf = (shot: IntroShotId): number =>
  START[INTRO_SCRIPT.shots.findIndex((s) => s.id === shot)] ?? 0;

/** When the sleigh lands, in film time: the snow puff of the crash begins then. */
export const CRASH_PUFF = {
  origin: [SLEIGH_WRECK[0], 0, SLEIGH_WRECK[2]] as Vec3,
  start: startOf('trap') + CRASH_AT,
};

const head = (feet: Vec3, up = 3.2): Vec3 => [feet[0], feet[1] + up, feet[2]];
/** The catapult's frame, a point in it to keep in the picture. */
const CATAPULT_AT: Vec3 = [CATAPULT_SPOT[0], 2.6, CATAPULT_SPOT[2]];

// --- cameras -----------------------------------------------------------------------------------------------------------

const villageCamera = (() => {
  const position = vec3Track([k3(0, -9, 3.4, 17), k3(8, -2.5, 5.2, 13.2)], 'inOut');
  const target = vec3Track([k3(0, -1, 4.2, TREE_SPOT[2]), k3(8, -1, 4.9, TREE_SPOT[2])], 'inOut');
  const hfov = numberTrack([k(0, 62), k(8, 56)], 'inOut');
  return (l: number): CameraState => ({ position: position(l), target: target(l), hfov: hfov(l) });
})();

function sleighCamera(l: number): CameraState {
  const s = flightSleigh(l);
  const u = l / 8;
  return {
    position: [s[0] + 2.5 + (-6 + 8 * u), 5.6 + 0.8 * u, 15.5],
    target: [s[0] + 3.4, s[1] - 0.6, s[2]],
    hfov: 56,
  };
}

const watcherPosition = vec3Track([k3(0, 11.5, 3.5, 6.5), k3(8, 18.5, 7.6, -2.4)], 'inOut');
const watcherTarget = vec3Track(
  [k3(0, 20.5, 8.4, -5.5), k3(3, 22.5, 9.2, -7.5), k3(8, ...head(LEDGE.feet, 2.9))],
  'inOut',
);
const watcherFov = numberTrack([k(0, 64), k(8, 40)], 'inOut');

function watcherCamera(l: number): CameraState {
  return { position: watcherPosition(l), target: watcherTarget(l), hfov: watcherFov(l) };
}

const trapPosition = vec3Track(
  [
    k3(0, 4.5, 4.4, 19.5),
    k3(1.2, 6.5, 4.8, 17),
    k3(2.6, 8, 6.2, 14.5),
    k3(5, 10.5, 3.6, 12.5),
    k3(8, 9.4, 3.2, 10.6),
  ],
  'inOut',
);
const trapFov = numberTrack([k(0, 72), k(2.6, 62), k(5.2, 56), k(8, 50)], 'inOut');
const CATAPULT_VIEW: Vec3 = [12, 6.2, -2];
const SITE_VIEW: Vec3 = [CRASH_SITE[0] - 0.6, 1.8, CRASH_SITE[2] + 1.4];

function trapCamera(l: number): CameraState {
  const ball = snowballAt(l);
  const sleigh = trapSleighPosition(l);
  // The ball and the sleigh it is aimed at, both in the picture while it flies.
  const pair = ball.visible ? lerp3(ball.position, sleigh, 0.5) : sleigh;
  const toBall = progress(l, 0.95, 1.5, 'inOut');
  const toSleigh = progress(l, 2.5, 3.3, 'inOut');
  const toSite = progress(l, 4.3, 5.3, 'inOut');
  let target = lerp3(CATAPULT_VIEW, pair, toBall);
  target = lerp3(target, sleigh, toSleigh);
  target = lerp3(target, SITE_VIEW, toSite);
  return {
    position: add(trapPosition(l), shake(l, HIT_AT, 0.7, 0.14)),
    target: add(target, shake(l, CRASH_AT, 0.9, 0.2)),
    hfov: trapFov(l),
  };
}

const sackPosition = vec3Track(
  [k3(0, 8, 3.8, 14), k3(2, 10.5, 3.3, 11.5), k3(5.4, 11, 3.4, 11), k3(9, 15.5, 5, 14.5)],
  'inOut',
);
const sackFov = numberTrack([k(0, 62), k(2, 52), k(5.4, 50), k(9, 66)], 'inOut');
const SACK_VIEW: Vec3 = [
  (PILE_SPOT[0] + SACK_AT[0]) / 2 + 0.3,
  2.3,
  (PILE_SPOT[2] + SACK_AT[2]) / 2,
];

function sackCamera(l: number): CameraState {
  const follow = progress(l, 5.5, 7, 'inOut');
  const runner = runnerAt(l).position;
  return {
    position: sackPosition(l),
    target: lerp3(SACK_VIEW, [runner[0], 2.4, runner[2]], follow),
    hfov: sackFov(l),
  };
}

const sadPosition = vec3Track([k3(0, 2.8, 2.5, 11.5), k3(8, 6.2, 1.9, 8.4)], 'inOut');
const sadFov = numberTrack([k(0, 52), k(8, 38)], 'inOut');

function sadCamera(l: number): CameraState {
  return { position: sadPosition(l), target: head(SANTA_SPOT, 1.5), hfov: sadFov(l) };
}

const rallyPosition = vec3Track([k3(0, 27.5, 3.5, 1.2), k3(12, 22.8, 2.9, 0.4)], 'inOut');
const rallyTarget = vec3Track([k3(0, 3.5, 2, -1.2), k3(12, 3.5, 2.4, -1.6)], 'inOut');
const rallyFov = numberTrack([k(0, 62), k(12, 58)], 'inOut');

function rallyCamera(l: number): CameraState {
  return { position: rallyPosition(l), target: rallyTarget(l), hfov: rallyFov(l) };
}

const FALLBACK_CAMERA: CameraState = {
  position: [0, 4, 16],
  target: [0, 4, 0],
  hfov: 60,
};

export const CAMERA: Track<CameraState> = byShot<IntroShotId, CameraState>(
  INTRO_SCRIPT,
  FALLBACK_CAMERA,
  {
    village: villageCamera,
    sleigh: sleighCamera,
    watcher: watcherCamera,
    trap: trapCamera,
    sack: sackCamera,
    'sad-santa': sadCamera,
    rally: rallyCamera,
  },
);

/** The points each shot must keep in the picture (above the caption plate), for the framing tests. */
export const SUBJECTS: Track<readonly Vec3[]> = byShot<IntroShotId, readonly Vec3[]>(
  INTRO_SCRIPT,
  [],
  {
    village: () => [[TREE_SPOT[0], 6, TREE_SPOT[2]]],
    sleigh: (l) => {
      const s = flightSleigh(l);
      return [s, add(s, [7.3, 0.5, 0])];
    },
    watcher: () => [head(LEDGE.feet, 2.2)],
    trap: (l) => {
      // The wide opener shows both the sleigh and the catapult; then the camera follows the ball, the sleigh, the crash.
      if (l < THROW_AT) return [trapSleighPosition(l), CATAPULT_AT];
      const ball = snowballAt(l);
      if (ball.visible && l < HIT_AT) return [trapSleighPosition(l), ball.position];
      return [add(trapSleighPosition(l), [0, 0.6, 0])];
    },
    sack: (l) => [head(l < 6 ? LOOT_AT : runnerAt(l).position, 2.2)],
    'sad-santa': () => [head(SANTA_SPOT, 1.4)],
    rally: () => [
      [rallySlot(0).position[0], 1.4, rallySlot(0).position[2]],
      [rallySlot(TEAM_COUNT - 1).position[0], 1.4, rallySlot(TEAM_COUNT - 1).position[2]],
      head(SANTA_RALLY_SPOT, 1.4),
    ],
  },
);

// --- the light ----------------------------------------------------------------------------------------------------------

/** 0 = the normal night, 1 = as dim and blue as the sad moment gets. */
export const DIM: Track<number> = byShot<IntroShotId, number>(INTRO_SCRIPT, 0, {
  watcher: () => 0.22,
  trap: () => 0.12,
  sack: () => 0.3,
  'sad-santa': (l) => 0.55 * progress(l, 0, 1.6, 'inOut'),
});

/** Every house glows all the way through the opening: it is the cosy Christmas Eve that gets robbed. */
const ALL_LIT = Array.from({ length: 7 }, () => 1);
export const LIT: Track<readonly number[]> = () => ALL_LIT;

// --- everything the stage needs ----------------------------------------------------------------------------------------

const santa: Track<Posed<SantaPose>> = byShot(INTRO_SCRIPT, HIDDEN_SANTA, {
  ...SANTA_SEGMENTS,
  rally: rallySanta,
});

export const INTRO = {
  camera: CAMERA,
  subjects: SUBJECTS,
  dim: DIM,
  lit: LIT,
  sleigh: SLEIGH_TRACK,
  sleighPath: SLEIGH_PATH,
  trailActive: TRAIL_ACTIVE,
  santa,
  flyers: [0, 1, 2, 3].map((index) => flyerTrack(index)),
  grinch: GRINCH_TRACK,
  catapult: CATAPULT_TRACK,
  snowball: SNOWBALL_TRACK,
  pile: PILE_TRACK,
  sack: SACK_TRACK,
  presents: PRESENT_TRACKS,
  team: RALLY_TRACKS,
  crash: CRASH_PUFF,
};
export type IntroDirection = typeof INTRO;
