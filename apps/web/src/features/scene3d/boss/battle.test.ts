import { describe, expect, it } from 'vitest';
import type { DisplayQuestionView, DisplayView } from '@reindeer/shared';
import { displayView, emojiContent } from '../../../../test/fixtures';
import {
  BATTLE_FALL_DELAY_SECONDS,
  BATTLE_FALL_SECONDS,
  BATTLE_FLIGHT_SECONDS,
  BATTLE_LEAD_SECONDS,
  BATTLE_STAGGER_SECONDS,
  battleCaption,
  burstProgress,
  flightProgress,
  grinchReaction,
  hpAt,
  planRound,
  publishedBattle,
  throwPulse,
  throwTimes,
} from './battle';

const IDS = Array.from({ length: 10 }, (_, i) => `team-${i + 1}`);

function bossView(options: {
  hp?: number;
  right?: readonly number[];
  revealed?: boolean;
  phase?: DisplayView['flow']['phase'];
  index?: number;
}): DisplayView {
  const base = displayView();
  const results = base.teams.map((team, i) => {
    const right = (options.right ?? []).includes(i);
    return {
      teamId: team.id,
      option: right ? ('B' as const) : ('A' as const),
      outcome: right ? ('correct' as const) : ('wrong' as const),
      points: right ? 10 : 0,
    };
  });
  const question: DisplayQuestionView = {
    content: emojiContent(),
    answeredTeamIds: [],
    reveal: options.revealed ? { correct: 'B', results } : null,
  };
  return {
    ...base,
    flow: {
      ...base.flow,
      phase: options.phase ?? 'boss_question',
      question: {
        activity: 'boss_battle',
        index: options.index ?? 0,
        total: 5,
        status: 'revealed',
      },
    },
    boss: { hp: options.hp ?? 100, maxHp: 100 },
    activeQuestion: question,
  };
}

describe('publishedBattle', () => {
  it('has no round outside a boss question', () => {
    expect(publishedBattle(displayView()).round).toBeNull();
    expect(publishedBattle(bossView({ phase: 'boss_intro' })).round).toBeNull();
  });

  it('knows nothing about who hit before the reveal', () => {
    const { round } = publishedBattle(bossView({ right: [0, 1], revealed: false }));
    expect(round).toEqual({ key: 'boss:0', revealed: false, hitTeamIds: [] });
  });

  it('lists the teams that answered right, in team order, once revealed', () => {
    const { round } = publishedBattle(bossView({ right: [4, 1, 7], revealed: true, index: 2 }));
    expect(round).toEqual({
      key: 'boss:2',
      revealed: true,
      hitTeamIds: [IDS[1], IDS[4], IDS[7]],
    });
  });
});

describe('planRound', () => {
  it('throws one bauble per right answer, one after another, and takes ten strength off with each', () => {
    const plan = planRound(
      { key: 'boss:0', hitTeamIds: [IDS[0]!, IDS[2]!, IDS[3]!] },
      100,
      70,
      100,
    );
    expect(plan.hits.map((h) => h.teamId)).toEqual([IDS[0], IDS[2], IDS[3]]);
    expect(plan.hits.map((h) => [h.hpBefore, h.hpAfter])).toEqual([
      [100, 90],
      [90, 80],
      [80, 70],
    ]);
    expect(plan.hits[0]?.launchAt).toBeCloseTo(BATTLE_LEAD_SECONDS);
    expect(plan.hits[1]?.launchAt).toBeCloseTo(BATTLE_LEAD_SECONDS + BATTLE_STAGGER_SECONDS);
    expect(plan.hits[0]?.impactAt).toBeCloseTo(BATTLE_LEAD_SECONDS + BATTLE_FLIGHT_SECONDS);
    expect(plan.hpStart).toBe(100);
    expect(plan.hpEnd).toBe(70);
    expect(plan.fallsAt).toBeNull();
  });

  it('does nothing when nobody answered right', () => {
    const plan = planRound({ key: 'boss:1', hitTeamIds: [] }, 60, 60, 100);
    expect(plan.hits).toEqual([]);
    expect(plan.cheers).toEqual([]);
    expect(plan.hpEnd).toBe(60);
  });

  it('knocks the Grinch down when the last blow takes his last strength', () => {
    const plan = planRound({ key: 'boss:3', hitTeamIds: [IDS[0]!, IDS[1]!] }, 20, 0, 100);
    const last = plan.hits[1];
    expect(last?.hpAfter).toBe(0);
    expect(plan.fallsAt).toBeCloseTo((last?.impactAt ?? 0) + BATTLE_FALL_DELAY_SECONDS);
    expect(plan.endsAt).toBeCloseTo((plan.fallsAt ?? 0) + BATTLE_FALL_SECONDS);
  });

  it('lets the extra right answers cheer once his strength has run out — they still score', () => {
    const plan = planRound(
      { key: 'boss:3', hitTeamIds: [IDS[0]!, IDS[1]!, IDS[2]!, IDS[3]!] },
      20,
      0,
      100,
    );
    expect(plan.hits).toHaveLength(2);
    expect(plan.cheers.map((c) => c.teamId)).toEqual([IDS[2], IDS[3]]);
    expect(plan.hpEnd).toBe(0);
  });

  it('only cheers when the Grinch was already down before the question', () => {
    const plan = planRound({ key: 'boss:4', hitTeamIds: [IDS[5]!, IDS[6]!] }, 0, 0, 100);
    expect(plan.hits).toEqual([]);
    expect(plan.cheers).toHaveLength(2);
    expect(plan.fallsAt).toBeNull();
  });

  it('never takes the meter below what the server published', () => {
    // The server says 80 even though three blows would reach 70: the published number wins.
    const plan = planRound(
      { key: 'boss:2', hitTeamIds: [IDS[0]!, IDS[1]!, IDS[2]!] },
      100,
      80,
      100,
    );
    expect(plan.hits.at(-1)?.hpAfter).toBe(80);
    expect(plan.hpEnd).toBe(80);
    expect(plan.cheers).toHaveLength(1);
  });

  it('reads the damage from the rules, not from a number of its own', () => {
    const plan = planRound({ key: 'k', hitTeamIds: [IDS[0]!] }, 100, 75, 100, 25);
    expect(plan.hits[0]?.hpAfter).toBe(75);
  });
});

describe('the choreography over time', () => {
  const plan = planRound({ key: 'boss:0', hitTeamIds: [IDS[0]!, IDS[1]!] }, 30, 10, 100);
  const [first, second] = plan.hits;

  it('steps the strength meter down as each blow lands, and not before', () => {
    expect(hpAt(plan, 0)).toBe(30);
    expect(hpAt(plan, (first?.impactAt ?? 0) - 0.01)).toBe(30);
    expect(hpAt(plan, (first?.impactAt ?? 0) + 0.01)).toBe(20);
    expect(hpAt(plan, (second?.impactAt ?? 0) + 0.01)).toBe(10);
    expect(hpAt(plan, 99)).toBe(10);
  });

  it('flies a bauble only while it is in the air', () => {
    const hit = first!;
    expect(flightProgress(hit, hit.launchAt - 0.1)).toBeNull();
    expect(flightProgress(hit, hit.launchAt + BATTLE_FLIGHT_SECONDS / 2)).toBeCloseTo(0.5);
    expect(flightProgress(hit, hit.impactAt + 0.01)).toBeNull();
  });

  it('flashes where a bauble lands, briefly', () => {
    const hit = first!;
    expect(burstProgress(hit, hit.impactAt - 0.01)).toBeNull();
    expect(burstProgress(hit, hit.impactAt)).toBe(0);
    expect(burstProgress(hit, hit.impactAt + 5)).toBeNull();
  });

  it('makes the Grinch recoil at each blow and settle again', () => {
    const at = first?.impactAt ?? 0;
    expect(grinchReaction(plan, at - 0.01).hit).toBe(0);
    expect(grinchReaction(plan, at + 0.06).hit).toBeGreaterThan(0.9);
    expect(grinchReaction(plan, at + 2).hit).toBeLessThan(0.05);
    expect(grinchReaction(null, 3)).toEqual({ hit: 0, down: 0 });
  });

  it('keeps him standing when he survives, and topples him when he does not', () => {
    expect(grinchReaction(plan, 99).down).toBe(0);
    const knockout = planRound({ key: 'k', hitTeamIds: [IDS[0]!] }, 10, 0, 100);
    const falls = knockout.fallsAt ?? 0;
    expect(grinchReaction(knockout, falls - 0.01).down).toBe(0);
    expect(grinchReaction(knockout, falls + BATTLE_FALL_SECONDS / 2).down).toBeCloseTo(0.5);
    expect(grinchReaction(knockout, falls + 10).down).toBe(1);
  });

  it('swells a reindeer throw smoothly from nothing, up, and back to nothing', () => {
    expect(throwPulse(null, 1)).toBe(0);
    expect(throwPulse(1, 0.9)).toBe(0);
    expect(throwPulse(1, 1.35)).toBeCloseTo(1, 1);
    expect(throwPulse(1, 2.5)).toBe(0);
  });

  it('knows when every team throws or cheers', () => {
    const times = throwTimes(
      planRound({ key: 'k', hitTeamIds: [IDS[0]!, IDS[1]!, IDS[2]!] }, 10, 0, 100),
    );
    expect(times.size).toBe(3);
    expect(times.get(IDS[2]!)).toBeCloseTo(BATTLE_LEAD_SECONDS + 2 * BATTLE_STAGGER_SECONDS);
  });
});

describe('battleCaption', () => {
  it('says nothing before the reveal (nobody may know who was right yet)', () => {
    expect(battleCaption(bossView({ right: [0], revealed: false }), 100)).toBeNull();
    expect(battleCaption(displayView(), 100)).toBeNull();
  });

  it('counts the hits and the strength left', () => {
    expect(battleCaption(bossView({ right: [0, 1, 2], revealed: true, hp: 70 }), 70)).toBe(
      '3 hits this round · 70 strength left',
    );
  });

  it('encourages another go when nobody hit', () => {
    expect(battleCaption(bossView({ right: [], revealed: true, hp: 90 }), 90)).toBe(
      'No hits this round — try again!',
    );
  });

  it('announces the knock-out, and that right answers still score, once the meter is empty', () => {
    expect(battleCaption(bossView({ right: [0], revealed: true, hp: 0 }), 0)).toBe(
      'The Grinch is down! Every right answer still scores points.',
    );
  });
});
