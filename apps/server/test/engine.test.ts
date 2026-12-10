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
