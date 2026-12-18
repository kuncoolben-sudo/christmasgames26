import { describe, expect, it } from 'vitest';
import { keptForHp } from '../characters/gloomy-pose';
import { planRound } from './battle';
import {
  gloomyKnock,
  KNOCK_SECONDS,
  sparkAt,
  SPARK_DIRECTIONS,
  SPARK_SECONDS,
} from './gloomy-battle';

const round = planRound({ key: 'boss:0', hitTeamIds: ['t1', 't2', 't3'] }, 60, 30, 100);

describe('knocking blocks off Gloomy', () => {
  it('shows the published strength when no round is playing', () => {
    expect(gloomyKnock(null, 0, 40, 100)).toEqual({ kept: 0.4, keptBefore: 0.4, knock: 1 });
  });

  it('leaves him whole until the first firework lands', () => {
    const first = round.hits[0];
    if (!first) throw new Error('no hit');
    expect(gloomyKnock(round, first.impactAt - 0.01, 30, 100)).toEqual({
      kept: keptForHp(60, 100),
      keptBefore: keptForHp(60, 100),
      knock: 1,
    });
  });

  it('throws off the blocks of each blow as it lands, and of the blows still in the air together', () => {
    const [first, second] = round.hits;
    if (!first || !second) throw new Error('no hits');
    const landing = gloomyKnock(round, first.impactAt + KNOCK_SECONDS / 2, 30, 100);
    expect(landing.kept).toBeCloseTo(0.5);
    expect(landing.keptBefore).toBeCloseTo(0.6);
    expect(landing.knock).toBeCloseTo(0.5);
    // Blows land faster than the blocks fall: the first blow's blocks are still flying when the second lands.
    const both = gloomyKnock(round, second.impactAt + 0.05, 30, 100);
    expect(both.kept).toBeCloseTo(0.4);
    expect(both.keptBefore).toBeCloseTo(0.6);
  });

  it('ends at the strength the server published, with nothing left flying', () => {
    expect(gloomyKnock(round, 30, 30, 100)).toEqual({ kept: 0.3, keptBefore: 0.4, knock: 1 });
  });
});

describe('the burst of a firework', () => {
  it('throws eight cubes outwards and towards the class, never into him', () => {
    expect(SPARK_DIRECTIONS).toHaveLength(8);
    for (const direction of SPARK_DIRECTIONS) {
      expect(Math.hypot(...direction)).toBeCloseTo(1, 5);
      expect(direction[2]).toBeGreaterThan(0);
    }
  });

  it('flies out from where the firework landed, shrinks and is gone before it is due again', () => {
    const at = [0, 2.6, -4.7] as const;
    const direction = SPARK_DIRECTIONS[0];
    if (!direction) throw new Error('no direction');
    expect(sparkAt(at, direction, -0.01)).toBeNull();
    const start = sparkAt(at, direction, 0);
    const later = sparkAt(at, direction, SPARK_SECONDS * 0.8);
    expect(start?.size).toBeCloseTo(0.22);
    expect(later?.size ?? 1).toBeLessThan(0.1);
    expect(later?.position[0] ?? 0).toBeGreaterThan(start?.position[0] ?? 0);
    expect(sparkAt(at, direction, SPARK_SECONDS)).toBeNull();
  });
});
