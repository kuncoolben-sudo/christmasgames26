import { grinchPose, type GrinchPose } from '../../characters/grinch-pose';
import { CATAPULT_ARM, CATAPULT_PIVOT } from '../props/catapult-geometry';
import { SACK_MOUTH_Y } from '../props/sack-geometry';
import type { CatapultState } from '../parts/Catapult';
import type { SackState } from '../parts/Sack';
import { progress, type Track, type Vec3 } from '../../../cinematics/track';
import { INTRO_SCRIPT, type IntroShotId } from '../../../cinematics/scripts';
import {
  at,
  ballistic,
  NOWHERE,
  toWorld,
  velocityFor,
  type Placement,
  type Posed,
} from '../stage/placement';
import { byShot } from './by-shot';
import { lerp3 } from './camera';
import { CRASH_AT, HIT_AT, HIT_SPOT, SLEIGH_WRECK, THROW_AT } from './intro-sleigh';
import { CATAPULT_SPOT, CAVE_FRONT, CRASH_SITE, LEDGE } from './world';

/**
 * The Grinch's side of the opening: watching from his ledge, the catapult and the snowball, and the looting of the sleigh
 * (the pile of presents, the twelve that fly into the sack, the sack itself). Every function takes the time INSIDE its shot.
 */

const HIDDEN_GRINCH: Posed<GrinchPose> = { placement: NOWHERE, pose: grinchPose() };

// --- the ledge ----------------------------------------------------------------------------------------------------------

/** Where he looks to see the sleigh in the sky (towards the village), and where he looks to grin at the camera. */
const PEER_YAW = -1.2;
const CAMERA_YAW = -0.9;

function ledgeGrinch(l: number): Posed<GrinchPose> {
  const peer = 1 - progress(l, 1.5, 2.5, 'inOut');
  const grin = progress(l, 2.0, 3.0, 'inOut');
  const gloat = progress(l, 3.4, 4.6, 'inOut') * (0.6 + 0.4 * Math.sin(l * 2.6));
  return {
    placement: at(LEDGE.feet, PEER_YAW + (CAMERA_YAW - PEER_YAW) * (1 - peer), 1),
    pose: grinchPose({
      idle: l * 1.5,
      mood: 'scheming',
      lean: 0.3 * peer,
      // The hand over the brow, shading his eyes.
      armLeftX: -1.9 * peer,
      gloat,
      lift: Math.max(0, Math.sin(l * 5.2 - 3.2)) * 0.06 * grin,
    }),
  };
}

// --- the catapult --------------------------------------------------------------------------------------------------------

const CATAPULT_YAW = 0.3;
/** The arm wound back (the bucket low), and flung up and forward. */
const ARM_COCKED = 0.62;
const ARM_FLUNG = -1.15;

function armAngle(l: number): number {
  if (l < THROW_AT) return ARM_COCKED + Math.sin(l * 9) * 0.01;
  const swing = progress(l, THROW_AT, THROW_AT + 0.28, 'in');
  const rebound =
    Math.sin(Math.max(0, l - THROW_AT - 0.28) * 11) * 0.12 * Math.exp(-(l - THROW_AT) * 2.2);
  return ARM_COCKED + (ARM_FLUNG - ARM_COCKED) * swing + (l > THROW_AT + 0.28 ? rebound : 0);
}

function bucketAt(l: number): Vec3 {
  const a = armAngle(l);
  return toWorld(CATAPULT_SPOT, CATAPULT_YAW, [
    CATAPULT_PIVOT.x - CATAPULT_ARM * Math.cos(a),
    CATAPULT_PIVOT.y - CATAPULT_ARM * Math.sin(a) + 0.35,
    0,
  ]);
}

export const CATAPULT_TRACK: Track<CatapultState> = byShot<IntroShotId, CatapultState>(
  INTRO_SCRIPT,
  { placement: NOWHERE, arm: ARM_COCKED },
  {
    trap: (l) => ({ placement: at(CATAPULT_SPOT, CATAPULT_YAW), arm: armAngle(l) }),
  },
);

const SNOWBALL_GRAVITY = 6;
const SNOWBALL_SCALE = 1.25;

/** The snowball at `l` seconds into the snowball shot: in the bucket, flying, bursting on the sleigh, gone. */
export function snowballAt(l: number): Placement {
  if (l < THROW_AT) return at(bucketAt(l), 0, SNOWBALL_SCALE);
  if (l >= HIT_AT) {
    // It bursts on the sleigh: a flash of a ball swelling and gone.
    const burst = progress(l, HIT_AT, HIT_AT + 0.25, 'out');
    if (burst >= 1) return NOWHERE;
    return at(HIT_SPOT, 0, SNOWBALL_SCALE * (1 + burst * 1.8));
  }
  const flightStart = THROW_AT + 0.28;
  // Until the arm lets go, it rides in the bucket.
  if (l < flightStart) return at(bucketAt(l), l * 4, SNOWBALL_SCALE);
  const from = bucketAt(flightStart);
  const velocity = velocityFor(from, HIT_SPOT, SNOWBALL_GRAVITY, HIT_AT - flightStart);
  return at(ballistic(from, velocity, SNOWBALL_GRAVITY, l - flightStart), l * 4, SNOWBALL_SCALE);
}

export const SNOWBALL_TRACK: Track<Placement> = byShot<IntroShotId, Placement>(
  INTRO_SCRIPT,
  NOWHERE,
  { trap: snowballAt },
);

/** The catapult-side Grinch: hauling the lever, then cheering. */
function catapultGrinch(l: number): Posed<GrinchPose> {
  const pull = 1 - progress(l, 0.55, 1.05, 'in');
  const cheer = progress(l, 1.3, 2.0, 'out');
  const spot = toWorld(CATAPULT_SPOT, CATAPULT_YAW, [2.3, 0, 0.5]);
  const hop =
    l > CRASH_AT
      ? Math.max(0, Math.sin((l - CRASH_AT) * 7)) * 0.5 * Math.exp(-(l - CRASH_AT) * 0.7)
      : 0;
  return {
    placement: at(spot, -1.45),
    pose: grinchPose({
      idle: l * 1.7,
      mood: 'scheming',
      lean: 0.25 * pull,
      armLeftX: -1.2 * pull,
      armRightX: -1.2 * pull,
      gloat: cheer * (0.75 + 0.25 * Math.sin(l * 4)),
      lift: hop,
    }),
  };
}

// --- the loot --------------------------------------------------------------------------------------------------------------

/** Where things stand at the crash site, as the camera on the village side sees them. */
export const PILE_SPOT: Vec3 = [CRASH_SITE[0] - 2.8, 0, CRASH_SITE[2] + 0.4];
const SACK_SPOT: Vec3 = [CRASH_SITE[0] + 1.4, 0, CRASH_SITE[2] + 3.2];
const GRINCH_LOOT_SPOT: Vec3 = [CRASH_SITE[0] - 0.8, 0, CRASH_SITE[2] + 2.9];
const LOOT_YAW = -2.3;

/** The three rounds of looting: when each sack rustle starts (its three thumps follow: the presents landing). */
export const ROUND_STARTS = [2, 3.2, 4.4] as const;
const PRESENTS_PER_ROUND = 3;
export const PRESENT_COUNT = ROUND_STARTS.length * PRESENTS_PER_ROUND;
const FLIGHT = 0.7;
const PRESENT_GRAVITY = 16;

/** When present `index` leaves the pile and when it lands in the sack. */
export function presentTimes(index: number): { launch: number; arrive: number } {
  const round = Math.floor(index / PRESENTS_PER_ROUND);
  const within = index % PRESENTS_PER_ROUND;
  // The sack sound's three thumps are the three presents landing.
  const arrive = (ROUND_STARTS[round] ?? 0) + 0.1 + within * 0.4;
  return { launch: arrive - FLIGHT, arrive };
}

const SACK_MOUTH: Vec3 = [SACK_SPOT[0], SACK_MOUTH_Y * 0.9, SACK_SPOT[2]];

/** Where present `index` lies on the snow, waiting (the first six lie around the pile; the rest are inside it). */
function restingSpot(index: number): Vec3 | null {
  if (index >= 6) return null;
  const angle = index * 1.05 + 0.4;
  return [PILE_SPOT[0] + Math.cos(angle) * 1.9, 0, PILE_SPOT[2] + Math.sin(angle) * 1.5];
}

const PRESENT_SIZE = 0.62;

function presentTrack(index: number): Track<Placement> {
  const { launch, arrive } = presentTimes(index);
  const rest = restingSpot(index);
  return byShot<IntroShotId, Placement>(INTRO_SCRIPT, NOWHERE, {
    trap: (l) => {
      // Spilled from the wreck as it lands, tumbling out to where it will lie.
      if (!rest || l < CRASH_AT) return NOWHERE;
      const u = progress(l, CRASH_AT, CRASH_AT + 0.9, 'linear');
      const from: Vec3 = [SLEIGH_WRECK[0], 1.2, SLEIGH_WRECK[2]];
      const velocity = velocityFor(from, rest, 12, 0.9);
      return at(ballistic(from, velocity, 12, u * 0.9), u * 6, PRESENT_SIZE);
    },
    sack: (l) => {
      if (l >= arrive) return NOWHERE;
      if (l < launch) {
        return rest ? at([rest[0], PRESENT_SIZE * 0.5, rest[2]], index, PRESENT_SIZE) : NOWHERE;
      }
      const from: Vec3 = rest
        ? [rest[0], PRESENT_SIZE * 0.5, rest[2]]
        : [PILE_SPOT[0] + Math.cos(index) * 0.5, 1.4, PILE_SPOT[2] + Math.sin(index) * 0.4];
      const velocity = velocityFor(from, SACK_MOUTH, PRESENT_GRAVITY, FLIGHT);
      const age = l - launch;
      return {
        ...at(ballistic(from, velocity, PRESENT_GRAVITY, age), age * 7 + index, PRESENT_SIZE),
        pitch: age * 8,
      };
    },
  });
}

export const PRESENT_TRACKS: readonly Track<Placement>[] = Array.from(
  { length: PRESENT_COUNT },
  (_, index) => presentTrack(index),
);

/** How many presents have left the pile / reached the sack by `l`, smoothed over a short moment. */
function eased(l: number, times: readonly number[], span: number): number {
  return times.reduce((sum, at0) => sum + progress(l, at0, at0 + span, 'out'), 0);
}
const LAUNCHES = Array.from({ length: PRESENT_COUNT }, (_, i) => presentTimes(i).launch);
const ARRIVALS = Array.from({ length: PRESENT_COUNT }, (_, i) => presentTimes(i).arrive);

export const PILE_TRACK: Track<Placement> = byShot<IntroShotId, Placement>(INTRO_SCRIPT, NOWHERE, {
  trap: (l) => {
    // Riding in the sleigh until it lands, then in a heap beside the wreck.
    if (l < CRASH_AT) return NOWHERE;
    const pop = progress(l, CRASH_AT, CRASH_AT + 0.4, 'back');
    return at(PILE_SPOT, 0.3, 1.2 * pop);
  },
  sack: (l) => {
    const left = 1 - eased(l, LAUNCHES, 0.3) / PRESENT_COUNT;
    return left < 0.04 ? NOWHERE : at(PILE_SPOT, 0.3, 1.2 * Math.max(0.2, left));
  },
});

/** The sack: on the snow, filling with presents; then on his back as he runs. */
export const SACK_TRACK: Track<SackState & { wobble?: number }> = byShot<
  IntroShotId,
  SackState & { wobble?: number }
>(
  INTRO_SCRIPT,
  { placement: NOWHERE, fill: 0 },
  {
    sack: (l) => {
      const fill = eased(l, ARRIVALS, 0.25) / PRESENT_COUNT;
      const lastHit = ARRIVALS.filter((time) => time <= l).pop();
      const since = lastHit === undefined ? 9 : l - lastHit;
      const wobble = Math.sin(since * 22) * 0.1 * Math.exp(-since * 6);
      if (l < RUN_AT - 0.5) {
        return { placement: at(SACK_SPOT, 0.4, 1), fill, wobble };
      }
      // Hoisted onto his back for the getaway.
      const hoist = progress(l, RUN_AT - 0.5, RUN_AT, 'inOut');
      const grinch = runnerAt(l);
      const back = toWorld(grinch.position, grinch.yaw, [0.1, 2.3, -0.95]);
      const from = at(SACK_SPOT, 0.4, 1);
      return {
        placement: {
          visible: true,
          position: lerp3(from.position, back, hoist),
          yaw: from.yaw + (grinch.yaw - from.yaw) * hoist,
          scale: 1 - 0.12 * hoist,
          pitch: -0.35 * hoist,
        },
        fill: 1,
        wobble: hoist > 0.99 ? Math.sin(l * 13) * 0.06 : wobble,
      };
    },
  },
);

// --- the run to the loot, and the getaway -----------------------------------------------------------------------------

/** When he shoulders the sack and runs. */
export const RUN_AT = 5.9;
const COMES_IN = 1.4;

/** The way he runs off, and the turn he makes (while hoisting the sack) to face it. */
const RUN_TO: Vec3 = [CAVE_FRONT[0] + 1, 0, CAVE_FRONT[2] + 0.5];
const RUN_YAW = Math.atan2(RUN_TO[0] - GRINCH_LOOT_SPOT[0], RUN_TO[2] - GRINCH_LOOT_SPOT[2]);
/** The turn from looting to running, the short way round. */
const TURN = ((RUN_YAW - LOOT_YAW + Math.PI) % (2 * Math.PI)) - Math.PI;

function runnerAt(l: number): { position: Vec3; yaw: number } {
  if (l < COMES_IN) {
    // Down from the cave, across the snow to the loot: running flat out, slowing to a stop (a quadratic ease-out).
    const left = 1 - Math.min(1, l / COMES_IN);
    const u = 1 - left * left;
    const from: Vec3 = [CAVE_FRONT[0], 0, CAVE_FRONT[2]];
    return {
      position: lerp3(from, GRINCH_LOOT_SPOT, u),
      yaw: Math.atan2(GRINCH_LOOT_SPOT[0] - from[0], GRINCH_LOOT_SPOT[2] - from[2]),
    };
  }
  if (l < RUN_AT) {
    // He swings round towards the way out while he hoists the sack.
    const turn = progress(l, RUN_AT - 0.7, RUN_AT, 'inOut');
    return { position: GRINCH_LOOT_SPOT, yaw: LOOT_YAW + TURN * turn };
  }
  // The getaway: back towards the mountain, a heavy stomp every 0.6 s (the footsteps sound).
  const u = progress(l, RUN_AT, RUN_AT + 3.6, 'in');
  return { position: lerp3(GRINCH_LOOT_SPOT, RUN_TO, u), yaw: LOOT_YAW + TURN };
}

function lootGrinch(l: number): Posed<GrinchPose> {
  const { position, yaw } = runnerAt(l);
  const arriving = l < COMES_IN;
  const looting = l >= COMES_IN && l < RUN_AT;
  const running = l >= RUN_AT;
  // Each present is flung with the right arm.
  let throwArm = 0;
  for (const launch of LAUNCHES) {
    const age = l - (launch + 0.35);
    if (age > -0.2 && age < 0.45)
      throwArm = Math.max(throwArm, Math.sin(((age + 0.2) / 0.65) * Math.PI));
  }
  const step = running ? Math.abs(Math.sin(((l - RUN_AT) / 0.6) * Math.PI)) : 0;
  const hop = arriving ? Math.abs(Math.sin(l * 9)) * 0.35 : 0;
  return {
    placement: at(position, yaw),
    pose: grinchPose({
      idle: l * 1.8,
      mood: 'scheming',
      lean: arriving ? 0.3 : looting ? 0.28 : 0.22,
      armLeftX: looting ? -0.5 : running ? -0.4 : -0.7,
      armRightX: looting ? -0.4 - 1.1 * throwArm : running ? -0.4 : -0.7,
      gloat: looting && throwArm < 0.1 ? 0.12 : 0,
      lift: running ? step * 0.45 : hop,
    }),
  };
}

export const GRINCH_TRACK: Track<Posed<GrinchPose>> = byShot<IntroShotId, Posed<GrinchPose>>(
  INTRO_SCRIPT,
  HIDDEN_GRINCH,
  {
    watcher: ledgeGrinch,
    trap: catapultGrinch,
    sack: lootGrinch,
  },
);

/** The Grinch's own stand-ins for the camera: where to look to keep him in the picture. */
export const grinchHead = (feet: Vec3): Vec3 => [feet[0], feet[1] + 3.4, feet[2]];
export const GRINCH_RUN_END = lerp3(
  GRINCH_LOOT_SPOT,
  [CAVE_FRONT[0] + 1, 0, CAVE_FRONT[2] + 0.5],
  1,
);
export const SACK_AT = SACK_SPOT;
export const LOOT_AT = GRINCH_LOOT_SPOT;
export { runnerAt };
