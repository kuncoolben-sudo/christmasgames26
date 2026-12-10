import { describe, expect, it } from 'vitest';
import {
  displayViewSchema,
  scannerViewSchema,
  teacherViewSchema,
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
    logger: createSilentLogger(),
  });
}

const teacherView = (engine: GameEngine) =>
  buildTeacherView(engine.state, { persistence: 'ok', recentEvents: engine.recentEvents() });

describe('role views', () => {
  it('every view of every position validates against the shared zod schema', async () => {
    const engine = await makeEngine();
    const advance = (): TeacherCommand => ({
      type: 'advance',
      expectedVersion: engine.state.version,
    });
    for (let step = 0; step < 111; step += 1) {
      expect(() => teacherViewSchema.parse(teacherView(engine))).not.toThrow();
      expect(() => displayViewSchema.parse(buildDisplayView(engine.state))).not.toThrow();
      expect(() => scannerViewSchema.parse(buildScannerView(engine.state))).not.toThrow();
      if (engine.state.status !== 'active') break;
      engine.dispatch(advance(), { role: 'teacher', id: 't' });
    }
    expect(engine.state.phase).toBe('finished');
  });

  it('never leaks answer keys, card codes, owner ids or internals to display and scanner', async () => {
    const content = await sampleContent();
    const engine = await makeEngine();
    // walk into the middle of a question so a leak would have something to expose
    for (let i = 0; i < 12; i += 1) {
      engine.dispatch(
        { type: 'advance', expectedVersion: engine.state.version },
        { role: 'teacher', id: 't' },
      );
    }
    const json = JSON.stringify([buildDisplayView(engine.state), buildScannerView(engine.state)]);
    expect(json).not.toMatch(/correct/i);
    expect(json).not.toMatch(/cardCode/);
    expect(json).not.toMatch(/passwordHash|teacher-secret-id|teacherId|deviceEpoch|contentVersion/);
    for (const team of content.teams) expect(json).not.toContain(team.cardCode);
    // …and the teacher view is allowed to contain the card codes (they are printed for the teacher anyway)
    expect(JSON.stringify(teacherView(engine))).toContain(content.teams[0]!.cardCode);
  });

  it('never includes question text or answer keys in Phase 1, even for the teacher', async () => {
    const content = await sampleContent();
    const engine = await makeEngine();
    for (let i = 0; i < 12; i += 1) {
      engine.dispatch(
        { type: 'advance', expectedVersion: engine.state.version },
        { role: 'teacher', id: 't' },
      );
    }
    const json = JSON.stringify(teacherView(engine));
    expect(json).not.toMatch(/"correct"/);
    for (const q of content.questions.slice(0, 3)) {
      expect(json).not.toContain(JSON.stringify(q.id));
    }
  });

  it('scanner.acceptingAnswers is true only while a question is open and the game is running', async () => {
    const engine = await makeEngine();
    const results: Array<[string, boolean]> = [];
    const step = (): void => {
      engine.dispatch(
        { type: 'advance', expectedVersion: engine.state.version },
        { role: 'teacher', id: 't' },
      );
    };
    for (let i = 0; i < 14; i += 1) {
      step();
      results.push([
        `${engine.state.phase}/${engine.state.question?.status ?? '-'}`,
        buildScannerView(engine.state).acceptingAnswers,
      ]);
    }
    for (const [position, accepting] of results)
      expect(accepting, position).toBe(position.endsWith('/open'));

    // pause while a question is open → no longer accepting
    while (engine.state.question?.status !== 'open') step();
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
    });
    expect(view.persistence).toBe('degraded');
    expect(view.allowedCommands).toEqual(['advance', 'pause', 'rename_team', 'end_session']);
    expect(view.nextStep).toBe('continue');
    expect(view.recentEvents.map((e) => e.type)).toEqual(['phase_changed', 'game_started']);
  });
});
