import { gloomyPose, type GloomyPose } from '../../characters/gloomy-pose';
import { gallopForSpeed, standing, strideAt, type ReindeerPose } from '../../characters/pose';
import type { TockPose } from '../../characters/tock-pose';
import { FROZEN_AT } from '../../scenery/block-town';
import type { ClockState } from '../../scenery/ClockTower';
import type { Burst, SparkState } from '../props/sparks';
import { BURST_POINTS, RISE_SECONDS } from '../props/sparks';
import { at, NOWHERE, type Posed } from '../stage/placement';
import { byShot } from '../choreography/by-shot';
import { add, lerp3, type CameraState } from '../choreography/camera';
import { shotStarts } from '../../../cinematics/script';
import {
  NEW_YEAR_INTRO_SCRIPT,
  NEW_YEAR_RALLY_GO_AT,
  type NewYearIntroShotId,
} from '../../../cinematics/scripts';
import {
  k,
  k3,
  numberTrack,
  progress,
  vec3Track,
  type Track,
  type Vec3,
} from '../../../cinematics/track';
import {
  bump,
  clockState,
  FIREWORK_COLORS,
  FROST_SPARKS,
  frostSpark,
  gloomyCentre,
  gloomyMouth,
  HIDDEN_RACER,
  HIDDEN_TOCK,
  ROCKET_SPARKS,
  rocketSpark,
  skySpark,
  tickingMinutes,
  type GloomySpot,
  type RocketFlight,
} from './ny-common';
import {
  CLOCK_FACE,
  CROWD,
  FACING_CLASS,
  lineSlot,
  TEAM_COUNT,
  TOCK_LINE_SPOT,
  TOWER_DOOR,
  TOWER_TOP,
} from './town';

/**
 * Game 2's opening, as one object: for every actor a function of the film's time, and the camera. The 3D stage reads these
 * every frame; the tests read them to check the story without a GPU (nothing leaves the world, nothing jumps, the action is
 * in the picture). The script (`NEW_YEAR_INTRO_SCRIPT`) says what happens when; this says where.
 */

const SCRIPT = NEW_YEAR_INTRO_SCRIPT;
const START = shotStarts(SCRIPT);
export const startOf = (shot: NewYearIntroShotId): number =>
  START[SCRIPT.shots.findIndex((s) => s.id === shot)] ?? 0;

/** The moments of the story, in seconds into their shot. */
export const BEATS = {
  /** The fireworks over the town before Gloomy comes (rockets leave the ground then). */
  townBursts: [1.6, 4.4],
  towerBurst: 5.2,
  /** The firework that wakes Gloomy's temper. */
  gloomyBurst: 1.8,
  /** When each rocket reaches Gloomy's mouth: the gulps. */
  gulps: [1.4, 3.4, 5.4],
  /** The wind he blows at the clock, and the moment the hands stop. */
  frost: { from: 1.6, to: 3.6 },
  freeze: 3.4,
  /** The clock ticks on before it is frozen. */
  towerTicks: [3, 6.2],
  gloomyTick: 4,
  frozenTick: 2.6,
  /** The lights of the town go out. */
  darkFrom: 0.2,
  darkTo: 1.8,
  go: NEW_YEAR_RALLY_GO_AT,
} as const;

const head = (feet: Vec3, up: number): Vec3 => [feet[0], feet[1] + up, feet[2]];

// --- the fireworks ---------------------------------------------------------------------------------------------------------

/** Every firework of the opening (in film time), in the sky behind the tower. */
export const SKY_BURSTS: readonly Burst[] = [
  { x: -6, y: 11, z: -17, start: startOf('town') + 1.6, color: FIREWORK_COLORS[0], seed: 11 },
  { x: 7, y: 12, z: -19, start: startOf('town') + 1.7, color: FIREWORK_COLORS[1], seed: 12 },
  { x: -11, y: 10, z: -16, start: startOf('town') + 4.4, color: FIREWORK_COLORS[2], seed: 13 },
  { x: 2.5, y: 12.5, z: -18, start: startOf('town') + 4.5, color: FIREWORK_COLORS[4], seed: 14 },
  { x: -4, y: 12.5, z: -14, start: startOf('tower') + 5.2, color: FIREWORK_COLORS[0], seed: 15 },
  { x: 11, y: 10.5, z: -14, start: startOf('gloomy') + 1.8, color: FIREWORK_COLORS[3], seed: 16 },
];

function sky(index: number, time: number, out: SparkState): string {
  return skySpark(SKY_BURSTS, BURST_POINTS, index, time, out);
}

// --- Gloomy --------------------------------------------------------------------------------------------------------------

const arrivePath = vec3Track([k3(0, 26, 4.8, -16), k3(6.5, 9.5, 4.2, -9, 'out')], 'out');
/** When the firework near him bursts (seconds into the shot): he flinches. */
const FLINCH_AT = BEATS.gloomyBurst + RISE_SECONDS;

function swellAfterGulps(l: number): number {
  let puff = 1;
  for (const gulp of BEATS.gulps) puff += 0.12 * progress(l, gulp, gulp + 0.45, 'back');
  return puff;
}
const SWOLLEN = 1 + 0.12 * BEATS.gulps.length;
const gulping = (l: number) => BEATS.gulps.some((gulp) => l > gulp - 0.55 && l < gulp + 0.25);

const swallowRoot = (l: number): Vec3 => [0.5 - (l / 9) * 1.0, 3.8, -1.5];
const frozenRoot = vec3Track([k3(0, 6, 4.6, -3), k3(1.5, 3.4, 4.3, -3.6, 'out')], 'out');
const FROZEN_YAW = -1.2;

/** Where Gloomy is and how he faces, in each shot that has him. */
export const GLOOMY_SPOT: Track<GloomySpot | null> = byShot<NewYearIntroShotId, GloomySpot | null>(
  SCRIPT,
  null,
  {
    gloomy: (l) => ({ root: arrivePath(l), yaw: -0.3 * progress(l, 4, 7) }),
    swallow: (l) => ({ root: swallowRoot(l), yaw: 0 }),
    frozen: (l) => ({ root: frozenRoot(l), yaw: FROZEN_YAW * progress(l, 0.6, 1.6) }),
    dark: (l) => ({ root: [-3 + (l / 8) * 1.5, 5.2, -2.5], yaw: 0.2 }),
    rally: () => ({ root: [10, 6.5, -13], yaw: -0.4 }),
  },
);

const GLOOMY_POSE: Track<GloomyPose> = byShot<NewYearIntroShotId, GloomyPose>(
  SCRIPT,
  gloomyPose(),
  {
    gloomy: (l) => {
      const flinch = bump(l, FLINCH_AT, 0.9);
      return gloomyPose({
        time: l,
        hit: flinch,
        mood: flinch > 0.15 ? 'hit' : 'grumpy',
        rain: 0.7,
      });
    },
    swallow: (l) =>
      gloomyPose({
        time: l,
        mood: gulping(l) ? 'gulp' : 'grumpy',
        rain: 0.5,
        puff: swellAfterGulps(l),
      }),
    frozen: (l) => {
      const blowing = l > BEATS.frost.from - 0.3 && l < BEATS.frost.to;
      return gloomyPose({
        time: l,
        mood: blowing ? 'gulp' : 'grumpy',
        rain: 0.4,
        puff: SWOLLEN - 0.08 * progress(l, BEATS.frost.from, BEATS.frost.to),
      });
    },
    dark: (l) => gloomyPose({ time: l, mood: 'grumpy', rain: 1, puff: SWOLLEN - 0.08 }),
    rally: (l) => gloomyPose({ time: l, mood: 'grumpy', rain: 0.6, puff: SWOLLEN - 0.08 }),
  },
);

const gloomy: Track<Posed<GloomyPose>> = (time) => {
  const spot = GLOOMY_SPOT(time);
  const pose = GLOOMY_POSE(time);
  if (!spot) return { placement: NOWHERE, pose };
  return { placement: at(spot.root, spot.yaw), pose };
};

/** The middle of Gloomy's cloud at a moment of the film (or `null` when he is not in it). */
export function gloomyCentreAt(time: number): Vec3 | null {
  const spot = GLOOMY_SPOT(time);
  return spot ? gloomyCentre(spot, GLOOMY_POSE(time)) : null;
}

// --- the rockets he swallows, and the frost he blows ---------------------------------------------------------------------

/** Where the rockets of each gulp leave the square. */
const LAUNCHES: readonly (readonly Vec3[])[] = [
  [
    [-6.5, 0.3, -2.5],
    [5.5, 0.3, -4],
  ],
  [
    [-2.5, 0.3, -5],
    [8, 0.3, -1],
    [-9.5, 0.3, -6],
  ],
  [
    [3, 0.3, -6.5],
    [-5, 0.3, 0],
    [10.5, 0.3, -5],
  ],
];
const FLIGHT_SECONDS = 1.1;
const swallowStart = startOf('swallow');

/** Every rocket of the swallow shot: each leaves the square and ends in Gloomy's mouth as he gulps. */
export const SWALLOWED: readonly RocketFlight[] = LAUNCHES.flatMap((volley, v) =>
  volley.map((from, r) => {
    const gulp = BEATS.gulps[v] ?? 0;
    const end = gulp + r * 0.08;
    const spot: GloomySpot = { root: swallowRoot(end), yaw: 0 };
    return {
      from,
      to: gloomyMouth(spot, gloomyPose({ time: end, puff: swellAfterGulps(gulp - 0.01) })),
      start: swallowStart + end - FLIGHT_SECONDS,
      end: swallowStart + end,
      color: FIREWORK_COLORS[(v * 3 + r) % FIREWORK_COLORS.length] ?? '#ffd23f',
    };
  }),
);

function rockets(index: number, time: number, out: SparkState): string {
  return rocketSpark(SWALLOWED, index, time, out);
}

const frozenStart = startOf('frozen');
const FROST_WINDOW = { from: frozenStart + BEATS.frost.from, to: frozenStart + BEATS.frost.to };
const FROST_FROM = gloomyMouth(
  { root: frozenRoot(BEATS.frost.from), yaw: FROZEN_YAW },
  gloomyPose({ puff: SWOLLEN }),
);
const FROST_TO: Vec3 = [CLOCK_FACE[0], CLOCK_FACE[1], CLOCK_FACE[2] + 0.3];

function frost(index: number, time: number, out: SparkState): string {
  return frostSpark(FROST_FROM, FROST_TO, FROST_WINDOW, index, time, out);
}

// --- the clock ------------------------------------------------------------------------------------------------------------

const FIVE_TO = FROZEN_AT - 4;
const CLOCK: Track<ClockState> = byShot<NewYearIntroShotId, ClockState>(
  SCRIPT,
  clockState(FROZEN_AT, 0, 1),
  {
    town: () => clockState(FIVE_TO, 1, 0),
    tower: (l) => clockState(tickingMinutes(l, FIVE_TO, BEATS.towerTicks), 1, 0),
    gloomy: (l) => clockState(tickingMinutes(l, FIVE_TO + 2, [BEATS.gloomyTick]), 1, 0),
    swallow: () => clockState(FIVE_TO + 3, 1, 0),
    frozen: (l) =>
      clockState(
        tickingMinutes(l, FIVE_TO + 3, [BEATS.frozenTick]),
        l < BEATS.freeze ? 1 : 0,
        progress(l, BEATS.frost.from + 0.4, BEATS.frost.to + 0.4),
      ),
  },
);

// --- the light -------------------------------------------------------------------------------------------------------------

/** 0 = the town's lights all on … 1 = as dark and blue as the night gets. */
export const DIM: Track<number> = byShot<NewYearIntroShotId, number>(SCRIPT, 0, {
  gloomy: (l) => 0.15 * progress(l, 0, 3),
  swallow: () => 0.2,
  frozen: (l) => 0.2 + 0.1 * progress(l, BEATS.freeze, BEATS.freeze + 1),
  dark: (l) => 0.3 + 0.4 * progress(l, BEATS.darkFrom, BEATS.darkTo),
  rally: () => 0.4,
});

// --- the crowd: the ten teams in the square -------------------------------------------------------------------------------

/** One team waiting in the square, in each shot before the rally. */
export function crowdTeam(index: number): Track<Posed<ReindeerPose>> {
  const spot = CROWD[index] ?? [0, 0, 0];
  const turn = ((index % 3) - 1) * 0.16;
  const beat = (l: number, from: number) => Math.max(0, Math.sin((l - from) * 9 + index * 1.3));
  return byShot<NewYearIntroShotId, Posed<ReindeerPose>>(SCRIPT, HIDDEN_RACER, {
    town: (l) => {
      const cheer = Math.max(
        ...BEATS.townBursts.map((launch) => bump(l, launch + RISE_SECONDS, 1.5)),
      );
      return {
        placement: at(spot, FACING_CLASS + turn),
        pose: standing({
          idle: l * 1.7 + index,
          head: 0.25 + 0.4 * cheer,
          cheer,
          lift: cheer * 0.25 * beat(l, 0),
        }),
      };
    },
    tower: (l) => ({
      placement: at(spot, FACING_CLASS + turn),
      pose: standing({ idle: l * 1.7 + index, head: 0.35 }),
    }),
    gloomy: (l) => ({
      // They turn to look at the cloud coming in from the right.
      placement: at(spot, FACING_CLASS + turn + 0.45 * progress(l, 1, 3)),
      pose: standing({ idle: l * 1.5 + index, head: 0.6 }),
    }),
    swallow: (l) => {
      const startle = Math.max(...BEATS.gulps.map((gulp) => bump(l, gulp, 0.5)));
      return {
        placement: at(spot, FACING_CLASS + turn),
        pose: standing({ idle: l * 1.5 + index, head: 0.85, squash: 1 - 0.08 * startle }),
      };
    },
    frozen: (l) => ({
      placement: at(spot, FACING_CLASS + turn),
      pose: standing({ idle: l * 1.4 + index, head: 0.5 - 0.6 * progress(l, BEATS.freeze, 5) }),
    }),
    dark: (l) => ({
      placement: at(spot, FACING_CLASS + turn),
      pose: standing({ idle: l * 0.9 + index, head: -0.75, squash: 0.94 }),
    }),
  });
}

// --- the rally: the ten teams run in and line up -------------------------------------------------------------------------

const RUN = 22;
const RUN_SECONDS = 3.6;
const TURN_SECONDS = 0.9;

export function rallyTeam(index: number): Track<Posed<ReindeerPose>> {
  const slot = lineSlot(index);
  const fromLeft = slot.position[0] < 0;
  const begin = 0.4 + (index % 5) * 0.14;
  const end = begin + RUN_SECONDS;
  const fromX = slot.position[0] + (fromLeft ? -RUN : RUN);
  // Running right is yaw 0, running left is yaw π; each turns the short way round to face the class.
  const runYaw = fromLeft ? 0 : Math.PI;
  const endYaw = fromLeft ? slot.yaw : slot.yaw + Math.PI * 2;
  return byShot<NewYearIntroShotId, Posed<ReindeerPose>>(SCRIPT, HIDDEN_RACER, {
    rally: (l) => {
      const u = Math.min(1, Math.max(0, (l - begin) / RUN_SECONDS));
      const eased = progress(l, begin, end, 'inOut');
      const x = fromX + (slot.position[0] - fromX) * eased;
      const speed = l > begin && l < end ? (RUN * 6 * u * (1 - u)) / RUN_SECONDS : 0;
      const arrived = l >= end;
      const cheer = progress(l, BEATS.go, BEATS.go + 0.45, 'out');
      const hop = arrived ? Math.max(0, Math.sin((l - BEATS.go) * 5.6 + index * 0.9)) : 0;
      const yaw = runYaw + (endYaw - runYaw) * progress(l, end - TURN_SECONDS, end, 'inOut');
      return {
        placement: at([x, 0, slot.position[2]], yaw),
        pose: standing({
          stride: strideAt(Math.abs(x - fromX)),
          gallop: gallopForSpeed(speed, 6),
          head: 0.2 + 0.4 * cheer,
          cheer: arrived ? cheer * (0.6 + 0.4 * hop) : 0,
          lift: hop * 0.5 * cheer,
          idle: l * 1.8 + index,
        }),
      };
    },
  });
}

// --- Grandpa Tock ----------------------------------------------------------------------------------------------------------

const TOCK_AT_DOOR: Vec3 = [TOWER_DOOR[0], 0, TOWER_DOOR[2] + 0.9];
const TOCK_IN_FRONT: Vec3 = [1.2, 0, 7.4];

function tockPose(
  body: Partial<ReindeerPose>,
  watch: number,
  wave: number,
  time: number,
): TockPose {
  return { body: standing(body), watch, wave, time };
}

const tock: Track<Posed<TockPose>> = byShot<NewYearIntroShotId, Posed<TockPose>>(
  SCRIPT,
  HIDDEN_TOCK,
  {
    town: (l) => ({
      placement: at(TOCK_AT_DOOR, FACING_CLASS),
      pose: tockPose({ idle: l * 1.4, head: 0.2 }, 0, 0, l),
    }),
    tower: (l) => {
      const watch = progress(l, 0.4, 1.4) * (1 - progress(l, 2.8, 3.6));
      return {
        placement: at(TOCK_AT_DOOR, FACING_CLASS),
        pose: tockPose({ idle: l * 1.4, head: 0.85 * progress(l, 3.4, 4.6) }, watch, 0, l),
      };
    },
    gloomy: (l) => ({
      placement: at(TOCK_AT_DOOR, FACING_CLASS + 0.4 * progress(l, 1, 3)),
      pose: tockPose({ idle: l * 1.4, head: 0.7 }, 0, 0, l),
    }),
    swallow: (l) => ({
      placement: at(TOCK_AT_DOOR, FACING_CLASS),
      pose: tockPose({ idle: l * 1.4, head: 0.85 }, 0, 0, l),
    }),
    frozen: (l) => {
      const shock = progress(l, BEATS.freeze, BEATS.freeze + 0.4, 'back');
      return {
        placement: at(TOCK_AT_DOOR, FACING_CLASS),
        pose: tockPose({ idle: l * 1.4, head: 0.6, cheer: 0.55 * shock }, 0, 0, l),
      };
    },
    dark: (l) => ({
      placement: at(TOCK_IN_FRONT, FACING_CLASS - 0.25),
      pose: tockPose({ idle: l * 0.8, head: -0.4, squash: 0.96 }, progress(l, 1.2, 2.4), 0, l),
    }),
    rally: (l) => {
      const cheer = progress(l, BEATS.go, BEATS.go + 0.4, 'out');
      return {
        placement: at(TOCK_LINE_SPOT, FACING_CLASS),
        pose: tockPose(
          {
            idle: l * 1.6,
            head: 0.3,
            cheer,
            lift: cheer * 0.3 * Math.max(0, Math.sin((l - BEATS.go) * 6)),
          },
          0,
          progress(l, 0.2, 0.7) * (1 - progress(l, BEATS.go - 0.6, BEATS.go)),
          l,
        ),
      };
    },
  },
);

// --- the cameras ----------------------------------------------------------------------------------------------------------

const CROWD_MIDDLE: Vec3 = [0, 1.2, 3];

const townPosition = vec3Track([k3(0, -6, 7.5, 26), k3(8, -2, 6, 21)], 'inOut');
const townTarget = vec3Track([k3(0, 0, 3.6, -3), k3(8, 0, 3.3, -4)], 'inOut');
const townFov = numberTrack([k(0, 64), k(8, 58)], 'inOut');

const towerPosition = vec3Track(
  [k3(0, 1.6, 2.1, 0.8), k3(2.6, 1.4, 2.4, 0.2), k3(4.8, 1.2, 5.8, 3.8), k3(8, 0.8, 6.4, 2.2)],
  'inOut',
);
const TOCK_HEAD = head(TOCK_AT_DOOR, 2.3);
const towerTarget = vec3Track(
  [k3(0, ...TOCK_HEAD), k3(2.8, ...TOCK_HEAD), k3(4.8, ...CLOCK_FACE), k3(8, ...CLOCK_FACE)],
  'inOut',
);
const towerFov = numberTrack([k(0, 46), k(2.6, 46), k(4.8, 50), k(8, 40)], 'inOut');

function gloomyCamera(l: number): CameraState {
  const centre = gloomyCentre({ root: arrivePath(l), yaw: 0 }, gloomyPose({ time: l }));
  const u = l / 8;
  return {
    position: [-6 + 3 * u, 3.6 + 0.6 * u, 15 - 2 * u],
    target: lerp3(centre, TOWER_TOP, 0.3),
    hfov: 62 - 6 * u,
  };
}

const swallowPosition = vec3Track([k3(0, 0, 1.6, 15.5), k3(9, -0.6, 1.4, 13.5)], 'inOut');
const swallowFov = numberTrack([k(0, 68), k(9, 62)], 'inOut');
function swallowCamera(l: number): CameraState {
  return { position: swallowPosition(l), target: [0, 4.8, -2], hfov: swallowFov(l) };
}

const frozenPosition = vec3Track([k3(0, 3.2, 6.9, 7.5), k3(8, 2.4, 6.8, 5)], 'inOut');
const frozenFov = numberTrack([k(0, 56), k(8, 48)], 'inOut');
function frozenCamera(l: number): CameraState {
  return { position: frozenPosition(l), target: [1.6, 6.6, -4.6], hfov: frozenFov(l) };
}

const TOCK_FRONT_HEAD = head(TOCK_IN_FRONT, 2.2);
const darkPosition = vec3Track([k3(0, 3.6, 3.2, 15.5), k3(8, 2.8, 2.9, 13.2)], 'inOut');
const darkFov = numberTrack([k(0, 56), k(8, 48)], 'inOut');
function darkCamera(l: number): CameraState {
  return {
    position: darkPosition(l),
    target: add(TOCK_FRONT_HEAD, [0, 0.6, -2]),
    hfov: darkFov(l),
  };
}

const rallyPosition = vec3Track([k3(0, 0, 3.8, 24), k3(12, 0, 3.4, 21)], 'inOut');
const rallyFov = numberTrack([k(0, 64), k(12, 60)], 'inOut');
function rallyCamera(l: number): CameraState {
  return { position: rallyPosition(l), target: [0, 2.6, 0], hfov: rallyFov(l) };
}

const FALLBACK_CAMERA: CameraState = { position: [0, 4, 20], target: [0, 3, 0], hfov: 60 };

export const CAMERA: Track<CameraState> = byShot<NewYearIntroShotId, CameraState>(
  SCRIPT,
  FALLBACK_CAMERA,
  {
    town: (l) => ({ position: townPosition(l), target: townTarget(l), hfov: townFov(l) }),
    tower: (l) => ({ position: towerPosition(l), target: towerTarget(l), hfov: towerFov(l) }),
    gloomy: gloomyCamera,
    swallow: swallowCamera,
    frozen: frozenCamera,
    dark: darkCamera,
    rally: rallyCamera,
  },
);

/** The points each shot must keep in the picture (above the caption plate), for the framing tests. */
export const SUBJECTS: Track<readonly Vec3[]> = byShot<NewYearIntroShotId, readonly Vec3[]>(
  SCRIPT,
  [],
  {
    town: () => [CLOCK_FACE, CROWD_MIDDLE],
    // While the camera tilts up from Grandpa Tock to the clock, neither is held; the clock is, once it arrives.
    tower: (l) => (l < 2.6 ? [TOCK_HEAD] : l > 4.2 ? [CLOCK_FACE] : []),
    gloomy: (l) => {
      const centre = gloomyCentreAt(startOf('gloomy') + l);
      return centre ? [centre] : [];
    },
    swallow: (l) => {
      const centre = gloomyCentreAt(startOf('swallow') + l);
      return centre ? [centre] : [];
    },
    frozen: (l) => {
      const centre = gloomyCentreAt(startOf('frozen') + l);
      return l > 1.2 && centre ? [CLOCK_FACE, centre] : [CLOCK_FACE];
    },
    dark: () => [TOCK_FRONT_HEAD],
    rally: () => [
      head(lineSlot(0).position, 1.4),
      head(lineSlot(TEAM_COUNT - 1).position, 1.4),
      head(TOCK_LINE_SPOT, 2.6),
    ],
  },
);

// --- everything the stage needs -------------------------------------------------------------------------------------------

export const NEW_YEAR_INTRO = {
  camera: CAMERA,
  subjects: SUBJECTS,
  dim: DIM,
  clock: CLOCK,
  crowd: Array.from({ length: TEAM_COUNT }, (_, index) => crowdTeam(index)),
  team: Array.from({ length: TEAM_COUNT }, (_, index) => rallyTeam(index)),
  tock,
  gloomy,
  sky,
  skyCapacity: SKY_BURSTS.length * BURST_POINTS,
  rockets,
  rocketCapacity: SWALLOWED.length * ROCKET_SPARKS,
  frost,
  frostCapacity: FROST_SPARKS,
};
export type NewYearIntroDirection = typeof NEW_YEAR_INTRO;
