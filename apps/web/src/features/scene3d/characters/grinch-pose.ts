/**
 * What the Grinch is doing, as plain numbers: a scene computes them from the battle's timeline every frame and hands them
 * to `GrinchHandle.apply`. Pure helpers here are unit-tested.
 */
export interface GrinchPose {
  /** Slow phase (radians) of his breathing and swagger. */
  idle: number;
  /** 0 … 1: recoiling from a hit (leans back, squashes, flashes). */
  hit: number;
  /** 0 … 1: how far he has fallen over (1 = lying on his back, beaten). */
  down: number;
  /** 0 … 1: slumped and tired, but still on his feet. */
  slump: number;
  /** 0 … 1: arms thrown up, gloating. */
  gloat: number;
}

export const GRINCH_IDLE: Readonly<GrinchPose> = { idle: 0, hit: 0, down: 0, slump: 0, gloat: 0 };

export function grinchPose(overrides: Partial<GrinchPose> = {}): GrinchPose {
  return { ...GRINCH_IDLE, ...overrides };
}

/** The numbers that move the pieces: separated from the 3D objects so they can be checked without a GPU. */
export interface GrinchTransform {
  bodyY: number;
  bodyTiltX: number;
  bodyScale: readonly [number, number, number];
  headTiltX: number;
  headTiltZ: number;
  /** Rotations about z that swing the arms: the left one is negative when it swings out, the right one positive. */
  armLeftZ: number;
  armRightZ: number;
  /** Red flash on the fur, 0 … 1. */
  flash: number;
}

const ease = (u: number) => u * u * (3 - 2 * u);

/**
 * How far an arm swings out from hanging at his side, in radians: a little when relaxed, wide when he gloats or flops.
 * Positive is outward for the arm on his right (+x); the left arm turns the other way, so the two mirror each other.
 */
function armSwing(pose: GrinchPose, down: number, phase: number): number {
  return (
    0.2 +
    pose.gloat * 2.5 +
    down * 1.1 +
    Math.sin(pose.idle * 1.3 + phase) * 0.05 -
    pose.slump * 0.1
  );
}

export function grinchTransform(pose: GrinchPose): GrinchTransform {
  const breath = Math.sin(pose.idle);
  const standing = 1 - pose.down;
  const down = ease(pose.down);
  const squash = 1 - pose.hit * 0.14 + breath * 0.015 * standing;
  const stretch = 1 / Math.sqrt(squash);
  return {
    // Falling over backwards around the feet; his back then rests on the snow, so the body is lifted by its own thickness.
    bodyY: down * 0.82 + Math.abs(Math.sin(pose.idle * 0.5)) * 0.03 * standing,
    bodyTiltX:
      -down * 1.5 -
      pose.hit * 0.3 * standing +
      pose.slump * 0.22 +
      Math.sin(pose.idle * 0.5) * 0.02 * standing,
    bodyScale: [stretch, squash, stretch],
    headTiltX: pose.slump * 0.45 - pose.hit * 0.25 + down * 0.3,
    headTiltZ: Math.sin(pose.idle * 0.7) * 0.08 * standing - pose.hit * 0.12,
    armLeftZ: -armSwing(pose, down, 0),
    armRightZ: armSwing(pose, down, 1),
    flash: pose.hit,
  };
}
