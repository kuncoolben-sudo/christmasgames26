import { TEAM_COUNT } from '@reindeer/shared';
import { fitCameraToBox, type CameraPlan, type ShownBox } from '../core/camera-fit';
import type { Vec3 } from '../core/geometry';
import { GLOOMY_RIG } from '../characters/gloomy-geometry';
import { GRINCH_RIG } from '../characters/grinch-geometry';

/**
 * The boss arena in world units — pure geometry, so the layout is tested without a GPU.
 *
 * The camera stands behind the ten reindeer, who fan out in an arc facing the Grinch; he stands in front of his cave at
 * the far end, looking back at the class. Everybody sees every reindeer, and the baubles fly away from the camera towards
 * him.
 */
export const GRINCH_SPOT: Vec3 = [0, 0, -5.4];
/** The reindeer stand on this circle around the Grinch … */
export const ARENA_RADIUS = 5.6;
/** … between −ARC and +ARC, measured from the line from him to the camera. */
export const ARC_HALF_ANGLE = (58 * Math.PI) / 180;

/** Where a reindeer stands and which way it faces (rotation about y; the reindeer model faces +x). */
export function squadSlot(
  index: number,
  count: number = TEAM_COUNT,
): { position: Vec3; yaw: number } {
  const t = count <= 1 ? 0.5 : index / (count - 1);
  const angle = -ARC_HALF_ANGLE + 2 * ARC_HALF_ANGLE * t;
  return {
    position: [
      GRINCH_SPOT[0] + ARENA_RADIUS * Math.sin(angle),
      0,
      GRINCH_SPOT[2] + ARENA_RADIUS * Math.cos(angle),
    ],
    yaw: Math.PI / 2 + angle,
  };
}

/** Where a bauble leaves a reindeer: above its saddle, a little ahead of it. */
export function throwOrigin(index: number): Vec3 {
  const { position, yaw } = squadSlot(index);
  const ahead = 0.35;
  return [position[0] + Math.cos(yaw) * ahead, 1.45, position[2] - Math.sin(yaw) * ahead];
}

/** Where the baubles hit: the middle of the Grinch's chest, on the side that faces the class. */
export const GRINCH_CHEST: Vec3 = [GRINCH_SPOT[0], GRINCH_RIG.chestY, GRINCH_SPOT[2] + 0.75];
/** Above his hat: where the damage numbers float up from. */
export const GRINCH_TOP: Vec3 = [GRINCH_SPOT[0], GRINCH_RIG.topY + 0.2, GRINCH_SPOT[2]];

/** Game 2: Gloomy floats over the same spot as the Grinch; the fireworks burst on the middle of his front … */
export const GLOOMY_TARGET: Vec3 = [
  GRINCH_SPOT[0],
  GLOOMY_RIG.floatY,
  GRINCH_SPOT[2] + GLOOMY_RIG.faceZ - 0.05,
];
/** … and the numbers float up from above his highest puff. */
export const GLOOMY_TOP: Vec3 = [
  GRINCH_SPOT[0],
  GLOOMY_RIG.floatY + GLOOMY_RIG.top + 0.3,
  GRINCH_SPOT[2],
];

/** A point `u` (0 … 1) of the way from `from` to `to`, lifted into an arc `height` high in the middle. */
export function arcPoint(from: Vec3, to: Vec3, u: number, height: number): Vec3 {
  return [
    from[0] + (to[0] - from[0]) * u,
    from[1] + (to[1] - from[1]) * u + height * 4 * u * (1 - u),
    from[2] + (to[2] - from[2]) * u,
  ];
}

/** Which way something flying along `arcPoint` is heading at `u`: a unit vector (a rocket points along it). */
export function arcDirection(from: Vec3, to: Vec3, u: number, height: number): Vec3 {
  const x = to[0] - from[0];
  const y = to[1] - from[1] + height * 4 * (1 - 2 * u);
  const z = to[2] - from[2];
  const length = Math.hypot(x, y, z) || 1;
  return [x / length, y / length, z / length];
}

/** What the camera must always show: the whole arc of reindeer, the Grinch from his feet to his hat, and the floating numbers. */
export const ARENA_BOX: ShownBox = {
  minX: -ARENA_RADIUS * Math.sin(ARC_HALF_ANGLE) - 0.95,
  maxX: ARENA_RADIUS * Math.sin(ARC_HALF_ANGLE) + 0.95,
  minZ: GRINCH_SPOT[2] - 1.5,
  maxZ: GRINCH_SPOT[2] + ARENA_RADIUS + 0.9,
  minY: -0.3,
  maxY: 5.4,
};

const ELEVATION = (21 * Math.PI) / 180;
const FOV = 34;
/** The strip along the bottom kept free for the caption, as a fraction of the height. */
const CAPTION_RESERVED = 0.1;

export function fitArenaCamera(aspect: number): CameraPlan {
  return fitCameraToBox(ARENA_BOX, aspect, {
    fov: FOV,
    elevation: ELEVATION,
    aimZ: (ARENA_BOX.minZ + ARENA_BOX.maxZ) / 2,
    aimY: 1.8,
    reserve: { bottom: CAPTION_RESERVED },
  });
}
