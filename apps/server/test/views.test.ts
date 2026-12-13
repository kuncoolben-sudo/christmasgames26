import { describe, expect, it } from 'vitest';
import {
  displayViewSchema,
  scannerViewSchema,
  teacherViewSchema,
  type QuestionStatus,
  type TeacherCommand,
} from '@reindeer/shared';
import { GameEngine } from '../src/game/engine';
import { QuestionManager } from '../src/game/question-manager';
import { createInitialState } from '../src/game/state';
import { createTeams } from '../src/game/team-manager';
import { buildDisplayView, buildScannerView, buildTeacherView } from '../src/game/views';
import { createSilentLogger } from '../src/logging/logger';
import { randomIds } from '../src/util/clock';
import { sampleContent, TestClock } from './helpers';

async function makeEngine(): Promise<GameEngine> {
  const content = await sampleContent();
  const clock = new TestClock();
  return new GameEngine({
    state: createInitialState({
      sessionId: '66666666-6666-4666-8666-666666666666',
      teacherId: 'teacher-secret-id',
      title: 'Views',
      contentVersion: content.version,
      teams: createTeams(content.teams, randomIds),
      now: clock.now(),
    }),
    questions: new QuestionManager(content.questions),
    clock,
    ids: randomIds,
    logger: createSilentLogger(),
  });
}

const teacherView = (engine: GameEngine) =>
  buildTeacherView(engine.state, {
    persistence: 'ok',
    recentEvents: engine.recentEvents(),
    question: engine.currentQuestion(),
  });
const displayView = (engine: GameEngine) =>
  buildDisplayView(engine.state, engine.currentQuestion());

const TEACHER = { role: 'teacher', id: 't' } as const;
const SCANNER = { role: 'scanner', id: 'phone' } as const;
const step = (engine: GameEngine): void => {
  const ack = engine.dispatch({ type: 'advance', expectedVersion: engine.state.version }, TEACHER);
  if (!ack.ok) throw new Error(ack.error.message);
};
const advanceUntil = (engine: GameEngine, status: QuestionStatus): void => {
  for (let i = 0; i < 20 && engine.state.question?.status !== status; i += 1) step(engine);
  expect(engine.state.question?.status).toBe(status);
};
const teamNo = (engine: GameEngine, n: number) => engine.state.teams.find((t) => t.teamNo === n)!;

describe('role views', () => {
  it('every view of every position validates against the shared zod schema', async () => {
    const engine = await makeEngine();
    const advance = (): TeacherCommand => ({
      type: 'advance',
      expectedVersion: engine.state.version,
    });
    for (let step = 0; step < 111; step += 1) {
      expect(() => teacherViewSchema.parse(teacherView(engine))).not.toThrow();
      expect(() => displayViewSchema.parse(displayView(engine))).not.toThrow();
      expect(() => scannerViewSchema.parse(buildScannerView(engine.state))).not.toThrow();
      if (engine.state.status !== 'active') break;
      engine.dispatch(advance(), { role: 'teacher', id: 't' });
    }
    expect(engine.state.phase).toBe('finished');
  });

  it('never leaks card codes, owner ids or internals to display and scanner', async () => {
    const content = await sampleContent();
    const engine = await makeEngine();
    advanceUntil(engine, 'open');
    engine.submitAnswer({ teamId: teamNo(engine, 1).id, option: 'B', meta: null }, SCANNER);
    const json = JSON.stringify([displayView(engine), buildScannerView(engine.state)]);
    expect(json).not.toMatch(/cardCode/);
    expect(json).not.toMatch(/passwordHash|teacher-secret-id|teacherId|deviceEpoch|contentVersion/);
    for (const team of content.teams) expect(json).not.toContain(team.cardCode);
    // …and the teacher view is allowed to contain the card codes (they are printed for the teacher anyway)
    expect(JSON.stringify(teacherView(engine))).toContain(content.teams[0]!.cardCode);
  });

  it('never gives the answer key to the display or the scanner before the reveal — at any position', async () => {
    const content = await sampleContent();
    const engine = await makeEngine();
    const keys = new Map(content.questions.map((q) => [q.id, q.correct]));
    let sawQuestions = 0;
    for (let guard = 0; guard < 200 && engine.state.status === 'active'; guard += 1) {
      const display = displayView(engine);
      const scanner = buildScannerView(engine.state);
      const displayJson = JSON.stringify(display);
      const scannerJson = JSON.stringify(scanner);
      // the phone never sees a question at all
      expect(scannerJson).not.toMatch(/correct|prompt|options|emoji-|picture-|boss-/);
      if (display.activeQuestion) {
        sawQuestions += 1;
        const revealed = engine.state.question?.status === 'revealed';
        if (revealed) {
          expect(display.activeQuestion.reveal?.correct).toBe(
            keys.get(display.activeQuestion.content.id),
          );
        } else {
          expect(display.activeQuestion.reveal).toBeNull();
          expect(displayJson).not.toMatch(/correct|"reveal":\{/);
        }
      } else {
        expect(displayJson).not.toMatch(/correct/);
      }
      step(engine);
    }
    expect(sawQuestions).toBeGreaterThan(80); // 25 questions × 4 statuses = 100 positions on the projector
  });

  it('gives the teacher the question, its key and what every team answered — and only in a question', async () => {
    const engine = await makeEngine();
    expect(teacherView(engine).activeQuestion).toBeNull();
    advanceUntil(engine, 'presenting');
    const presenting = teacherView(engine).activeQuestion!;
    expect(presenting.correct).toBe('B'); // emoji-01: 🎄 = Christmas tree
    expect(presenting.content).toMatchObject({ id: 'emoji-01', activity: 'emoji_challenge' });
    expect(JSON.stringify(presenting.content)).not.toMatch(/correct/);
    expect(presenting.answers).toHaveLength(10);
    expect(presenting.answers.every((a) => a.option === null && !a.reopened)).toBe(true);

    advanceUntil(engine, 'open');
    engine.submitAnswer({ teamId: teamNo(engine, 2).id, option: 'B', meta: null }, SCANNER);
    engine.dispatch({ type: 'manual_answer', teamId: teamNo(engine, 5).id, option: 'D' }, TEACHER);
    const answers = teacherView(engine).activeQuestion!.answers;
    expect(answers[1]).toMatchObject({
      teamId: teamNo(engine, 2).id,
      option: 'B',
      correct: true,
      source: 'scanner',
    });
    expect(answers[4]).toMatchObject({
      teamId: teamNo(engine, 5).id,
      option: 'D',
      correct: false,
      source: 'teacher',
    });
    expect(answers[0]).toMatchObject({ option: null, correct: null, source: null });

    engine.dispatch({ type: 'reopen_answer', teamId: teamNo(engine, 5).id }, TEACHER);
    expect(teacherView(engine).activeQuestion!.answers[4]).toMatchObject({
      option: null,
      reopened: true,
    });
    expect(teacherView(engine).allowedCommands).toContain('manual_answer');

    while (engine.state.question) step(engine);
    expect(teacherView(engine).activeQuestion).toBeNull();
  });

  it('shows the projector only who has answered, until the reveal', async () => {
    const engine = await makeEngine();
    advanceUntil(engine, 'open');
    engine.submitAnswer({ teamId: teamNo(engine, 1).id, option: 'B', meta: null }, SCANNER); // right
    engine.submitAnswer({ teamId: teamNo(engine, 2).id, option: 'A', meta: null }, SCANNER); // wrong

    const open = displayView(engine);
    expect(open.activeQuestion?.answeredTeamIds).toEqual([
      teamNo(engine, 1).id,
      teamNo(engine, 2).id,
    ]);
    expect(open.activeQuestion?.reveal).toBeNull();
    // the scoreboard has not moved: nobody can tell from the screen which card was right
    expect(open.teams.map((t) => t.score)).toEqual(Array(10).fill(0));
    expect(
      teacherView(engine)
        .teams.map((t) => t.score)
        .slice(0, 3),
    ).toEqual([10, 0, 0]);

    advanceUntil(engine, 'closed');
    expect(displayView(engine).teams.map((t) => t.score)).toEqual(Array(10).fill(0));

    advanceUntil(engine, 'revealed');
    const revealed = displayView(engine);
    expect(revealed.teams.map((t) => t.score).slice(0, 3)).toEqual([10, 0, 0]);
    expect(revealed.activeQuestion?.reveal).toMatchObject({ correct: 'B' });
    const results = revealed.activeQuestion!.reveal!.results;
    expect(results).toHaveLength(10);
    expect(results[0]).toEqual({
      teamId: teamNo(engine, 1).id,
      option: 'B',
      outcome: 'correct',
      points: 10,
    });
    expect(results[1]).toEqual({
      teamId: teamNo(engine, 2).id,
      option: 'A',
      outcome: 'wrong',
      points: 0,
    });
    expect(results[2]).toEqual({
      teamId: teamNo(engine, 3).id,
      option: null,
      outcome: 'none',
      points: 0,
    });
  });

  it('shows the scanner who has answered and who may answer again', async () => {
    const engine = await makeEngine();
    advanceUntil(engine, 'open');
    engine.submitAnswer({ teamId: teamNo(engine, 3).id, option: 'C', meta: null }, SCANNER);
    engine.submitAnswer({ teamId: teamNo(engine, 6).id, option: 'A', meta: null }, SCANNER);
    expect(buildScannerView(engine.state)).toMatchObject({
      answeredTeamIds: [teamNo(engine, 3).id, teamNo(engine, 6).id],
      reopenedTeamIds: [],
    });
    engine.dispatch({ type: 'reopen_answer', teamId: teamNo(engine, 3).id }, TEACHER);
    advanceUntil(engine, 'closed');
    expect(buildScannerView(engine.state)).toMatchObject({
      acceptingAnswers: false,
      answeredTeamIds: [teamNo(engine, 6).id],
      reopenedTeamIds: [teamNo(engine, 3).id],
    });
    step(engine);
    step(engine); // next question: nobody has answered, nobody is reopened
    expect(buildScannerView(engine.state)).toMatchObject({
      answeredTeamIds: [],
      reopenedTeamIds: [],
    });
  });

  it('shows the boss HP on the projector only as it was at the last reveal', async () => {
    const engine = await makeEngine();
    while (engine.state.question?.activity !== 'boss_battle') step(engine);
    advanceUntil(engine, 'open');
    const key = engine.currentQuestion()!.correct;
    for (const n of [1, 2, 3]) {
      engine.submitAnswer({ teamId: teamNo(engine, n).id, option: key, meta: null }, SCANNER);
    }
    expect(teacherView(engine).boss.hp).toBe(70);
    expect(displayView(engine).boss.hp).toBe(100);
    advanceUntil(engine, 'revealed');
    expect(displayView(engine).boss.hp).toBe(70);
  });

  it('scanner.acceptingAnswers is true only while a question is open and the game is running', async () => {
    const engine = await makeEngine();
    const results: Array<[string, boolean]> = [];
    for (let i = 0; i < 14; i += 1) {
      step(engine);
      results.push([
        `${engine.state.phase}/${engine.state.question?.status ?? '-'}`,
        buildScannerView(engine.state).acceptingAnswers,
      ]);
    }
    for (const [position, accepting] of results)
      expect(accepting, position).toBe(position.endsWith('/open'));

    // pause while a question is open → no longer accepting
    while (engine.state.question?.status !== 'open') step(engine);
    expect(buildScannerView(engine.state).acceptingAnswers).toBe(true);
    engine.dispatch({ type: 'pause' }, { role: 'teacher', id: 't' });
    expect(buildScannerView(engine.state).acceptingAnswers).toBe(false);
    engine.dispatch({ type: 'resume' }, { role: 'teacher', id: 't' });
    expect(buildScannerView(engine.state).acceptingAnswers).toBe(true);
    engine.dispatch(
      { type: 'end_session', expectedVersion: engine.state.version },
      { role: 'teacher', id: 't' },
    );
    expect(buildScannerView(engine.state).acceptingAnswers).toBe(false);
  });

  it('teacher view exposes allowedCommands, nextStep, persistence and the recent events', async () => {
    const engine = await makeEngine();
    engine.dispatch({ type: 'advance', expectedVersion: 0 }, { role: 'teacher', id: 't' });
    const view = buildTeacherView(engine.state, {
      persistence: 'degraded',
      recentEvents: engine.recentEvents(),
      question: engine.currentQuestion(),
    });
    expect(view.persistence).toBe('degraded');
    expect(view.allowedCommands).toEqual([
      'advance',
      'pause',
      'replay_story',
      'rename_team',
      'end_session',
    ]);
    expect(view.nextStep).toBe('continue');
    expect(view.recentEvents.map((e) => e.type)).toEqual(['phase_changed', 'game_started']);
  });
});
