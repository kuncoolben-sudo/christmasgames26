import type { Block } from '../core/blocks';
import type { Vec3 } from '../core/geometry';
import { seeded } from './random';

/** The grass of game 2's town: as low as the race's ground, so every world of the game shares one level. */
export const TOWN_GROUND_Y = -0.62;

const TILE = 1.6;
const STONES = ['#d8cfc1', '#cbbfae', '#e2d9cb'] as const;
const GROUT = '#a99d8c';
const EDGE = '#b9ae9e';

/** A paved platform: its sides stand on the grass, its top is level with the feet of whoever stands on it. */
export interface PavedArea {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  top: number;
}

/** A square left unpaved in a platform (a pool's floor is there). */
export interface PavingHole {
  x: number;
  z: number;
  size: number;
}

/**
 * A platform: its stone sides (standing on the grass), the grout and a grid of paving stones in three shades — no outline,
 * they lie flat. Game 2's arena paves its square round the pool; its podium paves a plaza of its own.
 */
export function pavingBlocks(area: PavedArea, hole: PavingHole | null = null): Block[] {
  const { minX, maxX, minZ, maxZ, top } = area;
  const width = maxX - minX;
  const depth = maxZ - minZ;
  const middle: Vec3 = [(minX + maxX) / 2, 0, (minZ + maxZ) / 2];
  const height = top - TOWN_GROUND_Y;
  const blocks: Block[] = [
    {
      size: [width, height - 0.04, depth],
      color: EDGE,
      position: [middle[0], TOWN_GROUND_Y + (height - 0.04) / 2, middle[2]],
    },
    {
      size: [width - 0.1, 0.04, depth - 0.1],
      color: GROUT,
      position: [middle[0], top - 0.02, middle[2]],
      detail: true,
    },
  ];
  const random = seeded(77);
  const across = Math.floor(width / TILE);
  const deep = Math.floor(depth / TILE);
  const startX = middle[0] - (across * TILE) / 2 + TILE / 2;
  const startZ = middle[2] - (deep * TILE) / 2 + TILE / 2;
  for (let i = 0; i < across; i += 1) {
    for (let j = 0; j < deep; j += 1) {
      const x = startX + i * TILE;
      const z = startZ + j * TILE;
      if (hole && Math.abs(x - hole.x) < hole.size / 2 && Math.abs(z - hole.z) < hole.size / 2)
        continue;
      blocks.push({
        size: [TILE - 0.1, 0.03, TILE - 0.1],
        color: STONES[(i + j) % 2 === 0 ? 0 : random() < 0.5 ? 1 : 2] ?? STONES[0],
        position: [x, top + 0.005, z],
        detail: true,
      });
    }
  }
  return blocks;
}
