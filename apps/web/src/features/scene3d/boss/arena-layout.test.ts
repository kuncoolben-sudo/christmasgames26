import { describe, expect, it } from 'vitest';
import { TEAM_COUNT } from '@reindeer/shared';
import { projectedExtent, projectToPercent } from '../core/camera-fit';
import {
  ARENA_BOX,
  ARENA_RADIUS,
  arcPoint,
  fitArenaCamera,
  GRINCH_CHEST,
  GRINCH_SPOT,
  GRINCH_TOP,
  squadSlot,
  throwOrigin,
} from './arena-layout';

const slots = Array.from({ length: TEAM_COUNT }, (_, i) => squadSlot(i));

describe('the squad', () => {
  it('stands in an arc around the Grinch, team 1 on the left and team 10 on the right', () => {
    for (let i = 1; i < slots.length; i += 1) {
      expect(slots[i]?.position[0]).toBeGreaterThan(slots[i - 1]?.position[0] ?? 0);
    }
    for (const slot of slots) {
      const dx = slot.position[0] - GRINCH_SPOT[0];
      const dz = slot.position[2] - GRINCH_SPOT[2];
      expect(Math.hypot(dx, dz)).toBeCloseTo(ARENA_RADIUS, 6);
    }
  });

  it('is symmetrical: the middle of the arc is straight in front of the Grinch', () => {
    expect((slots[0]?.position[0] ?? 0) + (slots[9]?.position[0] ?? 0)).toBeCloseTo(0, 6);
    expect(slots[0]?.position[2]).toBeCloseTo(slots[9]?.position[2] ?? 0, 6);
  });

  it('keeps every reindeer at least a body-width from the next', () => {
    for (let i = 1; i < slots.length; i += 1) {
      const a = slots[i - 1]?.position ?? [0, 0, 0];
      const b = slots[i]?.position ?? [0, 0, 0];
      expect(Math.hypot(a[0] - b[0], a[2] - b[2])).toBeGreaterThan(1.1);
    }
  });

  it('faces the Grinch: the reindeer model looks along +x, so its forward direction must point at him', () => {
    for (const slot of slots) {
      const forward = [Math.cos(slot.yaw), -Math.sin(slot.yaw)] as const; // where local +x ends up in (x, z)
      const toGrinch = [
        GRINCH_SPOT[0] - slot.position[0],
        GRINCH_SPOT[2] - slot.position[2],
      ] as const;
      const length = Math.hypot(...toGrinch);
      expect(forward[0] * (toGrinch[0] / length) + forward[1] * (toGrinch[1] / length)).toBeCloseTo(
        1,
        6,
      );
    }
  });

  it('throws from above the saddle, ahead of the reindeer', () => {
    const origin = throwOrigin(4);
    expect(origin[1]).toBeGreaterThan(1.2);
    const slot = slots[4];
    const before = Math.hypot(
      (slot?.position[0] ?? 0) - GRINCH_SPOT[0],
      (slot?.position[2] ?? 0) - GRINCH_SPOT[2],
    );
    expect(Math.hypot(origin[0] - GRINCH_SPOT[0], origin[2] - GRINCH_SPOT[2])).toBeLessThan(before);
  });
});

describe('the flight of a bauble', () => {
  const from = throwOrigin(0);

  it('leaves the reindeer and lands on the chest', () => {
    expect(arcPoint(from, GRINCH_CHEST, 0, 2)).toEqual(from);
    const end = arcPoint(from, GRINCH_CHEST, 1, 2);
    end.forEach((value, i) => expect(value).toBeCloseTo(GRINCH_CHEST[i] ?? 0, 9));
  });

  it('rises above both ends in the middle', () => {
    const middle = arcPoint(from, GRINCH_CHEST, 0.5, 2);
    expect(middle[1]).toBeGreaterThan(Math.max(from[1], GRINCH_CHEST[1]) + 1.5);
  });
});

describe('the arena camera', () => {
  it.each([
    ['the split panel beside a question', 1.1],
    ['a square-ish panel', 0.9],
    ['a 16:9 screen', 16 / 9],
    ['the wide main area', 2.2],
  ])('shows the whole arc and the Grinch from head to foot on %s', (_name, aspect) => {
    const plan = fitArenaCamera(aspect);
    const e = projectedExtent(plan, aspect, ARENA_BOX);
    expect(e.minX).toBeGreaterThanOrEqual(-1);
    expect(e.maxX).toBeLessThanOrEqual(1);
    expect(e.minY).toBeGreaterThanOrEqual(-1 + 2 * 0.1 - 0.01);
    expect(e.maxY).toBeLessThanOrEqual(1);
  });

  it('puts the Grinch above the arc of reindeer, in the middle of the picture', () => {
    const aspect = 1.1;
    const plan = fitArenaCamera(aspect);
    const top = projectToPercent(plan, aspect, GRINCH_TOP);
    const chest = projectToPercent(plan, aspect, GRINCH_CHEST);
    const frontReindeer = projectToPercent(plan, aspect, [0, 1.5, squadSlot(4).position[2]]);
    expect(Math.abs(top.x - 50)).toBeLessThan(8);
    expect(top.y).toBeLessThan(chest.y);
    expect(chest.y).toBeLessThan(frontReindeer.y);
  });
});
