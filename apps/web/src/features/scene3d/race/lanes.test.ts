import { describe, expect, it } from 'vitest';
import { displayView, raceView } from '../../../../test/fixtures';
import { buildLanes, herdKey } from './lanes';

describe('the lanes of the race screen', () => {
  it('puts the ten teams in lanes in team order, with their published run', () => {
    const view = displayView();
    const lanes = buildLanes({
      teams: [...view.teams].reverse(),
      race: raceView({ legs: 1, runningLeg: 1, from: [0, 0, 8], to: [12, 40, 8] }),
    });
    expect(lanes).toHaveLength(10);
    expect(lanes.map((l) => l.teamNo)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(lanes.map((l) => l.lane)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(lanes[1]).toMatchObject({ from: 0, to: 40, rank: 1 });
    expect(lanes[0]).toMatchObject({ from: 0, to: 12, rank: 2 });
  });

  it('carries the team colour, badge, name and points for the plate', () => {
    const lane = buildLanes(displayView())[0];
    expect(lane).toMatchObject({
      name: 'Rudolph',
      emoji: expect.any(String),
      color: expect.any(String),
    });
    expect(lane?.score).toBe(displayView().teams[0]?.score);
  });
});

describe('herdKey', () => {
  const lanes = (overrides: Partial<ReturnType<typeof buildLanes>[number]> = {}) =>
    buildLanes(displayView()).map((lane, i) => (i === 0 ? { ...lane, ...overrides } : lane));

  it('is the same for the same run, whatever the names and points say', () => {
    expect(herdKey(1, lanes())).toBe(herdKey(1, lanes({ name: 'Renamed', score: 99 })));
  });

  it('changes when a reindeer has somewhere new to run, or another leg is shown', () => {
    expect(herdKey(1, lanes())).not.toBe(herdKey(1, lanes({ to: 44 })));
    expect(herdKey(1, lanes())).not.toBe(herdKey(2, lanes()));
    expect(herdKey(null, lanes())).not.toBe(herdKey(1, lanes()));
  });
});
