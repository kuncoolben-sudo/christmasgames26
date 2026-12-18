import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../src/errors';
import { createMemoryStore } from '../src/db/repositories/memory';
import type { Store } from '../src/db/repositories/types';
import { SessionManager } from '../src/game/session-manager';
import { PersistenceQueue } from '../src/game/persistence-queue';
import { createSilentLogger } from '../src/logging/logger';
import { randomIds } from '../src/util/clock';
import { createTestContext, sampleLibrary, seedTeacher, TestClock } from './helpers';

async function managerOver(store: Store, clock = new TestClock()) {
  const queue = new PersistenceQueue({ sessions: store.sessions, logger: createSilentLogger() });
  const manager = new SessionManager({
    store,
    queue,
    content: await sampleLibrary(),
    clock,
    ids: randomIds,
    logger: createSilentLogger(),
  });
  return { manager, queue, clock };
}

describe('SessionManager', () => {
  it('creates a session with 10 teams and the 25-question snapshot, lobby phase, version 0', async () => {
    const store = createMemoryStore();
    const teacher = await seedTeacher(store);
    const { manager } = await managerOver(store);
    const summary = await manager.create(teacher.id, 'Class 5/2');
    expect(summary).toMatchObject({
      title: 'Class 5/2',
      status: 'active',
      phase: 'lobby',
      version: 0,
    });

    const stored = await store.sessions.load(summary.id);
    expect(stored?.teams).toHaveLength(10);
    expect(stored?.questions).toHaveLength(25);
    expect(stored?.questions.filter((q) => q.activity === 'boss_battle')).toHaveLength(5);
    // the answer key lives only in `correctOption`, never inside the public payload
    for (const q of stored!.questions) expect(JSON.stringify(q.payload)).not.toMatch(/"correct"/);
  });

  it('creates a New Year game with its own teams and 32 questions, and restores it as New Year', async () => {
    const store = createMemoryStore();
    const teacher = await seedTeacher(store);
    const first = await managerOver(store);
    const summary = await first.manager.create(teacher.id, 'Countdown', 'new_year');
    expect(summary).toMatchObject({ title: 'Countdown', game: 'new_year', phase: 'lobby' });

    const stored = await store.sessions.load(summary.id);
    expect(stored?.session.game).toBe('new_year');
    expect(stored?.teams.map((t) => t.name)).toContain('Sparkle');
    expect(stored?.teams.map((t) => t.cardCode)).toEqual(
      Array.from({ length: 10 }, (_, i) => `T${String(i + 1).padStart(2, '0')}`),
    );
    const count = (activity: string) =>
      stored?.questions.filter((q) => q.activity === activity).length;
    expect([count('emoji_challenge'), count('picture_quiz'), count('boss_battle')]).toEqual([
      12, 12, 8,
    ]);
    expect((await first.manager.get(summary.id))?.state.game).toBe('new_year');

    // A restart brings it back as the same game, and the list says which game it is.
    const second = await managerOver(store, first.clock);
    const restored = (await second.manager.get(summary.id))!;
    expect(restored.state.game).toBe('new_year');
    expect(restored.state.contentVersion).toBe((await sampleLibrary()).new_year.version);
    expect((await second.manager.list(teacher.id)).map((s) => s.game)).toEqual(['new_year']);
  });

  it('persists changes through the queue and rehydrates exactly the same state after a "restart"', async () => {
    const store = createMemoryStore();
    const teacher = await seedTeacher(store);
    const first = await managerOver(store);
    const { id } = await first.manager.create(teacher.id, 'Restart me');
    const engine = (await first.manager.get(id))!;
    for (let i = 0; i < 7; i += 1) {
      engine.dispatch(
        { type: 'advance', expectedVersion: engine.state.version },
        { role: 'teacher', id: teacher.id },
      );
    }
    engine.dispatch(
      { type: 'rename_team', teamId: engine.state.teams[0]!.id, name: 'Frosties' },
      { role: 'teacher', id: teacher.id },
    );
    engine.dispatch({ type: 'pause' }, { role: 'teacher', id: teacher.id });
    expect(await first.manager.flush()).toBe(true);
    const before = engine.state;

    // brand-new manager over the same database = process restart
    const second = await managerOver(store, first.clock);
    const restored = (await second.manager.get(id))!;
    expect(restored).not.toBe(engine);
    expect(restored.state).toEqual(before);
    expect(restored.state.teams[0]!.name).toBe('Frosties');
    expect(restored.state.paused).toBe(true);
    // the dashboard's feed survives the restart too
    expect(restored.recentEvents().map((e) => e.type)).toContain('team_renamed');
    // and the restored engine keeps working
    expect(restored.dispatch({ type: 'resume' }, { role: 'teacher', id: teacher.id }).ok).toBe(
      true,
    );
  });

  it('restores answers, scores, the boss and a reopened team from the answers table after a "restart"', async () => {
    const store = createMemoryStore();
    const teacher = await seedTeacher(store);
    const first = await managerOver(store);
    const { id } = await first.manager.create(teacher.id, 'Answers restart');
    const engine = (await first.manager.get(id))!;
    const asTeacher = { role: 'teacher', id: teacher.id } as const;
    const phone = { role: 'scanner', id: 'phone-1' } as const;
    for (let i = 0; i < 4; i += 1) {
      engine.dispatch({ type: 'advance', expectedVersion: engine.state.version }, asTeacher);
    }
    const [t1, t2, t3] = engine.state.teams;
    // question 1 is keyed "B": team 1 right, team 2 wrong, team 3 right but then reopened by the teacher
    // (each answer arrives at its own moment, as it does in a classroom: the table lists answers by time)
    for (const [team, option] of [
      [t1, 'B'],
      [t2, 'A'],
      [t3, 'B'],
    ] as const) {
      first.clock.advance(1_000);
      expect(engine.submitAnswer({ teamId: team!.id, option, meta: null }, phone).ok).toBe(true);
    }
    expect(engine.dispatch({ type: 'reopen_answer', teamId: t3!.id }, asTeacher).ok).toBe(true);
    expect(await first.manager.flush()).toBe(true);
    const before = engine.state;

    // the table holds the two active answers; the voided one is history
    const stored = await store.sessions.load(id);
    expect(stored!.answers.map((a) => a.teamId)).toEqual([t1!.id, t2!.id]);

    const second = await managerOver(store, first.clock);
    const restored = (await second.manager.get(id))!;
    expect(restored.state).toEqual(before);
    expect(restored.state.answers.map((a) => a.teamId)).toEqual([t1!.id, t2!.id]);
    expect(restored.state.reopened).toEqual([t3!.id]);
    expect(restored.state.teams[0]).toMatchObject({ score: 10, correctCount: 1 });
    expect(restored.state.teams[2]).toMatchObject({ score: 0, correctCount: 0 });

    // the one-answer rule and the reopen both survived the restart
    expect(restored.submitAnswer({ teamId: t1!.id, option: 'C', meta: null }, phone)).toMatchObject(
      {
        ok: false,
        error: { code: 'DUPLICATE_ANSWER' },
      },
    );
    expect(restored.submitAnswer({ teamId: t3!.id, option: 'B', meta: null }, phone).ok).toBe(true);
    expect(await second.manager.flush()).toBe(true);
    expect((await store.sessions.load(id))!.answers).toHaveLength(3);
  });

  it('refuses to load a session whose answers do not add up to its stored scores', async () => {
    const store = createMemoryStore();
    const teacher = await seedTeacher(store);
    const first = await managerOver(store);
    const { id } = await first.manager.create(teacher.id, 'Tampered');
    const engine = (await first.manager.get(id))!;
    for (let i = 0; i < 4; i += 1) {
      engine.dispatch(
        { type: 'advance', expectedVersion: engine.state.version },
        { role: 'teacher', id: teacher.id },
      );
    }
    await first.manager.flush();
    const stored = (await store.sessions.load(id))!;
    // an extra row appears in the table that the stored scores know nothing about
    await store.sessions.persist({
      sessionId: id,
      events: [],
      answerWrites: [
        {
          kind: 'insert',
          answer: {
            id: '00000000-0000-4000-8000-000000000001',
            teamId: stored.teams[0]!.id,
            activity: 'emoji_challenge',
            position: 1,
            option: 'B',
            isCorrect: true,
            pointsAwarded: 10,
            bossDamage: 0,
            source: 'scanner',
            scanMeta: null,
            submittedAt: '2026-12-10T09:00:00.000Z',
          },
        },
      ],
    });
    const second = await managerOver(store);
    await expect(second.manager.get(id)).rejects.toMatchObject({ code: 'INTERNAL' });
  });

  it('shares one load between concurrent callers', async () => {
    const store = createMemoryStore();
    const teacher = await seedTeacher(store);
    const { manager } = await managerOver(store);
    const { id } = await manager.create(teacher.id, 'Concurrent');
    await manager.flush();

    const other = await managerOver(store);
    let loads = 0;
    const original = store.sessions.load.bind(store.sessions);
    store.sessions.load = (sessionId) => {
      loads += 1;
      return original(sessionId);
    };
    const engines = await Promise.all([
      other.manager.get(id),
      other.manager.get(id),
      other.manager.get(id),
    ]);
    expect(loads).toBe(1);
    expect(engines[0]).toBe(engines[1]);
    expect(engines[1]).toBe(engines[2]);
    expect(await other.manager.get(id)).toBe(engines[0]); // cached afterwards
    expect(loads).toBe(1);
  });

  it('returns null for unknown or malformed ids without touching the database', async () => {
    const store = createMemoryStore();
    let loads = 0;
    const original = store.sessions.load.bind(store.sessions);
    store.sessions.load = (id) => {
      loads += 1;
      return original(id);
    };
    const { manager } = await managerOver(store);
    expect(await manager.get('not-a-uuid')).toBeNull();
    expect(await manager.get("' or 1=1 --")).toBeNull();
    expect(loads).toBe(0);
    expect(await manager.get('99999999-9999-4999-8999-999999999999')).toBeNull();
    expect(loads).toBe(1);
  });

  it('getOwned: another teacher’s session is indistinguishable from a missing one', async () => {
    const store = createMemoryStore();
    const alice = await seedTeacher(store, 'alice');
    const bob = await seedTeacher(store, 'bob');
    const { manager } = await managerOver(store);
    const { id } = await manager.create(alice.id, 'Alice only');

    await expect(manager.getOwned(id, alice.id)).resolves.toBeDefined();
    for (const probe of [
      manager.getOwned(id, bob.id),
      manager.getOwned('99999999-9999-4999-8999-999999999999', bob.id),
    ]) {
      await expect(probe).rejects.toBeInstanceOf(AppError);
      await expect(probe).rejects.toMatchObject({
        code: 'NOT_FOUND',
        message: 'Session not found',
      });
    }
  });

  it('lists a teacher’s sessions with live state ahead of the (write-behind) database copy', async () => {
    const store = createMemoryStore();
    const alice = await seedTeacher(store, 'alice');
    const bob = await seedTeacher(store, 'bob');
    const { manager } = await managerOver(store);
    const a1 = await manager.create(alice.id, 'A1');
    await manager.create(bob.id, 'B1');
    const engine = (await manager.get(a1.id))!;
    engine.dispatch({ type: 'advance', expectedVersion: 0 }, { role: 'teacher', id: alice.id });
    // no flush: the database still has version 0, the list must show the live version
    const list = await manager.list(alice.id);
    expect(list.map((s) => s.title)).toEqual(['A1']);
    expect(list[0]).toMatchObject({ phase: 'intro', version: 1 });
  });

  it('refuses to load a corrupt stored session with INTERNAL and logs instead of guessing', async () => {
    const store = createMemoryStore();
    const teacher = await seedTeacher(store);
    const first = await managerOver(store);
    const { id } = await first.manager.create(teacher.id, 'Corrupt');
    await first.manager.flush();
    const stored = await store.sessions.load(id);
    // tamper through the repository the way a bad migration might
    await store.sessions.persist({
      sessionId: id,
      snapshot: {
        sessionId: id,
        status: 'active',
        phase: 'lobby',
        paused: false,
        version: 5,
        deviceEpoch: 0,
        engineState: { schemaVersion: 99 },
        updatedAt: stored!.session.updatedAt,
        startedAt: null,
        finishedAt: null,
        teams: [],
      },
      events: [],
    });
    const second = await managerOver(store);
    await expect(second.manager.get(id)).rejects.toMatchObject({ code: 'INTERNAL' });
  });

  const nobodyConnected = (closedIdleMs = 60_000, activeIdleMs = 3_600_000) => ({
    closedIdleMs,
    activeIdleMs,
    inUse: () => false,
  });

  it('deleteClosed writes what is still queued, removes the game, tells the listeners, and refuses an active game', async () => {
    const store = createMemoryStore();
    const teacher = await seedTeacher(store);
    const { manager, queue } = await managerOver(store);
    const { id } = await manager.create(teacher.id, 'Done');
    await expect(manager.deleteClosed(id, teacher.id)).rejects.toMatchObject({
      code: 'INVALID_TRANSITION',
    });

    const engine = (await manager.get(id))!;
    engine.dispatch(
      { type: 'end_session', expectedVersion: 0 },
      { role: 'teacher', id: teacher.id },
    );
    expect(queue.isPending(id)).toBe(true); // the end is not written yet

    const deleted: string[] = [];
    manager.onDelete((sessionId) => deleted.push(sessionId));
    await manager.deleteClosed(id, teacher.id);
    expect(deleted).toEqual([id]);
    expect(manager.peek(id)).toBeNull();
    expect(await manager.get(id)).toBeNull();
    expect(await store.sessions.load(id)).toBeNull();
    expect(queue.isPending(id)).toBe(false);
  });

  it('deleteClosed: another teacher gets NOT_FOUND and the game stays', async () => {
    const store = createMemoryStore();
    const teacher = await seedTeacher(store);
    const { manager } = await managerOver(store);
    const { id } = await manager.create(teacher.id, 'Mine');
    (await manager.get(id))!.dispatch(
      { type: 'end_session', expectedVersion: 0 },
      { role: 'teacher', id: teacher.id },
    );
    await manager.flush();
    await expect(manager.deleteClosed(id, randomIds.uuid())).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    expect(await store.sessions.load(id)).not.toBeNull();
  });

  it('evicts a closed session once it has been idle long enough and is fully written', async () => {
    const store = createMemoryStore();
    const teacher = await seedTeacher(store);
    const { manager, clock } = await managerOver(store);
    const active = await manager.create(teacher.id, 'Active');
    const closed = await manager.create(teacher.id, 'Closed');
    const closedEngine = (await manager.get(closed.id))!;
    closedEngine.dispatch(
      { type: 'end_session', expectedVersion: 0 },
      { role: 'teacher', id: teacher.id },
    );
    await manager.flush();

    expect(manager.evictIdle(nobodyConnected())).toBe(0); // not idle long enough
    clock.advance(61_000);
    expect(manager.evictIdle(nobodyConnected())).toBe(1);
    expect(manager.peek(closed.id)).toBeNull();
    expect(manager.peek(active.id)).not.toBeNull(); // an active session has a longer allowance
    // an evicted session loads again on demand
    const again = await manager.get(closed.id);
    expect(again?.state.status).toBe('aborted');
  });

  it('does not evict a closed session that still has unwritten changes', async () => {
    const store = createMemoryStore();
    const teacher = await seedTeacher(store);
    const { manager, clock } = await managerOver(store);
    const { id } = await manager.create(teacher.id, 'Pending');
    (await manager.get(id))!.dispatch(
      { type: 'end_session', expectedVersion: 0 },
      { role: 'teacher', id: teacher.id },
    );
    clock.advance(10 * 60_000);
    expect(manager.evictIdle(nobodyConnected())).toBe(0); // queue has not flushed yet
    await manager.flush();
    expect(manager.evictIdle(nobodyConnected())).toBe(1);
  });

  it('frees an ACTIVE session nobody is connected to, after its own, longer allowance — and brings it back unchanged', async () => {
    const store = createMemoryStore();
    const teacher = await seedTeacher(store);
    const { manager, clock } = await managerOver(store);
    const { id } = await manager.create(teacher.id, 'Left behind');
    const engine = (await manager.get(id))!;
    engine.dispatch({ type: 'advance', expectedVersion: 0 }, { role: 'teacher', id: teacher.id });
    await manager.flush();
    const before = engine.state;

    clock.advance(30 * 60_000);
    expect(manager.evictIdle(nobodyConnected(60_000, 3_600_000))).toBe(0); // half an hour: the lesson may resume
    clock.advance(31 * 60_000);
    expect(manager.evictIdle(nobodyConnected(60_000, 3_600_000))).toBe(1); // over an hour, nobody there
    expect(manager.peek(id)).toBeNull();

    const back = await manager.get(id);
    expect(back?.state.version).toBe(before.version);
    expect(back?.state.phase).toBe(before.phase);
    expect(back?.state.status).toBe('active');
    expect(back?.state.teams.map((t) => t.score)).toEqual(before.teams.map((t) => t.score));
  });

  it('keeps an active session while any device of it is connected, however quiet the class is', async () => {
    const store = createMemoryStore();
    const teacher = await seedTeacher(store);
    const { manager, clock } = await managerOver(store);
    const quiet = await manager.create(teacher.id, 'Quiet class');
    const gone = await manager.create(teacher.id, 'Gone');
    await manager.flush();
    clock.advance(5 * 3_600_000);
    const evicted = manager.evictIdle({
      closedIdleMs: 60_000,
      activeIdleMs: 3_600_000,
      inUse: (sessionId) => sessionId === quiet.id,
    });
    expect(evicted).toBe(1);
    expect(manager.peek(quiet.id)).not.toBeNull();
    expect(manager.peek(gone.id)).toBeNull();
  });

  it('keeps a closed session while a projector still shows its podium', async () => {
    const store = createMemoryStore();
    const teacher = await seedTeacher(store);
    const { manager, clock } = await managerOver(store);
    const { id } = await manager.create(teacher.id, 'Podium');
    (await manager.get(id))!.dispatch(
      { type: 'end_session', expectedVersion: 0 },
      { role: 'teacher', id: teacher.id },
    );
    await manager.flush();
    clock.advance(3 * 3_600_000);
    expect(
      manager.evictIdle({ closedIdleMs: 60_000, activeIdleMs: 60_000, inUse: () => true }),
    ).toBe(0);
    expect(manager.evictIdle(nobodyConnected())).toBe(1);
  });

  it('frees nothing while the database is failing: an evicted lesson could not be loaded back', async () => {
    const store = createMemoryStore();
    const teacher = await seedTeacher(store);
    let down = false;
    const flaky: Store = {
      ...store,
      sessions: {
        create: (stored) => store.sessions.create(stored),
        load: (sessionId) =>
          down
            ? Promise.reject(new Error('Connection terminated unexpectedly'))
            : store.sessions.load(sessionId),
        listByTeacher: (teacherId) => store.sessions.listByTeacher(teacherId),
        recentEvents: (sessionId, limit) => store.sessions.recentEvents(sessionId, limit),
        deleteClosed: (sessionId, teacherId) => store.sessions.deleteClosed(sessionId, teacherId),
        persist: (input) =>
          down
            ? Promise.reject(new Error('Connection terminated unexpectedly'))
            : store.sessions.persist(input),
      },
    };
    const { manager, queue, clock } = await managerOver(flaky);
    const idle = await manager.create(teacher.id, 'Written long ago');
    const busy = await manager.create(teacher.id, 'Being played');
    await manager.flush();

    down = true;
    (await manager.get(busy.id))!.dispatch(
      { type: 'advance', expectedVersion: 0 },
      { role: 'teacher', id: teacher.id },
    );
    await vi.waitFor(() => expect(queue.health()).toBe('degraded'));
    clock.advance(10 * 3_600_000);

    expect(manager.evictIdle(nobodyConnected())).toBe(0);
    expect(manager.peek(idle.id)).not.toBeNull(); // nothing to write for it, but it could not be read back now
    expect(manager.peek(busy.id)).not.toBeNull();

    down = false;
    await manager.flush();
    expect(queue.health()).toBe('ok');
    expect(manager.evictIdle(nobodyConnected())).toBe(2); // the database is back: now they may go
    queue.close();
  });

  it('notifies change listeners and survives a throwing one', async () => {
    const ctx = await createTestContext();
    const teacher = await seedTeacher(ctx.store);
    const { id } = await ctx.sessions.create(teacher.id, 'Listeners');
    const seen: string[] = [];
    ctx.sessions.onChange(() => {
      throw new Error('bad listener');
    });
    ctx.sessions.onChange((engine, change) => seen.push(`${engine.sessionId}:${change.reason}`));
    (await ctx.sessions.get(id))!.dispatch(
      { type: 'advance', expectedVersion: 0 },
      { role: 'teacher', id: teacher.id },
    );
    expect(seen).toEqual([`${id}:command`]);
    await ctx.close();
  });
});
