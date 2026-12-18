import type { Block } from '../../core/blocks';
import {
  CLOCK_TOWER,
  houseBlocks,
  lampBlocks,
  townRows,
  treeBlocks,
} from '../../scenery/block-town';
import type { TreeSpot } from '../../scenery/block-town';
import { pavingBlocks, TOWN_GROUND_Y, type PavedArea } from '../../scenery/paving';
import { seeded } from '../../scenery/random';
import type { Vec3 } from '../../../cinematics/track';

/**
 * Where everything stands in game 2's films (docs/GDD_NEW_YEAR.md §7): one block town, its square and the clock tower at
 * the back of the square. The scenery and the choreography both read these numbers, so a thing the story says is "at the
 * clock" is where the clock is drawn.
 */

/** The paved square: its top is the ground the characters stand on (y = 0). */
export const SQUARE: PavedArea = { minX: -18, maxX: 18, minZ: -12, maxZ: 16, top: 0 };

/** The clock tower at the back of the square, on the paving. */
export const TOWER = { position: [0, 0, -7] as Vec3, scale: 0.85 } as const;

/** The middle of the clock face, in the world. */
export const CLOCK_FACE: Vec3 = [
  TOWER.position[0],
  TOWER.position[1] + CLOCK_TOWER.faceY * TOWER.scale,
  TOWER.position[2] + CLOCK_TOWER.faceZ * TOWER.scale,
];
/** The top of the tower (the gold ball). */
export const TOWER_TOP: Vec3 = [
  TOWER.position[0],
  TOWER.position[1] + CLOCK_TOWER.height * TOWER.scale,
  TOWER.position[2],
];
/** In front of the tower's door. */
export const TOWER_DOOR: Vec3 = [TOWER.position[0], 0, TOWER.position[2] + 1.9];

/** The edge of what the camera may ever see: the ground ends well outside it. */
export const WORLD_RADIUS = 90;

/** The houses round the square (facing the class), trees behind it and lamp posts round its edge. */
export function townBlocks(): Block[] {
  const ground = TOWN_GROUND_Y;
  const houses = townRows(2026, [
    { z: SQUARE.minZ - 3, y: ground, from: -46, to: 46 },
    { z: SQUARE.minZ - 8.5, y: ground, from: -52, to: 52, scale: 1.2 },
    { z: SQUARE.minZ - 15, y: ground, from: -58, to: 58, scale: 1.4 },
    // Two short rows down each side of the square.
    { z: -1, y: ground, from: SQUARE.maxX + 2.5, to: 44 },
    { z: 9, y: ground, from: SQUARE.maxX + 3, to: 46, scale: 1.1 },
    { z: -1, y: ground, from: -44, to: SQUARE.minX - 2.5 },
    { z: 9, y: ground, from: -46, to: SQUARE.minX - 3, scale: 1.1 },
  ]);

  const random = seeded(31);
  const trees: TreeSpot[] = [];
  for (let x = -34; x <= 34; x += 5 + random() * 2.5) {
    trees.push({
      x,
      z: SQUARE.minZ - 1.2 + (random() - 0.5) * 0.4,
      y: ground,
      scale: 0.9 + random() * 0.35,
      shade: Math.floor(random() * 3),
    });
  }
  for (const side of [-1, 1]) {
    for (const z of [-8, 3.5, 13]) {
      trees.push({ x: side * (SQUARE.maxX + 1.3), z, y: ground, scale: 1, shade: 1 });
    }
  }

  const lamps: Block[] = [];
  for (const x of [-13, -5.5, 5.5, 13]) lamps.push(...lampBlocks(x, SQUARE.minZ + 0.6, SQUARE.top));
  for (const side of [-1, 1]) {
    for (const z of [-4, 4, 12]) {
      lamps.push(...lampBlocks(side * (SQUARE.maxX - 0.6), z, SQUARE.top));
    }
  }
  return [...houses.flatMap(houseBlocks), ...trees.flatMap(treeBlocks), ...lamps];
}

/** The square's paving. */
export function squareBlocks(): Block[] {
  return pavingBlocks(SQUARE);
}

// --- where the people stand --------------------------------------------------------------------------------------------

export const TEAM_COUNT = 10;

/**
 * The crowd waiting in the square before midnight: the ten teams in two loose rows between the tower and the class,
 * facing the class. Always the same places.
 */
export const CROWD: readonly Vec3[] = (() => {
  const random = seeded(2027);
  return Array.from({ length: TEAM_COUNT }, (_, index): Vec3 => {
    const front = index % 2 === 1;
    const x = -8.1 + index * 1.8 + (random() - 0.5) * 0.5;
    const z = (front ? 4.4 : 1.6) + (random() - 0.5) * 0.8;
    return [x, 0, z];
  });
})();

/** The line-up of the rally and the countdown: five teams either side of a gap in the middle, bulging towards the class. */
const LINE = { gap: 1.9, spacing: 1.9, z: 3.4, bulge: 1.0, fan: 0.28 };
const HALF = TEAM_COUNT / 2;
const REACH = LINE.gap + (HALF - 1) * LINE.spacing;

/** Facing the class (+z): a model that looks along +x turned this much about the up axis. */
export const FACING_CLASS = -Math.PI / 2;

/** Where team `index` (0 … 9) stands in the line-up, and the way it faces: the class, fanned out a little. */
export function lineSlot(index: number): { position: Vec3; yaw: number } {
  const side = index < HALF ? -1 : 1;
  const step = index < HALF ? HALF - 1 - index : index - HALF;
  const x = side * (LINE.gap + step * LINE.spacing);
  const across = x / REACH;
  return {
    position: [x, 0, LINE.z + LINE.bulge * (1 - across * across)],
    yaw: FACING_CLASS + LINE.fan * across,
  };
}

/** Grandpa Tock's place in the middle of the line-up, a step behind it. */
export const TOCK_LINE_SPOT: Vec3 = [0, 0, LINE.z + 0.2];
