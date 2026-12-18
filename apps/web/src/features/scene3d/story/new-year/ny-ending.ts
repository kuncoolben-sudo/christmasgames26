import { gloomyPose, type GloomyPose } from '../../characters/gloomy-pose';
import { standing, strideAt, gallopForSpeed, type ReindeerPose } from '../../characters/pose';
import { TOCK_RIG } from '../../characters/grandpa-tock-geometry';
import { tockLeftHand, type TockPose } from '../../characters/tock-pose';
import { FROZEN_AT, MIDNIGHT } from '../../scenery/block-town';
import type { ClockState } from '../../scenery/ClockTower';
import type { ConfettiArea } from '../../podium/confetti';
import {
  BURST_POINTS,
  burstSpark,
  RISE_SECONDS,
  type Burst,
  type SparkState,
} from '../props/sparks';
import { at, NOWHERE, toWorld, type Placement, type Posed } from '../stage/placement';
import { byShot } from '../choreography/by-shot';
import { lerp3, type CameraState } from '../choreography/camera';
import type { StarsState } from '../parts/DizzyStars';
import { shotStarts, type CinematicScript } from '../../../cinematics/script';
import {
  NEW_YEAR_COUNT_BEATS,
  newYearEndingScript,
  type EndingVariant,
  type NewYearEndingShotId,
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
  gloomyCentre,
  gloomyTop,
  HIDDEN_RACER,
  HIDDEN_TOCK,
  skySpark,
  type GloomySpot,
} from './ny-common';
import { ARC_TOP } from './rainbow';
import { CLOCK_FACE, FACING_CLASS, lineSlot, TEAM_COUNT, TOCK_LINE_SPOT } from './town';

/**
 * Game 2's ending, as one object per telling (Gloomy beaten, or only worn out): for every actor a function of the film's
 * time, and the camera. Only the first shot differs between the two; the stage and the tests read these.
 */

/** The moments of the story, in seconds into their shot. */
export const BEATS = {
  walk: { from: 0.4, to: 4.6 },
  offer: { from: 4.6, to: 5.4 },
  /** The hat leaves Grandpa Tock's hand and lands on Gloomy's head (the pop of the confetti sound). */
  hatFlight: { from: 5.4, to: 6 },
  smile: 1,
  brighten: { from: 1, to: 3 },
  colours: { from: 2, to: 5 },
  arc: { from: 3.6, to: 6.2 },
  /** The rockets Gloomy lets go (they leave him then; each bursts `RISE_SECONDS` later). */
  releases: [0.8, 2.2, 3.6, 5],
  clockStarts: 1,
  thaw: { from: 0.4, to: 2 },
  lightsOn: { from: 2.4, to: 3.2 },
  count: NEW_YEAR_COUNT_BEATS,
  midnightBursts: [1, 2.6, 4.2, 6, 8],
  confetti: 0.5,
} as const;

/** Gloomy rests in the middle of the square for the whole ending. */
export const GLOOMY_REST: GloomySpot = { root: [0, 0, 0.5], yaw: 0 };
/**
 * In the countdown and the celebration he floats beside the tower, above the right half of the line-up and turned a little
 * towards its middle: never in front of the clock everyone is watching.
 */
export const GLOOMY_PARTY: GloomySpot = { root: [4.6, 1.8, -0.4], yaw: -0.25 };
/** When, in the clock's shot, he rises from the square to that place. */
const FLOAT_UP = { from: 3.5, to: 7.5 } as const;
/** Where his party hat sits, above his middle, before his puff: on his core when he is beaten, higher when he is not. */
const HAT_HEIGHT: Record<EndingVariant, number> = { beaten: 0.78, 'worn-out': 1.05 };
const HAT_HEIGHT_WHOLE = 1.3;

/** Where team `index` stands round Gloomy (a horseshoe open to the class), and the way it faces: at him. */
export function ringSlot(index: number): { position: Vec3; yaw: number } {
  const radius = 4.4;
  const angle = -1.35 + (2.7 * index) / (TEAM_COUNT - 1);
  const [cx, , cz] = GLOOMY_REST.root;
  return {
    position: [cx + radius * Math.sin(angle), 0, cz - radius * Math.cos(angle)],
    yaw: Math.atan2(-Math.cos(angle), -Math.sin(angle)),
  };
}

const head = (feet: Vec3, up: number): Vec3 => [feet[0], feet[1] + up, feet[2]];

/**
 * The shots where the teams wear their badges: where nothing stands in front of them. In the first shot a beaten Gloomy lies
 * flat below the badges; one only worn out still sits up, so the teams behind him go without.
 */
export function badgedShots(variant: EndingVariant): readonly NewYearEndingShotId[] {
  return variant === 'beaten' ? ['rest', 'countdown', 'new-year'] : ['countdown', 'new-year'];
}

/** Everything the stage draws for one telling of the ending. */
export function newYearEndingDirection(variant: EndingVariant) {
  const script: CinematicScript<NewYearEndingShotId> = newYearEndingScript(variant);
  const starts = shotStarts(script);
  const startOf = (shot: NewYearEndingShotId): number =>
    starts[script.shots.findIndex((s) => s.id === shot)] ?? 0;
  const beaten = variant === 'beaten';

  // --- Gloomy ------------------------------------------------------------------------------------------------------------

  const restKept = beaten ? 0 : 0.45;
  const restDown = beaten ? 1 : 0.55;
  const restRain = beaten ? 0 : 0.3;

  const whole = (l: number, extra: Partial<GloomyPose> = {}): GloomyPose =>
    gloomyPose({ time: l, mood: 'happy', rain: 0, bright: 0.5, rainbow: 1, puff: 1.1, ...extra });

  const GLOOMY_POSE: Track<GloomyPose> = byShot<NewYearEndingShotId, GloomyPose>(
    script,
    gloomyPose(),
    {
      rest: (l) =>
        gloomyPose({
          time: l,
          mood: beaten ? 'dizzy' : 'sad',
          down: restDown,
          kept: restKept,
          keptBefore: restKept,
          rain: restRain,
          puff: beaten ? 0.92 : 0.95,
        }),
      hat: (l) => {
        const surprised = l > BEATS.offer.from + 0.3;
        return gloomyPose({
          time: l,
          mood: surprised ? 'gulp' : beaten && l < 2 ? 'dizzy' : 'sad',
          down: restDown + (0.5 - restDown) * progress(l, 3, 5),
          kept: restKept,
          keptBefore: restKept,
          rain: restRain * (1 - progress(l, 4, 6)),
          puff: beaten ? 0.92 : 0.95,
        });
      },
      rainbow: (l) => {
        const kept = restKept + (1 - restKept) * progress(l, BEATS.colours.from, BEATS.colours.to);
        return gloomyPose({
          time: l,
          mood: l > BEATS.smile ? 'happy' : 'gulp',
          down: 0.5 * (1 - progress(l, 1, 3)),
          kept,
          keptBefore: kept,
          rain: 0,
          bright: 0.5 * progress(l, BEATS.brighten.from, BEATS.brighten.to),
          rainbow: progress(l, BEATS.colours.from, BEATS.colours.to),
          puff: (beaten ? 0.92 : 0.95) + (1.1 - (beaten ? 0.92 : 0.95)) * progress(l, 1, 3),
        });
      },
      release: (l) => {
        const kick = Math.max(...BEATS.releases.map((launch) => bump(l, launch, 0.45)));
        return whole(l, { hit: 0.3 * kick, puff: 1.1 - 0.1 * progress(l, 0.8, 5.4) });
      },
      clock: (l) => whole(l, { puff: 1 }),
      countdown: (l) => {
        const beat = Math.max(...BEATS.count.map((at) => bump(l, at, 0.35)));
        return whole(l, { puff: 1 + 0.06 * beat, hit: 0.2 * beat });
      },
      'new-year': (l) => whole(l, { puff: 1 + 0.05 * Math.abs(Math.sin(l * 5)) }),
    },
  );

  const GLOOMY_SPOT: Track<GloomySpot> = byShot<NewYearEndingShotId, GloomySpot>(
    script,
    GLOOMY_REST,
    {
      clock: (l) => {
        const u = progress(l, FLOAT_UP.from, FLOAT_UP.to, 'inOut');
        return {
          root: lerp3(GLOOMY_REST.root, GLOOMY_PARTY.root, u),
          yaw: GLOOMY_REST.yaw + (GLOOMY_PARTY.yaw - GLOOMY_REST.yaw) * u,
        };
      },
      countdown: () => GLOOMY_PARTY,
      'new-year': (l) => ({
        root: [
          GLOOMY_PARTY.root[0],
          GLOOMY_PARTY.root[1] + 0.35 * Math.abs(Math.sin(l * 3.2)),
          GLOOMY_PARTY.root[2],
        ],
        yaw: GLOOMY_PARTY.yaw,
      }),
    },
  );

  const gloomy: Track<Posed<GloomyPose>> = (time) => {
    const spot = GLOOMY_SPOT(time);
    return { placement: at(spot.root, spot.yaw), pose: GLOOMY_POSE(time) };
  };

  const gloomyCentreAt = (time: number): Vec3 => gloomyCentre(GLOOMY_SPOT(time), GLOOMY_POSE(time));

  /** The stars that circle his head while he is dizzy (beaten only), fading as he sits up. */
  const stars: Track<StarsState> = (time) => {
    const spot = GLOOMY_SPOT(time);
    const top = gloomyTop(spot, GLOOMY_POSE(time), HAT_HEIGHT.beaten).position;
    const level = byShot<NewYearEndingShotId, number>(script, 0, {
      rest: () => (beaten ? 1 : 0),
      hat: (l) => (beaten ? 1 - progress(l, 1.2, 2.6) : 0),
    })(time);
    return { position: [top[0], top[1] + 0.45, top[2]], level };
  };

  // --- Grandpa Tock --------------------------------------------------------------------------------------------------------

  const WALK_FROM: Vec3 = [8.5, 0, 4.5];
  const WALK_TO: Vec3 = [2.2, 0, 2.9];
  const walkYaw = Math.atan2(-(WALK_TO[2] - WALK_FROM[2]), WALK_TO[0] - WALK_FROM[0]);
  const facingGloomy = Math.atan2(
    -(GLOOMY_REST.root[2] - WALK_TO[2]),
    GLOOMY_REST.root[0] - WALK_TO[0],
  );
  const BESIDE: Vec3 = [2.7, 0, 3.1];

  const tockPose = (body: Partial<ReindeerPose>, extra: Partial<TockPose> = {}): TockPose => ({
    body: standing(body),
    watch: 0,
    wave: 0,
    time: 0,
    ...extra,
  });

  const tock: Track<Posed<TockPose>> = byShot<NewYearEndingShotId, Posed<TockPose>>(
    script,
    HIDDEN_TOCK,
    {
      hat: (l) => {
        const walk = progress(l, BEATS.walk.from, BEATS.walk.to, 'inOut');
        const position = lerp3(WALK_FROM, WALK_TO, walk);
        const walking = l > BEATS.walk.from && l < BEATS.walk.to;
        const u = Math.min(
          1,
          Math.max(0, (l - BEATS.walk.from) / (BEATS.walk.to - BEATS.walk.from)),
        );
        const distance = Math.hypot(WALK_TO[0] - WALK_FROM[0], WALK_TO[2] - WALK_FROM[2]);
        const speed = walking
          ? (distance * 6 * u * (1 - u)) / (BEATS.walk.to - BEATS.walk.from)
          : 0;
        const turn = progress(l, BEATS.walk.to - 0.8, BEATS.walk.to + 0.2, 'inOut');
        const offer =
          progress(l, BEATS.offer.from, BEATS.offer.to, 'out') *
          (1 - progress(l, BEATS.hatFlight.to + 0.4, BEATS.hatFlight.to + 1.2));
        return {
          placement: at(position, walkYaw + (facingGloomy - walkYaw) * turn, TOCK_RIG.scale),
          pose: tockPose(
            {
              stride: strideAt(walk * distance * 1.4),
              gallop: gallopForSpeed(speed, 5) * 0.6,
              idle: l * 1.3,
              head: 0.1,
              cheer: 0.35 * progress(l, BEATS.hatFlight.to + 0.6, BEATS.hatFlight.to + 1.2),
            },
            { offer, time: l },
          ),
        };
      },
      rainbow: (l) => ({
        placement: at(BESIDE, facingGloomy + 0.5, TOCK_RIG.scale),
        pose: tockPose({
          idle: l * 1.4,
          head: 0.5,
          cheer: progress(l, BEATS.arc.from, BEATS.arc.from + 0.6, 'out'),
          lift:
            0.2 *
            Math.max(0, Math.sin((l - BEATS.arc.from) * 6)) *
            progress(l, BEATS.arc.from, BEATS.arc.to),
        }),
      }),
      release: (l) => ({
        placement: at(BESIDE, FACING_CLASS + 0.3, TOCK_RIG.scale),
        pose: tockPose({
          idle: l * 1.4,
          head: 0.8,
          cheer: Math.max(...BEATS.releases.map((launch) => bump(l, launch + RISE_SECONDS, 1.2))),
        }),
      }),
      clock: (l) => ({
        placement: at(BESIDE, FACING_CLASS + 0.3, TOCK_RIG.scale),
        pose: tockPose(
          { idle: l * 1.4, head: 0.3 },
          { watch: progress(l, 3, 3.8) * (1 - progress(l, 6.6, 7.4)), time: l },
        ),
      }),
      countdown: (l) => {
        const beat = Math.max(...BEATS.count.map((at) => bump(l, at, 0.35)));
        return {
          placement: at(TOCK_LINE_SPOT, FACING_CLASS, TOCK_RIG.scale),
          pose: tockPose(
            { idle: l * 1.5, head: 0.3, lift: 0.15 * beat },
            { wave: progress(l, 3.6, 4.2), time: l },
          ),
        };
      },
      'new-year': (l) => ({
        placement: at(TOCK_LINE_SPOT, FACING_CLASS, TOCK_RIG.scale),
        pose: tockPose({
          idle: l * 1.6,
          head: 0.4,
          cheer: 1,
          lift: 0.35 * Math.max(0, Math.sin(l * 5.4 + 0.6)),
        }),
      }),
    },
  );

  // --- the party hat ------------------------------------------------------------------------------------------------------

  const hatHeight = (time: number): number => {
    const l = time - startOf('rainbow');
    // The hat rises with him as his blocks come back.
    if (l < 0) return HAT_HEIGHT[variant];
    return (
      HAT_HEIGHT[variant] +
      (HAT_HEIGHT_WHOLE - HAT_HEIGHT[variant]) * progress(l, BEATS.colours.from, BEATS.colours.to)
    );
  };

  const onGloomy = (time: number): Placement => {
    const pose = GLOOMY_POSE(time);
    const spot = GLOOMY_SPOT(time);
    const top = gloomyTop(spot, pose, hatHeight(time));
    return {
      visible: true,
      position: top.position,
      yaw: spot.yaw,
      scale: 1,
      pitch: top.tiltX,
      roll: top.tiltZ,
    };
  };

  const hat: Track<Placement> = (time) => {
    const l = time - startOf('hat');
    if (time < startOf('hat')) return NOWHERE;
    if (l < BEATS.hatFlight.from && time < startOf('rainbow')) {
      const tockNow = tock(time);
      const hand = tockLeftHand(tockNow.pose);
      const p = tockNow.placement;
      const where = toWorld(p.position, p.yaw, [hand[0], hand[1] - 0.1, hand[2]], p.scale);
      return { visible: true, position: where, yaw: p.yaw, scale: 0.85 };
    }
    if (l < BEATS.hatFlight.to && time < startOf('rainbow')) {
      const fromTime = startOf('hat') + BEATS.hatFlight.from;
      const tockThen = tock(fromTime);
      const hand = tockLeftHand(tockThen.pose);
      const p = tockThen.placement;
      const from = toWorld(p.position, p.yaw, [hand[0], hand[1] - 0.1, hand[2]], p.scale);
      const to = onGloomy(startOf('hat') + BEATS.hatFlight.to).position;
      const u = progress(l, BEATS.hatFlight.from, BEATS.hatFlight.to, 'inOut');
      const arc = Math.sin(u * Math.PI) * 0.9;
      const position = lerp3(from, to, u);
      return {
        visible: true,
        position: [position[0], position[1] + arc, position[2]],
        yaw: 0,
        scale: 0.85 + 0.15 * u,
      };
    }
    return onGloomy(time);
  };

  // --- the teams ---------------------------------------------------------------------------------------------------------

  const teamSegments = (
    index: number,
  ): Record<NewYearEndingShotId, (local: number) => Posed<ReindeerPose>> => {
    const ring = ringSlot(index);
    const line = lineSlot(index);
    const step = (l: number, from: number) => Math.max(0, Math.sin((l - from) * 6 + index * 1.1));
    return {
      rest: (l) => {
        const cheer = beaten ? 0.55 + 0.45 * step(l, 0) : 0;
        return {
          placement: at(ring.position, ring.yaw),
          pose: standing({
            idle: l * 1.6 + index,
            head: 0.15,
            cheer,
            lift: beaten ? 0.25 * step(l, 0.3) : 0,
          }),
        };
      },
      hat: (l) => ({
        placement: at(ring.position, ring.yaw),
        pose: standing({ idle: l * 1.5 + index, head: 0.2 }),
      }),
      rainbow: (l) => {
        const cheer = progress(l, BEATS.arc.from + 0.2, BEATS.arc.from + 0.8, 'out');
        return {
          placement: at(ring.position, ring.yaw),
          pose: standing({
            idle: l * 1.6 + index,
            head: 0.6,
            cheer,
            lift: 0.4 * cheer * step(l, 0),
          }),
        };
      },
      release: (l) => {
        const cheer = Math.max(
          ...BEATS.releases.map((launch) => bump(l, launch + RISE_SECONDS, 1.2)),
        );
        return {
          placement: at(ring.position, ring.yaw),
          pose: standing({
            idle: l * 1.6 + index,
            head: 0.85,
            cheer,
            lift: 0.25 * cheer * step(l, 0),
          }),
        };
      },
      clock: (l) => ({
        placement: at(ring.position, ring.yaw),
        pose: standing({ idle: l * 1.6 + index, head: 0.55 }),
      }),
      countdown: (l) => {
        const beat = Math.max(...BEATS.count.map((at) => bump(l, at, 0.35)));
        return {
          placement: at(line.position, line.yaw),
          pose: standing({
            idle: l * 1.6 + index,
            head: 0.3,
            cheer: 0.35 * beat,
            lift: 0.3 * beat,
          }),
        };
      },
      'new-year': (l) => ({
        placement: at(line.position, line.yaw),
        pose: standing({ idle: l * 1.8 + index, head: 0.5, cheer: 1, lift: 0.5 * step(l, 0) }),
      }),
    };
  };
  const shotsOf = (
    segments: Record<NewYearEndingShotId, (local: number) => Posed<ReindeerPose>>,
    shots: readonly NewYearEndingShotId[],
  ): Partial<Record<NewYearEndingShotId, (local: number) => Posed<ReindeerPose>>> =>
    Object.fromEntries(shots.map((shot) => [shot, segments[shot]]));
  const badged = badgedShots(variant);
  const quiet = script.shots.map((shot) => shot.id).filter((id) => !badged.includes(id));
  /** The teams with their badges, in the shots where nothing stands in front of them. */
  const team = (index: number): Track<Posed<ReindeerPose>> =>
    byShot(script, HIDDEN_RACER, shotsOf(teamSegments(index), badged));
  /**
   * The same teams while they stand round Gloomy, without their badges: a badge is drawn over everything (so it can always
   * be read in a race), and the badges of the teams behind him would be drawn across his face.
   */
  const quietTeam = (index: number): Track<Posed<ReindeerPose>> =>
    byShot(script, HIDDEN_RACER, shotsOf(teamSegments(index), quiet));

  // --- the clock and the light --------------------------------------------------------------------------------------------

  const countMinutes = (l: number): number => {
    let minutes = FROZEN_AT + 0.4;
    for (const beat of BEATS.count) minutes += 0.18 * progress(l, beat, beat + 0.2);
    return minutes + 0.05 * progress(l, 6.6, 8);
  };
  const clock: Track<ClockState> = byShot<NewYearEndingShotId, ClockState>(
    script,
    clockState(FROZEN_AT, 0, 1),
    {
      clock: (l) =>
        clockState(
          FROZEN_AT + 0.4 * progress(l, BEATS.clockStarts, 8, 'linear'),
          l < BEATS.clockStarts ? 0 : 1,
          1 - progress(l, BEATS.thaw.from, BEATS.thaw.to),
        ),
      countdown: (l) => clockState(countMinutes(l), 1, 0),
      'new-year': () => clockState(MIDNIGHT, 1, 0),
    },
  );

  const dim: Track<number> = byShot<NewYearEndingShotId, number>(script, 0, {
    rest: () => 0.45,
    hat: () => 0.45,
    rainbow: (l) => 0.45 - 0.15 * progress(l, BEATS.arc.from, BEATS.arc.to),
    release: () => 0.3,
    clock: (l) => 0.3 * (1 - progress(l, BEATS.lightsOn.from, BEATS.lightsOn.to)),
  });

  const rainbowReveal: Track<number> = (time) => {
    if (time < startOf('rainbow')) return 0;
    return progress(time - startOf('rainbow'), BEATS.arc.from, BEATS.arc.to, 'inOut');
  };

  // --- the fireworks -------------------------------------------------------------------------------------------------------

  const releaseStart = startOf('release');
  const RELEASED: Burst[] = BEATS.releases.flatMap((launch, v) =>
    [0, 1].map((r) => ({
      x: (r === 0 ? -1 : 1) * (3 + v * 1.6),
      y: 9.5 + ((v + r) % 3) * 1.1,
      z: -5 - r * 3 - v,
      start: releaseStart + launch + r * 0.12,
      color: FIREWORK_COLORS[(v * 2 + r) % FIREWORK_COLORS.length] ?? '#ffd23f',
      seed: 300 + v * 2 + r,
    })),
  );
  const RELEASE_ORIGIN = gloomyCentre(GLOOMY_REST, whole(0));

  const newYearStart = startOf('new-year');
  const MIDNIGHT_BURSTS: Burst[] = BEATS.midnightBursts.flatMap((launch, v) =>
    [0, 1, 2].slice(0, v % 2 === 0 ? 3 : 2).map((r) => ({
      x: -14 + ((v * 7 + r * 11) % 28),
      y: 10 + ((v + r) % 3) * 1.3,
      z: -15 - ((v + r) % 3) * 2,
      start: newYearStart + launch + r * 0.18,
      color: FIREWORK_COLORS[(v * 3 + r) % FIREWORK_COLORS.length] ?? '#ffd23f',
      seed: 500 + v * 3 + r,
    })),
  );

  /** The rockets that leave Gloomy climb from his middle (not from the ground) to where they burst. */
  const released = (index: number, time: number, out: SparkState): string => {
    const burst = RELEASED[Math.floor(index / BURST_POINTS)];
    out.light = 0;
    if (!burst) return '#000000';
    if (index % BURST_POINTS === 0) {
      const u = (time - burst.start) / RISE_SECONDS;
      if (u < 0 || u > 1) return burst.color;
      const climb = 1 - (1 - u) ** 2;
      out.x = RELEASE_ORIGIN[0] + (burst.x - RELEASE_ORIGIN[0]) * climb;
      out.y = RELEASE_ORIGIN[1] + (burst.y - RELEASE_ORIGIN[1]) * climb;
      out.z = RELEASE_ORIGIN[2] + (burst.z - RELEASE_ORIGIN[2]) * climb;
      out.light = 1;
      return '#fff6d8';
    }
    burstSpark(burst, index % BURST_POINTS, time, out);
    return burst.color;
  };

  const midnight = (index: number, time: number, out: SparkState): string =>
    skySpark(MIDNIGHT_BURSTS, BURST_POINTS, index, time, out);

  const confettiAge: Track<number> = (time) => time - (newYearStart + BEATS.confetti);

  // --- the cameras --------------------------------------------------------------------------------------------------------

  const restPosition = vec3Track([k3(0, 0, 3.4, 12.5), k3(8, 0.6, 3, 10.5)], 'inOut');
  const restFov = numberTrack([k(0, 60), k(8, 54)], 'inOut');

  // From the class's side to a side-on two-shot as Grandpa Tock reaches him (both faces in the picture), then it holds.
  const hatPosition = vec3Track(
    [k3(0, 1, 3.2, 13), k3(BEATS.walk.to, -4.6, 2.6, 7.6), k3(9, -4.2, 2.5, 7.2)],
    'inOut',
  );
  const hatFov = numberTrack([k(0, 62), k(BEATS.walk.to, 54), k(9, 52)], 'inOut');

  const rainbowPosition = vec3Track([k3(0, 0, 2.4, 20), k3(9, 0, 2.8, 23.5)], 'inOut');
  const rainbowTarget = vec3Track(
    [k3(0, 0, 3.2, -1), k3(3.4, 0, 3.6, -2), k3(6.4, 0, 5.2, -4)],
    'inOut',
  );
  const rainbowFov = numberTrack([k(0, 56), k(3.4, 58), k(6.4, 68), k(9, 70)], 'inOut');

  const releasePosition = vec3Track([k3(0, 0, 2.2, 13.5), k3(8, 0, 2.4, 12)], 'inOut');

  // Close on the clock while it starts again, then back to see the town light up and Gloomy float up beside the tower.
  const clockPosition = vec3Track(
    [
      k3(0, 0, CLOCK_FACE[1] + 0.1, CLOCK_FACE[2] + 7.2),
      k3(1.6, 0, CLOCK_FACE[1], CLOCK_FACE[2] + 7.8),
      k3(6, 0, 5.8, 17),
      k3(8, 0, 5.6, 17.6),
    ],
    'inOut',
  );
  const clockTarget = vec3Track(
    [k3(0, ...CLOCK_FACE), k3(1.6, ...CLOCK_FACE), k3(6, 0, 4.6, -3.5), k3(8, 0, 4.6, -3.5)],
    'inOut',
  );
  const clockFov = numberTrack([k(0, 44), k(1.6, 44), k(6, 64), k(8, 64)], 'inOut');

  const countPosition = vec3Track([k3(0, 0, 4.2, 22), k3(8, 0, 4, 21)], 'inOut');
  const countFov = numberTrack([k(0, 66), k(8, 64)], 'inOut');

  const partyPosition = vec3Track([k3(0, 0, 4, 21.5), k3(12, 0, 5, 24.5)], 'inOut');
  const partyTarget = vec3Track([k3(0, 0, 4.2, -2), k3(12, 0, 5.4, -4)], 'inOut');
  const partyFov = numberTrack([k(0, 66), k(12, 70)], 'inOut');

  const camera: Track<CameraState> = byShot<NewYearEndingShotId, CameraState>(
    script,
    { position: [0, 4, 20], target: [0, 3, 0], hfov: 60 },
    {
      rest: (l) => ({ position: restPosition(l), target: [0, 1.6, -0.5], hfov: restFov(l) }),
      hat: (l) => {
        const tockAt = tock(startOf('hat') + l).placement.position;
        const middle = lerp3(head(tockAt, 1.8), gloomyCentreAt(startOf('hat') + l), 0.5);
        return { position: hatPosition(l), target: middle, hfov: hatFov(l) };
      },
      rainbow: (l) => ({
        position: rainbowPosition(l),
        target: rainbowTarget(l),
        hfov: rainbowFov(l),
      }),
      release: (l) => ({
        position: releasePosition(l),
        target: [0, 5.4, -5],
        hfov: 70 - 4 * (l / 8),
      }),
      clock: (l) => ({ position: clockPosition(l), target: clockTarget(l), hfov: clockFov(l) }),
      countdown: (l) => ({ position: countPosition(l), target: [0, 3.8, -2], hfov: countFov(l) }),
      'new-year': (l) => ({
        position: partyPosition(l),
        target: partyTarget(l),
        hfov: partyFov(l),
      }),
    },
  );

  const lineEnds = (): Vec3[] => [
    head(lineSlot(0).position, 1.4),
    head(lineSlot(TEAM_COUNT - 1).position, 1.4),
  ];

  /** The points each shot must keep in the picture (above the caption plate), for the framing tests. */
  const subjects: Track<readonly Vec3[]> = byShot<NewYearEndingShotId, readonly Vec3[]>(
    script,
    [],
    {
      rest: (l) => [gloomyCentreAt(startOf('rest') + l)],
      hat: (l) => {
        const time = startOf('hat') + l;
        const tockHead = head(tock(time).placement.position, 2.4);
        return [gloomyCentreAt(time), tockHead];
      },
      rainbow: (l) => {
        const centre = gloomyCentreAt(startOf('rainbow') + l);
        return l > BEATS.arc.to ? [centre, ARC_TOP] : [centre];
      },
      release: (l) => [gloomyCentreAt(startOf('release') + l)],
      clock: (l) => (l < 6 ? [CLOCK_FACE] : [CLOCK_FACE, gloomyCentreAt(startOf('clock') + l)]),
      countdown: (l) => [...lineEnds(), CLOCK_FACE, gloomyCentreAt(startOf('countdown') + l)],
      'new-year': (l) => [...lineEnds(), CLOCK_FACE, gloomyCentreAt(startOf('new-year') + l)],
    },
  );

  return {
    script,
    camera,
    subjects,
    dim,
    clock,
    gloomy,
    gloomyCentreAt,
    stars,
    tock,
    hat,
    team: Array.from({ length: TEAM_COUNT }, (_, index) => team(index)),
    quietTeam: Array.from({ length: TEAM_COUNT }, (_, index) => quietTeam(index)),
    rainbowReveal,
    released,
    releasedCapacity: RELEASED.length * BURST_POINTS,
    releasedBursts: RELEASED,
    midnight,
    midnightCapacity: MIDNIGHT_BURSTS.length * BURST_POINTS,
    midnightBursts: MIDNIGHT_BURSTS,
    confettiAge,
    startOf,
  };
}

export type NewYearEndingDirection = ReturnType<typeof newYearEndingDirection>;

/** Both tellings, made once: the stage and the tests read the same objects. */
export const NEW_YEAR_ENDINGS: Readonly<Record<EndingVariant, NewYearEndingDirection>> = {
  beaten: newYearEndingDirection('beaten'),
  'worn-out': newYearEndingDirection('worn-out'),
};

/** Where the confetti of the celebration falls: over the line-up and the square in front of the tower. */
export const PARTY_CONFETTI: ConfettiArea = {
  width: 30,
  depth: 14,
  centerZ: 2,
  top: 13,
  bottom: 0,
};
