import { describe, expect, it } from 'vitest';
import { CLOCK_TOWER } from '../scenery/block-town';
import { GLOOMY_TARGET, GRINCH_SPOT, squadSlot } from './arena-layout';
import {
  POOL,
  poolBlocks,
  SQUARE,
  SQUARE_TOWER,
  squarePaving,
  squareTownBlocks,
} from './town-square';

describe('the town square (game 2’s arena)', () => {
  it('has every team standing on its paving, and the pool under Gloomy', () => {
    for (let index = 0; index < 10; index += 1) {
      const [x, , z] = squadSlot(index).position;
      expect(x).toBeGreaterThan(SQUARE.minX + 1);
      expect(x).toBeLessThan(SQUARE.maxX - 1);
      expect(z).toBeGreaterThan(SQUARE.minZ + 1);
      expect(z).toBeLessThan(SQUARE.maxZ - 1);
    }
    expect(POOL.x).toBe(GRINCH_SPOT[0]);
    expect(POOL.z).toBe(GRINCH_SPOT[2]);
  });

  it('paves the square with flat stones, top level with the teams’ feet, and none in the pool', () => {
    const stones = squarePaving().filter((block) => block.detail && block.size[0] < 2);
    expect(stones.length).toBeGreaterThan(80);
    for (const stone of stones) {
      const [x, y, z] = stone.position ?? [0, 0, 0];
      expect(y + stone.size[1] / 2).toBeLessThan(SQUARE.top + 0.05);
      const inPool =
        Math.abs(x - POOL.x) < POOL.size / 2 - 0.5 && Math.abs(z - POOL.z) < POOL.size / 2 - 0.5;
      expect(inPool).toBe(false);
    }
  });

  it('keeps the pool’s water below its rim, and the rim low enough not to hide the teams', () => {
    const blocks = poolBlocks();
    const water = blocks.find((block) => block.detail);
    expect(water?.position?.[1]).toBeLessThan(POOL.rimTop);
    expect(POOL.rimTop).toBeLessThan(0.5);
  });

  it('builds no house on the square or at the foot of the tower', () => {
    const [towerX, , towerZ] = SQUARE_TOWER.position;
    const walls = squareTownBlocks().filter((block) => block.size[1] > 1.2 && block.size[0] > 1.4);
    expect(walls.length).toBeGreaterThan(20);
    for (const wall of walls) {
      const [x, , z] = wall.position ?? [0, 0, 0];
      const onSquare =
        x + wall.size[0] / 2 > SQUARE.minX &&
        x - wall.size[0] / 2 < SQUARE.maxX &&
        z + wall.size[2] / 2 > SQUARE.minZ &&
        z - wall.size[2] / 2 < SQUARE.maxZ;
      expect(onSquare).toBe(false);
      const atTower =
        Math.abs(x - towerX) < 1.5 + wall.size[0] / 2 &&
        Math.abs(z - towerZ) < 1.5 + wall.size[2] / 2;
      expect(atTower).toBe(false);
    }
  });

  it('shows the frozen clock beside Gloomy, not behind him', () => {
    const faceX = SQUARE_TOWER.position[0];
    const faceHalf = CLOCK_TOWER.faceRadius * SQUARE_TOWER.scale;
    expect(faceX - faceHalf).toBeGreaterThan(GLOOMY_TARGET[0] + 2);
  });
});
