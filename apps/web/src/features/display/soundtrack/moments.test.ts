import { describe, expect, it } from 'vitest';
import type { DisplayView } from '@reindeer/shared';
import {
  displayQuestion,
  displayView,
  flow,
  questionFlow,
  raceView,
  revealOf,
} from '../../../../test/fixtures';
import { planRound } from '../../scene3d/boss/battle';
import { battleMoments, momentsBetween, tickRate } from './moments';

const cues = (moments: readonly { cue: string }[]) => moments.map((moment) => moment.cue);

const question = (
  status: 'presenting' | 'open' | 'closed' | 'revealed',
  answeredTeamNos: readonly number[] = [],
  index = 0,
): DisplayView =>
  displayView({
    flow: flow({
      phase: 'emoji_question',
      question: { activity: 'emoji_challenge', index, total: 10, status },
    }),
    activeQuestion: displayQuestion({ answeredTeamNos }),
  });

describe('sounds for what has just happened', () => {
  it('makes none for the first view, a view of another game, or a view that changes nothing', () => {
    const open = question('open');
    expect(momentsBetween(null, open)).toEqual([]);
    expect(momentsBetween(displayView({ sessionId: 'other' }), open)).toEqual([]);
    expect(momentsBetween(open, open)).toEqual([]);
    expect(momentsBetween(open, { ...open, version: open.version + 1 })).toEqual([]);
  });

  it('announces a question when it comes on the screen, the first one and each next one', () => {
    const lobby = displayView({ flow: flow({ phase: 'emoji_intro' }) });
    expect(cues(momentsBetween(lobby, question('presenting')))).toEqual(['sfx-question']);
    expect(cues(momentsBetween(question('revealed'), question('presenting', [], 1)))).toEqual([
      'sfx-question',
    ]);
    // Arriving in the middle of a question (a jump after a reconnect) is not an announcement.
    expect(momentsBetween(lobby, question('open'))).toEqual([]);
  });

  it('makes no sound when the question opens for answers', () => {
    expect(momentsBetween(question('presenting'), question('open'))).toEqual([]);
  });

  it('ticks for an answer, climbing in pitch with each team that answers', () => {
    const first = momentsBetween(question('open'), question('open', [4]));
    expect(first).toEqual([{ cue: 'sfx-answer-in', delayMs: 0, rate: tickRate(0) }]);

    const more = momentsBetween(question('open', [4]), question('open', [4, 9, 2]));
    expect(more).toEqual([
      { cue: 'sfx-answer-in', delayMs: 0, rate: tickRate(1) },
      { cue: 'sfx-answer-in', delayMs: 90, rate: tickRate(2) },
    ]);
    expect(tickRate(0)).toBeLessThan(tickRate(1));
    expect(tickRate(9)).toBeLessThan(1.5);
    expect(tickRate(0)).toBeGreaterThan(0.8);
  });

  it('does not tick for answers that were already there, and never makes a blur of them', () => {
    expect(momentsBetween(question('open', [1, 2]), question('open', [1, 2]))).toEqual([]);
    const all = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    const burst = momentsBetween(question('open'), question('open', all));
    expect(burst).toHaveLength(4);
    expect(burst.map((m) => m.delayMs)).toEqual([0, 90, 180, 270]);
  });

  it('ticks for a reopened team answering after the question has closed', () => {
    expect(cues(momentsBetween(question('closed', [1]), question('closed', [1, 6])))).toEqual([
      'sfx-answer-in',
    ]);
  });

  it('locks the answers and reveals them', () => {
    expect(cues(momentsBetween(question('open', [1]), question('closed', [1])))).toEqual([
      'sfx-lock',
    ]);
    const revealed = displayView({
      flow: questionFlow('revealed'),
      activeQuestion: displayQuestion({
        answeredTeamNos: [1],
        reveal: revealOf('B', { 1: 'correct' }),
      }),
    });
    expect(cues(momentsBetween(question('closed', [1]), revealed))).toEqual(['sfx-reveal']);
  });

  it('sounds the Grinch when the boss round begins', () => {
    const before = displayView({ flow: flow({ phase: 'picture_race' }) });
    const after = displayView({ flow: flow({ phase: 'boss_intro' }) });
    expect(momentsBetween(before, after)).toEqual([{ cue: 'sfx-boss-sting', delayMs: 0 }]);
  });

  it('starts the race, and sounds the arrival when the last reindeer stops', () => {
    const before = question('revealed');
    const race = displayView({
      flow: flow({ phase: 'emoji_race' }),
      race: raceView({ legs: 1, runningLeg: 1, to: [20, 10], from: [0, 0] }),
    });
    // Team 1 runs 20 units from the first lane: it sets off at 0.6 s and runs 1.3 + 1.9 × 20 / 40 = 2.25 s.
    expect(momentsBetween(before, race)).toEqual([
      { cue: 'sfx-race-start', delayMs: 300 },
      { cue: 'sfx-race-finish', delayMs: 2850 },
    ]);
  });

  it('has no arrival when nobody moves, and races again after the battle', () => {
    const before = displayView({ flow: flow({ phase: 'boss_question' }) });
    const still = displayView({
      flow: flow({ phase: 'boss_result' }),
      race: raceView({ legs: 3, runningLeg: 3, to: [40, 20], from: [40, 20] }),
    });
    expect(momentsBetween(before, still)).toEqual([{ cue: 'sfx-race-start', delayMs: 300 }]);
  });

  it('celebrates on the podium, with confetti a moment later', () => {
    const before = displayView({ flow: flow({ phase: 'ending' }) });
    const podium = displayView({ flow: flow({ phase: 'podium' }) });
    expect(momentsBetween(before, podium)).toEqual([
      { cue: 'sfx-victory', delayMs: 0 },
      { cue: 'sfx-confetti', delayMs: 1100 },
      { cue: 'sfx-confetti', delayMs: 2700, volume: 0.7 },
    ]);
  });

  it('is silent for the phases that are stories, and for the end', () => {
    const base = displayView({ flow: flow({ phase: 'lobby' }) });
    for (const phase of ['intro', 'ending', 'finished', 'emoji_intro', 'picture_intro'] as const) {
      expect(momentsBetween(base, displayView({ flow: flow({ phase }) }))).toEqual([]);
    }
  });
});

describe('sounds for the battle', () => {
  const round = { key: 'boss:0', hitTeamIds: ['team-1', 'team-2', 'team-3'] };

  it('throws a bauble as each one leaves and a hit as each one lands, in the order the show plays them', () => {
    const plan = planRound(round, 100, 70, 100);
    const moments = battleMoments(plan);
    expect(moments.map((m) => [m.cue, m.delayMs])).toEqual([
      ['sfx-throw', 500],
      ['sfx-hit', 1350],
      ['sfx-throw', 880],
      ['sfx-hit', 1730],
      ['sfx-throw', 1260],
      ['sfx-hit', 2110],
    ]);
    // Never two identical sounds in a row: the rate varies from blow to blow.
    const throws = moments.filter((m) => m.cue === 'sfx-throw').map((m) => m.rate);
    expect(new Set(throws).size).toBeGreaterThan(1);
  });

  it('sounds the Grinch falling when the last blow takes his strength', () => {
    const plan = planRound(round, 20, 0, 100);
    const moments = battleMoments(plan);
    expect(moments.at(-1)).toEqual({ cue: 'sfx-boss-down', delayMs: 2080 });
  });

  it('has no fall while he still stands, and nothing for cheers after he is down', () => {
    expect(cues(battleMoments(planRound(round, 100, 70, 100)))).not.toContain('sfx-boss-down');
    const afterwards = planRound({ key: 'boss:4', hitTeamIds: ['team-1'] }, 0, 0, 100);
    expect(battleMoments(afterwards)).toEqual([]);
  });
});
