import type { GrinchPose } from '../../characters/grinch-pose';
import { grinchPose } from '../../characters/grinch-pose';
import { standing, type ReindeerPose } from '../../characters/pose';
import { santaPose, type SantaPose } from '../../characters/santa-pose';
import type { StarsState } from '../parts/DizzyStars';
import type { HeartState } from '../parts/Heart';
import type { SackState } from '../parts/Sack';
import type { SleighState } from '../parts/Sleigh';
import type { Burst } from '../props/sparks';
import { shotStarts } from '../../../cinematics/script';
import { endingScript, type EndingVariant } from '../../../cinematics/scripts';
import type { Track, Vec3 } from '../../../cinematics/track';
import { NOWHERE, type Placement, type Posed } from '../stage/placement';
import { byShot } from './by-shot';
import type { CameraState } from './camera';
import {
  FIELD_CAMERAS,
  FIELD_DIM,
  FIELD_HEART,
  FIELD_PRESENT,
  FIELD_SANTA,
  fieldDeer,
  fieldGrinch,
  fieldStars,
  fieldSubjects,
  heartCentre,
  heartSize,
  TEAM_COUNT,
  type Segments,
} from './ending-field';
import {
  AURORA,
  BURSTS,
  confettiAge,
  LIT_FALLBACK,
  PRESENT_TRACKS,
  SACK_SEGMENTS,
  SLEIGH_TRACK,
  VILLAGE_CAMERAS,
  VILLAGE_DIM,
  VILLAGE_GRINCH,
  VILLAGE_LIT,
  VILLAGE_SANTA,
  VILLAGE_SUBJECTS,
  villageDeer,
} from './ending-village';

/**
 * The ending, as one object per telling: for every actor a function of the film's time, and the camera. The 3D stage reads these
 * every frame; the tests read them to check the story without a GPU. The two tellings (the Grinch beaten, or only worn out)
 * differ in the first shot alone, so most of what is built here is shared.
 */

/** The shots all start where the beaten telling's do: the script's timing is the same for both. */
const TIMING = endingScript('beaten');
const START = shotStarts(TIMING);
const startOf = (id: (typeof TIMING.shots)[number]['id']): number =>
  START[TIMING.shots.findIndex((shot) => shot.id === id)] ?? 0;
const secondsOf = (id: (typeof TIMING.shots)[number]['id']): number =>
  TIMING.shots.find((shot) => shot.id === id)?.seconds ?? 0;

function merge<T>(...parts: readonly Segments<T>[]): Segments<T> {
  const result: Segments<T> = {};
  for (const part of parts) Object.assign(result, part);
  return result;
}

const HIDDEN_SANTA: Posed<SantaPose> = { placement: NOWHERE, pose: santaPose() };
const HIDDEN_GRINCH: Posed<GrinchPose> = { placement: NOWHERE, pose: grinchPose() };
const HIDDEN_DEER: Posed<ReindeerPose> = { placement: NOWHERE, pose: standing() };
const NO_HEART: HeartState = { placement: NOWHERE, glow: 0 };
const NO_STARS: StarsState = { position: [0, -50, 0], level: 0 };
const FALLBACK_CAMERA: CameraState = { position: [0, 4, 16], target: [0, 4, 0], hfov: 60 };

/** Where the glitter round the heart is: it follows the heart, and spreads as the heart swells. */
export interface GlitterPlan {
  /** Film time the glitter starts and stops. */
  window: { from: number; to: number };
  centre: (time: number) => Vec3;
  spread: (time: number) => number;
}

export interface EndingDirection {
  variant: EndingVariant;
  camera: Track<CameraState>;
  subjects: Track<readonly Vec3[]>;
  dim: Track<number>;
  /** How lit each of the village's houses is. */
  lit: Track<readonly number[]>;
  sleigh: Track<SleighState>;
  santa: Track<Posed<SantaPose>>;
  grinch: Track<Posed<GrinchPose>>;
  /** The ten reindeer, in team order. */
  team: readonly Track<Posed<ReindeerPose>>[];
  /** The present Santa gives the Grinch. */
  gift: Track<Placement>;
  /** The sack and the twelve presents that fly out of it into the sleigh. */
  sack: Track<SackState & { wobble?: number }>;
  presents: readonly Track<Placement>[];
  heart: Track<HeartState>;
  glitter: GlitterPlan;
  stars: Track<StarsState>;
  /** 0 … 1: how bright the northern lights are. */
  aurora: Track<number>;
  bursts: readonly Burst[];
  /** Seconds the confetti has been falling (below 0: not yet). */
  confettiAge: (time: number) => number;
}

function build(variant: EndingVariant): EndingDirection {
  const heartStart = startOf('heart');
  const gift = byShot<(typeof TIMING.shots)[number]['id'], Placement>(
    TIMING,
    NOWHERE,
    FIELD_PRESENT,
  );
  return {
    variant,
    camera: byShot(TIMING, FALLBACK_CAMERA, merge(FIELD_CAMERAS, VILLAGE_CAMERAS)),
    subjects: byShot<(typeof TIMING.shots)[number]['id'], readonly Vec3[]>(
      TIMING,
      [],
      merge(fieldSubjects(variant), VILLAGE_SUBJECTS),
    ),
    dim: byShot(TIMING, 0, merge(FIELD_DIM, VILLAGE_DIM)),
    lit: byShot<(typeof TIMING.shots)[number]['id'], readonly number[]>(
      TIMING,
      LIT_FALLBACK,
      VILLAGE_LIT,
    ),
    sleigh: SLEIGH_TRACK,
    santa: byShot(TIMING, HIDDEN_SANTA, merge(FIELD_SANTA, VILLAGE_SANTA)),
    grinch: byShot(TIMING, HIDDEN_GRINCH, merge(fieldGrinch(variant), VILLAGE_GRINCH)),
    team: Array.from({ length: TEAM_COUNT }, (_, index) =>
      byShot(TIMING, HIDDEN_DEER, merge(fieldDeer(index), villageDeer(index))),
    ),
    gift,
    sack: byShot<(typeof TIMING.shots)[number]['id'], SackState & { wobble?: number }>(
      TIMING,
      { placement: NOWHERE, fill: 0 },
      SACK_SEGMENTS,
    ),
    presents: PRESENT_TRACKS,
    heart: byShot(TIMING, NO_HEART, FIELD_HEART),
    glitter: {
      window: { from: heartStart + 2.3, to: heartStart + secondsOf('heart') },
      centre: (time) => heartCentre(time - heartStart),
      spread: (time) => 0.8 + 0.9 * heartSize(time - heartStart),
    },
    stars: byShot(TIMING, NO_STARS, fieldStars(variant)),
    aurora: byShot(TIMING, 0, AURORA),
    bursts: BURSTS,
    confettiAge,
  };
}

const CACHE = new Map<EndingVariant, EndingDirection>();

/** The direction of one telling of the ending. Made once: the stage keeps the same functions for as long as it plays. */
export function endingDirection(variant: EndingVariant): EndingDirection {
  let direction = CACHE.get(variant);
  if (!direction) {
    direction = build(variant);
    CACHE.set(variant, direction);
  }
  return direction;
}
