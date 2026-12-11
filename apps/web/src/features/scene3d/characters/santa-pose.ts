import type { SantaMood } from './santa-geometry';

/**
 * What Santa is doing, as plain numbers: a film computes them from its clock every frame and hands them to
 * `SantaHandle.apply`. The maths that turns them into rotations is pure and unit-tested.
 */
export interface SantaPose {
  /** Walking phase (radians): advance it with the distance walked. */
  stride: number;
  /** 0 = standing … 1 = walking: how far the legs and arms swing. */
  walk: number;
  /** 0 … 1: sitting on the ground with the legs stretched out in front. */
  sit: number;
  /** 0 … 1: bowed over, shoulders forward and head down. */
  slump: number;
  /** An arm's angles, added to the walking swing: `[x, z]` — x swings it forward (negative) or back, z lifts it out sideways. */
  armLeft: readonly [number, number];
  armRight: readonly [number, number];
  /** Turning the head left or right, and nodding (positive is down), in radians. */
  look: number;
  nod: number;
  /** Height above the ground in world units: a hop, or a fall. */
  lift: number;
  /** Slow phase (radians) of the breathing. */
  idle: number;
  mood: SantaMood;
}

export const SANTA_STANDING: Readonly<SantaPose> = {
  stride: 0,
  walk: 0,
  sit: 0,
  slump: 0,
  armLeft: [0, 0],
  armRight: [0, 0],
  look: 0,
  nod: 0,
  lift: 0,
  idle: 0,
  mood: 'jolly',
};

export function santaPose(overrides: Partial<SantaPose> = {}): SantaPose {
  return { ...SANTA_STANDING, ...overrides };
}

/** How far a stride carries him, in world units. */
export const SANTA_STRIDE_LENGTH = 1.5;

/** Stride phase after walking `distance` world units. */
export function santaStrideAt(distance: number): number {
  return (distance / SANTA_STRIDE_LENGTH) * Math.PI * 2;
}

export interface SantaTransform {
  /** The hips' height above where the feet would stand (negative when sitting). */
  hipsDrop: number;
  /** The upper body's bow around the hips (positive = forward). */
  bowX: number;
  headTiltX: number;
  headYaw: number;
  headTiltZ: number;
  legLeftX: number;
  legRightX: number;
  /** Arm rotations `[x, z]`; the left arm's z is negative when it swings out, the right one's positive. */
  armLeft: readonly [number, number];
  armRight: readonly [number, number];
  /** A little vertical bob from walking and breathing. */
  bobY: number;
  /** How much the whole figure is squashed (breathing). */
  breath: number;
}

/** How far the hips drop when sitting: the seat rests on the snow. */
export const SIT_DROP = 0.7;

const smooth = (u: number) => u * u * (3 - 2 * u);

export function santaTransform(pose: SantaPose): SantaTransform {
  const sit = smooth(pose.sit);
  const swing = Math.sin(pose.stride) * 0.75 * pose.walk * (1 - sit);
  const slump = smooth(pose.slump);
  return {
    hipsDrop: 0 - sit * SIT_DROP,
    bowX: slump * 0.38 + sit * 0.1,
    headTiltX: pose.nod + slump * 0.42,
    headYaw: pose.look,
    headTiltZ: Math.sin(pose.idle * 0.6) * 0.04,
    // Seated, both legs point forward (−90° about x brings the leg that hangs down round to point along +z).
    legLeftX: -swing - sit * (Math.PI / 2),
    legRightX: swing - sit * (Math.PI / 2),
    // The arms swing against the legs when he walks.
    armLeft: [pose.armLeft[0] + swing * 0.7, pose.armLeft[1] - 0.18],
    armRight: [pose.armRight[0] - swing * 0.7, pose.armRight[1] + 0.18],
    bobY: pose.lift + Math.abs(Math.sin(pose.stride)) * 0.07 * pose.walk * (1 - sit),
    breath: Math.sin(pose.idle) * 0.012,
  };
}
