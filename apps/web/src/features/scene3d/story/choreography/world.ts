import { mountainFace } from '../../scenery/mountain-face';
import type { Vec3 } from '../../../cinematics/track';

/**
 * Where everything stands in the story's one continuous world. The village is at the origin, the Grinch's mountain is far to
 * the right (+x) and the open snow between them is where the sleigh comes down. The scenery and the choreography both read
 * these numbers, so a thing the story says is "at the cave" is where the cave is drawn.
 */

export const TREE_SPOT: Vec3 = [-1, 0, -3];

export const MOUNTAIN = { x: 26, z: -14, baseY: 0, radius: 8, height: 16 } as const;

/** The face of the mountain that looks out over the snow towards the village. */
const FACE = 8;
const CAVE_FACE = mountainFace(MOUNTAIN, FACE, 1.5);
const LEDGE_FACE = mountainFace(MOUNTAIN, FACE, 7.2);

/** Which way the mountain face looks, as a turn about the up axis (a +z-facing actor turned by this looks outwards). */
export const FACE_TURN = CAVE_FACE.turn;
const OUT: readonly [number, number] = [Math.sin(FACE_TURN), Math.cos(FACE_TURN)];

/** The mouth of the cave glowing green. */
export const CAVE = {
  position: CAVE_FACE.position,
  turn: CAVE_FACE.turn,
  lean: CAVE_FACE.lean,
  width: 2.4,
} as const;

/** The rocky shelf high on the mountain where the Grinch watches the sky: his feet stand at `feet`. */
export const LEDGE = {
  feet: [
    LEDGE_FACE.position[0] + OUT[0] * 1.1,
    LEDGE_FACE.position[1] + 0.05,
    LEDGE_FACE.position[2] + OUT[1] * 1.1,
  ] as Vec3,
  /** The shelf itself (a flat rock): its middle, top and size. */
  centre: [
    LEDGE_FACE.position[0] + OUT[0] * 0.9,
    LEDGE_FACE.position[1] - 0.3,
    LEDGE_FACE.position[2] + OUT[1] * 0.9,
  ] as Vec3,
  radius: 2.3,
} as const;

/** The snow in front of the cave, where the Grinch lies (or sits) when he has lost. */
export const CAVE_FRONT: Vec3 = [
  CAVE_FACE.position[0] + OUT[0] * 3.6,
  0,
  CAVE_FACE.position[2] + OUT[1] * 3.6,
];

/** Where the sleigh comes down. */
export const CRASH_SITE: Vec3 = [12, 0, 0];

/** Where the catapult stands, at the foot of the mountain, throwing towards the village (−x). */
export const CATAPULT_SPOT: Vec3 = [19.5, 0, -3.2];

/** The edge of what the camera may ever see: the ground ends well outside it. */
export const WORLD_RADIUS = 90;
