import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { ActivityId, OptionKey } from '@reindeer/shared';
import {
  isPermanentWriteError,
  type AnswerRecord,
  type AnswerWrite,
  type AuditEventRecord,
  type SessionSnapshot,
  type Store,
  type StoredSession,
} from '../../src/db/repositories/types';
import { QuestionManager } from '../../src/game/question-manager';
import { toSessionSnapshot, toStoredSession } from '../../src/game/snapshot';
import { createInitialState, type EngineState } from '../../src/game/state';
import { createTeams } from '../../src/game/team-manager';
import { randomIds } from '../../src/util/clock';
import { sampleContent, TestClock } from '../helpers';

/** The error a refused write fails with (the assertion fails when the write is accepted). */
async function refusedWith(write: Promise<unknown>): Promise<unknown> {
  try {
    await write;
  } catch (error) {
    return error;
  }
  throw new Error('expected the store to refuse this write');
}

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

/** `n` seconds after 09:00:00 — distinct, ordered timestamps (the table keeps milliseconds). */
const at = (n: number): string => new Date(Date.UTC(2026, 11, 10, 9, 0, n)).toISOString();

function answerRecord(
  stored: StoredSession,
  teamNo: number,
  activity: ActivityId,
  position: number,
  option: OptionKey,
  patch: Partial<AnswerRecord> = {},
): AnswerRecord {
  return {
    id: randomUUID(),
    teamId: stored.teams.find((t) => t.teamNo === teamNo)!.id,
    activity,
    position,
    option,
    isCorrect: true,
    pointsAwarded: 10,
    bossDamage: 0,
    source: 'scanner',
    scanMeta: null,
    submittedAt: at(teamNo),
    ...patch,
  };
}

const insertOf = (answer: AnswerRecord): AnswerWrite => ({ kind: 'insert', answer });
const voidOf = (answerId: string, voidedBy: string | null, voidedAt = at(30)): AnswerWrite => ({
  kind: 'void',
  answerId,
  voidedAt,
  voidedBy,
  reason: 'reopened by the teacher',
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

    it('teachers: admin flag, list oldest first, set a password hash, turn sign-in off and on', () =>
      withStore(async ({ teachers }) => {
        const head = await teachers.create({
          username: 'head',
          displayName: 'Head',
          passwordHash: 'h-head',
          isAdmin: true,
        });
        const ann = await teachers.create({
          username: 'ann',
          displayName: 'Ann',
          passwordHash: 'h-1',
        });
        expect(head.isAdmin).toBe(true);
        expect(ann.isAdmin).toBe(false);
        expect((await teachers.list()).map((t) => t.username)).toEqual(['head', 'ann']);

        expect(await teachers.setPasswordHash(ann.id, 'h-2')).toBe(true);
        expect((await teachers.findById(ann.id))?.passwordHash).toBe('h-2');
        expect(await teachers.setPasswordHash(randomUUID(), 'h-3')).toBe(false);

        expect(await teachers.setActive(ann.id, false)).toMatchObject({
          id: ann.id,
          isActive: false,
        });
        expect((await teachers.findByUsername('ann'))?.isActive).toBe(false);
        expect(await teachers.setActive(ann.id, true)).toMatchObject({ isActive: true });
        expect(await teachers.setActive(randomUUID(), false)).toBeNull();
        // The other account is untouched.
        expect(await teachers.findById(head.id)).toEqual(head);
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

    it('sessions: deleteClosed removes a finished or aborted session with its teams, questions, answers and events — never an active one, never another teacher’s', () =>
      withStore(async (store) => {
        const { stored, state } = await fixture(store, 'To delete');
        await store.sessions.create(stored);
        const keep = await fixture(store, 'Keep', state.teacherId);
        await store.sessions.create(keep.stored);
        const answer = answerRecord(stored, 1, 'emoji_challenge', 1, 'B');
        await store.sessions.persist({
          sessionId: state.sessionId,
          snapshot: toSessionSnapshot({ ...state, version: 2 }),
          events: [event(2, 'answer_accepted')],
          answerWrites: [insertOf(answer)],
        });

        // still active: refused, whoever asks
        expect(await store.sessions.deleteClosed(state.sessionId, state.teacherId)).toBe(false);
        await store.sessions.persist({
          sessionId: state.sessionId,
          snapshot: toSessionSnapshot({ ...state, version: 3, status: 'aborted' }),
          events: [event(3, 'session_aborted')],
        });
        // another teacher, or no such session: refused
        expect(await store.sessions.deleteClosed(state.sessionId, randomUUID())).toBe(false);
        expect(await store.sessions.deleteClosed(randomUUID(), state.teacherId)).toBe(false);

        expect(await store.sessions.deleteClosed(state.sessionId, state.teacherId)).toBe(true);
        expect(await store.sessions.load(state.sessionId)).toBeNull();
        expect(await store.sessions.recentEvents(state.sessionId, 10)).toEqual([]);
        expect((await store.sessions.listByTeacher(state.teacherId)).map((s) => s.title)).toEqual([
          'Keep',
        ]);
        // gone once is gone
        expect(await store.sessions.deleteClosed(state.sessionId, state.teacherId)).toBe(false);
        // the other session of the same teacher is untouched
        expect((await store.sessions.load(keep.state.sessionId))!.teams).toHaveLength(10);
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

    it('answers: a new session has none; persist stores them with the snapshot and load returns them oldest first', () =>
      withStore(async (store) => {
        const { stored, state } = await fixture(store);
        await store.sessions.create(stored);
        expect((await store.sessions.load(state.sessionId))!.answers).toEqual([]);

        const right = answerRecord(stored, 1, 'emoji_challenge', 1, 'B', {
          scanMeta: { confidence: 0.93, angleDeg: 92, frameId: 41, capturedAt: 1_000 },
        });
        const wrong = answerRecord(stored, 2, 'emoji_challenge', 1, 'A', {
          isCorrect: false,
          pointsAwarded: 0,
        });
        const handWritten = answerRecord(stored, 3, 'emoji_challenge', 1, 'B', {
          source: 'teacher',
        });
        const laterQuestion = answerRecord(stored, 1, 'emoji_challenge', 2, 'D');
        const boss = answerRecord(stored, 4, 'boss_battle', 2, 'C', { bossDamage: 10 });
        const all = [right, wrong, handWritten, laterQuestion, boss];
        // distinct, increasing submission times, written in that order
        all.forEach((a, i) => (a.submittedAt = at(i + 1)));

        const outcome = await store.sessions.persist({
          sessionId: state.sessionId,
          snapshot: toSessionSnapshot({ ...state, version: 5 }),
          events: [event(5, 'answer_accepted')],
          answerWrites: all.map(insertOf),
        });
        expect(outcome).toBe('written');

        const loaded = (await store.sessions.load(state.sessionId))!;
        expect(loaded.session.version).toBe(5);
        expect(loaded.answers).toEqual(all);
        expect(loaded.answers[0]!.scanMeta).toEqual({
          confidence: 0.93,
          angleDeg: 92,
          frameId: 41,
          capturedAt: 1_000,
        });
        expect(loaded.answers[4]).toMatchObject({ activity: 'boss_battle', bossDamage: 10 });
        // a different session sees none of them
        const other = await fixture(store, 'other');
        await store.sessions.create(other.stored);
        expect((await store.sessions.load(other.state.sessionId))!.answers).toEqual([]);
      }));

    it('answers: a void takes the answer out of the active list and frees the team to answer again', () =>
      withStore(async (store) => {
        const { stored, state, teacherId } = await fixture(store);
        await store.sessions.create(stored);
        const first = answerRecord(stored, 1, 'emoji_challenge', 1, 'A', {
          isCorrect: false,
          pointsAwarded: 0,
        });
        const neighbour = answerRecord(stored, 2, 'emoji_challenge', 1, 'B');
        await store.sessions.persist({
          sessionId: state.sessionId,
          events: [],
          answerWrites: [insertOf(first), insertOf(neighbour)],
        });

        await store.sessions.persist({
          sessionId: state.sessionId,
          events: [event(6, 'answer_reopened')],
          answerWrites: [voidOf(first.id, teacherId)],
        });
        expect((await store.sessions.load(state.sessionId))!.answers).toEqual([neighbour]);

        const second = answerRecord(stored, 1, 'emoji_challenge', 1, 'B', { submittedAt: at(40) });
        await store.sessions.persist({
          sessionId: state.sessionId,
          events: [],
          answerWrites: [insertOf(second)],
        });
        expect((await store.sessions.load(state.sessionId))!.answers).toEqual([neighbour, second]);

        // the actor of a void need not be a teacher account (e.g. a system repair)
        await store.sessions.persist({
          sessionId: state.sessionId,
          events: [],
          answerWrites: [voidOf(second.id, null, at(50))],
        });
        expect((await store.sessions.load(state.sessionId))!.answers).toEqual([neighbour]);
      }));

    it('answers: replaying a batch changes nothing (the write-behind queue retries after a failure)', () =>
      withStore(async (store) => {
        const { stored, state, teacherId } = await fixture(store);
        await store.sessions.create(stored);
        const a = answerRecord(stored, 1, 'emoji_challenge', 1, 'A');
        const b = answerRecord(stored, 2, 'emoji_challenge', 1, 'B');
        const batch = [insertOf(a), insertOf(b), voidOf(a.id, teacherId)];
        for (let i = 0; i < 3; i += 1) {
          await store.sessions.persist({
            sessionId: state.sessionId,
            events: [],
            answerWrites: batch,
          });
        }
        expect((await store.sessions.load(state.sessionId))!.answers).toEqual([b]);
      }));

    it('answers: one active answer per team and question — a second one is refused and the batch is rolled back', () =>
      withStore(async (store) => {
        const { stored, state } = await fixture(store);
        await store.sessions.create(stored);
        const first = answerRecord(stored, 1, 'emoji_challenge', 1, 'A');
        await store.sessions.persist({
          sessionId: state.sessionId,
          events: [],
          answerWrites: [insertOf(first)],
        });

        const elsewhere = answerRecord(stored, 5, 'emoji_challenge', 1, 'C');
        const clash = answerRecord(stored, 1, 'emoji_challenge', 1, 'B'); // same team, same question
        const refusal = await refusedWith(
          store.sessions.persist({
            sessionId: state.sessionId,
            snapshot: toSessionSnapshot({ ...state, version: 9 }),
            events: [event(9, 'must_not_be_stored')],
            answerWrites: [insertOf(elsewhere), insertOf(clash)],
          }),
        );
        // ...and the write-behind queue can tell it will never succeed (it drops that one answer instead of retrying)
        expect(isPermanentWriteError(refusal)).toBe(true);

        // all or nothing: not the neighbour, not the snapshot, not the event
        const loaded = (await store.sessions.load(state.sessionId))!;
        expect(loaded.answers).toEqual([first]);
        expect(loaded.session.version).toBe(0);
        expect(await store.sessions.recentEvents(state.sessionId, 5)).toEqual([]);
      }));

    it('answers: a question or a team that is not in the session, and a void of an unknown answer, are errors', () =>
      withStore(async (store) => {
        const { stored, state, teacherId } = await fixture(store);
        await store.sessions.create(stored);
        const good = answerRecord(stored, 1, 'emoji_challenge', 1, 'A');
        const noSuchQuestion = answerRecord(stored, 2, 'emoji_challenge', 11, 'A');
        const noSuchBossQuestion = answerRecord(stored, 2, 'boss_battle', 6, 'A');
        const noSuchTeam = answerRecord(stored, 3, 'emoji_challenge', 1, 'A', {
          teamId: randomUUID(),
        });
        for (const bad of [noSuchQuestion, noSuchBossQuestion, noSuchTeam]) {
          const refusal = await refusedWith(
            store.sessions.persist({
              sessionId: state.sessionId,
              events: [],
              answerWrites: [insertOf(good), insertOf(bad)],
            }),
          );
          expect(isPermanentWriteError(refusal)).toBe(true);
        }
        const voidRefusal = await refusedWith(
          store.sessions.persist({
            sessionId: state.sessionId,
            events: [],
            answerWrites: [insertOf(good), voidOf(randomUUID(), teacherId)],
          }),
        );
        expect(isPermanentWriteError(voidRefusal)).toBe(true);
        expect((await store.sessions.load(state.sessionId))!.answers).toEqual([]);
      }));

    it('answers: a stale snapshot is skipped, but the answers written with it still count', () =>
      withStore(async (store) => {
        const { stored, state } = await fixture(store);
        await store.sessions.create(stored);
        expect(
          await store.sessions.persist({
            sessionId: state.sessionId,
            snapshot: toSessionSnapshot({ ...state, version: 8 }),
            events: [],
          }),
        ).toBe('written');
        const late = answerRecord(stored, 1, 'emoji_challenge', 1, 'B');
        expect(
          await store.sessions.persist({
            sessionId: state.sessionId,
            snapshot: toSessionSnapshot({ ...state, version: 7 }),
            events: [event(7, 'late')],
            answerWrites: [insertOf(late)],
          }),
        ).toBe('stale');
        const loaded = (await store.sessions.load(state.sessionId))!;
        expect(loaded.session.version).toBe(8);
        expect(loaded.answers).toEqual([late]);
      }));

    it('answers: a stored session may be created with answers already in it', () =>
      withStore(async (store) => {
        const base = await fixture(store);
        const a = answerRecord(base.stored, 1, 'emoji_challenge', 1, 'B');
        const b = answerRecord(base.stored, 2, 'emoji_challenge', 1, 'C');
        await store.sessions.create({ ...base.stored, answers: [a, b] });
        expect((await store.sessions.load(base.state.sessionId))!.answers).toEqual([a, b]);

        const broken = await fixture(store, 'broken');
        const orphan = answerRecord(broken.stored, 1, 'emoji_challenge', 99, 'A');
        await expect(
          store.sessions.create({ ...broken.stored, answers: [orphan] }),
        ).rejects.toThrow();
        expect(await store.sessions.load(broken.state.sessionId)).toBeNull(); // nothing left behind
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
