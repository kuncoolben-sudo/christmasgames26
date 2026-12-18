import { describe, expect, it } from 'vitest';
import {
  CLOCK_TOWER,
  clockHands,
  clockTowerBlocks,
  FROZEN_AT,
  houseBlocks,
  lampBlocks,
  MIDNIGHT,
  townRows,
  treeBlocks,
} from './block-town';
import { pavingBlocks } from './paving';

describe('the block town (game 2)', () => {
  it('builds a house with its lit windows and door as details on the front', () => {
    const blocks = houseBlocks({ x: 2, z: -3, size: [2, 2, 1.6], paint: 4 });
    const front = blocks.filter((block) => block.detail);
    expect(front.length).toBeGreaterThanOrEqual(3);
    for (const block of front) expect(block.position?.[2]).toBeGreaterThan(-3 + 0.8 - 0.01);
    expect(
      Math.min(...blocks.map((block) => (block.position?.[1] ?? 0) - block.size[1] / 2)),
    ).toBeCloseTo(0, 5);
  });

  it('puts trees and lamp posts on the ground they are given', () => {
    const tree = treeBlocks({ x: 0, z: 0, y: -0.62 });
    const lamp = lampBlocks(0, 0, -0.62);
    for (const blocks of [tree, lamp]) {
      const foot = Math.min(
        ...blocks.map((block) => (block.position?.[1] ?? 0) - block.size[1] / 2),
      );
      expect(foot).toBeCloseTo(-0.62, 5);
    }
  });

  it('lays out the same jittered rows of houses every time, never overlapping along a row', () => {
    const rows = [{ z: -10, from: -20, to: 20 }];
    const houses = townRows(7, rows);
    expect(townRows(7, rows)).toEqual(houses);
    houses.slice(1).forEach((house, index) => {
      const before = houses[index];
      if (!before) return;
      expect(house.x - house.size[0] / 2).toBeGreaterThan(before.x + before.size[0] / 2);
    });
  });

  it('stops the clock at one minute to midnight and starts it again at midnight', () => {
    const frozen = clockHands(FROZEN_AT);
    expect(frozen.minute).toBeCloseTo((59 / 60) * Math.PI * 2, 5);
    expect(frozen.hour).toBeCloseTo(Math.PI * 2 * (719 / 720), 5);
    expect(clockHands(MIDNIGHT)).toEqual({ hour: 0, minute: 0 });
  });

  it('builds the clock tower up to its gold ball, with the hour marks on the face', () => {
    const blocks = clockTowerBlocks();
    const highest = Math.max(
      ...blocks.map((block) => (block.position?.[1] ?? 0) + block.size[1] / 2),
    );
    expect(highest).toBeCloseTo(CLOCK_TOWER.height, 1);
    const marks = blocks.filter((block) => block.detail && block.size[2] < 0.05);
    expect(marks).toHaveLength(12);
  });

  it('paves an area with stones inside it, leaving a hole bare', () => {
    const area = { minX: -4, maxX: 4, minZ: -4, maxZ: 4, top: 0 };
    const all = pavingBlocks(area).filter((block) => block.detail && block.size[1] < 0.04);
    const holed = pavingBlocks(area, { x: 0, z: 0, size: 3 }).filter(
      (block) => block.detail && block.size[1] < 0.04,
    );
    expect(holed.length).toBeLessThan(all.length);
    for (const stone of all) {
      const [x, , z] = stone.position ?? [0, 0, 0];
      expect(Math.abs(x)).toBeLessThan(4);
      expect(Math.abs(z)).toBeLessThan(4);
    }
  });
});
