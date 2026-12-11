/**
 * What a reindeer is doing, as plain numbers. A scene computes these from its timeline every frame and hands them to
 * `ReindeerHandle.apply` — no React state in the animation loop. Pure helpers here are unit-tested.
 */
export interface ReindeerPose {
  /** Stride phase (radians): advance it with the distance run. */
  stride: number;
  /** 0 = standing … 1 = full gallop: how far the legs swing and how much the body bobs. */
  gallop: number;
  /** Height above the ground (jumps, throws), in world units. */
  lift: number;
  /** Head: −1 down … 0 level … 1 up. */
  head: number;
  /** 0 … 1: front legs up, a little rear-up — cheering. */
  cheer: number;
  /** Slow phase (radians) of the breathing and head sway when standing still. */
  idle: number;
  /** Body squash (< 1) or stretch (> 1) around the feet. */
  squash: number;
}

export const STANDING: Readonly<ReindeerPose> = {
  stride: 0,
  gallop: 0,
  lift: 0,
  head: 0,
  cheer: 0,
  idle: 0,
  squash: 1,
};

/** A fresh pose, standing still. */
export function standing(overrides: Partial<ReindeerPose> = {}): ReindeerPose {
  return { ...STANDING, ...overrides };
}

/** How far a stride carries a reindeer, in world units: the legs turn once for each stride. */
export const STRIDE_LENGTH = 1.7;

/** Stride phase after running `distance` world units. */
export function strideAt(distance: number): number {
  return (distance / STRIDE_LENGTH) * Math.PI * 2;
}

/** How hard the legs work at a given ground speed (world units per second): 0 standing … 1 flat out. */
export function gallopForSpeed(speed: number, topSpeed = 5): number {
  if (topSpeed <= 0) return 0;
  return Math.min(1, Math.max(0, Math.abs(speed) / topSpeed));
}

/** Leg swing angles (radians) for the two diagonal pairs: front-left + back-right, front-right + back-left. */
export function legAngles(pose: Pick<ReindeerPose, 'stride' | 'gallop' | 'cheer'>): {
  frontLeft: number;
  frontRight: number;
  backLeft: number;
  backRight: number;
} {
  const swing = Math.sin(pose.stride) * 0.95 * pose.gallop;
  const raised = pose.cheer * 1.2;
  return {
    frontLeft: swing + raised,
    frontRight: -swing + raised,
    backLeft: -swing,
    backRight: swing,
  };
}

/** Vertical position of the body: the bob of a gallop, a small breath when standing, plus any jump. */
export function bodyHeight(
  pose: Pick<ReindeerPose, 'stride' | 'gallop' | 'lift' | 'idle'>,
): number {
  const bob = pose.gallop * 0.09 * Math.abs(Math.sin(pose.stride));
  const breath = (1 - pose.gallop) * 0.012 * Math.sin(pose.idle);
  return pose.lift + bob + breath;
}
