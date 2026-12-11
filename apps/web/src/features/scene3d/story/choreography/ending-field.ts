import { GRINCH_RIG } from '../../characters/grinch-geometry';
import { grinchPose, type GrinchPose } from '../../characters/grinch-pose';
import { standing, type ReindeerPose } from '../../characters/pose';
import { REINDEER_RIG } from '../../characters/reindeer-geometry';
import { SANTA_RIG } from '../../characters/santa-geometry';
import { santaPose, santaStrideAt, type SantaPose } from '../../characters/santa-pose';
import type { StarsState } from '../parts/DizzyStars';
import type { HeartState } from '../parts/Heart';
import type { EndingShotId, EndingVariant } from '../../../cinematics/scripts';
import { k, k3, numberTrack, progress, vec3Track, type Vec3 } from '../../../cinematics/track';
import { at, NOWHERE, toWorld, type Placement, type Posed } from '../stage/placement';
import { lerp3, type CameraState } from './camera';

/**
 * The first half of the ending: the open snow between the village and the mountain, where the fight ended. The ten reindeer
 * stand in a horseshoe round the beaten Grinch, open towards the south-west where Santa walks in with a present, the Grinch
 * stares, takes it, and his heart swells. Every function takes the time INSIDE its shot.
 *
 * Santa and the Grinch face each other along the east–west line; the camera stands to the south, looking in through the open
 * side of the horseshoe, so it sees the pair side-on with nobody in front of them and the reindeer behind.
 */

export const TEAM_COUNT = 10;
const deg = (degrees: number) => (degrees * Math.PI) / 180;

/** What an actor does in each shot it is in: the film stitches these together (`ending.ts`). */
export type Segments<T> = Partial<Record<EndingShotId, (local: number) => T>>;

// --- the places -----------------------------------------------------------------------------------------------------------

/** The horseshoe of reindeer: its middle, its radius, where team 1 stands and how far round the ten spread (the rest is open). */
export const RING = {
  centre: [14.5, 0, 5.2] as Vec3,
  radius: 5,
  from: deg(210),
  span: deg(200),
};

/** Where reindeer `index` (0 … 9) stands in the ring, and the turn that makes it face the middle. */
export function ringSlot(index: number): { position: Vec3; yaw: number } {
  const angle = RING.from + (index / (TEAM_COUNT - 1)) * RING.span;
  return {
    position: [
      RING.centre[0] + Math.cos(angle) * RING.radius,
      0,
      RING.centre[2] + Math.sin(angle) * RING.radius,
    ],
    // A reindeer at yaw ψ faces (cos ψ, −sin ψ): this is the turn towards the middle.
    yaw: Math.atan2(Math.sin(angle), -Math.cos(angle)),
  };
}

/** The Grinch's feet: he lies here with his head to the east, or stands, facing west towards Santa. */
export const GRINCH_SPOT: Vec3 = [12.8, 0, 5.2];
const FACES_SANTA = -Math.PI / 2;
/** In the heart shot he turns to look at the camera (south-south-west of him). */
const FACES_CAMERA = -0.25;

/** Where Santa comes from, where he stops, and when he walks (seconds into the walking shot). */
export const SANTA_FROM: Vec3 = [4.3, 0, 7];
export const SANTA_STOP: Vec3 = [10.5, 0, 5.4];
export const WALK = { from: 0.4, to: 5.5 };
const SANTA_FACES_GRINCH = Math.PI / 2;

const WALK_LENGTH = Math.hypot(SANTA_STOP[0] - SANTA_FROM[0], SANTA_STOP[2] - SANTA_FROM[2]);
const WALK_HEADING = Math.atan2(SANTA_STOP[0] - SANTA_FROM[0], SANTA_STOP[2] - SANTA_FROM[2]);

// --- Santa -----------------------------------------------------------------------------------------------------------------

/** Where Santa is `l` seconds into the walking shot, which way he faces and how hard he is walking. */
export function santaWalkAt(l: number): {
  position: Vec3;
  yaw: number;
  walk: number;
  distance: number;
} {
  const along = progress(l, WALK.from, WALK.to, 'linear');
  const turn = progress(l, WALK.to - 1.3, WALK.to + 0.4, 'inOut');
  return {
    position: lerp3(SANTA_FROM, SANTA_STOP, along),
    yaw: WALK_HEADING + (SANTA_FACES_GRINCH - WALK_HEADING) * turn,
    walk:
      progress(l, WALK.from, WALK.from + 0.4, 'out') *
      (1 - progress(l, WALK.to - 0.5, WALK.to, 'in')),
    distance: WALK_LENGTH * along,
  };
}

/** Both arms hold something out in front of him; the walking swing is cancelled so that they do not flap. */
function holdingArms(stride: number, walk: number, hold: number, inward = 0.18) {
  const swing = Math.sin(stride) * 0.75 * walk * 0.7;
  return {
    armLeft: [hold - swing, inward] as const,
    armRight: [hold + swing, -inward] as const,
  };
}

function walkingSanta(l: number): Posed<SantaPose> {
  const w = santaWalkAt(l);
  const stride = santaStrideAt(w.distance);
  const raise = progress(l, WALK.to, WALK.to + 1, 'inOut');
  return {
    placement: at(w.position, w.yaw),
    pose: santaPose({
      stride,
      walk: w.walk,
      idle: l * 1.6,
      mood: 'jolly',
      nod: 0.05 * Math.sin(l * 1.7),
      ...holdingArms(stride, w.walk, -1.15 - 0.3 * raise),
    }),
  };
}

/** The present Santa carries: in front of his chest, bobbing with his step, held out a little further as he arrives. */
function carriedPresent(l: number): Placement {
  const w = santaWalkAt(l);
  const stride = santaStrideAt(w.distance);
  const raise = progress(l, WALK.to, WALK.to + 1, 'inOut');
  const bob = Math.abs(Math.sin(stride)) * 0.07 * w.walk;
  return at(toWorld(w.position, w.yaw, [0, 1.5 + bob, 0.95 + 0.25 * raise]), w.yaw, 0.95);
}

const HELD_OUT = (): Vec3 => toWorld(SANTA_STOP, SANTA_FACES_GRINCH, [0, 1.5, 1.2]);
const AT_CHEST = (): Vec3 => toWorld(GRINCH_SPOT, FACES_SANTA, [0, 1.7, 0.8]);

function givingSanta(l: number): Posed<SantaPose> {
  const out = progress(l, 0, 1, 'inOut');
  const lower = progress(l, 3.3, 4.4, 'inOut');
  const hold = (-1.15 - 0.3 * out) * (1 - lower) - 0.25 * lower;
  const joy = progress(l, 4.8, 5.8, 'out');
  return {
    placement: at(SANTA_STOP, SANTA_FACES_GRINCH),
    pose: santaPose({
      idle: l * 1.6,
      mood: 'jolly',
      nod: 0.06 * Math.sin(l * 1.4) - 0.1 * joy,
      ...holdingArms(0, 0, hold),
      // Pleased that it is taken: a little hop of delight.
      lift: Math.max(0, Math.sin((l - 5.2) * 6)) * 0.14 * joy * (l > 5.2 ? 1 : 0),
    }),
  };
}

function givenPresent(l: number): Placement {
  const handoff = progress(l, 2.5, 3.6, 'inOut');
  const arc = Math.sin(handoff * Math.PI) * 0.18;
  const from = HELD_OUT();
  const to = AT_CHEST();
  const bob = handoff >= 1 ? Math.sin(l * 1.3) * 0.03 : 0;
  return at(
    [
      from[0] + (to[0] - from[0]) * handoff,
      from[1] + (to[1] - from[1]) * handoff + arc + bob,
      from[2] + (to[2] - from[2]) * handoff,
    ],
    SANTA_FACES_GRINCH + (FACES_SANTA - SANTA_FACES_GRINCH) * handoff,
    0.95,
  );
}

/** In the heart shot Santa stands at the Grinch's side, looking up at him, and cheers when the heart has grown. */
function gladSanta(l: number): Posed<SantaPose> {
  const cheer = progress(l, 3.6, 4.4, 'out');
  const beat = Math.max(0, Math.sin((l - 4.4) * 5.2));
  return {
    placement: at(SANTA_STOP, SANTA_FACES_GRINCH),
    pose: santaPose({
      idle: l * 1.6,
      mood: 'jolly',
      nod: -0.18 * progress(l, 0.4, 1.6, 'inOut'),
      armLeft: [-0.3 * cheer, -(0.3 + 1.75 * cheer + Math.sin(l * 8) * 0.18 * cheer)],
      armRight: [-0.3 * cheer, 0.3 + 1.75 * cheer + Math.sin(l * 8 + 1) * 0.18 * cheer],
      lift: l > 4.4 ? beat * 0.4 * cheer : 0,
    }),
  };
}

export const FIELD_SANTA: Segments<Posed<SantaPose>> = {
  'santa-walks': walkingSanta,
  present: givingSanta,
  heart: gladSanta,
};

// --- the Grinch ------------------------------------------------------------------------------------------------------------

/** Where the head of the lying Grinch is (the dizzy stars circle it): he falls back from his feet, away from where he faces. */
const lyingHead = (down: number): Vec3 =>
  toWorld(GRINCH_SPOT, FACES_SANTA, [0, 4.2 - 2.3 * down, -2.7 * down]);

/** How far the Grinch has fallen over, in the shot where he rises (the beaten ending only: he stays on his feet otherwise). */
function riseFrom(l: number, risesAt: number): number {
  return 1 - progress(l, risesAt, risesAt + 1.7, 'out');
}

function beatenGrinch(variant: EndingVariant, l: number): Posed<GrinchPose> {
  const breath = l * 1.2;
  if (variant === 'beaten') {
    return {
      placement: at(GRINCH_SPOT, FACES_SANTA),
      pose: grinchPose({ idle: breath, down: 1, mood: 'beaten' }),
    };
  }
  // Worn out: on his feet, but hunched over, swaying a little, and too tired to look up.
  return {
    placement: at(GRINCH_SPOT, FACES_SANTA),
    pose: grinchPose({
      idle: breath,
      slump: 1,
      lean: 0.12 + 0.03 * Math.sin(l * 0.9),
      mood: 'beaten',
      armLeftX: 0.1,
      armRightX: 0.1,
    }),
  };
}

function wakingGrinch(variant: EndingVariant, l: number): Posed<GrinchPose> {
  const RISES = 3.6;
  const lookUp = progress(l, 3.0, 4.6, 'inOut');
  const down = variant === 'beaten' ? riseFrom(l, RISES) : 0;
  // However it ended, he is on his feet and a little less tired by the time Santa gets there.
  const tired = variant === 'beaten' ? 0.45 * (1 - down) : 1 - 0.55 * lookUp;
  return {
    placement: at(GRINCH_SPOT, FACES_SANTA),
    pose: grinchPose({
      idle: l * 1.3,
      down,
      slump: tired,
      lean: variant === 'beaten' ? 0 : 0.12 * (1 - lookUp),
      mood: l < 5.9 ? 'beaten' : 'surprised',
      armLeftX: 0.1,
      armRightX: 0.1,
    }),
  };
}

function staringGrinch(l: number): Posed<GrinchPose> {
  const reach = progress(l, 2.3, 3.3, 'inOut');
  const hug = progress(l, 3.8, 4.8, 'inOut');
  const arms = -0.95 * reach + 0.35 * hug;
  return {
    placement: at(GRINCH_SPOT, FACES_SANTA),
    pose: grinchPose({
      idle: l * 1.3,
      slump: 0.45 - 0.15 * reach + 0.2 * hug,
      lean: 0.06 * Math.sin(l * 0.8),
      mood: 'surprised',
      armLeftX: arms,
      armRightX: arms,
    }),
  };
}

/** Which way he faces in the heart shot: round from Santa to the camera. */
function heartYaw(l: number): number {
  return FACES_SANTA + (FACES_CAMERA - FACES_SANTA) * progress(l, 0, 1.4, 'inOut');
}

function gladGrinch(l: number): Posed<GrinchPose> {
  const yaw = heartYaw(l);
  const bow = progress(l, 4.1, 4.5, 'inOut') * (1 - progress(l, 4.7, 5.2, 'inOut'));
  const joy = progress(l, 4.9, 5.9, 'out');
  const hops = l > 6 ? Math.abs(Math.sin((l - 6) * 3.4)) * 0.45 * joy : 0;
  return {
    placement: at(GRINCH_SPOT, yaw),
    pose: grinchPose({
      idle: l * 1.4,
      // He looks down at his chest, then up and out.
      slump: 0.35 * (1 - progress(l, 2.4, 3.6, 'inOut')) - 0.2 * progress(l, 3.6, 4.6, 'inOut'),
      lean: 0.35 * bow,
      mood: l < 3.4 ? 'surprised' : 'smile',
      armLeftX: l < 4.1 ? -0.5 : -0.5 * (1 - joy),
      armRightX: l < 4.1 ? -0.5 : -0.5 * (1 - joy),
      gloat: joy * (0.75 + 0.25 * Math.sin(l * 2.6)),
      lift: hops,
    }),
  };
}

/** The Grinch's track, by shot: which way he lies or stands depends on how the fight ended. */
export function fieldGrinch(variant: EndingVariant): Segments<Posed<GrinchPose>> {
  return {
    beaten: (l) => beatenGrinch(variant, l),
    'santa-walks': (l) => wakingGrinch(variant, l),
    present: staringGrinch,
    heart: gladGrinch,
  };
}

/** The ring of stars round a beaten Grinch's head: there while he lies, gone when he sits up. */
export function fieldStars(variant: EndingVariant): Segments<StarsState> {
  if (variant !== 'beaten') return {};
  return {
    beaten: () => ({ position: lyingHead(1), level: 1 }),
    'santa-walks': (l) => {
      const down = riseFrom(l, 3.6);
      return { position: lyingHead(down), level: progress(down, 0.35, 0.7, 'linear') };
    },
  };
}

// --- the present, the heart ------------------------------------------------------------------------------------------------

/** The present stays in the Grinch's arms until he sets it down at his feet, to throw them up for joy. */
function heldPresent(l: number): Placement {
  const yaw = heartYaw(l);
  const set = progress(l, 4.1, 4.9, 'inOut');
  const arms = toWorld(GRINCH_SPOT, yaw, [-0.35, 1.55, 0.8]);
  const floor = toWorld(GRINCH_SPOT, yaw, [-0.4, 0.34, 1.05]);
  return at(lerp3(arms, floor, set), yaw + 0.5 * set, 0.95);
}

export const FIELD_PRESENT: Segments<Placement> = {
  'santa-walks': carriedPresent,
  present: givenPresent,
  heart: heldPresent,
};

/** When the heart beats: the sound's two double-beats (the cue starts a second into the shot). */
export const HEART_BEATS = [1, 1.2, 1.8, 2] as const;
/** The heart grows from `HEART_SIZE.from` to three times that, between these moments. */
export const HEART_GROWS = { from: 2.2, to: 4.4 };
export const HEART_SIZE = { from: 0.47, to: 1.4 };

/** How big the heart is at `l` seconds into its shot, beats included: it pops a little at each one. */
export function heartSize(l: number): number {
  if (l < HEART_BEATS[0] - 0.15) return 0;
  const appear = progress(l, HEART_BEATS[0] - 0.15, HEART_BEATS[0] + 0.1, 'back');
  const grow = progress(l, HEART_GROWS.from, HEART_GROWS.to, 'inOut');
  const base = (HEART_SIZE.from + (HEART_SIZE.to - HEART_SIZE.from) * grow) * appear;
  let pop = 0;
  for (const beat of HEART_BEATS) {
    if (l >= beat) pop = Math.max(pop, Math.exp(-(l - beat) * 14));
  }
  // After the beats it breathes: a warm, slow pulse.
  const breathe = l > 2.6 ? 0.04 * Math.sin((l - 2.6) * 4.2) : 0;
  return base * (1 + 0.26 * pop + breathe);
}

/** Where the middle of the heart is: in front of his chest, rising and coming forward as it swells. */
export function heartCentre(l: number): Vec3 {
  const grow = progress(l, HEART_GROWS.from, HEART_GROWS.to, 'inOut');
  return toWorld(GRINCH_SPOT, heartYaw(l), [0, 1.45 + 0.2 * grow, 0.9 + 0.45 * grow]);
}

export const FIELD_HEART: Segments<HeartState> = {
  heart: (l) => {
    const size = heartSize(l);
    const centre = heartCentre(l);
    return {
      placement: size <= 0 ? NOWHERE : at(centre, heartYaw(l), size),
      glow: progress(l, 1, 2.6, 'inOut'),
    };
  },
};

// --- the ring of reindeer ---------------------------------------------------------------------------------------------------

function ringDeer(index: number, l: number, calm: number, cheerAt: number): Posed<ReindeerPose> {
  const slot = ringSlot(index);
  const cheer = progress(l, cheerAt + index * 0.07, cheerAt + 0.6 + index * 0.07, 'out');
  const beat = Math.sin(l * 5.4 + index * 0.9);
  return {
    placement: at(slot.position, slot.yaw),
    pose: standing({
      idle: l * 1.8 + index,
      // Heads a little lowered while it is quiet, up when the heart has grown.
      head: 0.05 - 0.2 * calm + 0.5 * cheer,
      cheer: cheer * (0.55 + 0.45 * Math.max(0, beat)),
      lift: cheer * Math.max(0, beat) * 0.5,
      squash: 1 - 0.05 * cheer * Math.max(0, -beat),
    }),
  };
}

/** The ten reindeer of the ring, in each shot of the field. */
export function fieldDeer(index: number): Segments<Posed<ReindeerPose>> {
  return {
    beaten: (l) => ringDeer(index, l, 1, 99),
    'santa-walks': (l) => ringDeer(index, l, 0.7, 99),
    present: (l) => ringDeer(index, l, 0.4, 99),
    heart: (l) => ringDeer(index, l, 0.2, 3.5),
  };
}

// --- the cameras ----------------------------------------------------------------------------------------------------------

/**
 * Santa and the Grinch are giants next to the reindeer (3.9 and 4.2 units against 2.3), so every shot is framed from far enough
 * back to keep a whole figure in the picture: from the south, side-on to the pair, with the ring behind them.
 */
const head = (feet: Vec3, up: number): Vec3 => [feet[0], feet[1] + up, feet[2]];

const wideCamera = (() => {
  const position = vec3Track([k3(0, 9.5, 6.8, 19), k3(8, 12.2, 5.8, 16.4)], 'inOut');
  const target = vec3Track([k3(0, 13.4, 1.1, 5.2), k3(8, 13.8, 1.5, 5.2)], 'inOut');
  const hfov = numberTrack([k(0, 66), k(8, 62)], 'inOut');
  return (l: number): CameraState => ({ position: position(l), target: target(l), hfov: hfov(l) });
})();

const walkPosition = vec3Track([k3(0, 9.6, 4.6, 23.5), k3(8, 11.4, 3.8, 19.8)], 'inOut');
const walkTarget = vec3Track(
  [k3(0, 9.4, 1.8, 8.2), k3(5.5, 11.5, 2.1, 5.3), k3(8, 11.6, 2.1, 5.3)],
  'inOut',
);
const walkFov = numberTrack([k(0, 54), k(8, 50)], 'inOut');
function walkCamera(l: number): CameraState {
  return { position: walkPosition(l), target: walkTarget(l), hfov: walkFov(l) };
}

const presentPosition = vec3Track([k3(0, 11.6, 2.9, 15.8), k3(9, 11.7, 2.8, 14.8)], 'inOut');
const presentFov = numberTrack([k(0, 46), k(9, 42)], 'inOut');
const presentTarget = vec3Track([k3(0, 11.65, 2.55, 5.3), k3(9, 11.7, 2.45, 5.3)], 'inOut');
function presentCamera(l: number): CameraState {
  return { position: presentPosition(l), target: presentTarget(l), hfov: presentFov(l) };
}

const heartPosition = vec3Track([k3(0, 12.0, 3, 17.4), k3(9, 12.3, 3, 16.8)], 'inOut');
const heartTarget = vec3Track([k3(0, 12.1, 1.95, 5.8), k3(9, 12.2, 2, 5.8)], 'inOut');
const heartFov = numberTrack([k(0, 52), k(9, 50)], 'inOut');
function heartCamera(l: number): CameraState {
  return { position: heartPosition(l), target: heartTarget(l), hfov: heartFov(l) };
}

export const FIELD_CAMERAS: Segments<CameraState> = {
  beaten: wideCamera,
  'santa-walks': walkCamera,
  present: presentCamera,
  heart: heartCamera,
};

/** What each shot must keep in the picture: the tops of the hats and antlers, the feet, and what is passed between them. */
export function fieldSubjects(variant: EndingVariant): Segments<readonly Vec3[]> {
  // Worn out, he stands hunched: his hat is lower than when he is upright.
  const slumpedTop = GRINCH_RIG.topY - 0.5;
  const ring = Array.from({ length: TEAM_COUNT }, (_, i) =>
    head(ringSlot(i).position, REINDEER_RIG.topY),
  );
  const grinchFeet = head(GRINCH_SPOT, 0.3);
  return {
    beaten: () => [
      ...(variant === 'beaten'
        ? [grinchFeet, lyingHead(1)]
        : [grinchFeet, head(GRINCH_SPOT, slumpedTop)]),
      ...ring,
    ],
    'santa-walks': (l) => {
      const santa = santaWalkAt(l).position;
      const top =
        variant === 'beaten'
          ? lyingHead(riseFrom(l, 3.6))
          : head(GRINCH_SPOT, slumpedTop + 0.5 * progress(l, 3, 4.6, 'inOut'));
      return [head(santa, 0.2), head(santa, SANTA_RIG.topY), grinchFeet, top];
    },
    present: () => [
      head(SANTA_STOP, SANTA_RIG.topY),
      head(GRINCH_SPOT, GRINCH_RIG.topY),
      HELD_OUT(),
    ],
    heart: (l) => {
      const centre = heartCentre(l);
      // The whole heart, not only its middle, must clear the caption.
      const halfHeight = 0.62 * heartSize(l);
      return [
        head(GRINCH_SPOT, GRINCH_RIG.topY),
        head(centre, halfHeight),
        head(centre, -halfHeight),
        head(SANTA_STOP, SANTA_RIG.topY),
      ];
    },
  };
}

/** The night is bluer and darker while it is sad, and warms as the heart grows. */
export const FIELD_DIM: Segments<number> = {
  beaten: () => 0.36,
  'santa-walks': () => 0.34,
  present: (l) => 0.3 - 0.06 * progress(l, 0, 4, 'inOut'),
  heart: (l) => 0.24 * (1 - progress(l, 1.2, 4.4, 'inOut')),
};
