import { GLOOMY_RIG } from '../../characters/gloomy-geometry';
import { gloomyTransform, type GloomyPose } from '../../characters/gloomy-pose';
import type { ReindeerPose } from '../../characters/pose';
import { standing } from '../../characters/pose';
import type { TockPose } from '../../characters/tock-pose';
import type { ClockState } from '../../scenery/ClockTower';
import { seeded } from '../../scenery/random';
import { burstSpark, type Burst, type SparkState } from '../props/sparks';
import { NOWHERE, toWorld, type Placement, type Posed } from '../stage/placement';
import type { Vec3 } from '../../../cinematics/track';

/**
 * The pieces game 2's two films share: Gloomy's mouth and the top of his head in the world, the rockets he swallows (and
 * lets go), the frost he blows, a bump of joy, and the "not on stage" poses. All pure functions of the film's time.
 */

/** Where Gloomy is: his root (the ground below him) and the way he faces (0 = the class, like the Grinch). */
export interface GloomySpot {
  root: Vec3;
  yaw: number;
}

const placeGloomy = (spot: GloomySpot, local: Vec3): Vec3 => toWorld(spot.root, spot.yaw, local);

/** The middle of Gloomy's cloud in the world, for a pose. */
export function gloomyCentre(spot: GloomySpot, pose: GloomyPose): Vec3 {
  return placeGloomy(spot, gloomyTransform(pose).center);
}

/** His mouth in the world: on his face, below its middle. */
export function gloomyMouth(spot: GloomySpot, pose: GloomyPose): Vec3 {
  const move = gloomyTransform(pose);
  const [sx, sy, sz] = move.scale;
  void sx;
  return placeGloomy(spot, [
    move.center[0],
    move.center[1] - 0.3 * sy,
    move.center[2] + GLOOMY_RIG.faceZ * sz,
  ]);
}

/**
 * The top of Gloomy's head (`height` above his middle, before his puff and tilt) in the world, and the tilt of his cloud:
 * where a hat put on him sits, and how it leans with him.
 */
export function gloomyTop(
  spot: GloomySpot,
  pose: GloomyPose,
  height: number,
): { position: Vec3; tiltX: number; tiltZ: number } {
  const move = gloomyTransform(pose);
  const h = height * move.scale[1];
  // The cloud's group turns about its middle: x first (leaning back), then z (tipping over), as three.js does for XYZ.
  const x = -h * Math.sin(move.tiltZ);
  const yz = h * Math.cos(move.tiltZ);
  const local: Vec3 = [
    move.center[0] + x,
    move.center[1] + yz * Math.cos(move.tiltX),
    move.center[2] + yz * Math.sin(move.tiltX),
  ];
  return { position: placeGloomy(spot, local), tiltX: move.tiltX, tiltZ: move.tiltZ };
}

export const HIDDEN_RACER: Posed<ReindeerPose> = { placement: NOWHERE, pose: standing() };
export const HIDDEN_TOCK: Posed<TockPose> = {
  placement: NOWHERE,
  pose: { body: standing(), watch: 0, wave: 0, time: 0 },
};
export const HIDDEN: Placement = NOWHERE;

/** 0 … 1 … 0 over `length` seconds after `at`: a cheer, a gulp, a flash. */
export function bump(time: number, at: number, length: number): number {
  const u = (time - at) / length;
  return u <= 0 || u >= 1 ? 0 : Math.sin(u * Math.PI);
}

/** The clock at a moment: a number of minutes that ticks on (each tick eased over a fifth of a second). */
export function tickingMinutes(time: number, from: number, ticks: readonly number[]): number {
  let minutes = from;
  for (const at of ticks) {
    const u = (time - at) / 0.2;
    if (u >= 1) minutes += 1;
    else if (u > 0) minutes += u * u * (3 - 2 * u);
  }
  return minutes;
}

export function clockState(minutes: number, lit: number, frost: number): ClockState {
  return { minutes, lit, frost };
}

// --- rockets -------------------------------------------------------------------------------------------------------------

/** A rocket flying from `from` to `to` between two moments of the film (seconds), climbing before it bends. */
export interface RocketFlight {
  from: Vec3;
  to: Vec3;
  start: number;
  end: number;
  color: string;
}

/** Each rocket is a bright head and a fading tail of this many sparks. */
export const ROCKET_SPARKS = 10;

/** Where a rocket is `u` (0 … 1) of the way along its flight: up first, then curving over to where it goes. */
export function rocketPoint(flight: RocketFlight, u: number): Vec3 {
  const a = flight.from;
  const b = flight.to;
  // A curve through a point high above the start: the rocket climbs, then bends towards the target.
  const c: Vec3 = [a[0] + (b[0] - a[0]) * 0.15, Math.max(a[1], b[1]) + 2.2, a[2]];
  const v = 1 - u;
  return [
    v * v * a[0] + 2 * v * u * c[0] + u * u * b[0],
    v * v * a[1] + 2 * v * u * c[1] + u * u * b[1],
    v * v * a[2] + 2 * v * u * c[2] + u * u * b[2],
  ];
}

/** Spark `index` of a set of rocket flights at `time`: spark 0 of each rocket is its head, the rest its tail. */
export function rocketSpark(
  flights: readonly RocketFlight[],
  index: number,
  time: number,
  out: SparkState,
): string {
  out.light = 0;
  const flight = flights[Math.floor(index / ROCKET_SPARKS)];
  if (!flight) return '#000000';
  const back = index % ROCKET_SPARKS;
  const length = flight.end - flight.start;
  const u = (time - flight.start) / length - back * 0.035;
  if (u < 0 || u > 1) return flight.color;
  const point = rocketPoint(flight, u * u * (2 - u));
  out.x = point[0];
  out.y = point[1];
  out.z = point[2];
  out.light = back === 0 ? 1 : (1 - back / ROCKET_SPARKS) * 0.8;
  return back === 0 ? '#fff6d8' : flight.color;
}

// --- a stream of frost ---------------------------------------------------------------------------------------------------

export const FROST_SPARKS = 48;
const FROST_COLORS = ['#e8f8ff', '#bfe6ff', '#ffffff'] as const;

/** Spark `index` of a cold wind blown from `from` to `to` while `window` lasts. */
export function frostSpark(
  from: Vec3,
  to: Vec3,
  window: { from: number; to: number },
  index: number,
  time: number,
  out: SparkState,
): string {
  out.light = 0;
  if (time < window.from || time > window.to + 0.7) return '#ffffff';
  const random = seeded(8800 + index);
  const period = 0.7;
  const u = ((time - window.from) / period + index / FROST_SPARKS) % 1;
  // A spark only sets off while the wind blows, and finishes its trip after.
  const leftAt = time - u * period;
  if (leftAt < window.from || leftAt > window.to) return '#ffffff';
  const spread = 0.15 + u * 0.7;
  out.x = from[0] + (to[0] - from[0]) * u + (random() - 0.5) * spread;
  out.y = from[1] + (to[1] - from[1]) * u + (random() - 0.5) * spread;
  out.z = from[2] + (to[2] - from[2]) * u + (random() - 0.5) * spread * 0.5;
  out.light = Math.min(1, u * 5) * (1 - u * 0.5);
  return FROST_COLORS[index % FROST_COLORS.length] ?? '#ffffff';
}

// --- fireworks -------------------------------------------------------------------------------------------------------------

/** Spark `index` of a list of bursts (each `BURST_POINTS` sparks), the rocket climbing from the ground. */
export function skySpark(
  bursts: readonly Burst[],
  perBurst: number,
  index: number,
  time: number,
  out: SparkState,
): string {
  const burst = bursts[Math.floor(index / perBurst)];
  out.light = 0;
  if (!burst) return '#000000';
  burstSpark(burst, index % perBurst, time, out);
  return burst.color;
}

export const FIREWORK_COLORS = [
  '#ffd23f',
  '#ff5fa2',
  '#4fd8ff',
  '#b18cff',
  '#6bff9e',
  '#fff6d8',
  '#ff8a3d',
] as const;
