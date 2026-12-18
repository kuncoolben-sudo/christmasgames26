import { describe, expect, it } from 'vitest';
import { BURST_POINTS, newSpark } from '../story/props/sparks';
import {
  PLAZA,
  PLAZA_TOWER,
  plazaTownBlocks,
  SKY_LOOP_SECONDS,
  skyBursts,
  skySpark,
} from './midnight-plaza';

describe('the plaza at midnight (game 2’s podium)', () => {
  it('builds the town behind the plaza and clear of the tower', () => {
    const [towerX, , towerZ] = PLAZA_TOWER.position;
    const walls = plazaTownBlocks().filter((block) => block.size[1] > 1.2 && block.size[0] > 1.4);
    expect(walls.length).toBeGreaterThan(20);
    for (const wall of walls) {
      const [x, , z] = wall.position ?? [0, 0, 0];
      expect(z + wall.size[2] / 2).toBeLessThan(PLAZA.minZ);
      const atTower =
        Math.abs(x - towerX) < 1.5 + wall.size[0] / 2 &&
        Math.abs(z - towerZ) < 1.5 + wall.size[2] / 2;
      expect(atTower).toBe(false);
    }
  });

  it('fires the same bursts round and round, one after another through the loop', () => {
    const bursts = skyBursts();
    expect(skyBursts()).toEqual(bursts);
    const starts = bursts.map((burst) => burst.start);
    expect([...starts].sort((a, b) => a - b)).toEqual(starts);
    expect(Math.max(...starts)).toBeLessThan(SKY_LOOP_SECONDS);
  });

  it('shows the same sky a whole loop later, and the tail of a late burst at the start of the next loop', () => {
    const bursts = skyBursts();
    const a = newSpark();
    const b = newSpark();
    for (const index of [1, 7, BURST_POINTS + 3, BURST_POINTS * 5 + 11]) {
      for (const time of [0.3, 2.2, 5.9]) {
        const colour = skySpark(bursts, index, time, a);
        expect(skySpark(bursts, index, time + SKY_LOOP_SECONDS * 3, b)).toBe(colour);
        expect(b.light).toBeCloseTo(a.light, 5);
        expect(b.y).toBeCloseTo(a.y, 5);
      }
    }
    const last = bursts.length - 1;
    const lateStart = bursts[last]?.start ?? 0;
    const wrapped = lateStart + 1.2 - SKY_LOOP_SECONDS;
    let lit = 0;
    for (let spark = 1; spark < BURST_POINTS; spark += 1) {
      skySpark(bursts, last * BURST_POINTS + spark, wrapped, a);
      if (a.light > 0) lit += 1;
    }
    expect(lit).toBeGreaterThan(BURST_POINTS / 2);
  });

  it('keeps sparks beyond the bursts dark', () => {
    const out = newSpark();
    skySpark(skyBursts(), skyBursts().length * BURST_POINTS + 1, 1, out);
    expect(out.light).toBe(0);
  });
});
