import { describe, expect, it } from 'vitest';
import { displayView, raceView } from '../../../../test/fixtures';
import {
  layoutPodium,
  podiumTeams,
  STEP_HEIGHT,
  type PodiumLayout,
  type PodiumTeam,
} from './podium-layout';

/** Ten teams with the given points (in team order); ranks are worked out like the server does. */
function teamsWith(scores: readonly number[]): PodiumTeam[] {
  return scores
    .map((score, index) => ({
      teamId: `team-${index + 1}`,
      teamNo: index + 1,
      name: `Team ${index + 1}`,
      color: '#d33',
      emoji: '⭐',
      score,
      rank: 1 + scores.filter((other) => other > score).length,
    }))
    .sort((a, b) => a.rank - b.rank || a.teamNo - b.teamNo);
}

const stepOf = (layout: PodiumLayout, place: number) =>
  layout.steps.find((step) => step.place === place);

describe('podiumTeams', () => {
  it('takes the places from the race view the server published, best first', () => {
    const base = displayView();
    const scores = [30, 90, 60, 90, 0, 10, 20, 40, 50, 70];
    const teams = base.teams.map((team, index) => ({ ...team, score: scores[index] ?? 0 }));
    const standings = teams.map((team) => ({
      teamId: team.id,
      from: 0,
      to: team.score,
      rank: 1 + teams.filter((other) => other.score > team.score).length,
    }));
    const result = podiumTeams({ teams, race: { ...raceView(), standings } });
    expect(result.map((team) => team.teamNo)).toEqual([2, 4, 10, 3, 9, 8, 1, 7, 6, 5]);
    expect(result.map((team) => team.rank)).toEqual([1, 1, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('works out the places from the points when the race view lacks a team', () => {
    const base = displayView();
    const teams = base.teams.map((team, index) => ({ ...team, score: index === 4 ? 80 : 10 }));
    const result = podiumTeams({ teams, race: { ...raceView(), standings: [] } });
    expect(result[0]?.teamNo).toBe(5);
    expect(result[0]?.rank).toBe(1);
    expect(result[1]?.rank).toBe(2);
  });
});

describe('layoutPodium', () => {
  it('puts first in the middle on the tallest step, second on its left, third on its right', () => {
    const layout = layoutPodium(teamsWith([50, 90, 70, 10, 20, 30, 40, 0, 0, 0]));
    expect(layout.steps.map((step) => step.place)).toEqual([2, 1, 3]);
    const [second, first, third] = layout.steps;
    expect(first?.height).toBe(STEP_HEIGHT[1]);
    expect(second?.height).toBe(STEP_HEIGHT[2]);
    expect(third?.height).toBe(STEP_HEIGHT[3]);
    expect(first?.height).toBeGreaterThan(second?.height ?? 99);
    expect(second?.height).toBeGreaterThan(third?.height ?? 99);
    expect(second?.x).toBeLessThan(first?.x ?? -99);
    expect(first?.x).toBeLessThan(third?.x ?? -99);
    expect(first?.teamIds).toEqual(['team-2']);
    expect(second?.teamIds).toEqual(['team-3']);
    expect(third?.teamIds).toEqual(['team-1']);
  });

  it('stands each winner on top of its step, in the middle of it', () => {
    const layout = layoutPodium(teamsWith([50, 90, 70, 10, 20, 30, 40, 0, 0, 0]));
    const first = stepOf(layout, 1);
    const slot = layout.slots.get('team-2');
    expect(slot?.position[0]).toBeCloseTo(first?.x ?? 99, 6);
    expect(slot?.position[1]).toBe(STEP_HEIGHT[1]);
  });

  it('lets teams on equal points share a step, and leaves out the place nobody holds', () => {
    // Two teams tied for first: both first, nobody second, the next is third.
    const layout = layoutPodium(teamsWith([90, 90, 70, 10, 20, 30, 40, 0, 0, 0]));
    expect(layout.steps.map((step) => step.place)).toEqual([1, 3]);
    expect(stepOf(layout, 1)?.teamIds).toEqual(['team-1', 'team-2']);
    expect(stepOf(layout, 3)?.teamIds).toEqual(['team-3']);
    const a = layout.slots.get('team-1')?.position[0] ?? 0;
    const b = layout.slots.get('team-2')?.position[0] ?? 0;
    expect(b - a).toBeGreaterThan(1);
    // The step is wide enough to hold them.
    expect(stepOf(layout, 1)?.width).toBeGreaterThan(b - a);
  });

  it('gives all the teams one wide step with two rows when everybody is tied', () => {
    const layout = layoutPodium(teamsWith(Array.from({ length: 10 }, () => 60)));
    expect(layout.nobody).toBe(false);
    expect(layout.steps).toHaveLength(1);
    const step = stepOf(layout, 1);
    expect(step?.teamIds).toHaveLength(10);
    const rows = new Set([...layout.slots.values()].map((slot) => slot.position[2]));
    expect(rows.size).toBe(2);
    // The back row stands between the heads of the front row, not behind them.
    const front = [...layout.slots.values()].filter(
      (slot) => slot.position[2] === Math.max(...rows),
    );
    const back = [...layout.slots.values()].filter(
      (slot) => slot.position[2] === Math.min(...rows),
    );
    for (const slot of back) {
      for (const other of front) {
        expect(Math.abs(slot.position[0] - other.position[0])).toBeGreaterThan(0.5);
      }
    }
    // Nobody stands past the edge of the step.
    for (const slot of layout.slots.values()) {
      expect(Math.abs(slot.position[0] - (step?.x ?? 0))).toBeLessThanOrEqual(
        (step?.width ?? 0) / 2,
      );
    }
  });

  it('never puts a team without points on a step', () => {
    // Only two teams scored: the rest share third place on paper, but have nothing to stand on.
    const layout = layoutPodium(teamsWith([40, 20, 0, 0, 0, 0, 0, 0, 0, 0]));
    expect(layout.steps.flatMap((step) => step.teamIds).sort()).toEqual(['team-1', 'team-2']);
    for (const step of layout.steps) {
      for (const teamId of step.teamIds) {
        expect(layout.slots.get(teamId)?.position[1]).toBe(step.height);
      }
    }
  });

  it('keeps the other reindeer on the ground, to the left and right of the steps', () => {
    const layout = layoutPodium(teamsWith([50, 90, 70, 10, 20, 30, 40, 5, 6, 7]));
    const onSteps = new Set(layout.steps.flatMap((step) => step.teamIds));
    const left = Math.min(...layout.steps.map((step) => step.x - step.width / 2));
    const right = Math.max(...layout.steps.map((step) => step.x + step.width / 2));
    let sides = { left: 0, right: 0 };
    for (const [teamId, slot] of layout.slots) {
      if (onSteps.has(teamId)) continue;
      expect(slot.position[1]).toBe(0);
      const x = slot.position[0];
      expect(x < left || x > right).toBe(true);
      sides = x < left ? { ...sides, left: sides.left + 1 } : { ...sides, right: sides.right + 1 };
    }
    // Seven cheer; they are shared out between the two sides.
    expect(sides.left + sides.right).toBe(7);
    expect(Math.abs(sides.left - sides.right)).toBeLessThanOrEqual(1);
  });

  it('has no podium at all when nobody scored, only the herd in a row', () => {
    const layout = layoutPodium(teamsWith(Array.from({ length: 10 }, () => 0)));
    expect(layout.nobody).toBe(true);
    expect(layout.steps).toHaveLength(0);
    expect(layout.slots.size).toBe(10);
    for (const slot of layout.slots.values()) expect(slot.position[1]).toBe(0);
  });

  it('turns every reindeer to face the camera, a little more towards the middle further out', () => {
    const layout = layoutPodium(teamsWith([50, 90, 70, 10, 20, 30, 40, 5, 6, 7]));
    for (const slot of layout.slots.values()) {
      // Facing +z is yaw −π/2 for the reindeer model; the turn never exceeds about 20 degrees.
      expect(Math.abs(slot.yaw + Math.PI / 2)).toBeLessThanOrEqual(0.35 + 1e-9);
      const [x] = slot.position;
      if (x > 0.5) expect(slot.yaw).toBeLessThan(-Math.PI / 2);
      if (x < -0.5) expect(slot.yaw).toBeGreaterThan(-Math.PI / 2);
    }
  });

  it('frames everything it places', () => {
    const layout = layoutPodium(teamsWith([50, 90, 70, 10, 20, 30, 40, 5, 6, 7]));
    for (const slot of layout.slots.values()) {
      expect(slot.position[0]).toBeGreaterThan(layout.box.minX);
      expect(slot.position[0]).toBeLessThan(layout.box.maxX);
      expect(slot.position[2]).toBeGreaterThan(layout.box.minZ);
      expect(slot.position[2]).toBeLessThan(layout.box.maxZ);
    }
    for (const step of layout.steps) {
      expect(step.x - step.width / 2).toBeGreaterThan(layout.box.minX);
      expect(step.x + step.width / 2).toBeLessThan(layout.box.maxX);
    }
    expect(layout.box.maxY).toBeGreaterThan(STEP_HEIGHT[1] + 1.9);
  });
});
