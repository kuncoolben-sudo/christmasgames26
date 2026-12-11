import { describe, expect, it, vi } from 'vitest';
import { GameEngine, RECENT_EVENT_LIMIT, type EngineChange } from '../src/game/engine';
import { QuestionManager } from '../src/game/question-manager';
import { createInitialState } from '../src/game/state';
import { createTeams } from '../src/game/team-manager';
import { createSilentLogger } from '../src/logging/logger';
import { randomIds } from '../src/util/clock';
import { sampleContent, TestClock } from './helpers';

const TEACHER = { role: 'teacher', id: 'teacher-1' } as const;

async function makeEngine(
  clock = new TestClock(),
): Promise<{ engine: GameEngine; clock: TestClock }> {
  const content = await sampleContent();
  const state = createInitialState({
    sessionId: '44444444-4444-4444-8444-444444444444',
    teacherId: 'teacher-1',
    title: 'Engine test',
    contentVersion: content.version,
    teams: createTeams(content.teams, randomIds),
    now: clock.now(),
  });
  const engine = new GameEngine({
    state,
    questions: new QuestionManager(content.questions),
    clock,
    ids: randomIds,
    logger: createSilentLogger(),
  });
  return { engine, clock };
}

describe('GameEngine', () => {
  it('applies a command, stamps the audit event and notifies subscribers once', async () => {
    const { engine, clock } = await makeEngine();
    const changes: EngineChange[] = [];
    engine.subscribe((c) => changes.push(c));
    clock.advance(5_000);

    const ack = engine.dispatch({ type: 'advance', expectedVersion: 0 }, TEACHER);

    expect(ack).toEqual({ ok: true, version: 1 });
    expect(engine.state.phase).toBe('intro');
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ reason: 'command', stateChanged: true });
    expect(changes[0]!.events.map((e) => e.type)).toEqual(['phase_changed', 'game_started']);
    for (const event of changes[0]!.events) {
      expect(event).toMatchObject({ actorRole: 'teacher', actorId: 'teacher-1', version: 1 });
      expect(event.at).toBe('2026-12-10T09:00:05.000Z');
    }
    expect(engine.state.startedAt).toBe('2026-12-10T09:00:05.000Z');
  });

  it('returns the machine error for rejected commands and does not notify', async () => {
    const { engine } = await makeEngine();
    const listener = vi.fn();
    engine.subscribe(listener);
    const ack = engine.dispatch({ type: 'advance', expectedVersion: 9 }, TEACHER);
    expect(ack).toMatchObject({ ok: false, error: { code: 'STALE_STATE' } });
    expect(engine.state.version).toBe(0);
    expect(listener).not.toHaveBeenCalled();
  });

  it('acknowledges an accepted no-op (rename to the same name) without notifying', async () => {
    const { engine } = await makeEngine();
    const team = engine.state.teams[0]!;
    const listener = vi.fn();
    engine.subscribe(listener);
    expect(
      engine.dispatch({ type: 'rename_team', teamId: team.id, name: team.name }, TEACHER),
    ).toEqual({
      ok: true,
      version: 0,
    });
    expect(listener).not.toHaveBeenCalled();
  });

  it('keeps going when a subscriber throws, and still informs the others', async () => {
    const { engine } = await makeEngine();
    const good = vi.fn();
    engine.subscribe(() => {
      throw new Error('boom');
    });
    engine.subscribe(good);
    expect(engine.dispatch({ type: 'advance', expectedVersion: 0 }, TEACHER).ok).toBe(true);
    expect(good).toHaveBeenCalledTimes(1);
  });

  it('unsubscribe stops notifications', async () => {
    const { engine } = await makeEngine();
    const listener = vi.fn();
    const stop = engine.subscribe(listener);
    stop();
    engine.dispatch({ type: 'advance', expectedVersion: 0 }, TEACHER);
    expect(listener).not.toHaveBeenCalled();
  });

  it('revokeDevices bumps epoch and version, and is refused for a closed session', async () => {
    const { engine } = await makeEngine();
    const changes: EngineChange[] = [];
    engine.subscribe((c) => changes.push(c));
    expect(engine.revokeDevices(TEACHER)).toEqual({ ok: true, version: 1, deviceEpoch: 1 });
    expect(engine.revokeDevices(TEACHER)).toEqual({ ok: true, version: 2, deviceEpoch: 2 });
    expect(changes.map((c) => c.reason)).toEqual(['revoke', 'revoke']);
    expect(changes[0]!.events[0]).toMatchObject({ type: 'devices_revoked', data: { epoch: 1 } });

    engine.dispatch({ type: 'end_session', expectedVersion: 2 }, TEACHER);
    expect(engine.revokeDevices(TEACHER)).toMatchObject({
      ok: false,
      error: { code: 'SESSION_CLOSED' },
    });
  });

  it('audit() records an event without moving the version', async () => {
    const { engine } = await makeEngine();
    const changes: EngineChange[] = [];
    engine.subscribe((c) => changes.push(c));
    engine.audit('device_paired', { role: 'scanner' }, { role: 'scanner', id: 'dev-1' });
    expect(engine.state.version).toBe(0);
    expect(changes[0]).toMatchObject({ reason: 'audit', stateChanged: false });
    expect(changes[0]!.events[0]).toMatchObject({
      type: 'device_paired',
      actorRole: 'scanner',
      version: 0,
    });
    expect(engine.recentEvents().at(-1)).toMatchObject({ type: 'device_paired' });
  });

  it('keeps only the most recent events, in order, with increasing ids', async () => {
    const { engine } = await makeEngine();
    for (let i = 0; i < RECENT_EVENT_LIMIT + 10; i += 1) {
      engine.audit('tick', { i }, { role: 'system', id: null });
    }
    const recent = engine.recentEvents();
    expect(recent).toHaveLength(RECENT_EVENT_LIMIT);
    expect(recent[0]!.data).toEqual({ i: 10 });
    expect(recent.at(-1)!.data).toEqual({ i: RECENT_EVENT_LIMIT + 9 });
    const ids = recent.map((e) => e.id);
    expect([...ids].sort((a, b) => a - b)).toEqual(ids);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('continues numbering after events loaded from the database', async () => {
    const content = await sampleContent();
    const clock = new TestClock();
    const state = createInitialState({
      sessionId: '55555555-5555-4555-8555-555555555555',
      teacherId: 't',
      title: 'x',
      contentVersion: content.version,
      teams: createTeams(content.teams, randomIds),
      now: clock.now(),
    });
    const engine = new GameEngine({
      state,
      questions: new QuestionManager(content.questions),
      clock,
      ids: randomIds,
      logger: createSilentLogger(),
      recentEvents: [
        {
          id: 4100,
          version: 3,
          at: clock.now().toISOString(),
          type: 'a',
          actorRole: 'teacher',
          actorId: 't',
          data: {},
        },
        {
          id: 4101,
          version: 4,
          at: clock.now().toISOString(),
          type: 'b',
          actorRole: 'teacher',
          actorId: 't',
          data: {},
        },
      ],
    });
    engine.audit('c', {}, { role: 'system', id: null });
    expect(engine.recentEvents().map((e) => e.id)).toEqual([4100, 4101, 4102]);
  });
});

describe('GameEngine — answers', () => {
  const SCANNER = { role: 'scanner', id: 'scanner-device-1' } as const;
  const REAL_TEACHER = { role: 'teacher', id: '99999999-9999-4999-8999-999999999999' } as const;

  /** An engine whose first emoji question is open. */
  async function openEngine() {
    const made = await makeEngine();
    for (let i = 0; i < 4; i += 1) {
      const ack = made.engine.dispatch(
        { type: 'advance', expectedVersion: made.engine.state.version },
        REAL_TEACHER,
      );
      expect(ack.ok).toBe(true);
    }
    expect(made.engine.state.question).toMatchObject({ index: 0, status: 'open' });
    return made;
  }
  const teamNo = (engine: GameEngine, n: number) => engine.state.teams.find((t) => t.teamNo === n)!;

  it('knows the question the game is on, with its key, and nothing outside a question', async () => {
    const { engine } = await makeEngine();
    expect(engine.currentQuestion()).toBeUndefined();
    const { engine: open } = await openEngine();
    expect(open.currentQuestion()).toMatchObject({ id: 'emoji-01', correct: 'B' });
  });

  it('accepts a scanner answer: returns it, bumps the version once and announces one change', async () => {
    const { engine, clock } = await openEngine();
    const changes: EngineChange[] = [];
    engine.subscribe((c) => changes.push(c));
    clock.advance(1_500);
    const before = engine.state.version;

    const outcome = engine.submitAnswer(
      { teamId: teamNo(engine, 7).id, option: 'B', meta: { confidence: 0.8, frameId: 4 } },
      SCANNER,
    );

    expect(outcome).toMatchObject({
      ok: true,
      version: before + 1,
      answer: { option: 'B', isCorrect: true, points: 10, source: 'scanner' },
    });
    expect(engine.state.version).toBe(before + 1);
    expect(teamNo(engine, 7)).toMatchObject({ score: 10, correctCount: 1 });
    expect(changes).toHaveLength(1);
    const change = changes[0]!;
    expect(change).toMatchObject({ reason: 'command', stateChanged: true });
    expect(change.events.map((e) => e.type)).toEqual(['answer_accepted']);
    expect(change.events[0]).toMatchObject({ actorRole: 'scanner', actorId: 'scanner-device-1' });
    // The database row names the question by its 1-based position and carries what the phone knew.
    expect(change.answerWrites).toEqual([
      {
        kind: 'insert',
        answer: {
          id: expect.any(String),
          teamId: teamNo(engine, 7).id,
          activity: 'emoji_challenge',
          position: 1,
          option: 'B',
          isCorrect: true,
          pointsAwarded: 10,
          bossDamage: 0,
          source: 'scanner',
          scanMeta: { confidence: 0.8, frameId: 4 },
          submittedAt: '2026-12-10T09:00:01.500Z',
        },
      },
    ]);
  });

  it('refuses a duplicate with the answer already held, and announces nothing', async () => {
    const { engine } = await openEngine();
    const t = teamNo(engine, 2);
    expect(engine.submitAnswer({ teamId: t.id, option: 'A', meta: null }, SCANNER)).toMatchObject({
      ok: true,
    });
    const listener = vi.fn();
    engine.subscribe(listener);
    const version = engine.state.version;

    const second = engine.submitAnswer({ teamId: t.id, option: 'B', meta: null }, SCANNER);

    expect(second).toMatchObject({
      ok: false,
      error: { code: 'DUPLICATE_ANSWER' },
      existing: { option: 'A' },
    });
    expect(listener).not.toHaveBeenCalled();
    expect(engine.state.version).toBe(version);
  });

  it('refuses an answer outside an open question without a trace', async () => {
    const { engine } = await makeEngine();
    const listener = vi.fn();
    engine.subscribe(listener);
    const outcome = engine.submitAnswer(
      { teamId: teamNo(engine, 1).id, option: 'A', meta: null },
      SCANNER,
    );
    expect(outcome).toMatchObject({ ok: false, error: { code: 'QUESTION_NOT_OPEN' } });
    expect(outcome).not.toHaveProperty('existing');
    expect(listener).not.toHaveBeenCalled();
    expect(engine.state.version).toBe(0);
  });

  it('turns a teacher reopen into a void write that names the teacher and the time', async () => {
    const { engine, clock } = await openEngine();
    const t = teamNo(engine, 4);
    const accepted = engine.submitAnswer({ teamId: t.id, option: 'B', meta: null }, SCANNER);
    if (!accepted.ok) throw new Error('answer should have been accepted');
    const changes: EngineChange[] = [];
    engine.subscribe((c) => changes.push(c));
    clock.advance(10_000);

    const ack = engine.dispatch({ type: 'reopen_answer', teamId: t.id }, REAL_TEACHER);

    expect(ack).toMatchObject({ ok: true });
    expect(teamNo(engine, 4)).toMatchObject({ score: 0, correctCount: 0 });
    expect(changes).toHaveLength(1);
    expect(changes[0]!.events.map((e) => e.type)).toEqual(['answer_reopened']);
    expect(changes[0]!.answerWrites).toEqual([
      {
        kind: 'void',
        answerId: accepted.answer.id,
        voidedAt: '2026-12-10T09:00:10.000Z',
        voidedBy: REAL_TEACHER.id,
        reason: 'reopened by the teacher',
      },
    ]);
  });

  it("records the teacher's manual answer as a teacher answer", async () => {
    const { engine } = await openEngine();
    const changes: EngineChange[] = [];
    engine.subscribe((c) => changes.push(c));
    const ack = engine.dispatch(
      { type: 'manual_answer', teamId: teamNo(engine, 9).id, option: 'B' },
      REAL_TEACHER,
    );
    expect(ack).toMatchObject({ ok: true });
    expect(changes[0]!.answerWrites).toEqual([
      { kind: 'insert', answer: expect.objectContaining({ source: 'teacher', scanMeta: null }) },
    ]);
    expect(changes[0]!.events[0]).toMatchObject({ actorRole: 'teacher' });
  });

  it('sends no answer writes with changes that touch no answer', async () => {
    const { engine } = await openEngine();
    const changes: EngineChange[] = [];
    engine.subscribe((c) => changes.push(c));
    engine.dispatch({ type: 'pause' }, REAL_TEACHER);
    engine.audit('device_paired', { role: 'scanner' }, { role: 'system', id: null });
    engine.revokeDevices(REAL_TEACHER);
    expect(changes.map((c) => c.answerWrites)).toEqual([[], [], []]);
  });
});
