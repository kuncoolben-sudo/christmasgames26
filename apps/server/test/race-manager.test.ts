import { describe, expect, it } from 'vitest';
import {
  ACTIVITY_IDS,
  PHASES,
  RACE_TRACK_LENGTH,
  RACE_UNITS_PER_CORRECT,
  TOTAL_QUESTIONS,
  displayViewSchema,
  raceUnitsPerCorrect,
  type ActivityId,
  type GameId,
  type OptionKey,
  type Phase,
  type RaceView,
} from '@reindeer/shared';
import { reduce, type MachineCommand, type MachineContext } from '../src/game/machine';
import { QuestionManager } from '../src/game/question-manager';
import {
  awardsOf,
  buildRaceView,
  correctCountsByLeg,
  legsPublished,
  ranksOf,
  runningLeg,
  trackPosition,
} from '../src/game/race-manager';
import { createInitialState, type EngineState } from '../src/game/state';
import { createTeams } from '../src/game/team-manager';
import { buildDisplayView } from '../src/game/views';
import { randomIds } from '../src/util/clock';
import { sampleContent } from './helpers';

const NOW = new Date('2026-12-10T09:00:00.000Z');

/** What a team does with a question: answers it right, answers it wrong, or leaves it. */
type Plan = 'right' | 'wrong' | 'none';
/** Decides, for team number `teamNo` and 0-based question `index` of an activity, what the team does. */
type Script = (teamNo: number, index: number, activity: ActivityId) => Plan;

interface Rig {
  questions: QuestionManager;
  ctx: MachineContext;
  start: EngineState;
}

async function rig(game: GameId = 'christmas'): Promise<Rig> {
  const content = await sampleContent(game);
  const questions = new QuestionManager(content.questions, game);
  let counter = 0;
  const ctx: MachineContext = {
    questionCounts: questions.counts(),
    now: NOW,
    actor: { role: 'teacher', id: 'teacher-1' },
    isCorrect: (activity, index, option) => questions.isCorrect(activity, index, option),
    newId: () => `answer-${(counter += 1)}`,
  };
  const start = createInitialState({
    sessionId: '88888888-8888-4888-8888-888888888888',
    teacherId: 'teacher-1',
    title: 'Race',
    game,
    contentVersion: content.version,
    teams: createTeams(content.teams, randomIds),
    now: NOW,
  });
  return { questions, ctx, start };
}

function run(r: Rig, state: EngineState, command: MachineCommand): EngineState {
  const result = reduce(state, command, r.ctx);
  if (!result.ok) throw new Error(`rejected: ${result.error.code} ${result.error.message}`);
  return result.state;
}

const advance = (r: Rig, state: EngineState): EngineState =>
  run(r, state, { type: 'advance', expectedVersion: state.version });

function goToPhase(r: Rig, from: EngineState, phase: Phase): EngineState {
  let state = from;
  for (let i = 0; i < 200 && state.phase !== phase; i += 1) state = advance(r, state);
  expect(state.phase).toBe(phase);
  return state;
}

function optionFor(
  r: Rig,
  activity: ActivityId,
  index: number,
  plan: 'right' | 'wrong',
): OptionKey {
  const right = r.questions.get(activity, index)!.correct;
  return plan === 'right' ? right : (['A', 'B', 'C', 'D'] as const).find((o) => o !== right)!;
}

/**
 * Plays every question of one activity from the state's current position: opens it, lets each team act as the script
 * says, closes it and reveals it. Stops on the last question's reveal, so the next `advance` opens the race screen.
 */
function playActivity(
  r: Rig,
  from: EngineState,
  activity: ActivityId,
  script: Script,
): EngineState {
  let state = from;
  for (let index = 0; index < r.ctx.questionCounts[activity]; index += 1) {
    for (let i = 0; i < 200; i += 1) {
      const q = state.question;
      if (q && q.activity === activity && q.index === index && q.status === 'open') break;
      state = advance(r, state);
    }
    for (const team of state.teams) {
      const plan = script(team.teamNo, index, activity);
      if (plan === 'none') continue;
      state = run(r, state, {
        type: 'submit_answer',
        teamId: team.id,
        option: optionFor(r, activity, index, plan),
        source: 'scanner',
        meta: null,
      });
    }
    state = advance(r, advance(r, state)); // open → closed → revealed
  }
  expect(state.question?.status).toBe('revealed');
  return state;
}

const standingOf = (race: RaceView, state: EngineState, teamNo: number) => {
  const teamId = state.teams.find((t) => t.teamNo === teamNo)!.id;
  return race.standings.find((s) => s.teamId === teamId)!;
};

describe('which legs of the race are published', () => {
  it('opens one more leg at each race screen and never earlier', () => {
    const published = Object.fromEntries(PHASES.map((phase) => [phase, legsPublished(phase)]));
    expect(published).toEqual({
      lobby: 0,
      intro: 0,
      emoji_intro: 0,
      emoji_question: 0,
      emoji_race: 1,
      picture_intro: 1,
      picture_question: 1,
      picture_race: 2,
      boss_intro: 2,
      boss_question: 2,
      boss_result: 3,
      ending: 3,
      podium: 3,
      finished: 3,
    });
  });

  it('runs a leg only while its own race screen is up (and the boss result runs the last one)', () => {
    const running = PHASES.filter((phase) => runningLeg(phase) !== null);
    expect(running).toEqual(['emoji_race', 'picture_race', 'boss_result']);
    expect(running.map((phase) => runningLeg(phase))).toEqual([1, 2, 3]);
    // the screen that runs leg n is the one that publishes it
    for (const phase of running) expect(runningLeg(phase)).toBe(legsPublished(phase));
  });
});

describe('positions on the track', () => {
  it('is 4 units per correct answer and a perfect team arrives exactly at the lair', () => {
    expect(RACE_UNITS_PER_CORRECT).toBe(4);
    expect(trackPosition([10, 10, 5], 3)).toBe(RACE_TRACK_LENGTH);
    expect(trackPosition([10, 10, 5], 3)).toBe(TOTAL_QUESTIONS * RACE_UNITS_PER_CORRECT);
  });

  it('counts only the legs that have been published', () => {
    expect(trackPosition([7, 3, 2], 0)).toBe(0);
    expect(trackPosition([7, 3, 2], 1)).toBe(28);
    expect(trackPosition([7, 3, 2], 2)).toBe(40);
    expect(trackPosition([7, 3, 2], 3)).toBe(48);
  });

  it('puts a team without any correct answer on the start line', () => {
    expect(trackPosition(undefined, 3)).toBe(0);
    expect(trackPosition([], 3)).toBe(0);
  });

  it('never goes beyond the end of the track, whatever the counts say', () => {
    expect(trackPosition([40, 40, 40], 3)).toBe(RACE_TRACK_LENGTH);
  });

  it('counts correct answers per leg and ignores wrong ones', () => {
    const counts = correctCountsByLeg([
      answer('a', 'emoji_challenge', true),
      answer('a', 'emoji_challenge', true),
      answer('a', 'emoji_challenge', false),
      answer('a', 'boss_battle', true),
      answer('b', 'picture_quiz', true),
      answer('c', 'picture_quiz', false),
    ]);
    expect(counts.get('a')).toEqual([2, 0, 1]);
    expect(counts.get('b')).toEqual([0, 1, 0]);
    expect(counts.has('c')).toBe(false);
  });
});

function answer(teamId: string, activity: ActivityId, isCorrect: boolean) {
  return {
    id: `${teamId}-${activity}-${Math.random()}`,
    teamId,
    activity,
    index: 0,
    option: 'A' as const,
    isCorrect,
    points: isCorrect ? 10 : 0,
    bossDamage: 0,
    source: 'scanner' as const,
    submittedAt: NOW.toISOString(),
    meta: null,
  };
}

describe('ranks', () => {
  it('gives the best team rank 1 and lets equal points share a rank, skipping the next one', () => {
    const ranks = ranksOf(
      new Map([
        ['a', 30],
        ['b', 30],
        ['c', 20],
        ['d', 10],
        ['e', 10],
        ['f', 0],
      ]),
    );
    expect([...ranks.values()]).toEqual([1, 1, 3, 4, 4, 6]);
  });

  it('ranks everybody first while nobody has scored', () => {
    const ranks = ranksOf(new Map(['a', 'b', 'c'].map((id) => [id, 0])));
    expect([...ranks.values()]).toEqual([1, 1, 1]);
  });
});

describe('awards', () => {
  const order = ['t1', 't2', 't3', 't4'];
  const counts = new Map<string, number[]>([
    ['t1', [9, 0, 0]],
    ['t2', [9, 4, 0]],
    ['t3', [2, 4, 3]],
  ]);

  it('goes to the team with the most correct answers in an activity, ties sharing it', () => {
    expect(awardsOf(order, counts, 3)).toEqual([
      { activity: 'emoji_challenge', teamIds: ['t1', 't2'], rightAnswers: 9 },
      { activity: 'picture_quiz', teamIds: ['t2', 't3'], rightAnswers: 4 },
      { activity: 'boss_battle', teamIds: ['t3'], rightAnswers: 3 },
    ]);
  });

  it('only covers the published legs', () => {
    expect(awardsOf(order, counts, 0)).toEqual([]);
    expect(awardsOf(order, counts, 1).map((a) => a.activity)).toEqual(['emoji_challenge']);
    expect(awardsOf(order, counts, 2).map((a) => a.activity)).toEqual([
      'emoji_challenge',
      'picture_quiz',
    ]);
  });

  it('is not given at all when nobody answered anything right', () => {
    expect(awardsOf(order, new Map(), 3)).toEqual([]);
    expect(awardsOf(order, new Map([['t1', [0, 0, 0]]]), 3)).toEqual([]);
  });
});

describe('the race over a whole game', () => {
  /** Team 3 is perfect, team 5 gets 7 of 10, team 8 gets 4, the other teams never answer. */
  const emojiScript: Script = (teamNo, index) =>
    teamNo === 3
      ? 'right'
      : teamNo === 5
        ? index < 7
          ? 'right'
          : 'wrong'
        : teamNo === 8
          ? index < 4
            ? 'right'
            : 'none'
          : 'none';

  it('does not move while the questions are being answered, then runs leg 1 when its race screen opens', async () => {
    const r = await rig();
    const answered = playActivity(r, r.start, 'emoji_challenge', emojiScript);

    // the scoreboard (published points) has moved, the track has not
    const during = buildRaceView(answered);
    expect(during.legs).toBe(0);
    expect(during.runningLeg).toBeNull();
    expect(during.standings.every((s) => s.from === 0 && s.to === 0)).toBe(true);
    expect(during.awards).toEqual([]);

    const race = buildRaceView(advance(r, answered));
    const state = goToPhase(r, answered, 'emoji_race');
    expect(buildRaceView(state)).toEqual(race);
    expect(race.legs).toBe(1);
    expect(race.runningLeg).toBe(1);
    expect(standingOf(race, state, 3)).toMatchObject({ from: 0, to: 40, rank: 1 });
    expect(standingOf(race, state, 5)).toMatchObject({ from: 0, to: 28, rank: 2 });
    expect(standingOf(race, state, 8)).toMatchObject({ from: 0, to: 16, rank: 3 });
    expect(standingOf(race, state, 1)).toMatchObject({ from: 0, to: 0, rank: 4 });
    expect(standingOf(race, state, 10)).toMatchObject({ rank: 4 }); // ties share a rank
    expect(race.awards).toEqual([
      { activity: 'emoji_challenge', teamIds: [state.teams[2]!.id], rightAnswers: 10 },
    ]);
  });

  it('stands still between race screens and starts each run where the last one ended', async () => {
    const r = await rig();
    const pictureScript: Script = (teamNo, index) =>
      teamNo === 5 ? 'right' : teamNo === 3 && index < 2 ? 'right' : 'none';
    let state = goToPhase(
      r,
      playActivity(r, r.start, 'emoji_challenge', emojiScript),
      'emoji_race',
    );

    state = goToPhase(r, state, 'picture_intro');
    let race = buildRaceView(state);
    expect(race.runningLeg).toBeNull();
    expect(standingOf(race, state, 3)).toMatchObject({ from: 40, to: 40 });

    state = goToPhase(r, playActivity(r, state, 'picture_quiz', pictureScript), 'picture_race');
    race = buildRaceView(state);
    expect(race.legs).toBe(2);
    expect(race.runningLeg).toBe(2);
    expect(standingOf(race, state, 3)).toMatchObject({ from: 40, to: 48 });
    expect(standingOf(race, state, 5)).toMatchObject({ from: 28, to: 68, rank: 1 });
    expect(race.awards.map((a) => a.activity)).toEqual(['emoji_challenge', 'picture_quiz']);
    expect(race.awards[1]).toMatchObject({ teamIds: [state.teams[4]!.id], rightAnswers: 10 });
  });

  it('lets a team that answers all 25 correctly finish at exactly 100 at the boss result', async () => {
    const r = await rig();
    const perfect: Script = (teamNo) => (teamNo === 6 ? 'right' : 'none');
    let state = r.start;
    for (const activity of ACTIVITY_IDS) {
      state = playActivity(r, state, activity, perfect);
      expect(standingOf(buildRaceView(state), state, 6).to).toBeLessThan(RACE_TRACK_LENGTH);
      state = advance(r, state);
    }
    state = goToPhase(r, state, 'boss_result');
    const race = buildRaceView(state);
    expect(race.legs).toBe(3);
    expect(race.runningLeg).toBe(3);
    expect(standingOf(race, state, 6)).toMatchObject({ from: 80, to: RACE_TRACK_LENGTH, rank: 1 });
    expect(race.awards.map((a) => a.activity)).toEqual([...ACTIVITY_IDS]);

    // and it stays there to the end
    for (const phase of ['ending', 'podium', 'finished'] as const) {
      state = goToPhase(r, state, phase);
      const later = buildRaceView(state);
      expect(later.runningLeg).toBeNull();
      expect(standingOf(later, state, 6)).toMatchObject({ from: 100, to: 100 });
    }
  });

  it('game 2: 32 questions share the same track (3.125 units each, rounded) and a perfect team still ends at 100', async () => {
    expect(raceUnitsPerCorrect('new_year')).toBe(3.125);
    expect(trackPosition([12, 12, 8], 3, 'new_year')).toBe(RACE_TRACK_LENGTH);
    expect(trackPosition([1, 0, 0], 1, 'new_year')).toBe(3);
    expect(trackPosition([4, 0, 0], 1, 'new_year')).toBe(13); // 12.5 rounds up
    // more right answers never puts a team behind one with fewer
    for (let n = 1; n <= 32; n += 1) {
      expect(trackPosition([n], 1, 'new_year')).toBeGreaterThan(
        trackPosition([n - 1], 1, 'new_year'),
      );
    }

    const r = await rig('new_year');
    expect(r.start.game).toBe('new_year');
    const perfect: Script = (teamNo) => (teamNo === 2 ? 'right' : teamNo === 9 ? 'wrong' : 'none');
    let state = r.start;
    const legEnds: number[] = [];
    for (const activity of ACTIVITY_IDS) {
      state = playActivity(r, state, activity, perfect);
      state = advance(r, state);
      legEnds.push(standingOf(buildRaceView(state), state, 2).to);
    }
    // 12 → 37.5 → 38, 24 → 75, 32 → 100
    expect(legEnds).toEqual([38, 75, RACE_TRACK_LENGTH]);
    expect(state.phase).toBe('boss_result');
    expect(standingOf(buildRaceView(state), state, 2)).toMatchObject({ from: 75, rank: 1 });
    expect(standingOf(buildRaceView(state), state, 9)).toMatchObject({ to: 0 });
    expect(state.boss.hp).toBe(Math.max(0, 100 - 8 * 10)); // 8 boss questions, one team right each time
  });

  it('takes the steps of a reopened answer back before they are published', async () => {
    const r = await rig();
    const state = playActivity(r, r.start, 'emoji_challenge', (teamNo) =>
      teamNo === 2 ? 'right' : 'none',
    );
    const before = buildRaceView(goToPhase(r, state, 'emoji_race'));
    expect(before.standings[1]).toMatchObject({ to: 40 });

    const reopened = run(r, state, { type: 'reopen_answer', teamId: state.teams[1]!.id });
    const after = buildRaceView(goToPhase(r, reopened, 'emoji_race'));
    expect(after.standings[1]).toMatchObject({ to: 36 });
  });

  it('keeps the current question out of everything the projector can see on the track', async () => {
    const r = await rig();
    // nine questions are done, the tenth is open
    let state = r.start;
    for (let i = 0; i < 200; i += 1) {
      const q = state.question;
      if (q && q.activity === 'emoji_challenge' && q.index === 9 && q.status === 'open') break;
      state = advance(r, state);
    }
    const quiet = buildRaceView(state);
    let answered = state;
    for (const team of state.teams) {
      answered = run(r, answered, {
        type: 'submit_answer',
        teamId: team.id,
        option: optionFor(r, 'emoji_challenge', 9, team.teamNo % 2 === 0 ? 'right' : 'wrong'),
        source: 'scanner',
        meta: null,
      });
    }
    // ten answers in, none revealed: nothing on the track or among the ranks may tell who was right
    expect(buildRaceView(answered)).toEqual(quiet);
  });
});

describe('the race inside the projector view', () => {
  it('is part of every display view and always validates', async () => {
    const r = await rig();
    let state = r.start;
    for (let i = 0; i < 111; i += 1) {
      const view = buildDisplayView(state, undefined);
      expect(() => displayViewSchema.parse(view)).not.toThrow();
      expect(view.race).toEqual(buildRaceView(state));
      if (state.phase === 'finished') break;
      state = advance(r, state);
    }
    expect(state.phase).toBe('finished');
  });
});
