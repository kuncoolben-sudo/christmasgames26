import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type {
  AuditEventRecord,
  SessionSnapshot,
  Store,
  StoredSession,
} from '../../src/db/repositories/types';
import { QuestionManager } from '../../src/game/question-manager';
import { toSessionSnapshot, toStoredSession } from '../../src/game/snapshot';
import { createInitialState, type EngineState } from '../../src/game/state';
import { createTeams } from '../../src/game/team-manager';
import { randomIds } from '../../src/util/clock';
import { sampleContent, TestClock } from '../helpers';

/**
 * The behaviour every `Store` implementation must have. It runs against the in-memory store, PGlite and — when
 * TEST_DATABASE_URL is set — native PostgreSQL, so the three can never drift apart.
 */

interface Fixture {
  teacherId: string;
  state: EngineState;
  stored: StoredSession;
}

let counter = 0;

async function fixture(
  store: Store,
  title = 'Contract session',
  teacherId?: string,
): Promise<Fixture> {
  const owner =
    teacherId ??
    (
      await store.teachers.create({
        username: `teacher${Date.now().toString(36)}${counter++}`,
        displayName: 'Contract Teacher',
        passwordHash: 'scrypt$1024$8$1$c2FsdHNhbHRzYWx0$aGFzaGhhc2hoYXNoaGFzaGhhc2g=',
      })
    ).id;
  const content = await sampleContent();
  const state = createInitialState({
    sessionId: randomUUID(),
    teacherId: owner,
    title,
    contentVersion: content.version,
    teams: createTeams(content.teams, randomIds),
    now: new TestClock().now(),
  });
  const stored = toStoredSession(
    state,
    new QuestionManager(content.questions).toRecords(randomIds),
  );
  return { teacherId: owner, state, stored };
}

const event = (
  version: number,
  type: string,
  data: AuditEventRecord['data'] = {},
): AuditEventRecord => ({
  type,
  actorRole: 'teacher',
  actorId: 'teacher-1',
  version,
  data,
  at: `2026-12-10T09:00:0${version % 10}.000Z`,
});

function snapshotAt(state: EngineState, patch: Partial<SessionSnapshot>): SessionSnapshot {
  return { ...toSessionSnapshot(state), ...patch };
}

export function describeStoreContract(
  name: string,
  makeStore: () => Promise<{ store: Store; cleanup(): Promise<void> }>,
): void {
  describe(`store contract — ${name}`, () => {
    const withStore = async (fn: (store: Store) => Promise<void>): Promise<void> => {
      const { store, cleanup } = await makeStore();
      try {
        await fn(store);
      } finally {
        await cleanup();
      }
    };

    it('teachers: create, find, touch login, count', () =>
      withStore(async ({ teachers }) => {
        expect(await teachers.count()).toBe(0);
        const created = await teachers.create({
          username: 'ann',
          displayName: 'Ann',
          passwordHash: 'hash-1',
        });
        expect(created).toMatchObject({
          username: 'ann',
          displayName: 'Ann',
          passwordHash: 'hash-1',
          isActive: true,
          lastLoginAt: null,
        });
        expect(await teachers.findByUsername('ann')).toEqual(created);
        expect(await teachers.findById(created.id)).toEqual(created);
        expect(await teachers.findByUsername('nobody')).toBeNull();
        expect(await teachers.findById(randomUUID())).toBeNull();
        await teachers.touchLogin(created.id, new Date('2026-12-10T10:00:00.000Z'));
        expect((await teachers.findById(created.id))?.lastLoginAt).toBe('2026-12-10T10:00:00.000Z');
        expect(await teachers.count()).toBe(1);
      }));

    it('teachers: usernames are unique and must be lower-case [a-z0-9._-]{3,40}', () =>
      withStore(async ({ teachers }) => {
        await teachers.create({ username: 'ann', displayName: 'Ann', passwordHash: 'h' });
        await expect(
          teachers.create({ username: 'ann', displayName: 'Other', passwordHash: 'h' }),
        ).rejects.toThrow();
        for (const bad of ['Ann', 'an', 'has space', 'semi;colon', 'x'.repeat(41), '']) {
          await expect(
            teachers.create({ username: bad, displayName: 'X', passwordHash: 'h' }),
            bad,
          ).rejects.toThrow();
        }
      }));

    it('sessions: create stores the session, ten teams and 25 questions atomically and load returns them intact', () =>
      withStore(async (store) => {
        const { stored, state } = await fixture(store);
        await store.sessions.create(stored);
        const loaded = await store.sessions.load(state.sessionId);
        expect(loaded).not.toBeNull();
        expect(loaded!.session).toEqual(stored.session);
        expect(loaded!.teams).toEqual([...stored.teams].sort((a, b) => a.teamNo - b.teamNo));
        expect(loaded!.questions).toHaveLength(25);
        expect(loaded!.questions.map((q) => [q.activity, q.position])).toEqual(
          [...stored.questions]
            .sort((a, b) => {
              const order = { emoji_challenge: 1, picture_quiz: 2, boss_battle: 3 } as const;
              return order[a.activity] - order[b.activity] || a.position - b.position;
            })
            .map((q) => [q.activity, q.position]),
        );
        expect(loaded!.questions[0]).toEqual(
          stored.questions.find((q) => q.activity === 'emoji_challenge' && q.position === 1),
        );
        expect(await store.sessions.load(randomUUID())).toBeNull();
      }));

    it('sessions: a session without exactly ten teams is refused and leaves nothing behind', () =>
      withStore(async (store) => {
        for (const count of [0, 9, 11]) {
          const { stored, state } = await fixture(store);
          const teams =
            count <= 10
              ? stored.teams.slice(0, count)
              : [...stored.teams, { ...stored.teams[0]!, id: randomUUID() }];
          await expect(
            store.sessions.create({ ...stored, teams }),
            `${count} teams`,
          ).rejects.toThrow();
          expect(
            await store.sessions.load(state.sessionId),
            `${count} teams: nothing stored`,
          ).toBeNull();
        }
      }));

    it('sessions: a duplicate id is refused', () =>
      withStore(async (store) => {
        const { stored } = await fixture(store);
        await store.sessions.create(stored);
        await expect(store.sessions.create(stored)).rejects.toThrow();
      }));

    it('sessions: listByTeacher returns only that teacher’s sessions, newest first', () =>
      withStore(async (store) => {
        const a = await fixture(store, 'A-old');
        const b = await fixture(store, 'B');
        const aNew = await fixture(store, 'A-new', a.teacherId);
        aNew.stored.session.createdAt = '2026-12-10T10:00:00.000Z';
        await store.sessions.create(a.stored);
        await store.sessions.create(b.stored);
        await store.sessions.create(aNew.stored);
        const list = await store.sessions.listByTeacher(a.teacherId);
        expect(list.map((s) => s.title)).toEqual(['A-new', 'A-old']);
        expect((await store.sessions.listByTeacher(randomUUID())).length).toBe(0);
      }));

    it('persist: writes the snapshot, the team changes and the events in one go', () =>
      withStore(async (store) => {
        const { stored, state } = await fixture(store);
        await store.sessions.create(stored);
        const next: EngineState = {
          ...state,
          version: 3,
          phase: 'emoji_question',
          question: { activity: 'emoji_challenge', index: 2, total: 10, status: 'open' },
          paused: true,
          deviceEpoch: 2,
          startedAt: '2026-12-10T09:05:00.000Z',
          updatedAt: '2026-12-10T09:06:00.000Z',
          teams: state.teams.map((t, i) =>
            i === 4 ? { ...t, name: 'Renamed', score: 30, correctCount: 3 } : t,
          ),
        };
        const outcome = await store.sessions.persist({
          sessionId: state.sessionId,
          snapshot: toSessionSnapshot(next),
          events: [
            event(1, 'phase_changed', { to: 'intro', n: 1, ok: true, none: null }),
            event(2, 'paused'),
          ],
        });
        expect(outcome).toBe('written');

        const loaded = (await store.sessions.load(state.sessionId))!;
        expect(loaded.session).toMatchObject({
          version: 3,
          phase: 'emoji_question',
          paused: true,
          deviceEpoch: 2,
          startedAt: '2026-12-10T09:05:00.000Z',
          updatedAt: '2026-12-10T09:06:00.000Z',
        });
        expect(loaded.session.engineState).toEqual(toSessionSnapshot(next).engineState);
        expect(loaded.teams[4]).toMatchObject({ name: 'Renamed', score: 30, correctCount: 3 });
        expect(loaded.teams[3]).toMatchObject({ name: state.teams[3]!.name, score: 0 });

        const events = await store.sessions.recentEvents(state.sessionId, 10);
        expect(events.map((e) => e.type)).toEqual(['phase_changed', 'paused']);
        expect(events[0]).toMatchObject({
          version: 1,
          actorRole: 'teacher',
          actorId: 'teacher-1',
          data: { to: 'intro', n: 1, ok: true, none: null },
        });
        expect(events[0]!.id).toBeLessThan(events[1]!.id);
      }));

    it('persist: an older snapshot never overwrites a newer one (events are still appended)', () =>
      withStore(async (store) => {
        const { stored, state } = await fixture(store);
        await store.sessions.create(stored);
        const at = (version: number, phase: SessionSnapshot['phase']) =>
          snapshotAt(state, { version, phase, engineState: { v: version } });

        expect(
          await store.sessions.persist({
            sessionId: state.sessionId,
            snapshot: at(5, 'intro'),
            events: [],
          }),
        ).toBe('written');
        expect(
          await store.sessions.persist({
            sessionId: state.sessionId,
            snapshot: at(4, 'lobby'),
            events: [event(4, 'late')],
          }),
        ).toBe('stale');
        expect((await store.sessions.load(state.sessionId))!.session).toMatchObject({
          version: 5,
          phase: 'intro',
        });
        expect((await store.sessions.recentEvents(state.sessionId, 10)).map((e) => e.type)).toEqual(
          ['late'],
        );
        // the same version again is accepted (idempotent retry)
        expect(
          await store.sessions.persist({
            sessionId: state.sessionId,
            snapshot: at(5, 'intro'),
            events: [],
          }),
        ).toBe('written');
      }));

    it('persist: concurrent writers converge on the highest version whatever the order', () =>
      withStore(async (store) => {
        const { stored, state } = await fixture(store);
        await store.sessions.create(stored);
        const write = (version: number) =>
          store.sessions.persist({
            sessionId: state.sessionId,
            snapshot: snapshotAt(state, { version, engineState: { v: version } }),
            events: [],
          });
        await Promise.all([write(2), write(9), write(4), write(7), write(1)]);
        expect((await store.sessions.load(state.sessionId))!.session.version).toBe(9);
      }));

    it('persist: events only (no snapshot) leave the session untouched', () =>
      withStore(async (store) => {
        const { stored, state } = await fixture(store);
        await store.sessions.create(stored);
        await store.sessions.persist({
          sessionId: state.sessionId,
          events: [event(0, 'device_paired', { role: 'display' })],
        });
        expect((await store.sessions.load(state.sessionId))!.session).toEqual(stored.session);
        expect((await store.sessions.recentEvents(state.sessionId, 5)).map((e) => e.type)).toEqual([
          'device_paired',
        ]);
      }));

    it('persist: an unknown session is an error, and a failed write stores nothing', () =>
      withStore(async (store) => {
        await expect(
          store.sessions.persist({ sessionId: randomUUID(), events: [event(0, 'orphan')] }),
        ).rejects.toThrow();
        const { stored, state } = await fixture(store);
        await expect(
          store.sessions.persist({
            sessionId: randomUUID(),
            snapshot: snapshotAt(state, {}),
            events: [],
          }),
        ).rejects.toThrow();
        await store.sessions.create(stored);
        expect(await store.sessions.recentEvents(state.sessionId, 5)).toEqual([]);
      }));

    it('recentEvents: returns the newest N in chronological order, scoped to the session', () =>
      withStore(async (store) => {
        const one = await fixture(store, 'one');
        const two = await fixture(store, 'two');
        await store.sessions.create(one.stored);
        await store.sessions.create(two.stored);
        await store.sessions.persist({
          sessionId: one.state.sessionId,
          events: Array.from({ length: 12 }, (_, i) => event(i, `e${i}`)),
        });
        await store.sessions.persist({
          sessionId: two.state.sessionId,
          events: [event(0, 'other')],
        });
        const last5 = await store.sessions.recentEvents(one.state.sessionId, 5);
        expect(last5.map((e) => e.type)).toEqual(['e7', 'e8', 'e9', 'e10', 'e11']);
        expect(
          (await store.sessions.recentEvents(two.state.sessionId, 5)).map((e) => e.type),
        ).toEqual(['other']);
        expect(await store.sessions.recentEvents(randomUUID(), 5)).toEqual([]);
      }));

    it('ping works', () =>
      withStore(async (store) => {
        await expect(store.ping()).resolves.toBeUndefined();
      }));
  });
}
