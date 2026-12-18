import type { Block } from '../core/blocks';
import type { Vec3 } from '../core/geometry';
import { seeded } from './random';

/**
 * The block town of game 2 (docs/GDD_NEW_YEAR.md §6), as lists of blocks: houses with lit windows, block trees, lamp
 * posts and the clock tower. Pure data, so the town is tested without a GPU; `BlockTown` merges a list into one mesh.
 * Everything faces +z (the camera) and stands on y = 0 of its spot.
 */

export const TOWN_COLORS = {
  walls: ['#ffe8c2', '#ffd1dc', '#cdeccd', '#d9d3ff', '#ffe3a8', '#cfe6ff'],
  roofs: ['#d64550', '#3d6fd6', '#7a4fcf', '#2f9e7a', '#e07b39'],
  window: '#ffd86b',
  frame: '#6b4a32',
  door: '#7a4a2c',
  chimney: '#9a5b48',
  trunk: '#7b4a2a',
  leaves: ['#2f9e57', '#3cb565', '#27894a'],
  stone: '#d8cfc1',
  stoneDark: '#b9ae9e',
  brick: '#c9775b',
  cream: '#f3e3c3',
  towerRoof: '#3b4fb3',
  gold: '#ffc61a',
  lamp: '#2b3050',
  glow: '#ffe9a0',
} as const;

export interface HouseSpot {
  x: number;
  y?: number;
  z: number;
  /** Width, height and depth of the walls. */
  size: Vec3;
  /** Which wall and roof colour (any whole number; it wraps). */
  paint: number;
  /** A stone footing this high under the walls: for a house on a slope, whose front would otherwise float. */
  footing?: number;
}

const pick = <T>(list: readonly T[], index: number): T =>
  list[((index % list.length) + list.length) % list.length] as T;

/** One house: walls, a stepped roof, a chimney, two lit windows and a door on the front. */
export function houseBlocks(spot: HouseSpot): Block[] {
  const [w, h, d] = spot.size;
  const x = spot.x;
  const y = spot.y ?? 0;
  const z = spot.z;
  const wall = pick(TOWN_COLORS.walls, spot.paint);
  const roof = pick(TOWN_COLORS.roofs, spot.paint * 3 + 1);
  const front = z + d / 2 + 0.03;
  const blocks: Block[] = [
    { size: [w, h, d], color: wall, position: [x, y + h / 2, z] },
    // A gable in three steps, running along x.
    { size: [w + 0.3, 0.32, d + 0.3], color: roof, position: [x, y + h + 0.16, z] },
    { size: [w + 0.14, 0.32, d * 0.64], color: roof, position: [x, y + h + 0.48, z] },
    { size: [w - 0.04, 0.32, d * 0.3], color: roof, position: [x, y + h + 0.8, z] },
    {
      size: [0.32, 0.7, 0.32],
      color: TOWN_COLORS.chimney,
      position: [x + w * 0.3, y + h + 0.6, z - d * 0.2],
    },
  ];
  if (spot.footing) {
    blocks.push({
      size: [w + 0.1, spot.footing, d + 0.1],
      color: TOWN_COLORS.stoneDark,
      position: [x, y - spot.footing / 2 + 0.02, z],
    });
  }
  const windowY = y + h * (h > 2 ? 0.62 : 0.56);
  for (const side of [-1, 1]) {
    const wx = x + side * w * 0.26;
    blocks.push(
      {
        size: [0.5, 0.56, 0.05],
        color: TOWN_COLORS.frame,
        position: [wx, windowY, front],
        detail: true,
      },
      {
        size: [0.38, 0.44, 0.06],
        color: TOWN_COLORS.window,
        position: [wx, windowY, front + 0.01],
        detail: true,
      },
    );
  }
  if (w >= 1.6) {
    blocks.push({
      size: [0.5, 0.86, 0.06],
      color: TOWN_COLORS.door,
      position: [x, y + 0.43, front],
      detail: true,
    });
  }
  return blocks;
}

export interface TreeSpot {
  x: number;
  y?: number;
  z: number;
  scale?: number;
  shade?: number;
}

/** A block tree: a trunk and two cubes of leaves. */
export function treeBlocks(spot: TreeSpot): Block[] {
  const s = spot.scale ?? 1;
  const y = spot.y ?? 0;
  const leaves = pick(TOWN_COLORS.leaves, spot.shade ?? 0);
  const top = pick(TOWN_COLORS.leaves, (spot.shade ?? 0) + 1);
  return [
    {
      size: [0.3 * s, 0.9 * s, 0.3 * s],
      color: TOWN_COLORS.trunk,
      position: [spot.x, y + 0.45 * s, spot.z],
    },
    {
      size: [1.25 * s, 0.95 * s, 1.25 * s],
      color: leaves,
      position: [spot.x, y + 1.3 * s, spot.z],
    },
    { size: [0.8 * s, 0.6 * s, 0.8 * s], color: top, position: [spot.x, y + 2.05 * s, spot.z] },
  ];
}

/** A lamp post with a glowing block lantern. */
export function lampBlocks(x: number, z: number, y = 0, height = 2.4): Block[] {
  return [
    { size: [0.4, 0.2, 0.4], color: TOWN_COLORS.lamp, position: [x, y + 0.1, z] },
    { size: [0.14, height, 0.14], color: TOWN_COLORS.lamp, position: [x, y + height / 2, z] },
    { size: [0.42, 0.08, 0.42], color: TOWN_COLORS.lamp, position: [x, y + height + 0.04, z] },
    { size: [0.32, 0.36, 0.32], color: TOWN_COLORS.glow, position: [x, y + height + 0.26, z] },
    { size: [0.42, 0.08, 0.42], color: TOWN_COLORS.lamp, position: [x, y + height + 0.48, z] },
  ];
}

/** The clock tower's own measurements (its spot is the middle of its base, on the ground). */
export const CLOCK_TOWER = {
  /** The middle of the clock face, above the ground. */
  faceY: 7.7,
  /** How far the face stands out in front of the tower's middle. */
  faceZ: 1.55,
  /** Half the width of the clock face. */
  faceRadius: 1.12,
  /** The top of the gold ball on the roof. */
  height: 11.8,
} as const;

/** The clock tower without its hands and face (those move or light up): plinth, brick shaft, clock room and roof. */
export function clockTowerBlocks(): Block[] {
  const { faceY, faceZ, faceRadius } = CLOCK_TOWER;
  const rim = TOWN_COLORS.gold;
  const blocks: Block[] = [
    { size: [3.4, 0.6, 3.4], color: TOWN_COLORS.stoneDark, position: [0, 0.3, 0] },
    { size: [2.6, 5.4, 2.6], color: TOWN_COLORS.brick, position: [0, 3.3, 0] },
    { size: [2.9, 0.3, 2.9], color: TOWN_COLORS.stone, position: [0, 6.15, 0] },
    { size: [3.0, 2.8, 3.0], color: TOWN_COLORS.cream, position: [0, faceY, 0] },
    { size: [3.3, 0.3, 3.3], color: TOWN_COLORS.stone, position: [0, 9.25, 0] },
    // The roof in four steps and a gold ball.
    { size: [2.8, 0.5, 2.8], color: TOWN_COLORS.towerRoof, position: [0, 9.65, 0] },
    { size: [2.1, 0.5, 2.1], color: TOWN_COLORS.towerRoof, position: [0, 10.15, 0] },
    { size: [1.4, 0.5, 1.4], color: TOWN_COLORS.towerRoof, position: [0, 10.65, 0] },
    { size: [0.7, 0.5, 0.7], color: TOWN_COLORS.towerRoof, position: [0, 11.15, 0] },
    { size: [0.4, 0.4, 0.4], color: rim, position: [0, 11.6, 0] },
    // The door and two lit windows up the shaft.
    { size: [1.0, 1.6, 0.08], color: TOWN_COLORS.door, position: [0, 1.4, 1.32], detail: true },
    { size: [0.5, 0.8, 0.06], color: TOWN_COLORS.window, position: [0, 3.2, 1.32], detail: true },
    { size: [0.5, 0.8, 0.06], color: TOWN_COLORS.window, position: [0, 4.8, 1.32], detail: true },
    // The gold rim around the face.
    {
      size: [faceRadius * 2 + 0.24, 0.14, 0.1],
      color: rim,
      position: [0, faceY + faceRadius + 0.05, faceZ - 0.02],
    },
    {
      size: [faceRadius * 2 + 0.24, 0.14, 0.1],
      color: rim,
      position: [0, faceY - faceRadius - 0.05, faceZ - 0.02],
    },
    {
      size: [0.14, faceRadius * 2 + 0.24, 0.1],
      color: rim,
      position: [faceRadius + 0.05, faceY, faceZ - 0.02],
    },
    {
      size: [0.14, faceRadius * 2 + 0.24, 0.1],
      color: rim,
      position: [-faceRadius - 0.05, faceY, faceZ - 0.02],
    },
  ];
  // Twelve hour marks, the ones at 12, 3, 6 and 9 longer.
  for (let hour = 0; hour < 12; hour += 1) {
    const angle = (hour / 12) * Math.PI * 2;
    const long = hour % 3 === 0;
    const r = faceRadius * 0.82;
    blocks.push({
      size: [0.1, long ? 0.28 : 0.16, 0.04],
      color: '#2b2f4a',
      position: [Math.sin(angle) * r, faceY + Math.cos(angle) * r, faceZ + 0.04],
      rotation: [0, 0, -angle],
      detail: true,
    });
  }
  return blocks;
}

/** The angles (radians, clockwise from 12) of the two hands at `minutes` past midnight. */
export function clockHands(minutes: number): { hour: number; minute: number } {
  const total = ((minutes % 720) + 720) % 720;
  return {
    hour: (total / 720) * Math.PI * 2,
    minute: ((total % 60) / 60) * Math.PI * 2,
  };
}

/** One minute to midnight: the time Gloomy froze the clock at. */
export const FROZEN_AT = 23 * 60 + 59;
export const MIDNIGHT = 24 * 60;

/** Houses in loose rows, jittered so the town does not look like a grid: `rows` gives each row's depth (z) and its ground. */
export function townRows(
  seed: number,
  rows: readonly {
    z: number;
    y?: number;
    from: number;
    to: number;
    scale?: number;
    footing?: number;
  }[],
): HouseSpot[] {
  const random = seeded(seed);
  const spots: HouseSpot[] = [];
  rows.forEach((row, index) => {
    const scale = row.scale ?? 1;
    let x = row.from;
    while (x < row.to) {
      const w = (1.6 + random() * 1.3) * scale;
      const h = (1.5 + random() * 1.4) * scale;
      const d = (1.5 + random() * 0.6) * scale;
      spots.push({
        x: x + w / 2,
        y: row.y,
        z: row.z + (random() - 0.5) * 0.8,
        size: [w, h, d],
        paint: Math.floor(random() * 30) + index,
        footing: row.footing,
      });
      x += w + (0.5 + random() * 1.4) * scale;
    }
  });
  return spots;
}
