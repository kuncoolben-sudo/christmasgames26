import { describe, expect, it } from 'vitest';
import { vec3Track, k3 } from '../../../cinematics/track';
import { mixHex, RIBBONS, ribbonLight, ribbonPoint } from './aurora';
import {
  BURST_LIFE,
  burstEndsAt,
  burstSpark,
  glitterSpark,
  newSpark,
  puffSpark,
  RISE_SECONDS,
  SPARKS_PER_BURST,
  trailSpark,
  type Burst,
} from './sparks';

const burst: Burst = { x: 4, y: 14, z: -20, start: 10, color: '#ffd23f', seed: 5 };

describe('a firework', () => {
  it('is nothing before the rocket leaves', () => {
    for (let i = 0; i < SPARKS_PER_BURST; i += 1) {
      expect(burstSpark(burst, i, 9.9, newSpark()).light).toBe(0);
    }
  });

  it('first sends up a rocket that climbs to where it bursts, and only the rocket is lit', () => {
    const rocket = burstSpark(burst, 0, 10 + RISE_SECONDS / 2, newSpark());
    expect(rocket.light).toBe(1);
    expect(rocket.y).toBeGreaterThan(0);
    expect(rocket.y).toBeLessThan(burst.y);
    expect(burstSpark(burst, 5, 10 + RISE_SECONDS / 2, newSpark()).light).toBe(0);
    const top = burstSpark(burst, 0, 10 + RISE_SECONDS - 0.001, newSpark());
    expect(top.y).toBeCloseTo(burst.y, 1);
  });

  it('then bursts: the rocket is gone and the sparks fly out from the burst point', () => {
    const burstAt = 10 + RISE_SECONDS;
    expect(burstSpark(burst, 0, burstAt + 0.1, newSpark()).light).toBe(0);
    const sparks = Array.from({ length: SPARKS_PER_BURST - 1 }, (_, i) =>
      burstSpark(burst, i + 1, burstAt + 0.6, newSpark()),
    );
    expect(sparks.every((s) => s.light > 0)).toBe(true);
    const distances = sparks.map((s) => Math.hypot(s.x - burst.x, s.y - burst.y, s.z - burst.z));
    expect(Math.min(...distances)).toBeGreaterThan(0.5);
    expect(Math.max(...distances)).toBeLessThan(8);
    // They go every which way: both sides of the burst point.
    expect(sparks.some((s) => s.x < burst.x)).toBe(true);
    expect(sparks.some((s) => s.x > burst.x)).toBe(true);
    expect(sparks.some((s) => s.z < burst.z)).toBe(true);
  });

  it('flies the same way every time', () => {
    const at = 10 + RISE_SECONDS + 0.7;
    const a = burstSpark(burst, 9, at, newSpark());
    const b = burstSpark({ ...burst }, 9, at, newSpark());
    expect(a).toEqual(b);
    const other = burstSpark({ ...burst, seed: 6 }, 9, at, newSpark());
    expect(other.x).not.toBeCloseTo(a.x, 3);
  });

  it('fades out, falls under its own weight and is over at its end', () => {
    const burstAt = 10 + RISE_SECONDS;
    const early = burstSpark(burst, 3, burstAt + 0.3, newSpark());
    const late = burstSpark(burst, 3, burstAt + BURST_LIFE - 0.1, newSpark());
    expect(late.light).toBeLessThan(early.light);
    expect(burstSpark(burst, 3, burstEndsAt(burst) + 0.01, newSpark()).light).toBe(0);
    // Gravity: later, a spark that went up is lower than the straight line would put it.
    const half = burstSpark(burst, 3, burstAt + 1.2, newSpark());
    expect(half.y).toBeLessThan(burst.y + 8);
  });

  it('never makes a number that is not finite', () => {
    for (const time of [-5, 0, 10, 10.65, 11, 12.4, 99]) {
      for (let i = 0; i < SPARKS_PER_BURST; i += 1) {
        const s = burstSpark(burst, i, time, newSpark());
        expect([s.x, s.y, s.z, s.light].every(Number.isFinite)).toBe(true);
        expect(s.light).toBeGreaterThanOrEqual(0);
        expect(s.light).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe('a sparkle trail', () => {
  const path = vec3Track([k3(0, 0, 10, 0, 'linear'), k3(10, 100, 10, 0)]);

  it('follows the thing it trails: spark after spark is further back along the path', () => {
    const count = 30;
    const xs = Array.from(
      { length: count },
      (_, i) => trailSpark(path, i, count, 5, true, newSpark()).x,
    );
    // On average each spark is behind the one before (they jitter, so compare the ends).
    expect(xs[0] ?? 0).toBeGreaterThan(xs[count - 1] ?? 0);
    expect(xs[0] ?? 0).toBeLessThan(50 + 1);
  });

  it('is brightest at the head and fades to nothing at the tail, and is dark when switched off', () => {
    const head = trailSpark(path, 0, 30, 5, true, newSpark()).light;
    const tail = trailSpark(path, 29, 30, 5, true, newSpark()).light;
    expect(head).toBeGreaterThan(tail);
    expect(trailSpark(path, 0, 30, 5, false, newSpark()).light).toBe(0);
  });
});

describe('a puff of snow', () => {
  it('is nothing before the landing and after it has settled, and flies out in between', () => {
    expect(puffSpark([0, 0, 0], 2, 20, -0.1, newSpark()).light).toBe(0);
    expect(puffSpark([0, 0, 0], 2, 20, 2, newSpark()).light).toBe(0);
    const mid = puffSpark([0, 0, 0], 2, 20, 0.5, newSpark());
    expect(mid.light).toBeGreaterThan(0);
    expect(Math.hypot(mid.x, mid.z)).toBeGreaterThan(0.2);
    expect(mid.y).toBeGreaterThan(0);
  });
});

describe('glitter round a heart', () => {
  const centre = [4, 3, 2] as const;
  const window = { from: 2, to: 8 };
  const at = (index: number, time: number, spread = 2) =>
    glitterSpark(centre, spread, index, time, window, newSpark());

  it('is nothing before its window and after it', () => {
    for (let i = 0; i < 40; i += 1) {
      expect(at(i, 1.9).light).toBe(0);
      expect(at(i, 8.1).light).toBe(0);
    }
  });

  it('twinkles near the heart while it lasts, a little of it dark at any moment, none of it far away', () => {
    const sparks = Array.from({ length: 60 }, (_, i) => at(i, 5));
    expect(sparks.filter((s) => s.light > 0.05).length).toBeGreaterThan(15);
    for (const s of sparks) {
      expect(Math.hypot(s.x - centre[0], s.z - centre[2])).toBeLessThan(2 * 1.3);
      expect(Math.abs(s.y - centre[1])).toBeLessThan(2 * 1.3);
    }
  });

  it('fades in and out at the ends of its window instead of snapping', () => {
    const lit = (time: number) =>
      Array.from({ length: 60 }, (_, i) => at(i, time).light).reduce((a, b) => a + b, 0);
    expect(lit(2.05)).toBeLessThan(lit(5));
    expect(lit(7.95)).toBeLessThan(lit(5));
  });

  it('widens with the spread it is given, and is the same every time', () => {
    const near = Math.max(...Array.from({ length: 60 }, (_, i) => Math.abs(at(i, 5, 1).x - 4)));
    const wide = Math.max(...Array.from({ length: 60 }, (_, i) => Math.abs(at(i, 5, 3).x - 4)));
    expect(wide).toBeGreaterThan(near * 2);
    expect(at(7, 5.3)).toEqual(at(7, 5.3));
  });

  it('never makes a number that is not finite', () => {
    for (const time of [-1, 0, 2, 2.2, 5, 7.9, 8, 99]) {
      for (let i = 0; i < 60; i += 1) {
        const s = at(i, time);
        expect([s.x, s.y, s.z, s.light].every(Number.isFinite)).toBe(true);
        expect(s.light).toBeGreaterThanOrEqual(0);
        expect(s.light).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe('the northern lights', () => {
  it('sway: the same place on a ribbon is somewhere else a moment later', () => {
    const ribbon = RIBBONS[0];
    if (!ribbon) throw new Error('no ribbon');
    const a = ribbonPoint(ribbon, 0.5, 1, 0, { x: 0, y: 0, z: 0 });
    const b = ribbonPoint(ribbon, 0.5, 1, 2, { x: 0, y: 0, z: 0 });
    expect(a.y).not.toBeCloseTo(b.y, 2);
  });

  it('hang above the village, behind the scene, and wider than the screen', () => {
    for (const ribbon of RIBBONS) {
      expect(ribbon.y).toBeGreaterThan(10);
      expect(ribbon.z).toBeLessThan(-20);
      expect(ribbon.width).toBeGreaterThan(50);
    }
  });

  it('fade at the ends and the top, and are brightest low in the middle', () => {
    expect(ribbonLight(0, 0, 0)).toBeCloseTo(0, 6);
    expect(ribbonLight(1, 0, 0)).toBeCloseTo(0, 6);
    expect(ribbonLight(0.5, 1, 0)).toBeCloseTo(0, 6);
    expect(ribbonLight(0.5, 0.05, 0)).toBeGreaterThan(ribbonLight(0.5, 0.8, 0));
  });

  it('mixes two colours', () => {
    expect(mixHex('#000000', '#ffffff', 0.5)[0]).toBeCloseTo(0.5, 2);
    expect(mixHex('#ff0000', '#00ff00', 0)).toEqual([1, 0, 0]);
    expect(mixHex('#ff0000', '#00ff00', 1)).toEqual([0, 1, 0]);
  });
});
