import { RACE_TRACK_LENGTH } from '@reindeer/shared';
import { describe, expect, it } from 'vitest';
import type { LaneInfo } from './lanes';
import { poseAt } from './herd-pose';
import { scheduleOf } from './run-timeline';

function lane(overrides: Partial<LaneInfo> = {}): LaneInfo {
  return {
    lane: 2,
    teamId: 'team-3',
    teamNo: 3,
    name: 'Dancer',
    color: '#fcbf49',
    emoji: '🔔',
    score: 30,
    from: 10,
    to: 22,
    rank: 2,
    ...overrides,
  };
}

const runOf = (info: LaneInfo) => scheduleOf({ from: info.from, to: info.to, lane: info.lane });

describe('poseAt', () => {
  it('has a reindeer wait where it was, standing, until its turn to start', () => {
    const { position, pose } = poseAt(lane(), true, 0);
    expect(position).toBe(10);
    expect(pose.gallop).toBe(0);
    expect(pose.cheer).toBe(0);
    expect(pose.lift).toBe(0);
  });

  it('has it gallop along the track while it runs, its legs working in step with the distance covered', () => {
    const info = lane();
    const middle = runOf(info).start + runOf(info).duration / 2;
    const { position, pose } = poseAt(info, true, middle);
    expect(position).toBeGreaterThan(10);
    expect(position).toBeLessThan(22);
    expect(pose.gallop).toBeGreaterThan(0.3);
    expect(pose.stride).toBeGreaterThan(0);
    expect(pose.head).toBeGreaterThan(0);
  });

  it('stops it at the published position, without cheering unless it is the leader', () => {
    const info = lane({ rank: 2 });
    const { position, pose } = poseAt(info, true, runOf(info).end + 5);
    expect(position).toBe(22);
    expect(pose.gallop).toBe(0);
    expect(pose.cheer).toBe(0);
    expect(pose.lift).toBe(0);
  });

  it('has the leader cheer and hop when it has finished', () => {
    const info = lane({ rank: 1 });
    const after = runOf(info).end + 0.3;
    const samples = Array.from({ length: 40 }, (_, i) => poseAt(info, true, after + i * 0.05).pose);
    expect(samples.every((pose) => pose.cheer >= 0.1 && pose.cheer <= 1)).toBe(true);
    expect(Math.max(...samples.map((pose) => pose.lift))).toBeGreaterThan(0.1);
    expect(Math.min(...samples.map((pose) => pose.lift))).toBeGreaterThanOrEqual(0);
  });

  it('has a team that reached the lair cheer, whatever its rank', () => {
    const info = lane({ from: 80, to: RACE_TRACK_LENGTH, rank: 4 });
    const { pose } = poseAt(info, true, runOf(info).end + 1);
    expect(pose.cheer).toBeGreaterThan(0);
  });

  it('never cheers for a leader that has not moved: nobody has scored yet', () => {
    const info = lane({ from: 0, to: 0, rank: 1, score: 0 });
    const { position, pose } = poseAt(info, true, 30);
    expect(position).toBe(0);
    expect(pose.cheer).toBe(0);
  });

  it('simply stands at the published position outside a race screen, however much time has passed', () => {
    for (const t of [0, 3, 100]) {
      const { position, pose } = poseAt(lane({ rank: 1 }), false, t);
      expect(position).toBe(22);
      expect(pose.gallop).toBe(0);
      expect(pose.cheer).toBe(0);
    }
  });

  it('shows the end of the leg for reduced motion (t = ∞) with every number finite', () => {
    const { position, pose } = poseAt(lane({ rank: 1 }), true, Number.POSITIVE_INFINITY);
    expect(position).toBe(22);
    for (const value of Object.values(pose)) expect(Number.isFinite(value)).toBe(true);
  });

  it('lets each lane breathe out of step with its neighbours', () => {
    const a = poseAt(lane({ lane: 0 }), false, 1).pose.idle;
    const b = poseAt(lane({ lane: 1 }), false, 1).pose.idle;
    expect(a).not.toBe(b);
  });
});
