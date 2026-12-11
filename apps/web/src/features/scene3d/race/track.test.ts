import { describe, expect, it } from 'vitest';
import { RACE_TRACK_LENGTH } from '@reindeer/shared';
import {
  easeInOut,
  runEndsAt,
  RUN_LEAD_SECONDS,
  RUN_STAGGER_SECONDS,
  scheduleOf,
  stateAt,
} from './run-timeline';
import {
  fitTrackCamera,
  laneY,
  laneZ,
  LANE_COUNT,
  projectedExtent,
  trackToX,
  TRACK_FINISH_X,
  TRACK_START_X,
  WORLD_PER_TRACK_UNIT,
} from './track-layout';

describe('track layout', () => {
  it('maps the start line and the lair to the two ends of the track and clamps anything outside', () => {
    expect(trackToX(0)).toBe(TRACK_START_X);
    expect(trackToX(RACE_TRACK_LENGTH)).toBe(TRACK_FINISH_X);
    expect(trackToX(50)).toBeCloseTo(0);
    expect(trackToX(-20)).toBe(TRACK_START_X);
    expect(trackToX(500)).toBe(TRACK_FINISH_X);
    expect(WORLD_PER_TRACK_UNIT).toBeCloseTo((TRACK_FINISH_X - TRACK_START_X) / 100);
  });

  it('climbs the hill: lane 0 (team 1) is the farthest and highest, the last lane the nearest and lowest', () => {
    for (let lane = 1; lane < LANE_COUNT; lane += 1) {
      expect(laneZ(lane)).toBeGreaterThan(laneZ(lane - 1));
      expect(laneY(lane)).toBeLessThan(laneY(lane - 1));
    }
    expect(laneY(LANE_COUNT - 1)).toBe(0);
    expect(laneZ(0)).toBeCloseTo(-laneZ(LANE_COUNT - 1));
  });
});

describe('the camera', () => {
  it.each([
    ['a 4:3 projector', 4 / 3],
    ['a 16:9 projector', 16 / 9],
    ['the real main area of a 1080p screen', 2.65],
    ['an ultra-wide screen', 3.4],
  ])('shows the whole track, every lane and the team plates on %s', (_name, aspect) => {
    const plan = fitTrackCamera(aspect);
    const e = projectedExtent(plan, aspect);
    // the picture stays inside the screen …
    expect(e.minX).toBeGreaterThanOrEqual(-1);
    expect(e.maxX).toBeLessThanOrEqual(1);
    expect(e.minY).toBeGreaterThanOrEqual(-1);
    expect(e.maxY).toBeLessThanOrEqual(1);
    // … and leaves the left strip (14% of the width) free for the name plates
    expect(e.minX).toBeGreaterThanOrEqual(-1 + 2 * 0.14 - 0.02);
  });

  it('fills the screen: the track is as large as the shape of the screen allows', () => {
    const aspect = 16 / 9;
    const e = projectedExtent(fitTrackCamera(aspect), aspect);
    const fillsWidth = e.maxX - e.minX > 1.4;
    const fillsHeight = e.maxY - e.minY > 1.7;
    expect(fillsWidth || fillsHeight).toBe(true);
  });
});

describe('the run timeline', () => {
  const run = { from: 0, to: 40, lane: 3 };

  it('eases in and out: it starts and ends at rest', () => {
    expect(easeInOut(0)).toBe(0);
    expect(easeInOut(1)).toBe(1);
    expect(easeInOut(0.5)).toBeCloseTo(0.5);
    expect(easeInOut(-1)).toBe(0);
    expect(easeInOut(2)).toBe(1);
    const { start, end } = scheduleOf(run);
    expect(stateAt(run, start).speed).toBe(0);
    expect(stateAt(run, end - 1e-6).speed).toBeLessThan(0.01);
  });

  it('keeps every reindeer on its way: never behind where it started, never beyond where it goes', () => {
    const { end } = scheduleOf(run);
    let last = -Infinity;
    for (let t = 0; t <= end + 1; t += 0.05) {
      const { position } = stateAt(run, t);
      expect(position).toBeGreaterThanOrEqual(run.from);
      expect(position).toBeLessThanOrEqual(run.to);
      expect(position).toBeGreaterThanOrEqual(last);
      last = position;
    }
  });

  it('starts the lanes one after another', () => {
    const starts = [0, 1, 2, 9].map((lane) => scheduleOf({ from: 0, to: 20, lane }).start);
    expect(starts[0]).toBe(RUN_LEAD_SECONDS);
    expect(starts[1]! - starts[0]!).toBeCloseTo(RUN_STAGGER_SECONDS);
    expect(starts[3]! - starts[0]!).toBeCloseTo(9 * RUN_STAGGER_SECONDS);
  });

  it('lets the team that goes further run longer', () => {
    const short = scheduleOf({ from: 0, to: 8, lane: 0 });
    const long = scheduleOf({ from: 0, to: 40, lane: 0 });
    expect(long.duration).toBeGreaterThan(short.duration);
  });

  it('never moves a team that has nowhere to go', () => {
    const stay = { from: 28, to: 28, lane: 5 };
    expect(scheduleOf(stay).duration).toBe(0);
    for (const t of [0, 1, 3, 100, Infinity]) {
      expect(stateAt(stay, t)).toEqual({ position: 28, speed: 0, running: false, done: true });
    }
  });

  it('is at its destination for good when time is infinite (reduced motion)', () => {
    expect(stateAt(run, Infinity)).toEqual({ position: 40, speed: 0, running: false, done: true });
  });

  it('moves at a sensible pace: a whole leg is a quick gallop, not a teleport nor a crawl', () => {
    const { start, end } = scheduleOf(run);
    const middle = stateAt(run, (start + end) / 2);
    expect(middle.running).toBe(true);
    // 40 units = 6.56 world units in about 3.2 s; the fastest moment is 1.5× the average pace
    expect(middle.speed).toBeGreaterThan(3);
    expect(middle.speed).toBeLessThan(9);
  });

  it('knows when the last reindeer stops', () => {
    const runs = [
      { from: 0, to: 40, lane: 0 },
      { from: 0, to: 8, lane: 9 },
      { from: 12, to: 12, lane: 4 },
    ];
    expect(runEndsAt(runs)).toBeCloseTo(Math.max(...runs.map((r) => scheduleOf(r).end)));
    expect(runEndsAt([{ from: 3, to: 3, lane: 0 }])).toBe(0);
    expect(runEndsAt([])).toBe(0);
  });
});
