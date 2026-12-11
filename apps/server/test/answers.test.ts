import { describe, expect, it, vi } from 'vitest';
import {
  BOSS_DAMAGE_PER_CORRECT,
  BOSS_MAX_HP,
  POINTS_PER_CORRECT,
  TEAM_COUNT,
  type ActivityId,
  type OptionKey,
  type QuestionStatus,
  type TeacherCommand,
} from '@reindeer/shared';
import {
  allowedCommands,
  reduce,
  type MachineCommand,
  type MachineContext,
  type MachineResult,
} from '../src/game/machine';
import { QuestionManager } from '../src/game/question-manager';
import {
  answersToCurrent,
  currentAnswerOf,
  publishedTotals,
  totalsOf,
} from '../src/game/score-manager';
import { createInitialState, type EngineState } from '../src/game/state';
import { createTeams } from '../src/game/team-manager';
import { randomIds } from '../src/util/clock';
import { sampleContent } from './helpers';

const NOW = new Date('2026-12-10T09:00:00.000Z');

interface Rig {
  state: EngineState;
  questions: QuestionManager;
  ctx: MachineContext;
  judged: Array<[ActivityId, number, OptionKey]>;
}

async function rig(): Promise<Rig> {
  const content = await sampleContent();
  const questions = new QuestionManager(content.questions);
  const judged: Rig['judged'] = [];
  let counter = 0;
  const ctx: MachineContext = {
    questionCounts: questions.counts(),
    now: NOW,
    actor: { role: 'teacher', id: 'teacher-1' },
    isCorrect: (activity, index, option) => {
      judged.push([activity, index, option]);
      return questions.isCorrect(activity, index, option);
    },
    newId: () => `answer-${(counter += 1)}`,
  };
  const state = createInitialState({
    sessionId: '77777777-7777-4777-8777-777777777777',
    teacherId: 'teacher-1',
    title: 'Answers',
    contentVersion: content.version,
    teams: createTeams(content.teams, randomIds),
    now: NOW,
  });
  return { state, questions, ctx, judged };
}

function expectOk(result: MachineResult): Extract<MachineResult, { ok: true }> {
  if (!result.ok) throw new Error(`rejected: ${result.error.code} ${result.error.message}`);
  return result;
}

/** Runs a command that must be accepted and returns the new state. */
function run(r: Rig, state: EngineState, command: MachineCommand): EngineState {
  return expectOk(reduce(state, command, r.ctx)).state;
}

const advance = (r: Rig, state: EngineState): EngineState =>
  run(r, state, { type: 'advance', expectedVersion: state.version });

/** Advances (from wherever the state is) until the cursor is on `activity` #`index` with the given status. */
function goTo(
  r: Rig,
  from: EngineState,
  activity: ActivityId,
  index: number,
  status: QuestionStatus,
): EngineState {
  let state = from;
  for (let i = 0; i < 200; i += 1) {
    const q = state.question;
    if (q && q.activity === activity && q.index === index && q.status === status) return state;
    state = advance(r, state);
  }
  throw new Error(`never reached ${activity} #${index} ${status}`);
}

function correctOf(r: Rig, activity: ActivityId, index: number): OptionKey {
  return r.questions.get(activity, index)!.correct;
}
function wrongOf(r: Rig, activity: ActivityId, index: number): OptionKey {
  const right = correctOf(r, activity, index);
  return (['A', 'B', 'C', 'D'] as const).find((o) => o !== right)!;
}

const submit = (teamId: string, option: OptionKey, meta = null): MachineCommand => ({
  type: 'submit_answer',
  teamId,
  option,
  source: 'scanner',
  meta,
});
const team = (state: EngineState, teamNo: number) => state.teams.find((t) => t.teamNo === teamNo)!;

describe('taking an answer', () => {
  it('records a correct answer: +10 points, one correct, one version, one audit event, one insert', async () => {
    const r = await rig();
    const open = goTo(r, r.state, 'emoji_challenge', 0, 'open');
    const t7 = team(open, 7);

    const result = expectOk(reduce(open, submit(t7.id, correctOf(r, 'emoji_challenge', 0)), r.ctx));

    expect(result.state.version).toBe(open.version + 1);
    expect(team(result.state, 7)).toMatchObject({
      score: POINTS_PER_CORRECT,
      correctCount: 1,
    });
    expect(result.state.teams.filter((t) => t.score > 0)).toHaveLength(1);
    expect(result.events).toEqual([
      {
        type: 'answer_accepted',
        data: {
          teamNo: 7,
          activity: 'emoji_challenge',
          index: 0,
          option: correctOf(r, 'emoji_challenge', 0),
          correct: true,
          source: 'scanner',
          afterReopen: false,
        },
      },
    ]);
    expect(result.answerChanges).toEqual([
      {
        kind: 'insert',
        answer: expect.objectContaining({
          teamId: t7.id,
          activity: 'emoji_challenge',
          index: 0,
          isCorrect: true,
          points: POINTS_PER_CORRECT,
          bossDamage: 0,
          source: 'scanner',
          submittedAt: NOW.toISOString(),
        }),
      },
    ]);
  });

  it('records a wrong answer as zero points and not correct — the answer still counts as given', async () => {
    const r = await rig();
    const open = goTo(r, r.state, 'emoji_challenge', 0, 'open');
    const t3 = team(open, 3);
    const after = run(r, open, submit(t3.id, wrongOf(r, 'emoji_challenge', 0)));
    expect(team(after, 3)).toMatchObject({ score: 0, correctCount: 0 });
    expect(currentAnswerOf(after, t3.id)).toMatchObject({ isCorrect: false, points: 0 });
  });

  it('judges on the server: the sender supplies only a letter, the key is looked up here', async () => {
    const r = await rig();
    const open = goTo(r, r.state, 'picture_quiz', 4, 'open');
    r.judged.length = 0;
    run(r, open, submit(team(open, 1).id, 'C'));
    expect(r.judged).toEqual([['picture_quiz', 4, 'C']]);
  });

  it('adds up the ten teams independently', async () => {
    const r = await rig();
    let state = goTo(r, r.state, 'emoji_challenge', 0, 'open');
    const right = correctOf(r, 'emoji_challenge', 0);
    for (const t of state.teams) {
      // teams 1–6 right, 7–10 wrong
      state = run(r, state, submit(t.id, t.teamNo <= 6 ? right : wrongOf(r, 'emoji_challenge', 0)));
    }
    expect(state.teams.map((t) => t.score)).toEqual([10, 10, 10, 10, 10, 10, 0, 0, 0, 0]);
    expect(answersToCurrent(state)).toHaveLength(TEAM_COUNT);
    expect(state.version).toBe(goTo(r, r.state, 'emoji_challenge', 0, 'open').version + 10);
  });

  it('remembers where the answer came from and what the phone knew', async () => {
    const r = await rig();
    const open = goTo(r, r.state, 'emoji_challenge', 0, 'open');
    const meta = { confidence: 0.9, angleDeg: 3.5, frameId: 17 };
    const scanned = run(r, open, submit(team(open, 1).id, 'B', meta as never));
    expect(currentAnswerOf(scanned, team(open, 1).id)).toMatchObject({ source: 'scanner', meta });

    const typed = run(r, open, { type: 'manual_answer', teamId: team(open, 2).id, option: 'B' });
    expect(currentAnswerOf(typed, team(open, 2).id)).toMatchObject({
      source: 'teacher',
      meta: null,
    });
    const event = expectOk(
      reduce(open, { type: 'manual_answer', teamId: team(open, 2).id, option: 'B' }, r.ctx),
    ).events[0]!;
    expect(event.data).toMatchObject({ source: 'teacher' });
  });
});

describe('refusing an answer', () => {
  const refusal = (r: Rig, state: EngineState, command: MachineCommand) => {
    const before = structuredClone(state);
    const result = reduce(state, command, r.ctx);
    expect(state, 'a refused command must not touch the state').toEqual(before);
    if (result.ok) throw new Error('expected a refusal');
    return result.error;
  };

  it('refuses a second answer from the same team — even the same letter, even after the question closed', async () => {
    const r = await rig();
    const open = goTo(r, r.state, 'emoji_challenge', 0, 'open');
    const t = team(open, 4);
    const answered = run(r, open, submit(t.id, 'A'));
    expect(refusal(r, answered, submit(t.id, 'A')).code).toBe('DUPLICATE_ANSWER');
    expect(refusal(r, answered, submit(t.id, 'B')).code).toBe('DUPLICATE_ANSWER');
    expect(refusal(r, answered, { type: 'manual_answer', teamId: t.id, option: 'B' }).code).toBe(
      'DUPLICATE_ANSWER',
    );
    const closed = advance(r, answered);
    expect(closed.question?.status).toBe('closed');
    expect(refusal(r, closed, submit(t.id, 'B')).code).toBe('DUPLICATE_ANSWER');
  });

  it('refuses every answer unless the question is open', async () => {
    const r = await rig();
    const t = (s: EngineState) => team(s, 2).id;
    const lobby = r.state;
    expect(refusal(r, lobby, submit(t(lobby), 'A')).code).toBe('QUESTION_NOT_OPEN');
    const intro = goTo(r, lobby, 'emoji_challenge', 0, 'presenting');
    expect(refusal(r, intro, submit(t(intro), 'A')).code).toBe('QUESTION_NOT_OPEN');
    const open = advance(r, intro);
    const closed = advance(r, open);
    expect(refusal(r, closed, submit(t(closed), 'A'))).toMatchObject({
      code: 'QUESTION_NOT_OPEN',
      message: 'Answers are closed',
    });
    const revealed = advance(r, closed);
    expect(refusal(r, revealed, submit(t(revealed), 'A'))).toMatchObject({
      code: 'QUESTION_NOT_OPEN',
      message: expect.stringMatching(/revealed/),
    });
    const race = goTo(r, revealed, 'emoji_challenge', 9, 'revealed');
    const afterQuestions = advance(r, race);
    expect(afterQuestions.phase).toBe('emoji_race');
    expect(refusal(r, afterQuestions, submit(t(afterQuestions), 'A')).code).toBe(
      'QUESTION_NOT_OPEN',
    );
    expect(refusal(r, intro, { type: 'manual_answer', teamId: t(intro), option: 'A' }).code).toBe(
      'QUESTION_NOT_OPEN',
    );
  });

  it('refuses while the game is paused, and an unknown team', async () => {
    const r = await rig();
    const open = goTo(r, r.state, 'emoji_challenge', 0, 'open');
    const paused = run(r, open, { type: 'pause' });
    expect(refusal(r, paused, submit(team(paused, 1).id, 'A')).code).toBe('GAME_PAUSED');
    expect(
      refusal(r, paused, { type: 'manual_answer', teamId: team(paused, 1).id, option: 'A' }).code,
    ).toBe('GAME_PAUSED');
    expect(refusal(r, open, submit('not-a-team', 'A')).code).toBe('UNKNOWN_TEAM');
    expect(refusal(r, open, { type: 'reopen_answer', teamId: 'not-a-team' }).code).toBe(
      'UNKNOWN_TEAM',
    );
  });

  it('refuses everything once the session has ended', async () => {
    const r = await rig();
    const open = goTo(r, r.state, 'emoji_challenge', 0, 'open');
    const ended = run(r, open, { type: 'end_session', expectedVersion: open.version });
    expect(refusal(r, ended, submit(team(ended, 1).id, 'A')).code).toBe('SESSION_CLOSED');
  });

  it("honours expectedVersion on the teacher's manual answer", async () => {
    const r = await rig();
    const open = goTo(r, r.state, 'emoji_challenge', 0, 'open');
    const command: TeacherCommand = {
      type: 'manual_answer',
      teamId: team(open, 1).id,
      option: 'A',
      expectedVersion: open.version - 1,
    };
    expect(refusal(r, open, command).code).toBe('STALE_STATE');
  });
});

describe('reopening an answer', () => {
  it('voids the answer, takes its points back and lets the team answer again', async () => {
    const r = await rig();
    const open = goTo(r, r.state, 'emoji_challenge', 0, 'open');
    const t = team(open, 5);
    const answered = run(r, open, submit(t.id, correctOf(r, 'emoji_challenge', 0)));
    expect(team(answered, 5).score).toBe(10);
    const answerId = currentAnswerOf(answered, t.id)!.id;

    const reopened = expectOk(reduce(answered, { type: 'reopen_answer', teamId: t.id }, r.ctx));
    expect(reopened.state.version).toBe(answered.version + 1);
    expect(team(reopened.state, 5)).toMatchObject({ score: 0, correctCount: 0 });
    expect(currentAnswerOf(reopened.state, t.id)).toBeUndefined();
    expect(reopened.state.reopened).toEqual([t.id]);
    expect(reopened.answerChanges).toEqual([
      {
        kind: 'void',
        answer: expect.objectContaining({ id: answerId, teamId: t.id }),
        reason: 'reopened by the teacher',
      },
    ]);
    expect(reopened.events).toEqual([
      {
        type: 'answer_reopened',
        data: expect.objectContaining({ teamNo: 5, activity: 'emoji_challenge', index: 0 }),
      },
    ]);

    const again = run(r, reopened.state, submit(t.id, wrongOf(r, 'emoji_challenge', 0)));
    expect(team(again, 5).score).toBe(0);
    expect(again.reopened).toEqual([]); // the one extra answer is used up
    expect(currentAnswerOf(again, t.id)?.id).not.toBe(answerId);
  });

  it('leaves every other team exactly as it was', async () => {
    const r = await rig();
    let state = goTo(r, r.state, 'emoji_challenge', 0, 'open');
    for (const t of state.teams)
      state = run(r, state, submit(t.id, correctOf(r, 'emoji_challenge', 0)));
    const reopened = run(r, state, { type: 'reopen_answer', teamId: team(state, 2).id });
    expect(reopened.teams.map((t) => t.score)).toEqual([10, 0, 10, 10, 10, 10, 10, 10, 10, 10]);
    expect(answersToCurrent(reopened)).toHaveLength(9);
  });

  it('lets the team answer after the question closed — and, after the reveal, counts it at once', async () => {
    const r = await rig();
    const open = goTo(r, r.state, 'emoji_challenge', 0, 'open');
    const t = team(open, 8);
    let state = run(r, open, submit(t.id, wrongOf(r, 'emoji_challenge', 0)));

    state = advance(r, state); // closed
    state = run(r, state, { type: 'reopen_answer', teamId: t.id });
    // everyone else is still locked out …
    expect(reduce(state, submit(team(state, 9).id, 'A'), r.ctx)).toMatchObject({
      ok: false,
      error: { code: 'QUESTION_NOT_OPEN' },
    });
    // … but this team may answer once
    state = run(r, state, submit(t.id, correctOf(r, 'emoji_challenge', 0)));
    expect(state.question?.status).toBe('closed');
    expect(team(state, 8).score).toBe(10);
    // not yet published: the question is still closed
    expect(publishedTotals(state).teams.find((x) => x.id === t.id)?.score).toBe(0);

    state = advance(r, state); // revealed
    expect(publishedTotals(state).teams.find((x) => x.id === t.id)?.score).toBe(10);

    // reopen AFTER the reveal: the score drops at once, the new answer counts at once
    state = run(r, state, { type: 'reopen_answer', teamId: t.id });
    expect(publishedTotals(state).teams.find((x) => x.id === t.id)?.score).toBe(0);
    state = run(r, state, submit(t.id, correctOf(r, 'emoji_challenge', 0)));
    expect(state.question?.status).toBe('revealed');
    expect(publishedTotals(state).teams.find((x) => x.id === t.id)?.score).toBe(10);
  });

  it('gives a team one more answer only — reopening twice needs an answer in between', async () => {
    const r = await rig();
    const open = goTo(r, r.state, 'emoji_challenge', 0, 'open');
    const t = team(open, 1);
    const reopened = run(r, run(r, open, submit(t.id, 'A')), {
      type: 'reopen_answer',
      teamId: t.id,
    });
    expect(reduce(reopened, { type: 'reopen_answer', teamId: t.id }, r.ctx)).toMatchObject({
      ok: false,
      error: { code: 'INVALID_TRANSITION' },
    });
    const answered = run(r, reopened, submit(t.id, 'B'));
    expect(reduce(answered, submit(t.id, 'C'), r.ctx)).toMatchObject({
      ok: false,
      error: { code: 'DUPLICATE_ANSWER' },
    });
  });

  it('forgets who was reopened as soon as the question changes', async () => {
    const r = await rig();
    const open = goTo(r, r.state, 'emoji_challenge', 0, 'open');
    const t = team(open, 1);
    let state = run(r, run(r, open, submit(t.id, 'A')), { type: 'reopen_answer', teamId: t.id });
    state = advance(r, state); // closed — the list stays
    state = advance(r, state); // revealed — the list stays
    expect(state.reopened).toEqual([t.id]);
    state = advance(r, state); // next question
    expect(state.question).toMatchObject({ index: 1, status: 'presenting' });
    expect(state.reopened).toEqual([]);
    state = advance(r, state); // open
    state = run(r, state, submit(t.id, 'A')); // an ordinary answer to the new question
    expect(currentAnswerOf(state, t.id)).toMatchObject({ index: 1 });

    // …and leaving the question phase clears it too
    const last = goTo(r, r.state, 'emoji_challenge', 9, 'open');
    let end = run(r, run(r, last, submit(t.id, 'A')), { type: 'reopen_answer', teamId: t.id });
    end = advance(r, advance(r, end));
    end = advance(r, end);
    expect(end.phase).toBe('emoji_race');
    expect(end.reopened).toEqual([]);
  });

  it('refuses when there is nothing to reopen', async () => {
    const r = await rig();
    const presenting = goTo(r, r.state, 'emoji_challenge', 0, 'presenting');
    const t = team(presenting, 1);
    expect(reduce(presenting, { type: 'reopen_answer', teamId: t.id }, r.ctx)).toMatchObject({
      ok: false,
      error: { code: 'INVALID_TRANSITION' },
    });
    const open = advance(r, presenting);
    expect(reduce(open, { type: 'reopen_answer', teamId: t.id }, r.ctx)).toMatchObject({
      ok: false,
      error: { code: 'INVALID_TRANSITION', message: expect.stringMatching(/no answer/) },
    });
    expect(reduce(r.state, { type: 'reopen_answer', teamId: t.id }, r.ctx)).toMatchObject({
      ok: false,
      error: { code: 'INVALID_TRANSITION' },
    });
  });

  it('only reopens the CURRENT question: an earlier answer is final', async () => {
    const r = await rig();
    const open = goTo(r, r.state, 'emoji_challenge', 0, 'open');
    const t = team(open, 1);
    let state = run(r, open, submit(t.id, correctOf(r, 'emoji_challenge', 0)));
    state = goTo(r, state, 'emoji_challenge', 1, 'open');
    expect(reduce(state, { type: 'reopen_answer', teamId: t.id }, r.ctx)).toMatchObject({
      ok: false,
      error: { code: 'INVALID_TRANSITION' },
    });
    expect(team(state, 1).score).toBe(10); // question 1's points are untouched
  });
});

describe('the shared boss', () => {
  it('takes 10 HP from the boss for each correct team answer in the boss battle — and only there', async () => {
    const r = await rig();
    let state = goTo(r, r.state, 'emoji_challenge', 0, 'open');
    for (const t of state.teams)
      state = run(r, state, submit(t.id, correctOf(r, 'emoji_challenge', 0)));
    expect(state.boss.hp).toBe(BOSS_MAX_HP); // an emoji question never hurts the boss

    state = goTo(r, state, 'boss_battle', 0, 'open');
    const right = correctOf(r, 'boss_battle', 0);
    for (const t of state.teams.slice(0, 3)) state = run(r, state, submit(t.id, right));
    state = run(r, state, submit(state.teams[3]!.id, wrongOf(r, 'boss_battle', 0)));
    expect(state.boss.hp).toBe(BOSS_MAX_HP - 3 * BOSS_DAMAGE_PER_CORRECT);
    expect(currentAnswerOf(state, state.teams[0]!.id)).toMatchObject({ bossDamage: 10 });
    expect(currentAnswerOf(state, state.teams[3]!.id)).toMatchObject({ bossDamage: 0 });
  });

  it('never goes below 0, however many hits land', async () => {
    const r = await rig();
    let state = goTo(r, r.state, 'boss_battle', 0, 'open');
    const right = correctOf(r, 'boss_battle', 0);
    for (const t of state.teams) state = run(r, state, submit(t.id, right));
    expect(state.boss.hp).toBe(0); // 10 hits on 100 HP: the boss is down after one question
    state = goTo(r, state, 'boss_battle', 1, 'open');
    for (const t of state.teams.slice(0, 2)) {
      state = run(r, state, submit(t.id, correctOf(r, 'boss_battle', 1)));
    }
    expect(state.boss.hp).toBe(0); // clamped, never negative
    expect(state.answers.reduce((n, a) => n + a.bossDamage, 0)).toBe(120); // the damage itself is all recorded
  });

  it('heals the boss when a reopened hit is not answered again', async () => {
    const r = await rig();
    let state = goTo(r, r.state, 'boss_battle', 0, 'open');
    const right = correctOf(r, 'boss_battle', 0);
    for (const t of state.teams.slice(0, 4)) state = run(r, state, submit(t.id, right));
    expect(state.boss.hp).toBe(60);
    state = run(r, state, { type: 'reopen_answer', teamId: state.teams[0]!.id });
    expect(state.boss.hp).toBe(70);
    state = run(r, state, submit(state.teams[0]!.id, wrongOf(r, 'boss_battle', 0)));
    expect(state.boss.hp).toBe(70);
  });
});

describe('what the projector may count (published totals)', () => {
  it('leaves out the current question until it is revealed, and counts earlier ones', async () => {
    const r = await rig();
    let state = goTo(r, r.state, 'emoji_challenge', 0, 'open');
    const t = team(state, 1);
    state = run(r, state, submit(t.id, correctOf(r, 'emoji_challenge', 0)));
    expect(team(state, 1).score).toBe(10); // the real total is already 10 …
    expect(publishedTotals(state).teams.find((x) => x.id === t.id)?.score).toBe(0); // … but not on the projector
    state = advance(r, state);
    expect(publishedTotals(state).teams.find((x) => x.id === t.id)?.score).toBe(0);
    state = advance(r, state); // revealed
    expect(publishedTotals(state).teams.find((x) => x.id === t.id)?.score).toBe(10);

    state = goTo(r, state, 'emoji_challenge', 1, 'open');
    state = run(r, state, submit(t.id, correctOf(r, 'emoji_challenge', 1)));
    expect(team(state, 1).score).toBe(20);
    expect(publishedTotals(state).teams.find((x) => x.id === t.id)?.score).toBe(10); // Q1 counted, Q2 not yet
  });

  it('holds back boss damage in the same way', async () => {
    const r = await rig();
    let state = goTo(r, r.state, 'boss_battle', 0, 'open');
    state = run(r, state, submit(team(state, 1).id, correctOf(r, 'boss_battle', 0)));
    expect(state.boss.hp).toBe(90);
    expect(publishedTotals(state).bossHp).toBe(100);
    state = advance(r, advance(r, state));
    expect(publishedTotals(state).bossHp).toBe(90);
  });

  it('shows everything once the lesson has moved past the questions', async () => {
    const r = await rig();
    let state = goTo(r, r.state, 'emoji_challenge', 9, 'open');
    state = run(r, state, submit(team(state, 1).id, correctOf(r, 'emoji_challenge', 9)));
    state = advance(r, advance(r, advance(r, state))); // closed, revealed, race
    expect(state.question).toBeNull();
    expect(publishedTotals(state).teams.find((x) => x.teamNo === 1)?.score).toBe(10);
  });
});

describe('allowedCommands follow the answers', () => {
  it('offers manual answers while answers are open, and reopening once somebody has answered', async () => {
    const r = await rig();
    const presenting = goTo(r, r.state, 'emoji_challenge', 0, 'presenting');
    expect(allowedCommands(presenting)).toEqual(['advance', 'pause', 'rename_team', 'end_session']);

    const open = advance(r, presenting);
    expect(allowedCommands(open)).toEqual([
      'advance',
      'pause',
      'rename_team',
      'manual_answer',
      'end_session',
    ]);

    const answered = run(r, open, submit(team(open, 1).id, 'A'));
    expect(allowedCommands(answered)).toEqual([
      'advance',
      'pause',
      'rename_team',
      'reopen_answer',
      'manual_answer',
      'end_session',
    ]);

    const closed = advance(r, answered);
    expect(allowedCommands(closed)).toEqual([
      'advance',
      'pause',
      'rename_team',
      'reopen_answer',
      'end_session',
    ]); // nobody to type for, unless somebody is reopened
    const reopened = run(r, closed, { type: 'reopen_answer', teamId: team(closed, 1).id });
    expect(allowedCommands(reopened)).toContain('manual_answer');
    expect(allowedCommands(reopened)).not.toContain('reopen_answer'); // nobody has an answer left to take back

    const paused = run(r, answered, { type: 'pause' });
    expect(allowedCommands(paused)).toEqual(['resume', 'rename_team', 'end_session']);
  });

  it('only advertises what reduce accepts, with answers in play', async () => {
    const r = await rig();
    let state = goTo(r, r.state, 'emoji_challenge', 2, 'open');
    const t = team(state, 6);
    const probes = (): Record<string, TeacherCommand> => ({
      reopen_answer: { type: 'reopen_answer', teamId: t.id },
      manual_answer: { type: 'manual_answer', teamId: t.id, option: 'A' },
    });
    const check = (s: EngineState, label: string) => {
      const allowed = allowedCommands(s);
      for (const [type, command] of Object.entries(probes())) {
        // `allowedCommands` is per command type; for these two the probe team decides whether the server accepts.
        if (reduce(s, command, r.ctx).ok) {
          expect(allowed, `${type} accepted but not advertised at ${label}`).toContain(type);
        }
      }
    };
    check(state, 'open, nobody answered');
    state = run(r, state, submit(t.id, 'A'));
    check(state, 'open, team answered');
    state = advance(r, state);
    check(state, 'closed');
    state = run(r, state, { type: 'reopen_answer', teamId: t.id });
    check(state, 'closed, team reopened');
    state = advance(r, state);
    check(state, 'revealed, team reopened');
  });
});

describe('a whole lesson of right answers', () => {
  it('gives every team 250 points, 25 correct answers, and brings the boss down to 0', async () => {
    const r = await rig();
    let state = r.state;
    for (let step = 0; step < 200 && state.phase !== 'finished'; step += 1) {
      state = advance(r, state);
      if (state.question?.status === 'open') {
        const { activity, index } = state.question;
        for (const t of state.teams)
          state = run(r, state, submit(t.id, correctOf(r, activity, index)));
      }
    }
    expect(state.phase).toBe('finished');
    for (const t of state.teams) expect(t).toMatchObject({ score: 250, correctCount: 25 });
    expect(state.boss.hp).toBe(0);
    expect(state.answers).toHaveLength(25 * TEAM_COUNT);
    // the derived totals are what the state carries
    const totals = totalsOf(state.teams, state.answers, state.boss);
    expect(totals.teams).toEqual(state.teams);
    expect(totals.bossHp).toBe(state.boss.hp);
  });

  it('keeps a team that never answers at 0 and everything else unaffected', async () => {
    const r = await rig();
    let state = r.state;
    const spy = vi.fn();
    for (let step = 0; step < 200 && state.phase !== 'finished'; step += 1) {
      state = advance(r, state);
      if (state.question?.status === 'open') {
        const { activity, index } = state.question;
        for (const t of state.teams.filter((x) => x.teamNo !== 10)) {
          state = run(r, state, submit(t.id, correctOf(r, activity, index)));
        }
        spy();
      }
    }
    expect(team(state, 10)).toMatchObject({ score: 0, correctCount: 0 });
    expect(team(state, 9)).toMatchObject({ score: 250 });
    expect(spy).toHaveBeenCalledTimes(25);
  });
});
