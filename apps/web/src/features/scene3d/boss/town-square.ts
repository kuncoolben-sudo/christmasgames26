import type { Block } from '../core/blocks';
import type { Vec3 } from '../core/geometry';
import {
  lampBlocks,
  houseBlocks,
  townRows,
  TOWN_COLORS,
  treeBlocks,
  type HouseSpot,
  type TreeSpot,
} from '../scenery/block-town';
import { pavingBlocks, TOWN_GROUND_Y, type PavedArea } from '../scenery/paving';
import { seeded } from '../scenery/random';
import { GRINCH_SPOT } from './arena-layout';

/**
 * Game 2's arena (docs/GDD_NEW_YEAR.md §5): the town square on New Year's Eve, as lists of blocks — pure data, tested without
 * a GPU. The square is a paved platform one step above the grass, its top at y = 0, where the ten teams stand; Gloomy
 * hangs over the pool in its middle (his rain falls into it), the clock he froze rises behind him, and the town crowds
 * round the other three sides.
 */

/** The grass around the square, as low as the race's. */
export const SQUARE_GROUND_Y = TOWN_GROUND_Y;
/** The paved platform: from in front of the teams' arc to behind the pool. */
export const SQUARE: PavedArea = { minX: -9.2, maxX: 9.2, minZ: -12.2, maxZ: 3.8, top: 0 };
/** The pool under Gloomy. */
export const POOL = {
  x: GRINCH_SPOT[0],
  z: GRINCH_SPOT[2],
  size: 3.9,
  rim: 0.4,
  rimTop: 0.34,
  water: 0.14,
} as const;

/** The square's paving, with the pool's floor left bare. */
export function squarePaving(): Block[] {
  return pavingBlocks(SQUARE, POOL);
}
/**
 * The clock tower behind the square, to Gloomy's left (the class's right), so its face — stopped at one minute to midnight —
 * shows beside him and not behind him: a tower of `CLOCK_TOWER`'s size, scaled.
 */
export const SQUARE_TOWER: { position: Vec3; scale: number } = {
  position: [6.2, SQUARE_GROUND_Y, -15],
  scale: 0.62,
};

const WATER = '#5fa8e8';

/** The pool: a square stone rim, a step high, round a sheet of water. */
export function poolBlocks(): Block[] {
  const { x, z, size, rim, rimTop, water } = POOL;
  const height = rimTop - SQUARE.top;
  const y = SQUARE.top + height / 2;
  const inner = size - rim * 2;
  return [
    {
      size: [size, height, rim],
      color: TOWN_COLORS.stone,
      position: [x, y, z + size / 2 - rim / 2],
    },
    {
      size: [size, height, rim],
      color: TOWN_COLORS.stone,
      position: [x, y, z - size / 2 + rim / 2],
    },
    {
      size: [rim, height, inner],
      color: TOWN_COLORS.stone,
      position: [x - size / 2 + rim / 2, y, z],
    },
    {
      size: [rim, height, inner],
      color: TOWN_COLORS.stone,
      position: [x + size / 2 - rim / 2, y, z],
    },
    { size: [inner, 0.04, inner], color: WATER, position: [x, water, z], detail: true },
  ];
}

/** Ground no house may stand on: the square (and a path round it) and the foot of the tower. */
const KEEP_CLEAR = [
  {
    minX: SQUARE.minX - 0.8,
    maxX: SQUARE.maxX + 0.8,
    minZ: SQUARE.minZ - 0.8,
    maxZ: SQUARE.maxZ + 0.8,
  },
  {
    minX: SQUARE_TOWER.position[0] - 2.3,
    maxX: SQUARE_TOWER.position[0] + 2.3,
    minZ: SQUARE_TOWER.position[2] - 2.3,
    maxZ: SQUARE_TOWER.position[2] + 2.3,
  },
] as const;

function inTheWay(spot: HouseSpot): boolean {
  const [w, , d] = spot.size;
  return KEEP_CLEAR.some(
    (area) =>
      spot.x + w / 2 > area.minX &&
      spot.x - w / 2 < area.maxX &&
      spot.z + d / 2 > area.minZ &&
      spot.z - d / 2 < area.maxZ,
  );
}

/** The houses on the two sides and at the back, block trees between them, and lamp posts round the square. */
export function squareTownBlocks(): Block[] {
  const ground = SQUARE_GROUND_Y;
  const rows = [
    // Rows across the whole town, nearest first; the houses face the class. Whatever would stand on the square or at the
    // foot of the tower is left out, so the sides and the back fill in on their own.
    { z: 2.4, y: ground, from: -34, to: 34 },
    { z: -3.4, y: ground, from: -35, to: 35, scale: 1.05 },
    { z: -9.2, y: ground, from: -36, to: 36, scale: 1.1 },
    { z: -14.4, y: ground, from: -38, to: 38, scale: 1.15 },
    { z: -20.5, y: ground, from: -42, to: 42, scale: 1.3 },
  ];
  const houses = townRows(2027, rows).filter((spot) => !inTheWay(spot));

  const random = seeded(23);
  const trees: TreeSpot[] = [];
  for (const z of [-0.6, -6.4, -11.8]) {
    for (const side of [-1, 1] as const) {
      for (let k = 0; k < 4; k += 1) {
        trees.push({
          x: side * (SQUARE.maxX + 1.6 + k * 4.6 + random() * 1.8),
          z: z + (random() - 0.5) * 0.8,
          y: ground,
          scale: 0.8 + random() * 0.35,
          shade: Math.floor(random() * 3),
        });
      }
    }
  }
  // A big tree in the back corner of the square across from the tower.
  trees.push({
    x: -SQUARE_TOWER.position[0],
    z: SQUARE.minZ + 1.2,
    y: SQUARE.top,
    scale: 1.25,
    shade: 1,
  });

  const lamps: Block[] = [];
  const inset = 0.45;
  for (const x of [SQUARE.minX + inset, SQUARE.maxX - inset]) {
    for (const z of [SQUARE.maxZ - inset, (SQUARE.maxZ + SQUARE.minZ) / 2, SQUARE.minZ + inset]) {
      lamps.push(...lampBlocks(x, z, SQUARE.top, 2.5));
    }
  }
  return [...houses.flatMap(houseBlocks), ...trees.flatMap(treeBlocks), ...lamps];
}
